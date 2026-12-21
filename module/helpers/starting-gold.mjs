/**
 * Pure 3.5e SRD / PHB Starting Gold helpers.
 * Zero Foundry globals so all helpers can be unit-tested directly with Node.
 */

import { wealthByLevel } from "./phb-rest.mjs";
import { resolveClassVariant } from "./srd-variant-classes.mjs";

/**
 * Standard 3.5e random starting gold at 1st level (PHB Table 7-1 / XPH / DMG).
 * Format: `{ dice, sides, multiplier }` representing `(dice)d(sides) * multiplier` gp.
 */
export const CLASS_STARTING_GOLD = Object.freeze({
  barbarian:        { dice: 4, sides: 4, multiplier: 10 },
  bard:             { dice: 4, sides: 4, multiplier: 10 },
  cleric:           { dice: 5, sides: 4, multiplier: 10 },
  druid:            { dice: 2, sides: 4, multiplier: 10 },
  fighter:          { dice: 6, sides: 4, multiplier: 10 },
  monk:             { dice: 5, sides: 4, multiplier: 1 },
  paladin:          { dice: 6, sides: 4, multiplier: 10 },
  ranger:           { dice: 6, sides: 4, multiplier: 10 },
  rogue:            { dice: 5, sides: 4, multiplier: 10 },
  sorcerer:         { dice: 3, sides: 4, multiplier: 10 },
  wizard:           { dice: 3, sides: 4, multiplier: 10 },
  // Psionic base classes (XPH / SRD)
  psion:            { dice: 3, sides: 4, multiplier: 10 },
  "psychic warrior":{ dice: 5, sides: 4, multiplier: 10 },
  soulknife:        { dice: 5, sides: 4, multiplier: 10 },
  wilder:           { dice: 4, sides: 4, multiplier: 10 },
  // NPC base classes (DMG / SRD)
  adept:            { dice: 3, sides: 4, multiplier: 10 },
  aristocrat:       { dice: 6, sides: 8, multiplier: 10 },
  commoner:         { dice: 5, sides: 4, multiplier: 1 },
  expert:           { dice: 3, sides: 4, multiplier: 10 },
  warrior:          { dice: 4, sides: 4, multiplier: 10 },
  // Variant class overrides
  "cloistered cleric": { dice: 4, sides: 4, multiplier: 10 },
  // Popular supplement base classes (for Hero Lab compatibility)
  artificer:        { dice: 5, sides: 4, multiplier: 10 },
  beguiler:         { dice: 6, sides: 4, multiplier: 10 },
  crusader:         { dice: 6, sides: 4, multiplier: 10 },
  "dread necromancer": { dice: 4, sides: 4, multiplier: 10 },
  "duskblade":      { dice: 6, sides: 4, multiplier: 10 },
  factotum:         { dice: 6, sides: 4, multiplier: 10 },
  "favored soul":   { dice: 5, sides: 4, multiplier: 10 },
  hexblade:         { dice: 6, sides: 4, multiplier: 10 },
  knight:           { dice: 6, sides: 4, multiplier: 10 },
  marshal:          { dice: 6, sides: 4, multiplier: 10 },
  ninja:            { dice: 4, sides: 4, multiplier: 10 },
  samurai:          { dice: 6, sides: 4, multiplier: 10 },
  scout:            { dice: 5, sides: 4, multiplier: 10 },
  shugenja:         { dice: 3, sides: 4, multiplier: 10 },
  "spellthief":     { dice: 4, sides: 4, multiplier: 10 },
  "spirit shaman":  { dice: 2, sides: 4, multiplier: 10 },
  swashbuckler:     { dice: 6, sides: 4, multiplier: 10 },
  swordsage:        { dice: 5, sides: 4, multiplier: 10 },
  truenamer:        { dice: 3, sides: 4, multiplier: 10 },
  warblade:         { dice: 6, sides: 4, multiplier: 10 },
  warlock:          { dice: 4, sides: 4, multiplier: 10 },
  warmage:          { dice: 3, sides: 4, multiplier: 10 },
  "wu jen":         { dice: 3, sides: 4, multiplier: 10 },
  archivist:        { dice: 4, sides: 4, multiplier: 10 },
  binder:           { dice: 4, sides: 4, multiplier: 10 },
  "dragon shaman":  { dice: 5, sides: 4, multiplier: 10 },
  "dragonfire adept": { dice: 4, sides: 4, multiplier: 10 },
  healer:           { dice: 4, sides: 4, multiplier: 10 },
  incarnate:        { dice: 5, sides: 4, multiplier: 10 },
  soulborn:         { dice: 6, sides: 4, multiplier: 10 },
  totemist:         { dice: 2, sides: 4, multiplier: 10 },
  shadowcaster:     { dice: 3, sides: 4, multiplier: 10 },
  "lurk":           { dice: 4, sides: 4, multiplier: 10 },
  "ardent":         { dice: 5, sides: 4, multiplier: 10 },
  "divine mind":    { dice: 5, sides: 4, multiplier: 10 },
  erudite:          { dice: 3, sides: 4, multiplier: 10 },
});

