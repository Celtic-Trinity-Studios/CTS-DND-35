/**
 * D&D 3.5 / Pathfinder 1e creature & weapon size helpers, including unbounded
 * damage dice progression beyond Colossal (Paizo FAQ, Mar 6, 2015).
 *
 * Pure functions — no Foundry runtime globals required.
 */

/** Canonical 9 core size keys, index 0 (Fine) through 8 (Colossal). */
export const BASE_SIZE_ORDER = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];

const BASE_SIZE_LABELS = {
  fine: "Fine",
  dim: "Diminutive",
  tiny: "Tiny",
  sm: "Small",
  med: "Medium",
  lg: "Large",
  huge: "Huge",
  grg: "Gargantuan",
  col: "Colossal",
};

const BASE_SIZE_MODS = {
  fine: { attack: 8, grapple: -16, hide: 16 },
  dim: { attack: 4, grapple: -12, hide: 12 },
  tiny: { attack: 2, grapple: -8, hide: 8 },
  sm: { attack: 1, grapple: -4, hide: 4 },
  med: { attack: 0, grapple: 0, hide: 0 },
  lg: { attack: -1, grapple: 4, hide: -4 },
  huge: { attack: -2, grapple: 8, hide: -8 },
  grg: { attack: -4, grapple: 12, hide: -12 },
  col: { attack: -8, grapple: 16, hide: -16 },
};

const BASE_SIZE_REACH_FT = {
  fine: 0,
  dim: 0,
  tiny: 0,
  sm: 5,
  med: 5,
  lg: 10,
  huge: 15,
  grg: 20,
  col: 30,
};

const SIZE_ALIASES = {
  f: 0,
  fine: 0,
  d: 1,
  dim: 1,
  diminutive: 1,
  t: 2,
  tiny: 2,
  s: 3,
  sm: 3,
  small: 3,
  m: 4,
  med: 4,
  medium: 4,
  "medium-size": 4,
  l: 5,
  lg: 5,
  large: 5,
  h: 6,
  huge: 6,
  g: 7,
  grg: 7,
  garg: 7,
  gargantuan: 7,
  c: 8,
  col: 8,
  colossal: 8,
  colp: 9,
};

/**
 * Parse a size key, full name, or numeric index into an integer index
 * (0 = Fine, 4 = Medium, 8 = Colossal, 9 = Colossal+, 10 = Colossal+2, ...).
 * Returns -1 if unrecognized.
 * @param {string|number} sizeKey
 * @returns {number}
 */
export function getSizeIndex(sizeKey) {
  if (typeof sizeKey === "number") {
    return Number.isFinite(sizeKey) ? Math.trunc(sizeKey) : -1;
  }
  const raw = String(sizeKey ?? "").trim().toLowerCase();
  if (!raw) return -1;
  if (Object.prototype.hasOwnProperty.call(SIZE_ALIASES, raw)) {
    return SIZE_ALIASES[raw];
  }
  // Beyond Colossal: "col+", "col++", "col+2", "colossal+", "colossal + 3", "colossal++"
  const plusNum = raw.match(/^(?:col|colossal|c)\s*\+\s*(\d+)$/);
  if (plusNum) {
    const extra = parseInt(plusNum[1], 10);
    return Number.isFinite(extra) && extra >= 1 ? 8 + extra : 8;
  }
  const plusRun = raw.match(/^(?:col|colossal|c)\s*(\++)$/);
  if (plusRun) {
    return 8 + plusRun[1].length;
  }
  return -1;
}

/**
 * Convert an integer size index back to a canonical key.
 * Indices below 0 clamp to "fine". Indices above 8 become "col+", "col+2", ...
 * @param {number} index
 * @returns {string}
 */
export function getSizeKey(index) {
  const i = Math.trunc(Number(index));
  if (!Number.isFinite(i)) return "med";
  if (i <= 0) return BASE_SIZE_ORDER[0];
  if (i < BASE_SIZE_ORDER.length) return BASE_SIZE_ORDER[i];
  const extra = i - 8;
  return extra === 1 ? "col+" : `col+${extra}`;
}

