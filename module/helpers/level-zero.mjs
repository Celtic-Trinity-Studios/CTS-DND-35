/**
 * Pure 3.5e SRD "Level 0 Beginnings" character-creation & advancement rules.
 * Zero Foundry globals so everything can be unit-tested directly with Node.
 */

import { CORE_CLASS_PROGRESSION } from "./combat-rules.mjs";

export const ABILITY_KEYS = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);

export const LEVEL0_BASE_SCORE = 10;
export const LEVEL0_MIN_SCORE = 2;
export const LEVEL0_MAX_SCORE = 18;
export const LEVEL0_MAX_STAT_LEVEL = 12;
export const LEVEL0_STAT_POINTS_PER_LEVEL = 2;
export const LEVEL0_MAX_PER_STAT_PER_LEVEL = 1;
export const LEVEL0_COMMONER_HD_SIDES = 4;
export const LEVEL0_COMMONER_SKILL_RANKS = 2;

export const LEVEL0_COMMONER_CLASS_SKILLS = Object.freeze([
  "clm",
  "crf",
  "han",
  "jmp",
  "lis",
  "pro",
  "rid",
  "spt",
  "swm",
  "uro",
]);

/** The 11 standard 3.5e SRD base classes eligible for the free Level 1 upgrade. */
export const STANDARD_CLASS_NAMES = Object.freeze(new Set(Object.keys(CORE_CLASS_PROGRESSION)));

/**
 * Symmetric 3.5e SRD point-buy cost table centered at 10 (cost 0).
 * Upper bounds preserve exact 3.5e SRD step deltas (+1 for 11–14, +2 for 15–16, +3 for 17–18).
 * Lower bounds mirror those exact deltas down to the minimum score of 2.
 * Lowering a stat yields positive points (negative cost) to spend on other stats or feats.
 */
export const LEVEL0_POINT_BUY_COSTS = Object.freeze({
  2: -14,
  3: -11,
  4: -8,
  5: -6,
  6: -4,
  7: -3,
  8: -2,
  9: -1,
  10: 0,
  11: 1,
  12: 2,
  13: 3,
  14: 4,
  15: 6,
  16: 8,
  17: 11,
  18: 14,
});

/**
 * Return a fresh commoner base ability array (all 10s, 0 points spent).
 * @returns {{ str: number, dex: number, con: number, int: number, wis: number, cha: number }}
 */
