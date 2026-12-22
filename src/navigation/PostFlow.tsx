/**
 * New Post flow navigation and handoff.
 *
 *   Picker (/create/post/picker) -> Crop (/create-flow/crop)
 *     -> Filters/Edit (/create-flow/filter) -> Caption (/create-flow/caption)
 *
 * This is the MAIN Post flow. Only the one selected photo travels forward:
 * selectedPhoto + cropData + filterId + edits. The full gallery is never
 * loaded or sorted outside the picker.
 */
import { router, type Href } from 'expo-router';
import type { CropPhoto, CropShape } from '../screens/PostCrop';
import { DEFAULT_EDITS, type EditValues, type FilterPresetId } from '../utils/filters';
import { getResumeSection, hydrateResumeState, saveResumeSection } from '@/lib/resumeState';

export type ScheduledAt = {
  date: string;
  time: string;
  status: 'scheduled';
};

export type AdvancedData = {
  hideLikesThisPost: boolean;
  commentsOff: boolean;
  hideLikesAll: boolean;
  showAILabel: boolean;
  scheduledAt: ScheduledAt | null;
};

export type AudienceChoice = 'everyone' | 'close_friends' | 'only_me';

export type CropData = {
  shape: CropShape;
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export type RemindBefore = '1day' | '1hour' | '30min';

export type ReminderData = {
  eventName: string;
  /** YYYY-MM-DD */
  eventDate: string;
  /** HH:mm (24h) */
  eventTime: string;
  remindBefore: RemindBefore;
};

export type AiLabelData = {
  isAI: boolean;
  label: 'AI Info' | null;
};

export type PostDraft = {
  selectedPhoto: CropPhoto | null;
  /** All photos picked for a carousel; the first one is the active preview. */
  selectedPhotos: CropPhoto[];
  cropData: CropData | null;
  filterId: FilterPresetId;
  strength: number;
  edits: EditValues;
  reminder: ReminderData | null;
  aiLabel: AiLabelData | null;
  audience: AudienceChoice;
  advanced: AdvancedData;
  scheduledDate: string | null;
  scheduledTime: string | null;
};

let draft: PostDraft = {
  selectedPhoto: null,
  selectedPhotos: [],
  cropData: null,
  filterId: 'normal',
  strength: 100,
  edits: { ...DEFAULT_EDITS },
  reminder: null,
  aiLabel: null,
  audience: 'everyone',
  advanced: { hideLikesThisPost: false, commentsOff: false, hideLikesAll: false, showAILabel: false, scheduledAt: null },
  scheduledDate: null,
  scheduledTime: null,
};

function persistPostDraft(): void {
  // Small JSON only; selected photos and edits use file URIs and ids.
  saveResumeSection('postDraft', draft as unknown as Record<string, unknown>);
}

/** Restore the Post draft after Android kills the process in the background. */
export async function hydratePostDraft(): Promise<void> {
  await hydrateResumeState().catch(() => null);
  const saved = getResumeSection('postDraft');
  if (!saved || typeof saved !== 'object') return;
  const candidate = saved as Partial<PostDraft>;
  const photo = candidate.selectedPhoto;
  if (!photo || typeof photo !== 'object' || typeof (photo as CropPhoto).uri !== 'string') return;
  if (/^data:/i.test((photo as CropPhoto).uri)) return;
  draft = { ...draft, ...candidate, selectedPhoto: photo as CropPhoto } as PostDraft;
}

void hydratePostDraft();

/** Reads the pending Post data without clearing it (safe for a render). */
export function peekPostDraft(): PostDraft {
  return draft;
}

/** Merges one step's data into the Post draft. */
export function setPostDraft(patch: Partial<PostDraft>): void {
  draft = { ...draft, ...patch };
  persistPostDraft();
}

/** Clears the draft when the flow ends or starts over. */
export function clearPostDraft(): void {
  draft = {
    selectedPhoto: null,
    selectedPhotos: [],
    cropData: null,
    filterId: 'normal',
    strength: 100,
    edits: { ...DEFAULT_EDITS },
    reminder: null,
    aiLabel: null,
    audience: 'everyone',
    advanced: { hideLikesThisPost: false, commentsOff: false, hideLikesAll: false, showAILabel: false, scheduledAt: null },
    scheduledDate: null,
    scheduledTime: null,
  };
  persistPostDraft();
}

export const POST_FLOW_ROUTES = {
  picker: '/create/post/picker',
  crop: '/create-flow/crop',
  filter: '/create-flow/filter',
  caption: '/create-flow/caption',
} as const;

/** Home / profile "+ -> Post": opens the new Post picker. */
export function openPostFlow(): void {
  router.push(POST_FLOW_ROUTES.picker as Href);
}

/** Picker Next: starts a fresh draft for the one selected photo. */
export function goToPostCrop(photo: CropPhoto, photos?: CropPhoto[], replace = false): void {
  draft = {
    selectedPhoto: photo,
    selectedPhotos: photos && photos.length > 0 ? photos : [photo],
    cropData: null,
    filterId: 'normal',
    strength: 100,
    edits: { ...DEFAULT_EDITS },
    reminder: null,
    aiLabel: null,
    audience: 'everyone',
    advanced: { hideLikesThisPost: false, commentsOff: false, hideLikesAll: false, showAILabel: false, scheduledAt: null },
    scheduledDate: null,
    scheduledTime: null,
  };
  persistPostDraft();
  const target = { pathname: POST_FLOW_ROUTES.crop, params: { uri: photo.uri, createdAt: String(photo.createdAt) } } as const;
  if (replace) router.replace(target);
  else router.push(target);
}

/** Crop Next: carries selectedPhoto + cropData to Filters / Edit. */
export function goToPostFilter(selectedPhoto: CropPhoto, cropData: CropData): void {
  draft = { ...draft, selectedPhoto, cropData };
  persistPostDraft();
  router.push(POST_FLOW_ROUTES.filter as Href);
}

/** Filter Done: saves filter + edits and opens the Caption page. */
export function goToPostCaption(patch: Pick<PostDraft, 'filterId' | 'strength' | 'edits'>): void {
  draft = { ...draft, ...patch };
  persistPostDraft();
  router.push(POST_FLOW_ROUTES.caption as Href);
}

/** Filter Back: returns to Crop with the filter still in the draft. */
export function backToPostCrop(): void {
  if (router.canGoBack()) router.back();
  else router.replace(POST_FLOW_ROUTES.crop as Href);
}

/** Caption Back: returns to Filters / Edit. */
export function backToPostFilter(): void {
  if (router.canGoBack()) router.back();
  else router.replace(POST_FLOW_ROUTES.filter as Href);
}