/**
 * Human-readable label for a size key or index.
 * @param {string|number} sizeKey
 * @returns {string}
 */
export function getSizeLabel(sizeKey) {
  const idx = getSizeIndex(sizeKey);
  if (idx < 0) return String(sizeKey || "Medium");
  if (idx < BASE_SIZE_ORDER.length) return BASE_SIZE_LABELS[BASE_SIZE_ORDER[idx]];
  const extra = idx - 8;
  return extra === 1 ? "Colossal+" : `Colossal+${extra}`;
}

/**
 * Attack/AC, grapple, and Hide modifiers for a size key.
 * Per D&D 3.5 Epic Level Handbook / Draconomicon, Colossal+ and beyond keep
 * the Colossal modifiers (-8 attack/AC, +16 grapple, -16 Hide) while damage scales.
 * @param {string|number} sizeKey
 * @returns {{ attack: number; grapple: number; hide: number }}
 */
export function getSizeMods(sizeKey) {
  const idx = getSizeIndex(sizeKey);
  if (idx < 0) return BASE_SIZE_MODS.med;
  const clamped = Math.max(0, Math.min(idx, BASE_SIZE_ORDER.length - 1));
  return BASE_SIZE_MODS[BASE_SIZE_ORDER[clamped]];
}

/**
 * Default melee reach (feet) for a size key.
 * @param {string|number} sizeKey
 * @returns {number}
 */
export function getSizeReachFt(sizeKey) {
  const idx = getSizeIndex(sizeKey);
  if (idx < 0) return BASE_SIZE_REACH_FT.med;
  const clamped = Math.max(0, Math.min(idx, BASE_SIZE_ORDER.length - 1));
  return BASE_SIZE_REACH_FT[BASE_SIZE_ORDER[clamped]];
}

/**
 * Return standard D&D 3.5 token grid footprint `{ width, height }` for a size key.
 * Fine through Tiny occupy 0.5×0.5, Small and Medium 1×1, Large 2×2, Huge 3×3,
 * Gargantuan 4×4, and Colossal+ 6×6 (5-foot squares).
 * @param {string|number} sizeKey
 * @returns {{ width: number, height: number }}
 */
export function gridSizeForSizeKey(sizeKey) {
  const idx = getSizeIndex(sizeKey);
  if (idx < 0) return { width: 1, height: 1 };
  if (idx <= 2) return { width: 0.5, height: 0.5 };
  if (idx <= 4) return { width: 1, height: 1 };
  if (idx === 5) return { width: 2, height: 2 };
  if (idx === 6) return { width: 3, height: 3 };
  if (idx === 7) return { width: 4, height: 4 };
  return { width: 6, height: 6 };
}

/**
 * Resolve token grid footprint from a creature's size key and optional SRD
 * `space` text (e.g. `"10 ft."` for swarms, `"40 ft."` for Colossal spiders,
 * `"50 ft."` for devastation vermin). Falls back to `gridSizeForSizeKey`.
 * @param {string|number} sizeKey
 * @param {string} [spaceText]
 * @returns {{ width: number, height: number }}
 */
export function tokenGridSizeForCreature(sizeKey, spaceText = "") {
  const match = String(spaceText ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*ft/i);
  if (match) {
    const squares = Math.round(parseFloat(match[1]) / 5);
    if (squares >= 1) return { width: squares, height: squares };
  }
  return gridSizeForSizeKey(sizeKey);
}

/**
 * Compute a `TokenDocument` creation/migration patch to align a default (1×1)
 * or base-sized token with the actor's effective creature size.
 * Preserves explicit custom footprints (such as 2×2 swarms or 10×10 epic monsters).
 *
 * @param {number|undefined|null} currentWidth
 * @param {number|undefined|null} currentHeight
 * @param {string|number} baseSize
 * @param {number} [sizeSteps=0]
 * @returns {{ width: number, height: number, baseTokenSize?: { width: number, height: number } } | null}
 */