const DEFAULT_STARTING_GOLD = Object.freeze({ dice: 4, sides: 4, multiplier: 10 });

/**
 * Parse a dice formula like `"5d4*10"`, `"5d4 × 10"`, `"5d4"`, or `"150"` into spec.
 * @param {string|number} raw
 * @returns {{ dice: number, sides: number, multiplier: number, formula: string, label: string, average: number, max: number } | null}
 */
export function parseStartingGoldFormula(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const val = Math.max(0, raw);
    return {
      dice: 0,
      sides: 0,
      multiplier: 1,
      formula: String(val),
      label: `${val} gp`,
      average: val,
      max: val,
    };
  }
  const s = String(raw).trim().toLowerCase().replace(/gp/g, "").replace(/[×x]/g, "*").replace(/\s+/g, "");
  const m = s.match(/^(\d+)d(\d+)(?:\*(\d+))?$/);
  if (m) {
    const dice = Math.max(1, parseInt(m[1], 10));
    const sides = Math.max(2, parseInt(m[2], 10));
    const multiplier = m[3] ? Math.max(1, parseInt(m[3], 10)) : 1;
    const formula = multiplier > 1 ? `${dice}d${sides}*${multiplier}` : `${dice}d${sides}`;
    const label = multiplier > 1 ? `${dice}d${sides} × ${multiplier} gp` : `${dice}d${sides} gp`;
    const average = Math.round(((dice * (sides + 1)) / 2) * multiplier * 100) / 100;
    const max = dice * sides * multiplier;
    return { dice, sides, multiplier, formula, label, average, max };
  }
  const flat = Number(s);
  if (Number.isFinite(flat) && flat >= 0) {
    return {
      dice: 0,
      sides: 0,
      multiplier: 1,
      formula: String(flat),
      label: `${flat} gp`,
      average: flat,
      max: flat,
    };
  }
  return null;
}

function buildSpec({ dice, sides, multiplier }) {
  const formula = multiplier > 1 ? `${dice}d${sides}*${multiplier}` : `${dice}d${sides}`;
  const label = multiplier > 1 ? `${dice}d${sides} × ${multiplier} gp` : `${dice}d${sides} gp`;
  const average = Math.round(((dice * (sides + 1)) / 2) * multiplier * 100) / 100;
  const max = dice * sides * multiplier;
  return { dice, sides, multiplier, formula, label, average, max };
}

/**
 * Resolve the 1st-level starting gold formula for a class document, class choice, or class name.
 * Checks explicit `startingGold`, exact class name, `variantOf` base class, and falls back to `4d4*10`.
 * @param {object|string} classDocOrName
 * @returns {{ dice: number, sides: number, multiplier: number, formula: string, label: string, average: number, max: number, isDefault: boolean }}
 */
export function getStartingGoldSpec(classDocOrName) {
  if (!classDocOrName) return { ...buildSpec(DEFAULT_STARTING_GOLD), isDefault: true };

  if (typeof classDocOrName === "object") {
    const explicit = classDocOrName.system?.startingGold ?? classDocOrName.startingGold;
    const parsed = parseStartingGoldFormula(explicit);
    if (parsed) return { ...parsed, isDefault: false };
  }

  const name = String(
    typeof classDocOrName === "string" ? classDocOrName : classDocOrName.name || ""
  )
    .trim()
    .toLowerCase();
  if (name && CLASS_STARTING_GOLD[name]) {
    return { ...buildSpec(CLASS_STARTING_GOLD[name]), isDefault: false };
  }

  if (typeof classDocOrName === "object") {
    const variantOf = String(
      classDocOrName.system?.variantOf ?? classDocOrName.variantOf ?? ""
    )
      .trim()
      .toLowerCase()
      || String(resolveClassVariant(classDocOrName).variantOf || "").trim().toLowerCase();
    if (variantOf && CLASS_STARTING_GOLD[variantOf]) {
      return { ...buildSpec(CLASS_STARTING_GOLD[variantOf]), isDefault: false };
    }
  }

  return { ...buildSpec(DEFAULT_STARTING_GOLD), isDefault: true };
}

