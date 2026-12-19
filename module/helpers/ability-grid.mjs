/**
 * Pure 3.5e SRD 6x6 ability-grid generation helpers.
 * Rule: roll 4d6 and reroll every 1 or 2 until the die shows 3–6.
 * Then drop the lowest die, EXCEPT if at least three of the kept dice are 6s,
 * keep all four dice (totals 19–24).
 * Fill a 6x6 grid (36 cells) in row-major order, then pick any of the 14
 * straight lines (6 rows, 6 columns, 2 main diagonals) and assign to abilities.
 */

export const GRID_SIZE = 6;
export const GRID_CELL_COUNT = GRID_SIZE * GRID_SIZE;

/** Foundry formula: 4d6, recursively reroll results below 3 (1s and 2s). */
export const GRID_ROLL_FORMULA = "4d6rr<3";

/**
 * True when a d6 face must be rerolled for grid ability generation.
 * @param {number} face
 */
export function dieNeedsAbilityReroll(face) {
  const n = Math.floor(Number(face) || 0);
  return n <= 2;
}

/**
 * Keep the active faces from a Foundry DiceTerm result list.
 * Rerolled dice are inactive and must not be scored.
 * @param {Array<{ result?: number, active?: boolean, rerolled?: boolean }>} results
 * @returns {number[]}
 */
export function activeGridDice(results) {
  return Array.from(results ?? [])
    .filter((r) => r && r.active !== false && !r.rerolled)
    .map((r) => Math.max(1, Math.min(6, Math.floor(Number(r.result) || 1))));
}

/**
 * Roll four d6 faces, rerolling each 1 or 2 until it shows 3–6.
 * @param {() => (number|Promise<number>)} rollFace
 * @returns {Promise<number[]>}
 */
export async function rollGridCellDice(rollFace) {
  const dice = [];
  for (let i = 0; i < 4; i++) {
    let face = Math.floor(Number(await rollFace()) || 1);
    let guard = 0;
    while (dieNeedsAbilityReroll(face) && guard < 64) {
      face = Math.floor(Number(await rollFace()) || 1);
      guard++;
    }
    if (dieNeedsAbilityReroll(face)) face = 3;
    dice.push(Math.max(1, Math.min(6, face)));
  }
  return dice;
}

/**
 * True when a saved grid still contains a 1 or 2 that the current rule would reroll.
 * @param {Array<object|null>|null|undefined} cells
 */
export function gridHasUnrerolledLowFaces(cells) {
  if (!Array.isArray(cells)) return false;
  return cells.some((cell) => Array.isArray(cell?.dice) && cell.dice.some((d) => dieNeedsAbilityReroll(d)));
}

/**
 * Score a single 4d6 roll after 1s and 2s have been rerolled.
 * @param {number[]} dice
 * @returns {{ dice: number[], total: number, droppedIndex: number, keptAll: boolean }}
 */
export function scoreGridRoll(dice) {
  const clean = Array.from(dice ?? [], (d) => Math.max(1, Math.min(6, Math.floor(Number(d) || 1))));
  if (!clean.length) {
    return { dice: [], total: 0, droppedIndex: -1, keptAll: false };
  }
  const sixCount = clean.filter((d) => d === 6).length;
  if (sixCount >= 3) {
    const total = clean.reduce((sum, d) => sum + d, 0);
    return { dice: clean, total, droppedIndex: -1, keptAll: true };
  }
  let minIdx = 0;
  for (let i = 1; i < clean.length; i++) {
    if (clean[i] < clean[minIdx]) minIdx = i;
  }
  let total = 0;
  for (let i = 0; i < clean.length; i++) {
    if (i !== minIdx) total += clean[i];
  }
  return { dice: clean, total, droppedIndex: minIdx, keptAll: false };
}

/**
 * All 14 selectable 6-cell lines on a 6x6 grid (0-based row-major indices).
 * @type {Array<{ id: string, label: string, shortLabel: string, kind: "row"|"col"|"diag", cells: number[] }>}
 */
export const GRID_LINES = (() => {
  const lines = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const cells = [];
    for (let c = 0; c < GRID_SIZE; c++) cells.push(r * GRID_SIZE + c);
    lines.push({ id: `r${r}`, label: `Row ${r + 1}`, shortLabel: `R${r + 1}`, kind: "row", cells });
  }
  for (let c = 0; c < GRID_SIZE; c++) {
    const cells = [];
    for (let r = 0; r < GRID_SIZE; r++) cells.push(r * GRID_SIZE + c);
    lines.push({ id: `c${c}`, label: `Column ${c + 1}`, shortLabel: `C${c + 1}`, kind: "col", cells });
  }
  const mainDiag = [];
  const antiDiag = [];
  for (let i = 0; i < GRID_SIZE; i++) {
    mainDiag.push(i * GRID_SIZE + i);
    antiDiag.push(i * GRID_SIZE + (GRID_SIZE - 1 - i));
  }
  lines.push({ id: "dMain", label: "Diagonal (↘)", shortLabel: "↘", kind: "diag", cells: mainDiag });
  lines.push({ id: "dAnti", label: "Diagonal (↙)", shortLabel: "↙", kind: "diag", cells: antiDiag });
  return lines;
})();

const LINE_MAP = new Map(GRID_LINES.map((l) => [l.id, l]));

/**
 * Look up a line definition by id.
 * @param {string} lineId
 */
export function getGridLine(lineId) {
  return LINE_MAP.get(lineId) ?? null;
}

/**
 * Return the cell entries for a line, or null if any cell is still unrolled.
 * @param {Array<object|null>} cells
 * @param {string} lineId
 */
export function getLineValues(cells, lineId) {
  const line = getGridLine(lineId);
  if (!line || !Array.isArray(cells)) return null;
  const out = [];
  for (const idx of line.cells) {
    const cell = cells[idx];
    if (!cell || typeof cell.total !== "number") return null;
    out.push(cell);
  }
  return out;
}

/**
 * Sum of totals along a line, or null if incomplete.
 * @param {Array<object|null>} cells
 * @param {string} lineId
 */
export function getLineSum(cells, lineId) {
  const vals = getLineValues(cells, lineId);
  if (!vals) return null;
  return vals.reduce((s, c) => s + c.total, 0);
}

/**
 * Sum of 3.5e SRD ability modifiers (floor((score - 10) / 2)) along a line, or null if incomplete.
 * @param {Array<object|null>} cells
 * @param {string} lineId
 */
export function getLineBonusTotal(cells, lineId) {
  const vals = getLineValues(cells, lineId);
  if (!vals) return null;
  return vals.reduce((s, c) => s + Math.floor((c.total - 10) / 2), 0);
}

/**
 * Create a fresh blank 6x6 grid state object.
 */
export function createEmptyGridState() {
  return {
    cells: Array(GRID_CELL_COUNT).fill(null),
    selectedLineId: null,
    assignments: { str: null, dex: null, con: null, int: null, wis: null, cha: null },
    applied: false,
  };
}