export function computeTokenSizeSyncPatch(currentWidth, currentHeight, baseSize, sizeSteps = 0) {
  const steps = Math.trunc(Number(sizeSteps) || 0);
  const baseIdx = getSizeIndex(baseSize);
  const baseGrid = gridSizeForSizeKey(baseSize);
  const effGrid = steps !== 0 && baseIdx >= 0 ? gridSizeForSizeKey(getSizeKey(baseIdx + steps)) : baseGrid;
  const curW = currentWidth === undefined || currentWidth === null ? 1 : Number(currentWidth);
  const curH = currentHeight === undefined || currentHeight === null ? 1 : Number(currentHeight);
  if (!Number.isFinite(curW) || !Number.isFinite(curH)) return null;

  const matchesDefault = curW === 1 && curH === 1;
  const matchesBase = curW === baseGrid.width && curH === baseGrid.height;
  if (!matchesDefault && !(steps !== 0 && matchesBase)) return null;
  if (curW === effGrid.width && curH === effGrid.height) return null;

  const patch = { width: effGrid.width, height: effGrid.height };
  if (steps !== 0) {
    patch.baseTokenSize = { width: baseGrid.width, height: baseGrid.height };
  }
  return patch;
}

/** Base entries (indices 0–6) of the Pathfinder 1e FAQ Damage Dice Progression Chart. */
const DAMAGE_CHART_BASE = [
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 6],
  [1, 8],
  [1, 10],
];

/** Cap chart index so dice counts remain exact JS safe integers (~2^49). */
const MAX_CHART_INDEX = 100;

/**
 * Dice count sequence for chart indices >= 7:
 * 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, ... (doubles every 2 pairs).
 * @param {number} pair non-negative integer
 */
function chartCountForPair(pair) {
  const lead = pair % 2 === 0 ? 2 : 3;
  return lead * 2 ** Math.floor(pair / 2);
}

/**
 * Convert a chart index into `[count, sides]`.
 * @param {number} index
 * @returns {[number, number]}
 */
export function chartEntryAt(index) {
  const i = Math.max(0, Math.min(MAX_CHART_INDEX, Math.trunc(index)));
  if (i < DAMAGE_CHART_BASE.length) return DAMAGE_CHART_BASE[i];
  const offset = i - DAMAGE_CHART_BASE.length;
  const pair = Math.floor(offset / 2);
  const sides = offset % 2 === 0 ? 6 : 8;
  return [chartCountForPair(pair), sides];
}

/**
 * Format a chart index as a dice string (e.g. "1", "1d8", "2d6", "16d6", "24d6").
 * @param {number} index
 * @returns {string}
 */
export function formatChartEntry(index) {
  const [count, sides] = chartEntryAt(index);
  return sides === 1 ? String(count) : `${count}d${sides}`;
}

/**
 * Map `(count, sides)` onto the Pathfinder FAQ progression chart index.
 * Follows the official FAQ equivalency rules for dice not listed on the chart.
 * @param {number} count
 * @param {number} sides
 * @returns {number}
 */
