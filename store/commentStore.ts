/**
 * Comment state (Zustand + AsyncStorage).
 *
 * One flat list of comments for every post and reel. A reply is a comment with
 * `parentId` set, so the same row, heart, delete and report code works at any
 * depth. The store owns:
 *
 *   - likes      (`likedBy`, one entry per person, so the likes list is real)
 *   - pins       (one pinned comment per post, post owner only)
 *   - hiding     (a hidden comment stays hidden after a restart)
 *   - reports    (`reported` plus the reason)
 *   - settings   (Turn Off Commenting, who may comment, filters)
 *
 * A write also mirrors to `profileStore.addComment` when it is a new top-level
 * comment, so the post preview and the profile grid stay in step.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEFAULT_COMMENT_SETTINGS,
  SEED_COMMENTS,
  type Comment,
  type CommentReportReason,
  type CommentSettings,
  type CommentSort,
} from '@/lib/mockComments';
import {
  deleteCommentRequest,
  likeCommentRequest,
  pinCommentRequest,
  postComment,
  postReply,
  reportCommentRequest,
  savePostCommentFilters,
  setCommentingOff,
} from '@/lib/commentApi';
import { useProfileStore } from '@/store/profileStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';

const STORAGE_KEY = 'instaclone.comments.v1';

export type CommentSubmitResult = {
  ok: boolean;
  message?: string;
  code?: string;
  status?: number;
  offline?: boolean;
  comment?: Comment | null;
  hidden?: boolean;
  held?: boolean;
};

type Persisted = {
  comments: Comment[];
  settings: Record<string, CommentSettings>;
};

type CommentState = Persisted & {
  status: 'idle' | 'ready';
  hydrate: () => Promise<void>;
  /** Adds a comment, or a reply when `parentId` is given. */
  addComment: (
    postId: string,
    text: string,
    parentId?: string | null,
    _username?: string,
    resource?: 'posts' | 'reels'
  ) => Comment | null;
  /** Awaits Worker moderation so the sheet can keep a warned draft for editing. */
  submitComment: (
    postId: string,
    text: string,
    parentId?: string | null,
    _username?: string,
    resource?: 'posts' | 'reels'
  ) => Promise<CommentSubmitResult>;
  deleteComment: (id: string, reason?: string, note?: string) => Promise<boolean>;
  /** Merges Worker comment rows for one post, keeping local pending rows. */
  mergeServerComments: (postId: string, incoming: Comment[], mode?: 'replace' | 'append') => void;
  likeComment: (id: string) => void;
  /** Pins a comment and unpins any other on the same post. */
  pinComment: (id: string) => void;
  hideComment: (id: string) => void;
  reportComment: (id: string, reason: CommentReportReason) => void;
  settingsFor: (postId: string) => CommentSettings;
  updateSettings: (postId: string, patch: Partial<CommentSettings>) => void;
  reset: () => void;
};

