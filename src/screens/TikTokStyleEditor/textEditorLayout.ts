export const TEXT_EDITOR_TOOLBAR_HEIGHT = 88;
export const TEXT_EDITOR_ROW_HEIGHT = 58;
/** Font row plus colour row stay visible above the keyboard while typing. */
export const TEXT_EDITOR_ROWS_HEIGHT = TEXT_EDITOR_ROW_HEIGHT * 2;

/** Keep the pre-keyboard window until text editing ends, including hide events. */
export function stableTextEditorWindow(
  previous: { width: number; height: number },
  current: { width: number; height: number },
  editing: boolean,
  keyboardVisible: boolean,
): { width: number; height: number } {
  return editing || keyboardVisible ? previous : current;
}

export type TextEditorLayout = {
  visibleHeight: number;
  top: number;
  bottomInset: number;
  bottom: number;
  stageHeight: number;
};

/** Space left for the media between the top toolbar and both style rows. */
export function computeTextEditorLayout(input: {
  screenHeight: number;
  keyboardLift: number;
  keyboardHeight: number;
  insetTop: number;
  insetBottom: number;
  platform: 'ios' | 'android' | 'web';
  /** Font row alone by default; font + colour rows when the colour panel is open. */
  rowsHeight?: number;
}): TextEditorLayout {
  const { screenHeight, keyboardLift, keyboardHeight, insetTop, insetBottom, platform } = input;
  const rowsHeight = input.rowsHeight && input.rowsHeight > 0 ? input.rowsHeight : TEXT_EDITOR_ROWS_HEIGHT;
  const top = insetTop + TEXT_EDITOR_TOOLBAR_HEIGHT;
  const bottomInset = keyboardHeight > 0 ? (platform === 'ios' ? insetBottom : 0) : insetBottom;
  const bottom = bottomInset + rowsHeight;
  const visibleHeight = Math.max(0, screenHeight - keyboardLift);
  const stageHeight = Math.max(0, visibleHeight - top - bottom);
  return { visibleHeight, top, bottomInset, bottom, stageHeight };
}

/** Fit the whole picture or video inside the stage without cropping it. */
export function fitMediaFrame(input: {
  containerWidth: number;
  containerHeight: number;
  ratio: number;
}): { width: number; height: number } {
  const containerWidth = Math.max(1, input.containerWidth);
  const containerHeight = Math.max(1, input.containerHeight);
  const ratio = input.ratio > 0 ? input.ratio : 1;
  const width = Math.min(containerWidth, containerHeight * ratio);
  return { width: Math.max(1, width), height: Math.max(1, width / ratio) };
}

/** Place the fitted frame inside the stage, in root coordinates. */
export function placeMediaFrame(input: {
  screenWidth: number;
  stageTop: number;
  stageHeight: number;
  width: number;
  height: number;
}): { x: number; y: number; width: number; height: number } {
  const { screenWidth, stageTop, stageHeight, width, height } = input;
  return {
    x: Math.max(0, (screenWidth - width) / 2),
    y: stageTop + Math.max(0, (stageHeight - height) / 2),
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}


/** Intersect the fixed media frame with the space above the style pills. */
export function textSliderLayout(frameTop: number, frameHeight: number, toolbarBottom: number, pillsTop: number) {
  const visibleTop = Math.max(frameTop, toolbarBottom);
  const visibleBottom = Math.min(frameTop + frameHeight, pillsTop);
  const available = Math.max(0, visibleBottom - visibleTop);
  const usable = Math.max(0, Math.min(visibleBottom, pillsTop - 24) - visibleTop - 28);
  const height = Math.min(usable, 240, Math.max(150, available * 0.58));
  return { top: visibleTop - frameTop + 28 + (usable - height) / 2, height };
}