export function diceToChartIndex(count, sides) {
  const c = Math.max(1, Math.trunc(Number(count) || 1));
  const s = Math.max(1, Math.trunc(Number(sides) || 1));

  if (c === 1) {
    for (let i = 0; i < DAMAGE_CHART_BASE.length; i++) {
      if (DAMAGE_CHART_BASE[i][1] === s) return i;
    }
  }

  // 1d12 -> 2d6, nd12 -> (2n)d6
  if (s === 12) return diceToChartIndex(c * 2, 6);

  // 2d4 -> 1d8, 3d4 -> 2d6, 4d4 -> 2d8, 5d4 -> 3d6, ...
  if (s === 4 && c >= 2) {
    return c % 2 === 0 ? diceToChartIndex(c / 2, 8) : diceToChartIndex((c + 1) / 2, 6);
  }

  if (s === 6 && c >= 2) {
    let pair = 0;
    while (pair < 48) {
      const k = chartCountForPair(pair);
      if (k === c) return DAMAGE_CHART_BASE.length + pair * 2;
      if (k > c) {
        // Not on chart: next lowest number of d6, switched to d8 (e.g. 10d6 -> 8d8)
        const prevPair = Math.max(0, pair - 1);
        return DAMAGE_CHART_BASE.length + prevPair * 2 + 1;
      }
      pair++;
    }
    return MAX_CHART_INDEX - 1;
  }

  if (s === 8 && c >= 2) {
    let pair = 0;
    while (pair < 48) {
      const k = chartCountForPair(pair);
      if (k === c) return DAMAGE_CHART_BASE.length + pair * 2 + 1;
      if (k > c) {
        // Not on chart: next highest number of d8, switched to d6 (e.g. 5d8 -> 6d6)
        return DAMAGE_CHART_BASE.length + pair * 2;
      }
      pair++;
    }
    return MAX_CHART_INDEX;
  }

  // Fallback for uncommon dice (e.g. 2d3, 1d20): nearest average damage on chart
  const targetAvg = (c * (s + 1)) / 2;
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i <= MAX_CHART_INDEX; i++) {
    const [ec, es] = chartEntryAt(i);
    const avg = (ec * (es + 1)) / 2;
    const diff = Math.abs(avg - targetAvg);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    } else if (avg > targetAvg) {
      break;
    }
  }
  return bestIdx;
}

/**
 * Scale a single damage die expression (e.g. "1d8", "2d10", "1d12", "1")
 * by an integer number of size steps using the Pathfinder 1e FAQ progression.
 *
 * - Increasing 1 size: +2 chart steps (+1 if current size <= Small or die <= 1d6).
 * - Decreasing 1 size: -2 chart steps (-1 if current size <= Medium or die <= 1d8).
 * - nd10 (n >= 2): +1 size -> (2n)d8; -1 size -> nd8 (regardless of current size).
 * - steps === 0 returns `dieExpr` unchanged.
 *
 * @param {string} dieExpr
 * @param {string|number} [fromSize="med"]
 * @param {number} [steps=0]
 * @returns {string}
 */
export function scaleDamageDieBySteps(dieExpr, fromSize = "med", steps = 0) {
  const raw = String(dieExpr ?? "").trim();
  const deltaSteps = Math.trunc(Number(steps) || 0);
  if (!raw || deltaSteps === 0) return raw;

  let count;
  let sides;
  const diceMatch = raw.match(/^(\d+)d(\d+)$/i);
  if (diceMatch) {
    count = parseInt(diceMatch[1], 10);
    sides = parseInt(diceMatch[2], 10);
    if (!count || !sides) return raw;
  } else if (raw === "1") {
    count = 1;
    sides = 1;
  } else {
    return raw;
  }

  const startIdx = getSizeIndex(fromSize);
  let curSize = startIdx >= 0 ? startIdx : 4; // default Medium
  let remaining = deltaSteps;

  // Special FAQ clause: 2d10 increases to 4d8 and decreases to 2d8 regardless of
  // initial size, and so on for higher numbers of d10.
  if (sides === 10 && count >= 2) {
    if (remaining > 0) {
      count *= 2;
      sides = 8;
      curSize += 1;
      remaining -= 1;
    } else {
      sides = 8;
      curSize -= 1;
      remaining += 1;
    }
    if (remaining === 0) return `${count}d${sides}`;
  }

  let idx = diceToChartIndex(count, sides);

  while (remaining > 0) {
    // Small (3) or lower, or initial damage 1d6 (index 4) or less -> +1 step; else +2
    const step = curSize <= 3 || idx <= 4 ? 1 : 2;
    idx = Math.min(MAX_CHART_INDEX, idx + step);
    curSize += 1;
    remaining -= 1;
  }

  while (remaining < 0) {
    // Medium (4) or lower, or initial damage 1d8 (index 5) or less -> -1 step; else -2
    const step = curSize <= 4 || idx <= 5 ? 1 : 2;
    idx = Math.max(0, idx - step);
    curSize -= 1;
    remaining += 1;
  }

  return formatChartEntry(idx);
}