export function defaultLevel0Abilities() {
  return { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
}

/**
 * Return the symmetric point-buy cost for a single base ability score, or `null` if out of range.
 * @param {number} score
 * @returns {number|null}
 */
export function level0AbilityCost(score) {
  const n = Number(score);
  if (!Number.isInteger(n)) return null;
  if (!Object.hasOwn(LEVEL0_POINT_BUY_COSTS, n)) return null;
  return LEVEL0_POINT_BUY_COSTS[n];
}

/**
 * Point cost to buy the next extra feat at creation.
 * 1st bought feat costs 2 pts, 2nd costs 3 pts, 3rd costs 4 pts, etc.
 * @param {number} currentBoughtFeats
 * @returns {number}
 */
export function level0NextFeatCost(currentBoughtFeats = 0) {
  const count = Math.max(0, Math.floor(Number(currentBoughtFeats) || 0));
  return count + 2;
}

/**
 * Cumulative point cost for `boughtFeats` purchased feats at creation (2 + 3 + ... + (n + 1)).
 * @param {number} boughtFeats
 * @returns {number}
 */
export function level0BoughtFeatsCost(boughtFeats = 0) {
  const count = Math.max(0, Math.floor(Number(boughtFeats) || 0));
  return (count * (count + 3)) / 2;
}

/**
 * Compute Level 0 point-buy totals for a set of base ability scores and purchased extra feats.
 * Starts at 0 points when all abilities are 10 and 0 feats are bought.
 * @param {Record<string, number>} abilities
 * @param {number} [boughtFeats]
 * @returns {{ valid: boolean, abilityCost: number, featCost: number, totalSpent: number, remaining: number, outOfRange: string[], nextFeatCost: number, boughtFeats: number }}
 */
export function computeLevel0PointBuy(abilities = {}, boughtFeats = 0) {
  const feats = Math.max(0, Math.floor(Number(boughtFeats) || 0));
  let abilityCost = 0;
  const outOfRange = [];

  for (const key of ABILITY_KEYS) {
    const cost = level0AbilityCost(abilities?.[key]);
    if (cost === null) {
      outOfRange.push(key);
    } else {
      abilityCost += cost;
    }
  }

  const featCost = level0BoughtFeatsCost(feats);
  const totalSpent = abilityCost + featCost;
  const remaining = totalSpent === 0 ? 0 : -totalSpent;

  return {
    valid: outOfRange.length === 0,
    abilityCost,
    featCost,
    totalSpent,
    remaining,
    outOfRange,
    nextFeatCost: level0NextFeatCost(feats),
    boughtFeats: feats,
  };
}

/**
 * Check whether a class name is one of the 11 standard 3.5e SRD classes.
 * @param {string} name
 * @returns {boolean}
 */
export function isStandardClassName(name) {
  return STANDARD_CLASS_NAMES.has(String(name || "").trim().toLowerCase());
}

/**
 * Determine ability-score increase points granted on a level-up for a Level 0 origin character.
 * Grants 2 points per level up to Level 12 (max 1 point per stat per level).
 * @param {number} newLevel
 * @param {{ isLevel0Origin?: boolean }} [options]
 * @returns {{ budget: number, maxPerStat: number }}
 */
export function getLevel0AbilityPointsForLevel(newLevel, { isLevel0Origin = false } = {}) {
  if (!isLevel0Origin) return { budget: 0, maxPerStat: 0 };
  const lvl = Math.floor(Number(newLevel) || 0);
  if (lvl >= 1 && lvl <= LEVEL0_MAX_STAT_LEVEL) {
    return { budget: LEVEL0_STAT_POINTS_PER_LEVEL, maxPerStat: LEVEL0_MAX_PER_STAT_PER_LEVEL };
  }
  return { budget: 0, maxPerStat: 0 };
}

/**
 * Ability increases for any level-up: Zero to Hero points while they last,
 * otherwise the standard +1 at every fourth character level.
 */
export function getAbilityPointsForLevel(newLevel, { isLevel0Origin = false } = {}) {
  const zero = getLevel0AbilityPointsForLevel(newLevel, { isLevel0Origin });
  if (zero.budget > 0) return { ...zero, tradable: true };
  const lvl = Math.floor(Number(newLevel) || 0);
  return lvl > 0 && lvl % 4 === 0 ? { budget: 1, maxPerStat: 1, tradable: false } : { budget: 0, maxPerStat: 0, tradable: false };
}

/**
 * Validate per-level ability-score allocations against the budget and one-point-per-stat rule.
 * @param {Record<string, number>} allocations
 * @param {{ budget?: number, maxPerStat?: number }} [options]
 * @returns {{ ok: boolean, complete: boolean, spent: number, remaining: number, reason: string }}
 */
export function validateLevel0AbilityAllocations(
  allocations = {},
  { budget = LEVEL0_STAT_POINTS_PER_LEVEL, maxPerStat = LEVEL0_MAX_PER_STAT_PER_LEVEL } = {}
) {
  const cap = Math.max(0, Math.floor(Number(budget) || 0));
  const perStat = Math.max(0, Math.floor(Number(maxPerStat) || 0));
  let spent = 0;

  for (const key of ABILITY_KEYS) {
    const raw = allocations?.[key] ?? 0;
    const val = Number(raw);
    if (!Number.isInteger(val) || val < 0) {
      return { ok: false, complete: false, spent, remaining: cap - spent, reason: "Ability increases cannot be negative." };
    }
    if (val > perStat) {
      return {
        ok: false,
        complete: false,
        spent: spent + val,
        remaining: cap - (spent + val),
        reason: `Only ${perStat} point may be allocated to any single ability per level.`,
      };
    }
    spent += val;
  }

  const remaining = cap - spent;
  if (spent > cap) {
    return {
      ok: false,
      complete: false,
      spent,
      remaining,
      reason: `You have allocated too many ability points (${spent}/${cap}).`,
    };
  }

  return {
    ok: true,
    complete: spent === cap,
    spent,
    remaining,
    reason: remaining > 0 ? `Allocate all ${cap} ability points (${remaining} remaining).` : "",
  };
}

/**
 * Compute starting HP for a Level 0 Commoner (max d4 + Con modifier, min 1; -1 if Frail, min 0).
 * @param {number} conScore
 * @param {{ hasFrail?: boolean }} [options]
 * @returns {number}
 */
export function computeLevel0CommonerHp(conScore = 10, { hasFrail = false } = {}) {
  const parsed = conScore === "" || conScore === null || conScore === undefined ? 10 : Number(conScore);
  const conMod = Math.floor(((Number.isFinite(parsed) ? parsed : 10) - 10) / 2);
  const base = Math.max(1, LEVEL0_COMMONER_HD_SIDES + conMod);
  return hasFrail ? Math.max(0, base - 1) : base;
}

/**
 * Compute starting skill points for a Level 0 Commoner: (2 + Int mod + human + house rule), min 1.
 * The 4x first-level multiplier is granted when advancing for free to Level 1.
 * @param {number} intMod
 * @param {{ isHuman?: boolean, extraSkillPointsPerLevel?: number }} [options]
 * @returns {number}
 */
export function computeLevel0CommonerSkillBudget(intMod = 0, { isHuman = false, extraSkillPointsPerLevel = 0 } = {}) {
  const mod = Math.floor(Number(intMod) || 0);
  const human = isHuman ? 1 : 0;
  const extra = Math.max(0, Math.floor(Number(extraSkillPointsPerLevel) || 0));
  return Math.max(1, LEVEL0_COMMONER_SKILL_RANKS + mod + human + extra);
}