/**
 * Return the starting gold spec for a set of chosen classes (gestalt uses the richer class).
 * @param {Array<object|string>} classes
 * @param {{ isLevel0?: boolean }} [options]
 */
export function resolveStartingGoldSpecForClasses(classes = [], { isLevel0 = false } = {}) {
  if (isLevel0) return getStartingGoldSpec("Commoner");
  const list = Array.isArray(classes) ? classes.filter(Boolean) : [];
  if (!list.length) return getStartingGoldSpec(null);
  let best = getStartingGoldSpec(list[0]);
  for (let i = 1; i < list.length; i++) {
    const cand = getStartingGoldSpec(list[i]);
    if (cand.average > best.average) best = cand;
  }
  return best;
}

/**
 * Compute starting gold (in gp, may include .5 for 5 sp) for character creation.
 * @param {{
 *   mode?: "average"|"roll"|"max"|"wbl"|"custom"|"none",
 *   classes?: Array<object|string>,
 *   totalLevel?: number,
 *   rolledGp?: number|null,
 *   customGp?: number|null,
 *   isLevel0?: boolean,
 * }} [options]
 * @returns {{ gp: number, label: string, spec: object, wblGp: number }}
 */
export function computeStartingGold({
  mode = "average",
  classes = [],
  totalLevel = 1,
  rolledGp = null,
  customGp = null,
  isLevel0 = false,
} = {}) {
  const lvl = isLevel0 ? 0 : Math.max(1, Math.floor(Number(totalLevel) || 1));
  const spec = resolveStartingGoldSpecForClasses(classes, { isLevel0 });
  const wblGp = lvl >= 2 ? wealthByLevel(lvl) : 0;

  let gp = 0;
  let label = "0 gp";

  switch (mode) {
    case "none":
      gp = 0;
      label = "None (0 gp)";
      break;
    case "roll":
      gp = Number.isFinite(Number(rolledGp)) && rolledGp !== null && rolledGp !== ""
        ? Math.max(0, Number(rolledGp))
        : 0;
      label = rolledGp !== null && rolledGp !== "" ? `${formatGp(gp)} gp (rolled ${spec.label})` : `Not rolled yet (${spec.label})`;
      break;
    case "max":
      gp = spec.max;
      label = `${formatGp(gp)} gp (max ${spec.label})`;
      break;
    case "wbl":
      gp = wblGp > 0 ? wblGp : spec.average;
      label = wblGp > 0 ? `${formatGp(gp)} gp (Level ${lvl} WBL)` : `${formatGp(gp)} gp (avg ${spec.label})`;
      break;
    case "custom":
      gp = Math.max(0, Number(customGp) || 0);
      label = `${formatGp(gp)} gp (custom)`;
      break;
    case "average":
    default:
      gp = spec.average;
      label = `${formatGp(gp)} gp (avg ${spec.label})`;
      break;
  }

  return { gp, label, spec, wblGp };
}

/**
 * Format a gp amount cleanly (e.g. `125`, `12.5`, `9,000`).
 * @param {number} gp
 * @returns {string}
 */
export function formatGp(gp) {
  const n = Math.max(0, Number(gp) || 0);
  if (Number.isInteger(n)) return n.toLocaleString("en-US");
  return n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

/**
 * Convert a gp amount (possibly fractional like 12.5) into `{ cp, sp, gp, pp }` without converting gp into pp.
 * Keeps `150 gp` as `150 gp` (not `15 pp`), and `12.5 gp` as `12 gp, 5 sp`.
 * @param {number} gpAmount
 * @returns {{ cp: number, sp: number, gp: number, pp: number }}
 */
export function startingGoldToCurrency(gpAmount) {
  const totalCp = Math.max(0, Math.round((Number(gpAmount) || 0) * 100));
  const gp = Math.floor(totalCp / 100);
  const rem = totalCp - gp * 100;
  const sp = Math.floor(rem / 10);
  const cp = rem - sp * 10;
  return { cp, sp, gp, pp: 0 };
}
