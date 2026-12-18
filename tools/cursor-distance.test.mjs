import test from "node:test";
import assert from "node:assert/strict";

import {
  computeCursorDistance,
  formatCursorDistance,
} from "../module/hooks/token-cursor-distance.mjs";

const mediumToken = { x: 200, y: 200, document: { width: 1, height: 1 } };
const largeToken = { x: 200, y: 200, document: { width: 2, height: 2 } };

test("computeCursorDistance returns 0 inside the selected token's square(s)", () => {
  assert.equal(computeCursorDistance(mediumToken, { x: 250, y: 250 }), 0);
  assert.equal(computeCursorDistance(mediumToken, { x: 200, y: 200 }), 0);
  assert.equal(computeCursorDistance(mediumToken, { x: 299, y: 299 }), 0);

  // Large 2x2 spans (200..400, 200..400)
  assert.equal(computeCursorDistance(largeToken, { x: 210, y: 210 }), 0);
  assert.equal(computeCursorDistance(largeToken, { x: 350, y: 350 }), 0);
});

test("computeCursorDistance measures cardinal and 3.5e SRD 5-10-5 diagonals", () => {
  // Cardinal
  assert.equal(computeCursorDistance(mediumToken, { x: 350, y: 250 }), 5);
  assert.equal(computeCursorDistance(mediumToken, { x: 150, y: 250 }), 5);
  assert.equal(computeCursorDistance(mediumToken, { x: 250, y: 550 }), 15);
  assert.equal(computeCursorDistance(mediumToken, { x: 50, y: 250 }), 10);

  // Diagonals: 1st = 5, 2nd = 15, 3rd = 20, 4th = 30
  assert.equal(computeCursorDistance(mediumToken, { x: 350, y: 350 }), 5);
  assert.equal(computeCursorDistance(mediumToken, { x: 450, y: 450 }), 15);
  assert.equal(computeCursorDistance(mediumToken, { x: 550, y: 550 }), 20);
  assert.equal(computeCursorDistance(mediumToken, { x: 650, y: 650 }), 30);

  // Mixed: 3 east, 2 south -> 2 diagonals (15) + 1 straight (5) = 20
  assert.equal(computeCursorDistance(mediumToken, { x: 550, y: 450 }), 20);
});

test("computeCursorDistance measures edge-to-edge for multi-square tokens", () => {
  // Adjacent to east, south, and southeast edges of 2x2 at (2,2)-(3,3)
  assert.equal(computeCursorDistance(largeToken, { x: 450, y: 250 }), 5);
  assert.equal(computeCursorDistance(largeToken, { x: 450, y: 350 }), 5);
  assert.equal(computeCursorDistance(largeToken, { x: 450, y: 450 }), 5);
  // 2 squares diagonally away from SE corner -> 15 ft
  assert.equal(computeCursorDistance(largeToken, { x: 550, y: 550 }), 15);
  // Adjacent to west edge
  assert.equal(computeCursorDistance(largeToken, { x: 150, y: 350 }), 5);
});

test("computeCursorDistance supports Chebyshev diagonals when fiveTenFive is false", () => {
  assert.equal(
    computeCursorDistance(mediumToken, { x: 450, y: 450 }, { fiveTenFive: false }),
    10,
  );
  assert.equal(
    computeCursorDistance(mediumToken, { x: 650, y: 650 }, { fiveTenFive: false }),
    20,
  );
});

test("computeCursorDistance supports custom grid size and distance", () => {
  const tok = { x: 0, y: 0, document: { width: 1, height: 1 } };
  assert.equal(
    computeCursorDistance(tok, { x: 140, y: 10 }, { gridSize: 70, gridDistance: 10 }),
    20,
  );
});

test("computeCursorDistance supports gridless scenes (gridType 0)", () => {
  // Inside token
  assert.equal(computeCursorDistance(mediumToken, { x: 250, y: 250 }, { gridType: 0 }), 0);
  // 100 px east of east edge (x=300) = 5 ft
  assert.equal(computeCursorDistance(mediumToken, { x: 400, y: 250 }, { gridType: 0 }), 5);
  // 3-4-5 triangle: 300 px east, 400 px south from SE corner (300,300) -> 500 px = 25 ft
  assert.equal(computeCursorDistance(mediumToken, { x: 600, y: 700 }, { gridType: 0 }), 25);
});

test("computeCursorDistance returns null for invalid inputs", () => {
  assert.equal(computeCursorDistance(null, { x: 100, y: 100 }), null);
  assert.equal(computeCursorDistance(mediumToken, null), null);
  assert.equal(computeCursorDistance(mediumToken, { x: NaN, y: 100 }), null);
  assert.equal(computeCursorDistance(mediumToken, { x: 100, y: 100 }, { gridSize: 0 }), null);
});

test("formatCursorDistance formats numbers and units cleanly", () => {
  assert.equal(formatCursorDistance(15, "ft"), "15 ft");
  assert.equal(formatCursorDistance(7.5, "m"), "7.5 m");
  assert.equal(formatCursorDistance(30), "30 ft");
  assert.equal(formatCursorDistance(10, ""), "10 ft");
  assert.equal(formatCursorDistance(null), "");
});
