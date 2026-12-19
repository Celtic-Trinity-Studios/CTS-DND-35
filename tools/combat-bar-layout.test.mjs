import test from "node:test";
import assert from "node:assert/strict";

import {
  COMBAT_BAR_LAYOUT_STORAGE_KEY,
  COMBAT_BAR_MIN_HEIGHT,
  COMBAT_BAR_MIN_WIDTH,
  clampCombatBarBox,
  clampCombatBarLayout,
  defaultCombatBarLayout,
  exceededCombatBarDragThreshold,
  isCombatBarFloating,
  isCombatBarSized,
  moveCombatBarBox,
  normalizeCombatBarLayout,
  readCombatBarLayout,
  resizeCombatBarBox,
  writeCombatBarLayout,
} from "../module/helpers/combat-bar-layout.mjs";

const viewport = { width: 1280, height: 720 };

test("normalizeCombatBarLayout fills defaults and drops invalid numbers", () => {
  assert.deepEqual(normalizeCombatBarLayout(null), defaultCombatBarLayout());
  assert.deepEqual(
    normalizeCombatBarLayout({ locked: 1, left: "40", top: "nope", width: 300, height: undefined }),
    { locked: true, left: 40, top: null, width: 300, height: null },
  );
});

test("clampCombatBarBox keeps the bar on screen and above the minimum size", () => {
  const clamped = clampCombatBarBox(
    { left: -40, top: 900, width: 80, height: 10 },
    viewport,
  );
  assert.equal(clamped.width, COMBAT_BAR_MIN_WIDTH);
  assert.equal(clamped.height, COMBAT_BAR_MIN_HEIGHT);
  assert.equal(clamped.left, 8);
  assert.equal(clamped.top, viewport.height - COMBAT_BAR_MIN_HEIGHT - 8);
});

test("clampCombatBarLayout leaves a docked content-sized bar undocked fields empty", () => {
  const layout = clampCombatBarLayout(defaultCombatBarLayout(), viewport, {
    measuredWidth: 640,
    measuredHeight: 48,
  });
  assert.equal(layout.left, null);
  assert.equal(layout.top, null);
  assert.equal(layout.width, null);
  assert.equal(layout.height, null);
  assert.equal(isCombatBarFloating(layout), false);
  assert.equal(isCombatBarSized(layout), false);
});

test("clampCombatBarLayout pulls a floating bar back into a smaller viewport", () => {
  const layout = clampCombatBarLayout(
    { locked: true, left: 1200, top: 680, width: 400, height: 60 },
    { width: 800, height: 500 },
  );
  assert.equal(layout.locked, true);
  assert.equal(layout.width, 400);
  assert.equal(layout.left, 800 - 400 - 8);
  assert.equal(layout.top, 500 - 60 - 8);
});

test("moveCombatBarBox applies the pointer delta and clamps to the viewport", () => {
  const moved = moveCombatBarBox(
    { left: 100, top: 80, width: 320, height: 50 },
    40,
    -30,
    viewport,
  );
  assert.deepEqual(moved, { left: 140, top: 50, width: 320, height: 50 });

  const pinned = moveCombatBarBox(
    { left: 100, top: 80, width: 320, height: 50 },
    5000,
    5000,
    viewport,
  );
  assert.equal(pinned.left, viewport.width - 320 - 8);
  assert.equal(pinned.top, viewport.height - 50 - 8);
});

test("resizeCombatBarBox keeps the opposite edge fixed when shrinking from the west or north", () => {
  const start = { left: 200, top: 150, width: 400, height: 80 };

  const west = resizeCombatBarBox(start, "w", 50, 0, viewport);
  assert.equal(west.left, 250);
  assert.equal(west.width, 350);
  assert.equal(west.top, 150);
  assert.equal(west.height, 80);

  const north = resizeCombatBarBox(start, "n", 0, 20, viewport);
  assert.equal(north.top, 170);
  assert.equal(north.height, 60);
  assert.equal(north.left, 200);

  const minWest = resizeCombatBarBox(start, "w", 390, 0, viewport);
  assert.equal(minWest.width, COMBAT_BAR_MIN_WIDTH);
  assert.equal(minWest.left, start.left + start.width - COMBAT_BAR_MIN_WIDTH);
});

test("resizeCombatBarBox grows from the south-east corner", () => {
  const next = resizeCombatBarBox(
    { left: 40, top: 40, width: 300, height: 50 },
    "se",
    80,
    30,
    viewport,
  );
  assert.deepEqual(next, { left: 40, top: 40, width: 380, height: 80 });
});

test("exceededCombatBarDragThreshold ignores tiny pointer jitter", () => {
  assert.equal(exceededCombatBarDragThreshold({ x: 10, y: 10 }, { x: 12, y: 11 }), false);
  assert.equal(exceededCombatBarDragThreshold({ x: 10, y: 10 }, { x: 16, y: 10 }), true);
});

test("read/writeCombatBarLayout round-trips through storage", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };

  assert.deepEqual(readCombatBarLayout(storage), defaultCombatBarLayout());
  writeCombatBarLayout(storage, { locked: true, left: 24, top: 36, width: 420, height: 70 });
  assert.equal(store.has(COMBAT_BAR_LAYOUT_STORAGE_KEY), true);
  assert.deepEqual(readCombatBarLayout(storage), {
    locked: true,
    left: 24,
    top: 36,
    width: 420,
    height: 70,
  });
});
