import test from "node:test";
import assert from "node:assert/strict";

import {
  GRID_CELL_COUNT,
  GRID_LINES,
  GRID_ROLL_FORMULA,
  activeGridDice,
  createEmptyGridState,
  dieNeedsAbilityReroll,
  getGridLine,
  getLineBonusTotal,
  getLineSum,
  getLineValues,
  gridHasUnrerolledLowFaces,
  rollGridCellDice,
  scoreGridRoll,
} from "../module/helpers/ability-grid.mjs";

test("scoreGridRoll drops the single lowest die when fewer than three 6s", () => {
  assert.deepEqual(scoreGridRoll([6, 6, 5, 2]), {
    dice: [6, 6, 5, 2],
    total: 17,
    droppedIndex: 3,
    keptAll: false,
  });
  assert.deepEqual(scoreGridRoll([3, 3, 5, 4]), {
    dice: [3, 3, 5, 4],
    total: 12,
    droppedIndex: 0,
    keptAll: false,
  });
  assert.deepEqual(scoreGridRoll([1, 1, 1, 1]), {
    dice: [1, 1, 1, 1],
    total: 3,
    droppedIndex: 0,
    keptAll: false,
  });
});

test("grid rolls reroll 1s and 2s until every die is 3 or higher", async () => {
  assert.equal(GRID_ROLL_FORMULA, "4d6rr<3");
  assert.equal(dieNeedsAbilityReroll(1), true);
  assert.equal(dieNeedsAbilityReroll(2), true);
  assert.equal(dieNeedsAbilityReroll(3), false);
  assert.equal(dieNeedsAbilityReroll(6), false);

  const sequence = [1, 2, 6, 2, 4, 1, 5, 3, 2, 6];
  let i = 0;
  const dice = await rollGridCellDice(() => sequence[i++]);
  assert.deepEqual(dice, [6, 4, 5, 3]);
  assert.equal(i, 8);

  assert.deepEqual(
    activeGridDice([
      { result: 1, active: false, rerolled: true },
      { result: 2, active: false, rerolled: true },
      { result: 6, active: true },
      { result: 4, active: true },
      { result: 5, active: true },
      { result: 3, active: true },
    ]),
    [6, 4, 5, 3],
  );

  assert.equal(gridHasUnrerolledLowFaces([{ dice: [6, 4, 5, 2] }]), true);
  assert.equal(gridHasUnrerolledLowFaces([{ dice: [6, 4, 5, 3] }]), false);
});

test("scoreGridRoll keeps all four dice when three or more 6s are rolled", () => {
  assert.deepEqual(scoreGridRoll([6, 2, 6, 6]), {
    dice: [6, 2, 6, 6],
    total: 20,
    droppedIndex: -1,
    keptAll: true,
  });
  assert.deepEqual(scoreGridRoll([6, 6, 6, 6]), {
    dice: [6, 6, 6, 6],
    total: 24,
    droppedIndex: -1,
    keptAll: true,
  });
});

test("GRID_LINES defines all 14 unique 6-cell lines (6 rows, 6 cols, 2 diagonals)", () => {
  assert.equal(GRID_LINES.length, 14);
  assert.deepEqual(getGridLine("r0").cells, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(getGridLine("r5").cells, [30, 31, 32, 33, 34, 35]);
  assert.deepEqual(getGridLine("c0").cells, [0, 6, 12, 18, 24, 30]);
  assert.deepEqual(getGridLine("c5").cells, [5, 11, 17, 23, 29, 35]);
  assert.deepEqual(getGridLine("dMain").cells, [0, 7, 14, 21, 28, 35]);
  assert.deepEqual(getGridLine("dAnti").cells, [5, 10, 15, 20, 25, 30]);
});

test("getLineValues and getLineSum handle incomplete and complete grids", () => {
  const empty = createEmptyGridState();
  assert.equal(empty.cells.length, GRID_CELL_COUNT);
  assert.equal(getLineValues(empty.cells, "r0"), null);
  assert.equal(getLineSum(empty.cells, "r0"), null);

  const cells = Array.from({ length: GRID_CELL_COUNT }, (_, i) => ({
    dice: [4, 4, 4, 1],
    total: i + 1,
    droppedIndex: 3,
    keptAll: false,
  }));
  // Row 0: 1+2+3+4+5+6 = 21
  assert.equal(getLineSum(cells, "r0"), 21);
  // Main diagonal: 1+8+15+22+29+36 = 111
  assert.equal(getLineSum(cells, "dMain"), 111);
  // Anti diagonal: 6+11+16+21+26+31 = 111
  assert.equal(getLineSum(cells, "dAnti"), 111);
});

test("getLineBonusTotal sums floor((score - 10) / 2) for each cell in a line", () => {
  const scores = [11, 16, 21, 16, 13, 15]; // mods: 0, +3, +5, +3, +1, +2 => +14
  const cells = Array.from({ length: GRID_CELL_COUNT }, (_, i) => ({
    dice: [4, 4, 4, 1],
    total: i < 6 ? scores[i] : 8, // 8 => -1 mod, row of 8s => -6
    droppedIndex: 3,
    keptAll: false,
  }));
  assert.equal(getLineBonusTotal(cells, "r0"), 14);
  assert.equal(getLineBonusTotal(cells, "r1"), -6);
  assert.equal(getLineBonusTotal(createEmptyGridState().cells, "r0"), null);
});