function makeId(): string {
  return `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function seedState(): Persisted {
  return {
    comments: SEED_COMMENTS.map((comment) => ({ ...comment, likedBy: [...comment.likedBy] })),
    settings: {},
  };
}

function save(data: Persisted) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

function fire(promise: Promise<unknown>) {
  void promise.catch(() => {});
}

/** One in-flight like sync per comment; fast taps collapse to the latest wish. */
const likePending = new Map<string, { desired: boolean; before: { liked: boolean; count: number } }>();
const likeBusy = new Set<string>();

async function drainCommentLike(id: string) {
  if (likeBusy.has(id)) return;
  likeBusy.add(id);
  try {
    while (true) {
      const job = likePending.get(id);
      if (!job) break;
      likePending.delete(id);
      const result = await likeCommentRequest(id, job.desired);
      const me = useProfileStore.getState().me;
      const current = useCommentStore.getState().comments.find((comment) => comment.id === id);
      if (!current) continue;
      const currentLiked = current.likedBy.includes(me);
      // A newer tap already changed the wish; its queued job reconciles it.
      if (currentLiked !== job.desired) continue;
      const nextComments = useCommentStore.getState().comments.map((comment) => {
        if (comment.id !== id) return comment;
        if (result.ok) {
          return {
            ...comment,
            likedBy: result.liked
              ? [...comment.likedBy.filter((user) => user !== me), me]
              : comment.likedBy.filter((user) => user !== me),
            likeCount: result.likeCount,
          };
        }
        return {
          ...comment,
          likedBy: job.before.liked
            ? [...comment.likedBy.filter((user) => user !== me), me]
            : comment.likedBy.filter((user) => user !== me),
          likeCount: job.before.count,
        };
      });
      useCommentStore.setState({ comments: nextComments });
      save({ comments: nextComments, settings: useCommentStore.getState().settings });
    }
  } finally {
    likeBusy.delete(id);
  }
}

export const useCommentStore = create<CommentState>((set, get) => ({
  ...seedState(),
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    let data = seedState();
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        if (Array.isArray(saved.comments) && saved.comments.length) {
          // Saved rows win; seeds fill anything they do not have.
          const byId = new Map<string, Comment>();
          data.comments.forEach((comment) => byId.set(comment.id, comment));
          saved.comments.forEach((comment) => byId.set(comment.id, comment));
          data = {
            comments: Array.from(byId.values()),
            settings: saved.settings ?? {},
          };
        }
      }
    } catch {
      // A corrupt blob starts from the seeds.
    }

    // Comments added by other screens (feed, profile) join the same thread.
    // A row already guessed from the seeds (same post, author and text) is
    // skipped, so the demo thread does not show twice.
    const profileComments = useProfileStore.getState().comments;
    const known = new Set(data.comments.map((comment) => comment.id));
    const signatures = new Set(
      data.comments.map((comment) => `${comment.postId}|${comment.username}|${comment.text}`)
    );
    for (const [postId, list] of Object.entries(profileComments)) {
      // A post with seeds already has a richer thread; the short demo rows for
      // the same post would only repeat it.
      if (data.comments.some((comment) => comment.postId === postId)) continue;
      for (const row of list) {
        if (known.has(row.id)) continue;
        const signature = `${postId}|${row.username}|${row.text}`;
        if (signatures.has(signature)) continue;
        signatures.add(signature);
        known.add(row.id);
        data.comments.push({
          id: row.id,
          postId,
          parentId: null,
          username: row.username,
          text: row.text,
          isVerified: row.isVerified,
          createdAt: row.createdAt,
          likedBy: [],
          pinned: false,
          hidden: false,
          reported: false,
        });
      }
    }

    set({ ...data, status: 'ready' });
  },

  mergeServerComments: (postId, incoming, mode = 'replace') => {
    const all = get().comments;
    const others = all.filter((comment) => comment.postId !== postId);
    const local = all.filter((comment) => comment.postId === postId);
    let base: Comment[];
    if (mode === 'append') {
      const byId = new Map<string, Comment>();
      for (const row of local.filter((comment) => comment.serverSynced)) byId.set(row.id, row);
      for (const row of incoming) if (!byId.has(row.id)) byId.set(row.id, row);
      base = Array.from(byId.values());
    } else {
      base = [...incoming];
    }
    const baseIds = new Set(base.map((comment) => comment.id));
    const baseSignatures = new Set(base.map((comment) => `${comment.username}|${comment.text}`));
    const pending = local.filter(
      (comment) =>
        !comment.serverSynced &&
        !baseIds.has(comment.id) &&
        !baseSignatures.has(`${comment.username}|${comment.text}`)
    );
    const comments = [...others, ...base, ...pending];
    set({ comments });
    save({ comments, settings: get().settings });
  },

  addComment: (postId, text, parentId = null, _username, resource = 'posts') => {
    if (!guardRestrictedAction('comment')) return null;
    const body = text.trim();
    if (!body) return null;
    const profile = useProfileStore.getState();
    const comment: Comment = {
      id: makeId(),
      postId,
      parentId: parentId ? get().comments.find((row) => row.id === parentId)?.parentId ?? parentId : null,
      username: profile.me,
      text: body,
      isVerified: Boolean(profile.users[profile.me]?.isVerified),
      createdAt: new Date().toISOString(),
      likedBy: [],
      pinned: false,
      hidden: false,
      reported: false,
    };
    set({ comments: [...get().comments, comment] });
    save({ comments: get().comments, settings: get().settings });
    // Save to the canonical comments table. A moderation warning/block or a
    // held/hidden result removes the optimistic row so it never looks public.
    const write = parentId
      ? postReply(postId, parentId, body, resource)
      : postComment(postId, body, null, resource);
    const dropOptimistic = () => {
      const rows = get().comments.filter((row) => row.id !== comment.id);
      set({ comments: rows });
      save({ comments: rows, settings: get().settings });
    };
    void write.then((result) => {
      if (!result.ok) {
        if (result.offline && ![403, 409, 422, 429].includes(Number(result.status ?? 0))) {
          if (!parentId && resource === 'posts') profile.addComment(postId, body);
          return;
        }
        dropOptimistic();
        return;
      }
      const status = result.moderationStatus ?? result.row?.moderation_status ?? 'visible';
      if (status !== 'visible' || result.hidden || result.held) {
        dropOptimistic();
        return;
      }
      if (!result.row) {
        if (!parentId && resource === 'posts') profile.addComment(postId, body);
        return;
      }
      const savedId = typeof result.row.id === 'string' ? result.row.id : '';
      if (savedId && savedId !== comment.id) {
        const rows = get().comments.map((row) => {
          if (row.id === comment.id) {
            return {
              ...row,
              id: savedId,
              userId: result.row?.user_id ?? result.row?.author_id ?? row.userId,
              createdAt: result.row?.created_at ?? row.createdAt,
              parentId: result.row?.parent_id ?? row.parentId,
              serverSynced: true,
            };
          }
          if (row.parentId === comment.id) return { ...row, parentId: savedId };
          return row;
        });
        set({ comments: rows });
        save({ comments: rows, settings: get().settings });
      } else {
        const rows = get().comments.map((row) =>
          row.id === comment.id ? { ...row, serverSynced: true } : row
        );
        set({ comments: rows });
        save({ comments: rows, settings: get().settings });
      }
      if (!parentId && resource === 'posts') profile.addComment(postId, body);
    }).catch(() => {
      dropOptimistic();
    });
    return comment;
  },

  submitComment: async (postId, text, parentId = null, _username, resource = 'posts') => {
    if (!guardRestrictedAction('comment')) {
      return { ok: false, message: 'Commenting is restricted on this account.' };
    }
    const body = text.trim();
    if (!body) return { ok: false, message: 'Write something first.' };
    const profile = useProfileStore.getState();
    const comment: Comment = {
      id: makeId(),
      postId,
      parentId: parentId ? get().comments.find((row) => row.id === parentId)?.parentId ?? parentId : null,
      username: profile.me,
      text: body,
      isVerified: Boolean(profile.users[profile.me]?.isVerified),
      createdAt: new Date().toISOString(),
      likedBy: [],
      pinned: false,
      hidden: false,
      reported: false,
    };
    set({ comments: [...get().comments, comment] });
    save({ comments: get().comments, settings: get().settings });
    const dropOptimistic = () => {
      const rows = get().comments.filter((row) => row.id !== comment.id);
      set({ comments: rows });
      save({ comments: rows, settings: get().settings });
    };
    let result;
    try {
      result = parentId
        ? await postReply(postId, parentId, body, resource)
        : await postComment(postId, body, null, resource);
    } catch {
      dropOptimistic();
      return { ok: false, offline: true, message: 'No connection' };
    }
    if (!result.ok) {
      if (result.offline && ![403, 409, 422, 429].includes(Number(result.status ?? 0))) {
        if (!parentId && resource === 'posts') profile.addComment(postId, body);
        return { ok: true, comment };
      }
      dropOptimistic();
      return {
        ok: false,
        message: result.message || 'Could not post comment',
        code: result.code,
        status: result.status,
        offline: result.offline,
      };
    }
    const status = result.moderationStatus ?? result.row?.moderation_status ?? 'visible';
    if (status !== 'visible' || result.hidden || result.held) {
      dropOptimistic();
      return {
        ok: true,
        comment: null,
        hidden: Boolean(result.hidden || status === 'hidden'),
        held: Boolean(result.held || status === 'pending'),
        message: status === 'hidden'
          ? 'Comment posted, but hidden by comment filters.'
          : 'Your comment is held for moderation review.',
      };
    }
    const savedId = typeof result.row?.id === 'string' ? result.row.id : '';
    let saved: Comment = comment;
    if (savedId && savedId !== comment.id) {
      const rows = get().comments.map((row) => {
        if (row.id === comment.id) {
          return {
            ...row,
            id: savedId,
            userId: result.row?.user_id ?? result.row?.author_id ?? row.userId,
            createdAt: result.row?.created_at ?? row.createdAt,
            parentId: result.row?.parent_id ?? row.parentId,
            serverSynced: true,
          };
        }
        if (row.parentId === comment.id) return { ...row, parentId: savedId };
        return row;
      });
      set({ comments: rows });
      save({ comments: rows, settings: get().settings });
      saved = rows.find((row) => row.id === savedId) ?? { ...comment, id: savedId, serverSynced: true };
    } else {
      const rows = get().comments.map((row) =>
        row.id === comment.id ? { ...row, serverSynced: true } : row
      );
      set({ comments: rows });
      save({ comments: rows, settings: get().settings });
      saved = rows.find((row) => row.id === comment.id) ?? comment;
    }
    if (!parentId && resource === 'posts') profile.addComment(postId, body);
    return { ok: true, comment: saved };
  },

  deleteComment: async (id, reason, note) => {
    // A deleted parent takes its replies with it, as Instagram does.
    const previous = get().comments;
    const comments = previous.filter((comment) => comment.id !== id && comment.parentId !== id);
    set({ comments });
    save({ comments, settings: get().settings });
    const result = await deleteCommentRequest(id, reason, note);
    if (result.ok) return true;
    // A staff removal must not disappear from the thread if the server refuses it.
    if (reason) {
      set({ comments: previous });
      save({ comments: previous, settings: get().settings });
      return false;
    }
    return true;
  },

  likeComment: (id) => {
    if (!guardRestrictedAction('like')) return;
    const me = useProfileStore.getState().me;
    const target = get().comments.find((comment) => comment.id === id);
    if (!target) return;
    const wasLiked = target.likedBy.includes(me);
    const beforeCount = target.likeCount ?? target.likedBy.length;
    const nextLiked = !wasLiked;
    const nextCount = Math.max(0, beforeCount + (nextLiked ? 1 : -1));
    const comments = get().comments.map((comment) => {
      if (comment.id !== id) return comment;
      return {
        ...comment,
        likedBy: nextLiked
          ? [...comment.likedBy.filter((user) => user !== me), me]
          : comment.likedBy.filter((user) => user !== me),
        likeCount: nextCount,
      };
    });
    set({ comments });
    save({ comments, settings: get().settings });
    // Only Worker rows have a server row to sync. Legacy seeds stay local.
    if (!target.serverSynced) return;
    const pendingJob = likePending.get(id);
    likePending.set(id, {
      desired: nextLiked,
      before: pendingJob ? pendingJob.before : { liked: wasLiked, count: beforeCount },
    });
    void drainCommentLike(id);
  },

  pinComment: (id) => {
    const target = get().comments.find((comment) => comment.id === id);
    if (!target || target.parentId) return;
    const nextPinned = !target.pinned;
    const previous = get().comments;
    const comments = previous.map((comment) => {
      if (comment.id === id) return { ...comment, pinned: nextPinned };
      if (comment.postId === target.postId && comment.pinned) return { ...comment, pinned: false };
      return comment;
    });
    set({ comments });
    save({ comments, settings: get().settings });
    if (!target.serverSynced) return;
    void pinCommentRequest(id, nextPinned).then((result) => {
      if (result.ok) return;
      const current = get().comments.find((comment) => comment.id === id);
      if (current && current.pinned === nextPinned) {
        set({ comments: previous });
        save({ comments: previous, settings: get().settings });
      }
    }).catch(() => {
      const current = get().comments.find((comment) => comment.id === id);
      if (current && current.pinned === nextPinned) {
        set({ comments: previous });
        save({ comments: previous, settings: get().settings });
      }
    });
  },

  hideComment: (id) => {
    const comments = get().comments.map((comment) =>
      comment.id === id ? { ...comment, hidden: true } : comment
    );
    set({ comments });
    save({ comments, settings: get().settings });
  },

  reportComment: (id, reason) => {
    const comments = get().comments.map((comment) =>
      comment.id === id ? { ...comment, reported: true, hidden: true } : comment
    );
    set({ comments });
    save({ comments, settings: get().settings });
    fire(reportCommentRequest(id, reason));
  },

  settingsFor: (postId) => get().settings[postId] ?? DEFAULT_COMMENT_SETTINGS,

  updateSettings: (postId, patch) => {
    const next = { ...(get().settings[postId] ?? DEFAULT_COMMENT_SETTINGS), ...patch };
    const settings = { ...get().settings, [postId]: next };
    set({ settings });
    save({ comments: get().comments, settings });
    if (patch.disabled !== undefined) fire(setCommentingOff(postId, patch.disabled));
    if (patch.hideOffensive !== undefined || patch.filterReported !== undefined || patch.allowFrom !== undefined) {
      const serverPatch: { hideOffensive?: boolean; filterReported?: boolean; allowFrom?: 'everyone' | 'followers' | 'nobody' } = {};
      if (patch.hideOffensive !== undefined) serverPatch.hideOffensive = patch.hideOffensive;
      if (patch.filterReported !== undefined) serverPatch.filterReported = patch.filterReported;
      if (patch.allowFrom !== undefined) serverPatch.allowFrom = patch.allowFrom;
      fire(savePostCommentFilters(postId, serverPatch));
    }
  },

  reset: () => {
    set({ ...seedState(), status: 'ready' });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (typeof window !== 'undefined') {
  void useCommentStore.getState().hydrate();
}

/* -------------------------------------------------------------------------- */
/* Selectors                                                                  */
/* -------------------------------------------------------------------------- */

const NO_COMMENTS: Comment[] = [];

/** Replies to one comment, oldest first. */
export function repliesFor(all: Comment[], parentId: string): Comment[] {
  return all
    .filter((comment) => comment.parentId === parentId && !comment.hidden)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

/** Top-level comments, pinned first, then Top (likes) or Newest. */
export function topLevelFor(all: Comment[], postId: string, sort: CommentSort): Comment[] {
  const rows = all.filter(
    (comment) => comment.postId === postId && comment.parentId === null && !comment.hidden
  );
  const byLikes = (a: Comment, b: Comment) =>
    (b.likeCount ?? b.likedBy.length) - (a.likeCount ?? a.likedBy.length);
  const byNewest = (a: Comment, b: Comment) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  return rows.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return sort === 'top' ? byLikes(a, b) : byNewest(a, b);
  });
}

/** Every comment on a post, replies included. */
export function countFor(all: Comment[], postId: string): number {
  return all.filter((comment) => comment.postId === postId && !comment.hidden).length;
}

/** One comment by id, for the replies and likes screens. */
export function commentById(all: Comment[], id: string): Comment | undefined {
  return all.find((comment) => comment.id === id);
}

/** Only the rows this screen should show; `[]` is stable for selectors. */
export function visibleComments(all: Comment[] | undefined): Comment[] {
  return all ?? NO_COMMENTS;
}
