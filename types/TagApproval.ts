export type TagApprovalStatus = 'pending' | 'approved' | 'declined';

export type TagApproval = {
  postId: string;
  taggedUserId: string;
  status: TagApprovalStatus;
  createdAt: string;
};

export type TagDecision = Exclude<TagApprovalStatus, 'pending'>;

export type TagApprovalItem = TagApproval & {
  tagId: string;
  username: string;
  avatarUrl: string | null;
  previewUrl: string | null;
  caption: string | null;
  location: string | null;
};

export function tagAge(createdAt: string, now = Date.now()): string {
  const date = Date.parse(createdAt);
  if (!Number.isFinite(date)) return '';
  const minutes = Math.max(0, Math.floor((now - date) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
