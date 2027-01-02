export type StoryV2Entry<TStory> = {
  owner: string;
  story: TStory;
  seen: boolean;
};

export type StoryV2Playback =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'failed';

export type StoryV2State<TStory> = {
  queue: readonly StoryV2Entry<TStory>[];
  activeIndex: number;
  playback: StoryV2Playback;
  pauseReasons: ReadonlySet<string>;
  progressMs: number;
  durationMs: number;
  generation: number;
  origin: 'feed' | 'profile' | 'deep-link' | 'archive';
};

export type StoryV2Action<TStory> =
  | { type: 'load-queue'; queue: readonly StoryV2Entry<TStory>[]; index: number; origin: StoryV2State<TStory>['origin'] }
  | { type: 'media-loading' }
  | { type: 'media-ready'; generation: number; durationMs: number }
  | { type: 'progress'; generation: number; positionMs: number }
  | { type: 'media-ended'; generation: number }
  | { type: 'media-failed'; generation: number }
  | { type: 'pause'; reason: string }
  | { type: 'resume'; reason: string }
  | { type: 'navigate'; index: number }
  | { type: 'restart' }
  | { type: 'close' };

export function createStoryV2State<TStory>(): StoryV2State<TStory> {
  return {
    queue: [],
    activeIndex: -1,
    playback: 'idle',
    pauseReasons: new Set(),
    progressMs: 0,
    durationMs: 0,
    generation: 0,
    origin: 'feed',
  };
}

function withPlayback<TStory>(
  state: StoryV2State<TStory>,
  pauseReasons: ReadonlySet<string>,
): StoryV2State<TStory> {
  if (state.playback === 'idle' || state.playback === 'loading' ||
      state.playback === 'failed' || state.playback === 'ended') {
    return { ...state, pauseReasons };
  }
  return {
    ...state,
    pauseReasons,
    playback: pauseReasons.size > 0 ? 'paused' : 'playing',
  };
}

export function storyV2Reducer<TStory>(
  state: StoryV2State<TStory>,
  action: StoryV2Action<TStory>,
): StoryV2State<TStory> {
  switch (action.type) {
    case 'load-queue': {
      if (action.queue.length === 0 || action.index < 0 || action.index >= action.queue.length) {
        return { ...createStoryV2State<TStory>(), origin: action.origin, generation: state.generation + 1 };
      }
      return {
        ...state,
        queue: action.queue,
        activeIndex: action.index,
        playback: 'loading',
        pauseReasons: new Set(),
        progressMs: 0,
        durationMs: 0,
        generation: state.generation + 1,
        origin: action.origin,
      };
    }
    case 'media-loading':
      return {
        ...state,
        playback: 'loading',
        progressMs: 0,
        durationMs: 0,
        generation: state.generation + 1,
      };
    case 'media-ready':
      if (action.generation !== state.generation || state.activeIndex < 0) return state;
      return {
        ...state,
        durationMs: Math.max(0, action.durationMs),
        playback: state.pauseReasons.size > 0 ? 'paused' : 'playing',
      };
    case 'progress':
      if (action.generation !== state.generation || state.playback === 'failed' || state.playback === 'ended') return state;
      if (state.durationMs <= 0) return state;
      return {
        ...state,
        progressMs: Math.min(state.durationMs, Math.max(state.progressMs, action.positionMs)),
      };
    case 'media-ended':
      if (action.generation !== state.generation || state.playback !== 'playing') return state;
      return { ...state, playback: 'ended', progressMs: state.durationMs };
    case 'media-failed':
      if (action.generation !== state.generation) return state;
      return { ...state, playback: 'failed' };
    case 'pause': {
      if (!action.reason || state.pauseReasons.has(action.reason)) return state;
      const reasons = new Set(state.pauseReasons);
      reasons.add(action.reason);
      return withPlayback(state, reasons);
    }
    case 'resume': {
      if (!state.pauseReasons.has(action.reason)) return state;
      const reasons = new Set(state.pauseReasons);
      reasons.delete(action.reason);
      return withPlayback(state, reasons);
    }
    case 'navigate':
      if (action.index < 0 || action.index >= state.queue.length || action.index === state.activeIndex) return state;
      return {
        ...state,
        activeIndex: action.index,
        playback: 'loading',
        pauseReasons: new Set(),
        progressMs: 0,
        durationMs: 0,
        generation: state.generation + 1,
      };
    case 'restart':
      if (state.activeIndex < 0) return state;
      return {
        ...state,
        playback: 'loading',
        pauseReasons: new Set(),
        progressMs: 0,
        durationMs: 0,
        generation: state.generation + 1,
      };
    case 'close':
      return {
        ...createStoryV2State<TStory>(),
        origin: state.origin,
        generation: state.generation + 1,
      };
  }
}