/**
 * Scale a single damage die expression from `fromSize` to `toSize`.
 * @param {string} dieExpr
 * @param {string|number} [fromSize="med"]
 * @param {string|number} [toSize="med"]
 * @returns {string}
 */
export function scaleDamageDie(dieExpr, fromSize = "med", toSize = "med") {
  const fromIdx = getSizeIndex(fromSize);
  const toIdx = getSizeIndex(toSize);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return String(dieExpr ?? "").trim();
  return scaleDamageDieBySteps(dieExpr, fromIdx, toIdx - fromIdx);
}

/**
 * Scale only the leading base damage die of a compound damage formula
 * (e.g. "1d8 + 1d6 fire" -> "2d6 + 1d6 fire"), leaving bonus/elemental dice
 * and flat modifiers intact.
 * @param {string} formula
 * @param {string|number} [fromSize="med"]
 * @param {string|number} [toSize="med"]
 * @returns {string}
 */
export function scaleDamageFormula(formula, fromSize = "med", toSize = "med") {
  const raw = String(formula ?? "");
  if (!raw.trim()) return raw;
  const fromIdx = getSizeIndex(fromSize);
  const toIdx = getSizeIndex(toSize);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return raw;

  const diceMatch = raw.match(/^(\s*)(\d+d\d+)(\b)/i);
  if (diceMatch) {
    const scaled = scaleDamageDieBySteps(diceMatch[2], fromIdx, toIdx - fromIdx);
    return `${diceMatch[1]}${scaled}${raw.slice(diceMatch[0].length)}`;
  }

  const oneMatch = raw.match(/^(\s*)(1)(?=\s|$|[+-])/);
  if (oneMatch) {
    const scaled = scaleDamageDieBySteps("1", fromIdx, toIdx - fromIdx);
    return `${oneMatch[1]}${scaled}${raw.slice(oneMatch[0].length)}`;
  }

  return raw;
}

/**
 * Resolve the base size a weapon's written damage belongs to, the physical
 * weapon size (for inappropriate-size penalties), and the effective target size
 * (after applying any `sizeSteps` bonus such as Impact or Improved Natural Attack).
 *
 * Avoids double-scaling pre-sized monster weapons (`size === weaponSize`) and
 * monster attack items (whose written damage defaults to the owning actor's size).
 *
 * @param {object} system weapon or attack item system
 * @param {object} ctx actor attack context
 * @param {{ isAttackItem?: boolean }} [opts]
 */
export function resolveWeaponDamageSizes(system = {}, ctx = {}, { isAttackItem = false } = {}) {
  const natural = system.weaponType === "natural" || system.natural === true || system.natural === "true";
  const unarmed = system.weaponType === "unarmed" || /unarmed/i.test(String(ctx.itemName || ""));
  const actorSize = String(ctx.sizeKey || "med").trim() || "med";
  const explicitWeaponSize = String(system.weaponSize || "").trim();
  const explicitDamageSize = String(system.damageSize || "").trim();
  const storedSize = String(system.size || "").trim();

  const effectiveWeaponSize = explicitWeaponSize || actorSize;
  const baseDamageSize =
    explicitDamageSize ||
    explicitWeaponSize ||
    storedSize ||
    ((natural || isAttackItem) && !unarmed ? actorSize : "med");

  const sizeSteps = Math.trunc(Number(system.sizeSteps) || 0) + Math.trunc(Number(ctx.sizeSteps) || 0);
  const baseTargetIdx = getSizeIndex(effectiveWeaponSize);
  const targetSize = baseTargetIdx >= 0 ? getSizeKey(baseTargetIdx + sizeSteps) : effectiveWeaponSize;

  return {
    baseDamageSize,
    effectiveWeaponSize,
    targetSize,
    sizeSteps,
  };
}
