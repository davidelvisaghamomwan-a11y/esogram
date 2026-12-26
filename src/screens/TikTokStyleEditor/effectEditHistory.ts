export type EffectEdit = {
  choice: string;
  strength: number;
  range: { start: number; end: number };
};

export type EffectHistory = {
  past: EffectEdit[];
  present: EffectEdit;
  future: EffectEdit[];
  gestureStart: EffectEdit | null;
};

export type EffectHistoryAction =
  | { type: 'load'; value: EffectEdit }
  | { type: 'select'; choice: string; range: EffectEdit['range'] }
  | { type: 'range'; range: EffectEdit['range'] }
  | { type: 'strength'; strength: number }
  | { type: 'begin' | 'end' | 'undo' | 'redo' };

const MAX_HISTORY = 50;

export function createEffectHistory(initial: EffectEdit): EffectHistory {
  return { past: [], present: initial, future: [], gestureStart: null };
}

function same(a: EffectEdit, b: EffectEdit) {
  return a.choice === b.choice && a.strength === b.strength &&
    a.range.start === b.range.start && a.range.end === b.range.end;
}

function change(history: EffectHistory, next: EffectEdit): EffectHistory {
  if (same(history.present, next)) return history;
  if (history.gestureStart) return { ...history, present: next };
  return { ...history, past: [...history.past, history.present].slice(-MAX_HISTORY), present: next, future: [] };
}

/** A drag is one edit, so one Undo restores both the original edge and strength. */
export function effectHistoryReducer(history: EffectHistory, action: EffectHistoryAction): EffectHistory {
  switch (action.type) {
    case 'load':
      return createEffectHistory(action.value);
    case 'select':
      return change(history, { ...history.present, choice: action.choice, range: action.range });
    case 'range':
      return change(history, { ...history.present, range: action.range });
    case 'strength':
      return change(history, { ...history.present, strength: action.strength });
    case 'begin':
      return history.gestureStart ? history : { ...history, gestureStart: history.present };
    case 'end':
      if (!history.gestureStart) return history;
      return same(history.gestureStart, history.present)
        ? { ...history, gestureStart: null }
        : { ...history, past: [...history.past, history.gestureStart].slice(-MAX_HISTORY), future: [], gestureStart: null };
    case 'undo': {
      if (history.gestureStart || !history.past.length) return history;
      return { ...history, past: history.past.slice(0, -1), present: history.past[history.past.length - 1],
        future: [history.present, ...history.future] };
    }
    case 'redo': {
      if (history.gestureStart || !history.future.length) return history;
      return { ...history, past: [...history.past, history.present].slice(-MAX_HISTORY), present: history.future[0],
        future: history.future.slice(1) };
    }
  }
}
