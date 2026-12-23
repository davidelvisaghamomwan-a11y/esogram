/**
 * Filter rail category auto-follow tests.
 * Builds the real editor row layout from FILTER_SECTIONS and walks the scroll
 * offset in 1 px steps forward and back, checking the active tab switches once
 * at each category boundary.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => fs.readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function loadTs(path, extra = {}) {
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', transpile(read(path)))(
    mod, mod.exports, (name) => {
      if (name in extra) return extra[name];
      throw new Error('unexpected import ' + name);
    }
  );
  return mod.exports;
}

const presets = loadTs('src/data/editorPresets.ts');
const rail = loadTs('lib/filterRail.ts');
const { FILTER_SECTIONS } = presets;
const { filterTabAtOffset, filterTabScrollTarget, centeredTabScrollX } = rail;

// Same measurements as the editor styles.
const CELL = 64, GAP = 8, PAD = 12, DIVIDER = 5, VIEWPORT = 390;
function layout() {
  let x = PAD;
  const none = { start: x, end: x + CELL };
  x += CELL + GAP;
  const divider = { start: x, end: x + DIVIDER };
  const anchor = x + DIVIDER;
  x += DIVIDER + GAP;
  const sections = [];
  FILTER_SECTIONS.forEach((section, index) => {
    const start = x;
    x += section.names.length * CELL + (section.names.length - 1) * GAP;
    if (index < FILTER_SECTIONS.length - 1) x += GAP + DIVIDER;
    sections.push({ tab: section.tab, start, end: x });
    x += GAP;
  });
  return { anchor, sections, contentWidth: x - GAP + PAD };
}

const { anchor, sections, contentWidth } = layout();
const maxOffset = contentWidth - VIEWPORT;

function walk(from, to, step) {
  const changes = [];
  let current = step > 0 ? sections[0].tab : sections.at(-1).tab;
  const start = step > 0 ? from : from;
  for (let offset = start; step > 0 ? offset <= to : offset >= to; offset += step) {
    const next = filterTabAtOffset(offset, anchor, sections, current, undefined, maxOffset);
    if (next !== current) {
      changes.push({ from: current, to: next, offset });
      current = next;
    }
  }
  return { changes, current };
}

test('scroll forward: every boundary switches once in order', () => {
  const { changes, current } = walk(0, maxOffset, 1);
  assert.equal(current, 'B&W');
  assert.deepEqual(changes.map((c) => c.to), ['Portrait', 'Landscape', 'Food', 'Life', 'Retro', 'Limit', 'B&W']);
  // The switch happens when the first filter of the next category crosses the divider line.
  for (const change of changes) {
    if (change.to === 'B&W') {
      assert.ok(change.offset >= maxOffset - 1, 'B&W switches at the end of the rail');
      continue;
    }
    const target = sections.find((s) => s.tab === change.to);
    const line = change.offset + anchor;
    assert.ok(line >= target.start && line <= target.start + 3, `${change.to} switches at its start`);
  }
});

test('scroll back: every boundary switches once in reverse order', () => {
  const { changes, current } = walk(maxOffset, 0, -1);
  assert.equal(current, 'Trending');
  assert.deepEqual(changes.map((c) => c.to), ['Limit', 'Retro', 'Life', 'Food', 'Landscape', 'Portrait', 'Trending']);
});

test('no flicker at a boundary: small jitter keeps the same tab', () => {
  const portrait = sections.find((s) => s.tab === 'Portrait');
  const boundaryOffset = portrait.start - anchor + 3;
  assert.equal(filterTabAtOffset(boundaryOffset, anchor, sections, 'Trending', undefined, maxOffset), 'Portrait');
  assert.equal(filterTabAtOffset(boundaryOffset - 1, anchor, sections, 'Portrait', undefined, maxOffset), 'Portrait');
  assert.equal(filterTabAtOffset(boundaryOffset - 5, anchor, sections, 'Portrait', undefined, maxOffset), 'Portrait');
  assert.equal(filterTabAtOffset(boundaryOffset - 6, anchor, sections, 'Portrait', undefined, maxOffset), 'Trending');
  assert.equal(filterTabAtOffset(boundaryOffset - 5, anchor, sections, 'Trending', undefined, maxOffset), 'Trending');
  // Oscillating inside the dead band never flips.
  let tab = 'Portrait';
  for (let i = 0; i < 10; i += 1) {
    tab = filterTabAtOffset(boundaryOffset - (i % 2 ? 1 : 2), anchor, sections, tab, undefined, maxOffset);
    assert.equal(tab, 'Portrait');
  }
});

test('tap tab targets: Trending is home, B&W reaches its first filter', () => {
  assert.equal(filterTabScrollTarget('Trending', anchor, sections), 0);
  for (const tab of ['Portrait', 'Landscape', 'Food', 'Life', 'Retro', 'Limit', 'B&W']) {
    const target = Math.min(maxOffset, filterTabScrollTarget(tab, anchor, sections));
    const section = sections.find((s) => s.tab === tab);
    if (tab !== 'B&W') assert.ok(Math.abs(target - (section.start - anchor)) < 0.001);
    assert.ok(target <= maxOffset, `${tab} target is reachable`);
    const probe = tab === 'B&W' ? maxOffset : target + 2;
    assert.equal(filterTabAtOffset(probe, anchor, sections, 'Trending', undefined, maxOffset), tab);
  }
});

test('tap B&W, then scroll back to Limit: underline jumps to Limit', () => {
  // Tap B&W -> scroll to its target; active tab is B&W.
  let tab = 'B&W';
  assert.equal(filterTabAtOffset(maxOffset, anchor, sections, tab, undefined, maxOffset), 'B&W');
  const limitTarget = filterTabScrollTarget('Limit', anchor, sections);
  // Leaving the end of the rail: the first tick before max shows Limit.
  tab = filterTabAtOffset(maxOffset - 4, anchor, sections, tab, undefined, maxOffset);
  assert.equal(tab, 'Limit');
  // Continue back to the Limit start: it stays Limit (no flicker).
  tab = filterTabAtOffset(limitTarget, anchor, sections, tab, undefined, maxOffset);
  assert.equal(tab, 'Limit');
});

test('tab row scroll: active tab stays visible and centred, never hidden', () => {
  // Eight tabs, ~90 px each, viewport 390 px.
  const boxes = {};
  let x = 16;
  for (const tab of ['Trending', 'Portrait', 'Landscape', 'Food', 'Life', 'Retro', 'Limit', 'B&W']) {
    const width = tab.length * 9 + 4;
    boxes[tab] = { x, width };
    x += width + 24;
  }
  const contentWidthTabs = x - 24 + 16;
  for (const tab of Object.keys(boxes)) {
    const box = boxes[tab];
    const scrollX = centeredTabScrollX(box, VIEWPORT, contentWidthTabs);
    const visibleLeft = box.x - scrollX;
    const visibleRight = box.x + box.width - scrollX;
    assert.ok(visibleLeft >= 0, `${tab} left visible`);
    assert.ok(visibleRight <= VIEWPORT, `${tab} right visible`);
  }
  const landscape = boxes.Landscape;
  const scroll = centeredTabScrollX(landscape, VIEWPORT, contentWidthTabs);
  assert.ok(scroll > 0, 'Landscape shifts the tab row sideways');
  assert.ok(Math.abs((landscape.x + landscape.width / 2 - scroll) - VIEWPORT / 2) < 1, 'Landscape is centred');
});

test('editor wiring: scroll listener drives tab + tab row + underline, selected cell stays', () => {
  const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
  assert.match(editor, /filterTabAtOffset\(offsetX, filterAnchor\.current/);
  assert.match(editor, /centeredTabScrollX\(box, filterTabViewport\.current/);
  assert.match(editor, /filterTabRowRef\.current\?\.scrollTo\(\{ x, animated: true \}\)/);
  assert.match(editor, /Animated\.timing\(filterUnderlineX/);
  assert.match(editor, /onScroll=\{onFilterRowScroll\}/);
  assert.match(editor, /onMomentumScrollEnd=\{releaseFilterTabLock\}/);
  assert.match(editor, /filterSections\.current\[section\.tab\] = \{ tab: section\.tab, start: x, end: x \+ width \}/);
  assert.match(editor, /filterAnchor\.current = x \+ width/);
  assert.match(editor, /const selected = filter === name && \(!filterCell \|\| filterCell === cellKey\);/);
  assert.ok(!editor.includes('onLayout={(event) => {\n                  filterSectionX.current'), 'old hard-coded section x storage removed');
});


test('picker fits safe areas and preserves its preview space across screen sizes', () => {
  const { filterPickerLayout } = loadTs('lib/filterPickerLayout.ts');
  for (const [width, height, top, bottom] of [[360, 640, 24, 24], [390, 844, 47, 34], [412, 915, 24, 0], [768, 1024, 24, 24], [844, 390, 0, 20]]) {
    const layout = filterPickerLayout(width, height, top, bottom);
    assert.ok(layout.cardWidth >= 64 && layout.cardWidth <= 84);
    assert.equal(layout.bottomPadding, Math.max(bottom, 12) + 12);
    assert.ok(layout.stageHeight <= height * 0.58);
    assert.ok(56 + top + layout.stageHeight + layout.dockHeight <= height);
    if (height >= 640) assert.ok(layout.stageHeight >= 240);
  }
});
