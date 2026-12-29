/**
 * Pure 3.5e SRD House Rules catalog, normalization, presets, and mechanical helpers.
 * Zero Foundry globals so everything can be unit-tested directly with Node.
 */

import { effectiveCharacterLevel, experienceForCr, multiclassXpPenalty, expandedThreat, xpRequiredForLevel, xpToReachNextLevel } from "./open-rules.mjs";

export { effectiveCharacterLevel };

export const DEFAULT_HOUSE_RULES = Object.freeze({
  // --- Crits & Fumbles ---
  nat20AutoCrit: true,
  autoConfirmCrits: false,
  critConfirmDrawsTable: true,
  expandedCritDrawsTable: false,
  triple20AutoKill: true,
  critDamageMode: "standard", // "standard" | "maxBase" | "maxAll" | "doubleTotal"
  stackKeenAndImprovedCrit: false,
  nat1Fumble: true,
  fumbleConfirmDrawsTable: true,
  fumbleLosesTurn: true,
  autoApplyCritFumbleEffects: true,

  // --- Combat ---
  freeWeaponFinesse: false,
  flankingBonus: 2, // 0 | 2 | 4
  diagonalRule: "5-10-5", // "5-10-5" | "5-5-5"
  crittingUndeadConstructs: false,
  massiveDamageRule: "50", // "50" | "halfMaxHp" | "disabled"
  potionsAsSwiftAction: false,

  // --- Spellcasting & Automation ---
  autoApplySpellEffects: true,
  divineHealingWarlock: false,

  // --- Character & Skills ---
  classLevelXp: false,
  xpCurve: "d35", // "d35" | "pf1Fast" | "pf1Medium" | "pf1Slow"
  classXpCountMultiplier: false, // 1x, 1.5x, 2.0x, ... per active class (level >= 1)
  classUnlockXpBase: 0, // 0 = disabled; e.g. 500 -> 500 for 2nd class, 1000 for 3rd, 1500 for 4th
  requireTrainerForNewClass: false, // GM must approve/add additional classes at Level 0
  noMulticlassXpPenalty: false,
  fractionalBabSaves: false,
  gestaltCampaign: false,
  featProgression: "every3", // "every3" | "odd" | "every2"
  crossClassCost1: false,
  crossClassFullCap: false,
  extraSkillPointsPerLevel: 0, // 0 | 2 | 4
  maxFlaws: 2, // 0..4
  ignoreAlignmentRestrictions: false,
  ignoreItemCreationXp: false,
  itemWeightPercent: 100, // 0..100; 100 = listed item weight (RAW)

  // --- Health & Resting ---
  levelUpHpRule: "standard", // "standard" | "max" | "reroll1" | "minHalf"
  deathThreshold: "neg10", // "neg10" | "negCon" | "neg10MinusLevel" | "negHalfMax"
  restHealingRule: "raw", // "raw" | "double" | "levelPlusCon" | "full"

  // --- Rolls & Checks ---
  nat20Nat1Skills: "none", // "none" | "auto" | "plusMinus10"
  nat20Nat1SavesBadge: true,
  initiativeDie: "1d20", // "1d20" | "2d10" | "1d10"
  stackAllBonuses: false,
});

/**
 * Pure 3.5e SRD RAW baseline (used for "RAW" preset and counting active house rules).
 */
export const RAW_D35_RULES = Object.freeze({
  ...DEFAULT_HOUSE_RULES,
  nat20AutoCrit: false,
  critConfirmDrawsTable: false,
  expandedCritDrawsTable: false,
  triple20AutoKill: false,
  nat1Fumble: false,
  fumbleConfirmDrawsTable: false,
  fumbleLosesTurn: false,
  autoApplyCritFumbleEffects: false,
  maxFlaws: 0,
});

export const HOUSE_RULE_PRESETS = Object.freeze({
  raw: {
    id: "raw",
    label: "3.5e SRD RAW",
    description: "Strict 3.5e SRD rules — no crit/fumble tables, no flaws, standard multiclassing and skills.",
    values: RAW_D35_RULES,
  },
  cts: {
    id: "cts",
    label: "CTS Table Default",
    description: "Nat 20 auto-crit & confirmed table draw, triple-20 auto-kill, Nat 1 fumble turn loss & table draw, up to 2 flaws.",
    values: DEFAULT_HOUSE_RULES,
  },
  modern: {
    id: "modern",
    label: "Popular 3.5e / PF-Style",
    description: "No multiclass XP penalty, 1:1 cross-class skills, feats every odd level, free Weapon Finesse, dead at −Con, reroll 1s on HP, fractional BAB/saves, crunchy crits.",
    values: {
      ...DEFAULT_HOUSE_RULES,
      critDamageMode: "maxBase",
      freeWeaponFinesse: true,
      noMulticlassXpPenalty: true,
      fractionalBabSaves: true,
      featProgression: "odd",
      crossClassCost1: true,
      crossClassFullCap: true,
      extraSkillPointsPerLevel: 2,
      ignoreItemCreationXp: true,
      levelUpHpRule: "reroll1",
      deathThreshold: "negCon",
      restHealingRule: "double",
      diagonalRule: "5-5-5",
    },
  },
});

const CRIT_DAMAGE_MODES = new Set(["standard", "maxBase", "maxAll", "doubleTotal"]);
const FLANKING_BONUSES = new Set([0, 2, 4]);
const DIAGONAL_RULES = new Set(["5-10-5", "5-5-5"]);
const MASSIVE_DAMAGE_RULES = new Set(["50", "halfMaxHp", "disabled"]);
const FEAT_PROGRESSIONS = new Set(["every3", "odd", "every2"]);
const XP_CURVES = new Set(["d35", "pf1Fast", "pf1Medium", "pf1Slow"]);
const EXTRA_SKILL_POINTS = new Set([0, 2, 4]);
const HP_RULES = new Set(["standard", "max", "reroll1", "minHalf"]);
const DEATH_THRESHOLDS = new Set(["neg10", "negCon", "neg10MinusLevel", "negHalfMax"]);
const REST_HEALING_RULES = new Set(["raw", "double", "levelPlusCon", "full"]);
const SKILL_NAT_RULES = new Set(["none", "auto", "plusMinus10"]);
const INIT_DICE = new Set(["1d20", "2d10", "1d10"]);

function asBool(val, fallback) {
  if (val === undefined || val === null) return fallback;
  if (val === "true") return true;
  if (val === "false") return false;
  return Boolean(val);
}

function asEnum(val, allowed, fallback) {
  return allowed.has(val) ? val : fallback;
}

/**
 * Normalize a raw house rules object against defaults and allowed values.
 * @param {object} [raw]
 * @returns {typeof DEFAULT_HOUSE_RULES}
 */
export function normalizeHouseRules(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const maxFlawsNum = Math.floor(Number(src.maxFlaws));
  const unlockXpNum = Math.floor(Number(src.classUnlockXpBase));
  const flankNum = Number(src.flankingBonus);
  const extraSpNum = Number(src.extraSkillPointsPerLevel);
  const itemWeightRaw = src.itemWeightPercent;

  return {
    nat20AutoCrit: asBool(src.nat20AutoCrit, DEFAULT_HOUSE_RULES.nat20AutoCrit),
    autoConfirmCrits: asBool(src.autoConfirmCrits, DEFAULT_HOUSE_RULES.autoConfirmCrits),
    critConfirmDrawsTable: asBool(src.critConfirmDrawsTable, DEFAULT_HOUSE_RULES.critConfirmDrawsTable),
    expandedCritDrawsTable: asBool(src.expandedCritDrawsTable, DEFAULT_HOUSE_RULES.expandedCritDrawsTable),
    triple20AutoKill: asBool(src.triple20AutoKill, DEFAULT_HOUSE_RULES.triple20AutoKill),
    critDamageMode: asEnum(src.critDamageMode, CRIT_DAMAGE_MODES, DEFAULT_HOUSE_RULES.critDamageMode),
    stackKeenAndImprovedCrit: asBool(src.stackKeenAndImprovedCrit, DEFAULT_HOUSE_RULES.stackKeenAndImprovedCrit),
    nat1Fumble: asBool(src.nat1Fumble, DEFAULT_HOUSE_RULES.nat1Fumble),
    fumbleConfirmDrawsTable: asBool(src.fumbleConfirmDrawsTable, DEFAULT_HOUSE_RULES.fumbleConfirmDrawsTable),
    fumbleLosesTurn: asBool(src.fumbleLosesTurn, DEFAULT_HOUSE_RULES.fumbleLosesTurn),
    autoApplyCritFumbleEffects: asBool(src.autoApplyCritFumbleEffects, DEFAULT_HOUSE_RULES.autoApplyCritFumbleEffects),

    freeWeaponFinesse: asBool(src.freeWeaponFinesse, DEFAULT_HOUSE_RULES.freeWeaponFinesse),
    flankingBonus: Number.isFinite(flankNum) && FLANKING_BONUSES.has(flankNum) ? flankNum : DEFAULT_HOUSE_RULES.flankingBonus,
    diagonalRule: asEnum(src.diagonalRule, DIAGONAL_RULES, DEFAULT_HOUSE_RULES.diagonalRule),
    crittingUndeadConstructs: asBool(src.crittingUndeadConstructs, DEFAULT_HOUSE_RULES.crittingUndeadConstructs),
    massiveDamageRule: asEnum(src.massiveDamageRule, MASSIVE_DAMAGE_RULES, DEFAULT_HOUSE_RULES.massiveDamageRule),
    potionsAsSwiftAction: asBool(src.potionsAsSwiftAction, DEFAULT_HOUSE_RULES.potionsAsSwiftAction),

    autoApplySpellEffects: asBool(src.autoApplySpellEffects, DEFAULT_HOUSE_RULES.autoApplySpellEffects),
    divineHealingWarlock: asBool(src.divineHealingWarlock, DEFAULT_HOUSE_RULES.divineHealingWarlock),

    classLevelXp: asBool(src.classLevelXp, DEFAULT_HOUSE_RULES.classLevelXp),
    xpCurve: asEnum(src.xpCurve, XP_CURVES, DEFAULT_HOUSE_RULES.xpCurve),
    classXpCountMultiplier: asBool(src.classXpCountMultiplier, DEFAULT_HOUSE_RULES.classXpCountMultiplier),
    classUnlockXpBase: Number.isFinite(unlockXpNum) ? Math.max(0, Math.min(100000, unlockXpNum)) : DEFAULT_HOUSE_RULES.classUnlockXpBase,
    requireTrainerForNewClass: asBool(src.requireTrainerForNewClass, DEFAULT_HOUSE_RULES.requireTrainerForNewClass),
    noMulticlassXpPenalty: asBool(src.noMulticlassXpPenalty, DEFAULT_HOUSE_RULES.noMulticlassXpPenalty),
    fractionalBabSaves: asBool(src.fractionalBabSaves, DEFAULT_HOUSE_RULES.fractionalBabSaves),
    gestaltCampaign: asBool(src.gestaltCampaign, DEFAULT_HOUSE_RULES.gestaltCampaign),
    featProgression: asEnum(src.featProgression, FEAT_PROGRESSIONS, DEFAULT_HOUSE_RULES.featProgression),
    crossClassCost1: asBool(src.crossClassCost1, DEFAULT_HOUSE_RULES.crossClassCost1),
    crossClassFullCap: asBool(src.crossClassFullCap, DEFAULT_HOUSE_RULES.crossClassFullCap),
    extraSkillPointsPerLevel:
      Number.isFinite(extraSpNum) && EXTRA_SKILL_POINTS.has(extraSpNum)
        ? extraSpNum
        : DEFAULT_HOUSE_RULES.extraSkillPointsPerLevel,
    maxFlaws: Number.isFinite(maxFlawsNum) ? Math.max(0, Math.min(4, maxFlawsNum)) : DEFAULT_HOUSE_RULES.maxFlaws,
    ignoreAlignmentRestrictions: asBool(src.ignoreAlignmentRestrictions, DEFAULT_HOUSE_RULES.ignoreAlignmentRestrictions),
    ignoreItemCreationXp: asBool(src.ignoreItemCreationXp, DEFAULT_HOUSE_RULES.ignoreItemCreationXp),
    itemWeightPercent: normalizeItemWeightPercent(
      itemWeightRaw === undefined ? DEFAULT_HOUSE_RULES.itemWeightPercent : itemWeightRaw,
    ),

    levelUpHpRule: asEnum(src.levelUpHpRule, HP_RULES, DEFAULT_HOUSE_RULES.levelUpHpRule),
    deathThreshold: asEnum(src.deathThreshold, DEATH_THRESHOLDS, DEFAULT_HOUSE_RULES.deathThreshold),
    restHealingRule: asEnum(src.restHealingRule, REST_HEALING_RULES, DEFAULT_HOUSE_RULES.restHealingRule),

    nat20Nat1Skills: asEnum(src.nat20Nat1Skills, SKILL_NAT_RULES, DEFAULT_HOUSE_RULES.nat20Nat1Skills),
    nat20Nat1SavesBadge: asBool(src.nat20Nat1SavesBadge, DEFAULT_HOUSE_RULES.nat20Nat1SavesBadge),
    initiativeDie: asEnum(src.initiativeDie, INIT_DICE, DEFAULT_HOUSE_RULES.initiativeDie),
    stackAllBonuses: asBool(src.stackAllBonuses, DEFAULT_HOUSE_RULES.stackAllBonuses),
  };
}

/**
 * Count how many house rules differ from strict 3.5e SRD RAW.
 * @param {object} [rules]
 * @returns {number}
 */
export function countActiveHouseRules(rules = DEFAULT_HOUSE_RULES) {
  const norm = normalizeHouseRules(rules);
  let count = 0;
  for (const key of Object.keys(RAW_D35_RULES)) {
    if (norm[key] !== RAW_D35_RULES[key]) count += 1;
  }
  return count;
}

/**
 * Clamp the item-weight house rule to 0–100. Missing or invalid values stay at 100 (RAW).
 * @param {*} [percent]
 * @returns {number}
 */
export function normalizeItemWeightPercent(percent) {
  if (percent === "" || percent == null) return DEFAULT_HOUSE_RULES.itemWeightPercent;
  const n = Number(percent);
  if (!Number.isFinite(n)) return DEFAULT_HOUSE_RULES.itemWeightPercent;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Scale a listed item weight by the house-rule percentage, rounded to 0.1 lb.
 * @param {*} weightLb
 * @param {*} [percent]
 * @returns {number}
 */
export function scaleItemWeightLb(weightLb, percent = DEFAULT_HOUSE_RULES.itemWeightPercent) {
  const listed = Math.max(0, Number(weightLb) || 0);
  return Math.round(listed * (normalizeItemWeightPercent(percent) / 100) * 10) / 10;
}

/**
 * Maximize dice terms in a simple formula (e.g. "2d6 + 3" -> "(2*6) + 3" -> evaluated or formula string "12 + 3").
 * @param {string} formula
 * @returns {string}
 */
export function maximizeDiceFormula(formula) {
  const raw = String(formula || "").trim();
  if (!raw || raw === "0") return "0";
  return raw.replace(/(\d*)d(\d+)/gi, (_match, countStr, sidesStr) => {
    const count = countStr ? Math.max(0, Math.floor(Number(countStr))) : 1;
    const sides = Math.max(1, Math.floor(Number(sidesStr)));
    return String(count * sides);
  });
}

/**
 * Build a critical-hit damage formula respecting the chosen `critDamageMode` house rule.
 * @param {string} baseFormula  Damage formula without precision/sneak dice (e.g. "1d8 + 4").
 * @param {number} [multiplier] Critical multiplier (e.g. 2, 3, 4).
 * @param {"standard"|"maxBase"|"maxAll"|"doubleTotal"} [mode]
 * @returns {string}
 */
export function buildCriticalDamageFormula(baseFormula, multiplier = 2, mode = "standard") {
  const core = String(baseFormula || "").trim();
  const mult = Math.max(1, Math.floor(Number(multiplier) || 1));
  if (!core || core === "0") return "0";
  if (mult <= 1) return core;

  if (mode === "maxBase") {
    const maxed = maximizeDiceFormula(core);
    const extra = Array.from({ length: mult - 1 }, () => `(${core})`).join(" + ");
    return `(${maxed}) + ${extra}`;
  }
  if (mode === "maxAll") {
    const maxed = maximizeDiceFormula(core);
    return Array.from({ length: mult }, () => `(${maxed})`).join(" + ");
  }
  if (mode === "doubleTotal") {
    return `(${core}) * ${mult}`;
  }
  return Array.from({ length: mult }, () => `(${core})`).join(" + ");
}

/**
 * Compute the negative HP threshold at which a living creature dies.
 * @param {{ conScore?: number, level?: number, hpMax?: number, rule?: string }} [opts]
 * @returns {number}
 */
export function computeDeathThreshold({ conScore = 10, level = 1, hpMax = 0, rule = "neg10" } = {}) {
  if (rule === "negCon") {
    const con = Math.max(1, Math.floor(Number(conScore) || 10));
    return -con;
  }
  if (rule === "neg10MinusLevel") {
    const lvl = Math.max(1, Math.floor(Number(level) || 1));
    return -(10 + lvl);
  }
  if (rule === "negHalfMax") {
    const max = Math.max(0, Math.floor(Number(hpMax) || 0));
    return -Math.max(10, Math.floor(max / 2));
  }
  return -10;
}

/**
 * Determine whether `level` grants a general character feat (after level 1).
 * @param {number} level
 * @param {"every3"|"odd"|"every2"} [progression]
 * @returns {boolean}
 */
export function isGeneralFeatLevel(level, progression = "every3") {
  const lvl = Math.floor(Number(level) || 0);
  if (lvl <= 1) return lvl === 1;
  if (progression === "odd") return lvl % 2 === 1;
  if (progression === "every2") return lvl % 2 === 0;
  return lvl % 3 === 0;
}

/** Level 1 is already included in the starting feat budget. */
export function additionalGeneralFeats(level, progression = "every3") {
  const lvl = Math.floor(Number(level));
  if (!Number.isFinite(lvl) || lvl < 2) return 0;
  if (progression === "odd") return Math.floor((lvl - 1) / 2);
  return Math.floor(lvl / (progression === "every2" ? 2 : 3));
}

/**
 * Compute the Hit Die roll formula for leveling up under a house rule.
 * @param {string|number} hitDie  e.g. "d8" or 8
 * @param {"standard"|"max"|"reroll1"|"minHalf"} [hpRule]
 * @returns {string}
 */
export function levelUpHpRollFormula(hitDie, hpRule = "standard") {
  const sides = Math.max(2, Math.floor(Number(String(hitDie ?? "8").replace(/^d/i, "")) || 8));
  if (hpRule === "reroll1") return `1d${sides}r1`;
  return `1d${sides}`;
}

/**
 * Adjust a rolled Hit Die result under the `levelUpHpRule` house rule.
 * @param {number} rolled
 * @param {number} hitDieSides
 * @param {"standard"|"max"|"reroll1"|"minHalf"} [hpRule]
 * @returns {number}
 */
export function applyLevelUpHpRollFloor(rolled, hitDieSides, hpRule = "standard") {
  const sides = Math.max(2, Math.floor(Number(hitDieSides) || 8));
  const val = Math.max(1, Math.floor(Number(rolled) || 1));
  if (hpRule === "max") return sides;
  if (hpRule === "minHalf") return Math.max(val, Math.floor(sides / 2) + 1);
  return val;
}

/**
 * Compute natural overnight healing HP recovered.
 * @param {{ level?: number, conMod?: number, hpMax?: number, care?: boolean, rule?: string }} [opts]
 * @returns {number}
 */
export function computeNaturalRestHealing({ level = 1, conMod = 0, hpMax = 0, care = false, rule = "raw" } = {}) {
  const lvl = Math.max(1, Math.floor(Number(level) || 1));
  const mult = care ? 2 : 1;
  if (rule === "full") return Math.max(1, Math.floor(Number(hpMax) || lvl));
  if (rule === "double") return lvl * 2 * mult;
  if (rule === "levelPlusCon") return Math.max(1, lvl + Math.floor(Number(conMod) || 0)) * mult;
  return lvl * mult;
}

/**
 * Compute expanded critical threat range, respecting whether Keen & Improved Critical stack.
 * @param {number} baseThreat
 * @param {{ keen?: boolean, improvedCritical?: boolean, stack?: boolean }} [opts]
 * @returns {number}
 */
export function computeThreatRange(baseThreat, { keen = false, improvedCritical = false, stack = false } = {}) {
  let doublings = 0;
  if (keen) doublings += 1;
  if (improvedCritical) doublings += 1;
  if (!stack && doublings > 1) doublings = 1;
  return expandedThreat(baseThreat, doublings);
}

/**
 * Compute multiclass XP penalty, respecting the `noMulticlassXpPenalty` house rule.
 */
export function computeMulticlassXpPenalty(classes, favored = "", { disabled = false } = {}) {
  if (disabled) return { percent: 0, counted: [] };
  return multiclassXpPenalty(classes, favored);
}

/**
 * Evaluate natural 20 / natural 1 modifier & flavor label for skill / ability checks.
 * @param {number} natural
 * @param {"none"|"auto"|"plusMinus10"} [rule]
 * @returns {{ bonus: number, label: string, cssClass: string }}
 */
export function evaluateSkillNaturalRoll(natural, rule = "none") {
  const nat = Math.floor(Number(natural) || 0);
  if (rule === "auto") {
    if (nat === 20) return { bonus: 0, label: "Natural 20 — Automatic Success!", cssClass: "cts-cf-tag--crit" };
    if (nat === 1) return { bonus: 0, label: "Natural 1 — Automatic Failure!", cssClass: "cts-cf-tag--fumble" };
  } else if (rule === "plusMinus10") {
    if (nat === 20) return { bonus: 10, label: "Natural 20 (+10 house rule)", cssClass: "cts-cf-tag--crit" };
    if (nat === 1) return { bonus: -10, label: "Natural 1 (−10 house rule)", cssClass: "cts-cf-tag--fumble" };
  }
  return { bonus: 0, label: "", cssClass: "" };
}

/**
 * Build the initiative roll formula using the chosen initiative die.
 * @param {number} initTotal
 * @param {"1d20"|"2d10"|"1d10"} [die]
 * @returns {string}
 */
export function buildHouseRuleInitiativeFormula(initTotal = 0, die = "1d20") {
  const baseDie = INIT_DICE.has(die) ? die : "1d20";
  const mod = Math.trunc(Number(initTotal) || 0);
  if (mod === 0) return baseDie;
  return mod > 0 ? `${baseDie} + ${mod}` : `${baseDie} - ${Math.abs(mod)}`;
}

/**
 * Combine a typed numeric bonus with an existing bucket value.
 * In RAW 3.5e, positive typed bonuses do not stack (keep the highest) while penalties always stack.
 * When `stackAll` is true, all positive and negative modifiers stack additively.
 * @param {number} current
 * @param {number} incoming
 * @param {{ stackAll?: boolean }} [opts]
 * @returns {number}
 */
export function combineTypedBonus(current, incoming, { stackAll = false } = {}) {
  const cur = Math.trunc(Number(current) || 0);
  const val = Math.trunc(Number(incoming) || 0);
  if (!val) return cur;
  if (stackAll || val < 0) return cur + val;
  return cur > 0 ? Math.max(cur, val) : cur + val;
}

/** Bonus types that always stack with themselves in RAW 3.5e SRD. */
export const ALWAYS_STACKING_BONUS_TYPES = new Set(["", "untyped", "dodge", "circumstance"]);

/** Standard 3.5e SRD bonus types for buff editing UIs. */
export const BONUS_TYPE_LABELS = Object.freeze({
  "": "Untyped (stacks)",
  enhancement: "Enhancement",
  morale: "Morale",
  size: "Size",
  sacred: "Sacred",
  profane: "Profane",
  luck: "Luck",
  insight: "Insight",
  alchemical: "Alchemical",
  competence: "Competence",
  resistance: "Resistance",
  inherent: "Inherent",
  racial: "Racial",
  deflection: "Deflection",
  armor: "Armor",
  shield: "Shield",
  natural: "Natural armor",
  dodge: "Dodge (stacks)",
  circumstance: "Circumstance (stacks)",
});

/**
 * Normalize a bonus type string to a canonical lowercase key.
 * @param {string | null | undefined} raw
 * @returns {string}
 */
export function normalizeBonusType(raw) {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!s || s === "none" || s === "untyped") return "";
  if (s === "natural armor") return "natural";
  return s;
}

/**
 * Create a lightweight accumulator for 3.5e SRD typed bonuses keyed by target stat.
 * - Penalties (value < 0) always stack.
 * - Untyped, dodge, and circumstance bonuses stack (when from different sources).
 * - Other named positive bonus types keep only the highest value per type per target.
 * - When `stackAll` is true, every modifier stacks additively.
 *
 * @param {{ stackAll?: boolean }} [opts]
 */
export function createTypedBonusPool({ stackAll = false } = {}) {
  /** @type {Map<string, { additive: number, typed: Map<string, number> }>} */
  const buckets = new Map();

  function add(target, rawValue, rawType = "") {
    const val = Math.trunc(Number(rawValue) || 0);
    if (!val) return;
    let bucket = buckets.get(target);
    if (!bucket) {
      bucket = { additive: 0, typed: new Map() };
      buckets.set(target, bucket);
    }
    const type = normalizeBonusType(rawType);
    if (stackAll || val < 0 || ALWAYS_STACKING_BONUS_TYPES.has(type)) {
      bucket.additive += val;
    } else {
      const prev = bucket.typed.get(type) ?? 0;
      if (val > prev) bucket.typed.set(type, val);
    }
  }

  function total(target) {
    const bucket = buckets.get(target);
    if (!bucket) return 0;
    let sum = bucket.additive;
    for (const v of bucket.typed.values()) sum += v;
    return sum;
  }

  return { add, total };
}

/**
 * Compute integer percentages summing to 100 for `count` items (largest shares first).
 * @param {number} count
 * @returns {number[]}
 */
export function equalPercentages(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 0) return [];
  const base = Math.floor(100 / n);
  let rem = 100 - base * n;
  return Array.from({ length: n }, () => base + (rem-- > 0 ? 1 : 0));
}

/**
 * Pathfinder 1e Character Advancement tables (CRB Table 3-1), Levels 1..20.
 */
const PF1_XP_TABLES = Object.freeze({
  pf1Fast: [
    0, 1300, 3300, 6000, 10000, 15000, 23000, 34000, 50000, 71000,
    105000, 145000, 210000, 295000, 425000, 600000, 850000, 1200000, 1700000, 2400000,
  ],
  pf1Medium: [
    0, 2000, 5000, 9000, 15000, 23000, 35000, 51000, 75000, 105000,
    155000, 220000, 315000, 445000, 635000, 890000, 1300000, 1800000, 2550000, 3600000,
  ],
  pf1Slow: [
    0, 3000, 7500, 14000, 23000, 35000, 53000, 77000, 115000, 160000,
    235000, 330000, 475000, 665000, 955000, 1350000, 1900000, 2700000, 3850000, 5350000,
  ],
});

export const XP_CURVE_LABELS = Object.freeze({
  d35: "3.5e SRD",
  pf1Fast: "Pathfinder 1e — Fast",
  pf1Medium: "Pathfinder 1e — Medium",
  pf1Slow: "Pathfinder 1e — Slow",
});

/** Pathfinder 1e flat monster XP by CR (CRB Table 12-2). */
const PF1_CR_XP = Object.freeze({
  "1/10": 50, "1/8": 50, "1/6": 65, "1/4": 100, "1/3": 135, "1/2": 200,
  1: 400, 2: 600, 3: 800, 4: 1200, 5: 1600, 6: 2400, 7: 3200, 8: 4800, 9: 6400, 10: 9600,
  11: 12800, 12: 19200, 13: 25600, 14: 38400, 15: 51200, 16: 76800, 17: 102400, 18: 153600, 19: 204800, 20: 307200,
  21: 409600, 22: 614400, 23: 819200, 24: 1228800, 25: 1638400,
});

const PF1_CR_XP_DECIMAL = [
  [0.125, 50],
  [1 / 6, 65],
  [0.16, 65],
  [0.17, 65],
  [0.25, 100],
  [1 / 3, 135],
  [0.33, 135],
  [0.5, 200],
];

/**
 * Whether an NPC's stored `system.details.xpValue` represents an explicit custom
 * XP override rather than an unset/default value.
 * Packed SRD monsters and legacy actors store `0` as the uninitialized default,
 * so `0`, `null`, `undefined`, and `""` all fall back to CR-derived flat XP.
 * @param {unknown} raw
 * @returns {boolean}
 */
export function hasExplicitNpcXp(raw) {
  if (raw === undefined || raw === null || raw === "") return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0;
}

/**
 * Parse a CR string or number (including fractions like "1/4") into a numeric value.
 * Returns `null` if blank or invalid.
 * @param {unknown} cr
 * @returns {number | null}
 */
export function parseCrNumber(cr) {
  const key = String(cr ?? "").trim();
  if (!key) return null;
  if (key.includes("/")) {
    const [numStr, denStr] = key.split("/");
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
    return null;
  }
  const n = Number(key);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Compute an NPC's next CR string after gaining a class level (+1 CR per level;
 * fractional or zero CRs advance to CR 1).
 * @param {unknown} currentCr
 * @param {number} [newTotalLevel=1]
 * @param {{ isFreeLevel1?: boolean }} [opts]
 * @returns {string}
 */
export function advanceNpcCrForLevelUp(currentCr, newTotalLevel = 1, { isFreeLevel1 = false } = {}) {
  const lvl = Math.max(1, Math.floor(Number(newTotalLevel) || 1));
  const parsed = parseCrNumber(currentCr);
  if (parsed === null || parsed <= 0) return String(lvl);
  if (isFreeLevel1 && parsed >= 1) return String(Math.floor(parsed));
  if (parsed < 1) return "1";
  return String(Math.floor(parsed) + 1);
}

/**
 * Resolve a monster's flat XP value from CR using the selected XP curve.
 * Uses Pathfinder 1e Table 12-2 for PF1e curves, and core 3.5e SRD CR XP for `d35`.
 * @param {string|number} cr
 * @param {"d35"|"pf1Fast"|"pf1Medium"|"pf1Slow"} [curve="d35"]
 * @returns {number}
 */
export function monsterXpForCr(cr, curve = "d35") {
  if (!String(curve || "").startsWith("pf1")) {
    return experienceForCr(cr);
  }
  const key = String(cr ?? "").trim();
  if (!key) return 0;
  if (PF1_CR_XP[key] != null) return PF1_CR_XP[key];
  const raw = Number(key);
  if (Number.isFinite(raw) && raw > 0 && raw < 1) {
    for (const [val, xp] of PF1_CR_XP_DECIMAL) {
      if (Math.abs(raw - val) < 0.015) return xp;
    }
  }
  const n = Math.floor(raw);
  if (n >= 1 && n <= 25) return PF1_CR_XP[n];
  if (n > 25) {
    // Doubles every +2 CR
    const steps = Math.floor((n - 24) / 2);
    const base = n % 2 === 0 ? PF1_CR_XP[24] : PF1_CR_XP[25];
    return base * (2 ** steps);
  }
  return 0;
}

/**
 * Per-class XP multiplier based on active class count (level >= 1).
 * 1 class = 1.0x, 2 = 1.5x, 3 = 2.0x, 4 = 2.5x, ...
 * @param {number} activeClassCount
 * @param {boolean} [enabled=false]
 * @returns {number}
 */
export function computeClassCountXpMultiplier(activeClassCount, enabled = false) {
  if (!enabled) return 1;
  const n = Math.max(1, Math.floor(Number(activeClassCount) || 1));
  return 1 + 0.5 * (n - 1);
}

/**
 * XP cost to unlock an additional class (Level 0 -> Level 1).
 * First class (`existingClassCount === 0`) is always free (0 XP).
 * With `base = 500`: 1st additional (2nd class) = 500, 2nd = 1000, 3rd = 1500, ...
 * @param {number} existingClassCount  Number of classes already held (excluding pending free Commoner 0).
 * @param {number} [base=0]
 * @returns {number}
 */
export function computeClassUnlockCost(existingClassCount, base = 0) {
  const b = Math.max(0, Math.floor(Number(base) || 0));
  const count = Math.max(0, Math.floor(Number(existingClassCount) || 0));
  if (b <= 0 || count <= 0) return 0;
  return b * count;
}

/**
 * Total cumulative XP required to reach `level` under the chosen XP curve and multiplier.
 * @param {number} level
 * @param {"d35"|"pf1Fast"|"pf1Medium"|"pf1Slow"} [curve="d35"]
 * @param {number} [multiplier=1]
 * @returns {number}
 */
export function xpRequiredForCurve(level, curve = "d35", multiplier = 1) {
  const n = Math.floor(Number(level) || 1);
  if (n <= 1) return 0;
  const mult = Number.isFinite(Number(multiplier)) && Number(multiplier) > 0 ? Number(multiplier) : 1;
  const pfTable = PF1_XP_TABLES[curve];
  let base;
  if (pfTable) {
    if (n <= 20) {
      base = pfTable[n - 1];
    } else {
      // Continue PF1e doubling-every-2-levels curve above 20
      const extra = n - 20;
      base = Math.round((pfTable[19] * (Math.SQRT2 ** extra)) / 50000) * 50000;
    }
  } else {
    base = xpRequiredForLevel(n);
  }
  return Math.round(base * mult);
}

/**
 * Cumulative XP required to advance from `currentLevel` to `currentLevel + 1`.
 * @param {number} currentLevel
 * @param {"d35"|"pf1Fast"|"pf1Medium"|"pf1Slow"} [curve="d35"]
 * @param {number} [multiplier=1]
 * @returns {number}
 */
export function xpToReachNextLevelForCurve(currentLevel, curve = "d35", multiplier = 1) {
  return xpRequiredForCurve(Math.floor(Number(currentLevel) || 1) + 1, curve, multiplier);
}

/**
 * XP table level used for advancement. ECL 0 (Zero to Hero) still looks up as level 1.
 * @param {number} ecl
 * @returns {number}
 */
export function xpLevelFromEcl(ecl) {
  return Math.max(1, Math.floor(Number(ecl) || 1));
}

function clampXpPercent(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function evenPercentagesOf(count, budget) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const total = Math.max(0, Math.min(100, Math.round(Number(budget) || 0)));
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  let rem = total - base * n;
  return Array.from({ length: n }, () => base + (rem-- > 0 ? 1 : 0));
}

/**
 * Normalize per-class XP split percentages for display and distribution.
 * - If all classes have unset `xpPercent`, they are split evenly across the
 *   leveling budget (`100 - laPercent`).
 * - If some classes have explicit `xpPercent` and others are unset, the remaining
 *   leveling budget is split evenly among the unset classes.
 * - Explicit values are clamped to integers in `0..100` without forcing them to sum
 *   to 100 (so the UI can display when a custom split does not total 100%).
 * - `laPercent` is an explicit LA-buyoff share. Unallocated percentage after class
 *   shares and LA buyoff goes to the Spell & Crafting Pool.
 *
 * @param {Array<{ id?: string, _id?: string, name?: string, level?: number, xp?: number, xpPercent?: number|string|null, unlockXp?: number|string|null, trained?: boolean }>} classes
 * @param {{ xpCurve?: string, classXpCountMultiplier?: boolean, classUnlockXpBase?: number, laPercent?: number }} [opts]
 */
export function normalizeClassXpSplits(classes = [], opts = {}) {
  const list = Array.isArray(classes) ? classes.filter(Boolean) : [];
  const xpCurve = XP_CURVES.has(opts?.xpCurve) ? opts.xpCurve : "d35";
  const useMult = Boolean(opts?.classXpCountMultiplier);
  const unlockBase = Math.max(0, Math.floor(Number(opts?.classUnlockXpBase) || 0));
  const laPercent = clampXpPercent(opts?.laPercent, 0);

  if (!list.length) {
    const poolPercent = Math.max(0, 100 - laPercent);
    return {
      rows: [],
      totalPercent: 0,
      laPercent,
      allocatedPercent: laPercent,
      poolPercent,
      isBalanced: laPercent === 100,
      isOverAllocated: false,
      xpCurve,
      multiplier: 1,
      activeClassCount: 0,
    };
  }

  const activeClassCount = list.filter((c) => Math.max(0, Math.floor(Number(c.level ?? c.system?.level) || 0)) >= 1).length;
  const multiplier = computeClassCountXpMultiplier(activeClassCount, useMult);
  let apprenticeIdx = 0;

  const parsed = list.map((c, idx) => {
    const raw = c.xpPercent ?? c.system?.xpPercent;
    const isExplicit = raw !== undefined && raw !== null && raw !== "" && Number.isFinite(Number(raw));
    const explicitVal = isExplicit ? Math.max(0, Math.min(100, Math.round(Number(raw)))) : null;
    const level = Math.max(0, Math.floor(Number(c.level ?? c.system?.level) || 0));
    const xp = Math.max(0, Math.floor(Number(c.xp ?? c.system?.xp) || 0));
    const isCharacter = Boolean(c.isCharacter);
    const isApprentice = !isCharacter && level === 0;
    const ecl = isCharacter
      ? xpLevelFromEcl(c.ecl ?? level)
      : Math.max(1, level);
    let unlockXp = 0;
    let xpNext = 0;
    let ready = false;
    if (isApprentice) {
      const rawUnlock = c.unlockXp ?? c.system?.unlockXp;
      const hasExplicitUnlock = rawUnlock !== undefined && rawUnlock !== null && rawUnlock !== "" && Number.isFinite(Number(rawUnlock));
      unlockXp = hasExplicitUnlock
        ? Math.max(0, Math.floor(Number(rawUnlock)))
        : computeClassUnlockCost(activeClassCount + apprenticeIdx, unlockBase);
      apprenticeIdx += 1;
      xpNext = unlockXp;
      ready = xpNext > 0 ? xp >= xpNext : Boolean(c.trained ?? c.system?.trained);
    } else {
      xpNext = xpToReachNextLevelForCurve(isCharacter ? ecl : Math.max(1, level), xpCurve, isCharacter ? 1 : multiplier);
      ready = xpNext > 0 && xp >= xpNext;
    }
    return {
      id: String(c.id ?? c._id ?? `class-${idx}`),
      name: String(c.name || "Class"),
      level,
      ecl: isCharacter ? ecl : level,
      xp,
      xpNext,
      unlockXp,
      isApprentice,
      trained: Boolean(c.trained ?? c.system?.trained ?? level >= 1),
      isExplicit,
      explicitVal,
      ready,
    };
  });

  const unset = parsed.filter((p) => !p.isExplicit);
  const levelingBudget = Math.max(0, 100 - laPercent);
  if (unset.length === parsed.length) {
    const eq = evenPercentagesOf(parsed.length, levelingBudget);
    parsed.forEach((p, i) => { p.percent = eq[i]; });
  } else if (unset.length > 0) {
    const sumDefined = parsed.reduce((s, p) => s + (p.isExplicit ? p.explicitVal : 0), 0);
    const remaining = Math.max(0, levelingBudget - sumDefined);
    const shares = evenPercentagesOf(unset.length, remaining);
    let unsetIdx = 0;
    for (const p of parsed) {
      p.percent = p.isExplicit ? p.explicitVal : shares[unsetIdx++];
    }
  } else {
    for (const p of parsed) p.percent = p.explicitVal;
  }

  const rows = parsed.map(({ explicitVal: _unused, ...rest }) => rest);
  const totalPercent = rows.reduce((s, r) => s + r.percent, 0);
  const allocatedPercent = totalPercent + laPercent;
  const poolPercent = Math.max(0, 100 - allocatedPercent);
  const isOverAllocated = allocatedPercent > 100;
  return {
    rows,
    totalPercent,
    laPercent,
    allocatedPercent,
    poolPercent,
    isBalanced: allocatedPercent === 100,
    isOverAllocated,
    xpCurve,
    multiplier,
    activeClassCount,
  };
}

/**
 * Split an incoming XP award across classes according to their configured percentages,
 * using the largest-remainder method so no XP is lost to rounding.
 * - `opts.laPercent` routes that share into LA buyoff (`laGained`).
 * - When class + LA percentages total `<= 100%`, any remaining share is routed into
 *   the character's Spell & Crafting XP pool (`poolGained`).
 * - When class + LA percentages exceed `100%`, they are normalized proportionally to `100%`
 *   (with `poolGained = 0`) so XP is never duplicated or silently discarded.
 *
 * @param {number} amount
 * @param {Array<{ id?: string, _id?: string, name?: string, level?: number, xp?: number, xpPercent?: number|string|null, unlockXp?: number|string|null }>} classes
 * @param {{ xpCurve?: string, classXpCountMultiplier?: boolean, classUnlockXpBase?: number, laPercent?: number, laXp?: number }} [opts]
 */
export function splitXpByClassPercentage(amount, classes = [], opts = {}) {
  const gain = Math.max(0, Math.floor(Number(amount) || 0));
  const prevLaXp = Math.max(0, Math.floor(Number(opts?.laXp) || 0));
  const { rows, totalPercent, laPercent, allocatedPercent, poolPercent, isBalanced, isOverAllocated } = normalizeClassXpSplits(classes, opts);
  const emptyAllocations = rows.map((r) => ({
    id: r.id,
    name: r.name,
    level: r.level,
    prevXp: r.xp,
    gained: 0,
    newXp: r.xp,
    xpNext: r.xpNext,
    percent: r.percent,
    isApprentice: r.isApprentice,
    leveledUp: false,
  }));
  if (gain <= 0) {
    return {
      allocations: emptyAllocations,
      poolGained: 0,
      poolPercent,
      laGained: 0,
      laPercent,
      prevLaXp,
      newLaXp: prevLaXp,
      classAllocated: 0,
      totalAllocated: 0,
      totalPercent,
      allocatedPercent,
      isBalanced,
      isOverAllocated,
    };
  }

  const divisor = isOverAllocated ? Math.max(1, allocatedPercent) : 100;
  const buckets = rows.map((r, index) => {
    const raw = (gain * r.percent) / divisor;
    const floored = Math.floor(raw);
    return { index, kind: "class", weight: r.percent, row: r, floored, frac: raw - floored };
  });
  let laBucket = null;
  if (laPercent > 0) {
    const raw = (gain * laPercent) / divisor;
    const floored = Math.floor(raw);
    laBucket = { index: rows.length, kind: "la", weight: laPercent, row: null, floored, frac: raw - floored };
    buckets.push(laBucket);
  }
  let poolBucket = null;
  if (!isOverAllocated && poolPercent > 0) {
    const raw = (gain * poolPercent) / divisor;
    const floored = Math.floor(raw);
    poolBucket = { index: rows.length + 1, kind: "pool", weight: poolPercent, row: null, floored, frac: raw - floored };
    buckets.push(poolBucket);
  }

  if (!buckets.length) {
    return {
      allocations: emptyAllocations,
      poolGained: 0,
      poolPercent,
      laGained: 0,
      laPercent,
      prevLaXp,
      newLaXp: prevLaXp,
      classAllocated: 0,
      totalAllocated: 0,
      totalPercent,
      allocatedPercent,
      isBalanced,
      isOverAllocated,
    };
  }

  let remainder = gain - buckets.reduce((s, e) => s + e.floored, 0);
  if (remainder > 0) {
    const kindRank = { class: 0, la: 1, pool: 2 };
    const order = [...buckets].sort((a, b) => {
      if (b.frac !== a.frac) return b.frac - a.frac;
      if (b.weight !== a.weight) return b.weight - a.weight;
      if (kindRank[a.kind] !== kindRank[b.kind]) return kindRank[a.kind] - kindRank[b.kind];
      return a.index - b.index;
    });
    for (let i = 0; i < remainder && i < order.length; i++) {
      order[i].floored += 1;
    }
  }

  const allocations = buckets
    .filter((b) => b.kind === "class")
    .map(({ row, floored }) => {
      const newXp = row.xp + floored;
      return {
        id: row.id,
        name: row.name,
        level: row.level,
        prevXp: row.xp,
        gained: floored,
        newXp,
        xpNext: row.xpNext,
        percent: row.percent,
        isApprentice: row.isApprentice,
        leveledUp: floored > 0 && row.xpNext > 0 && newXp >= row.xpNext,
      };
    });

  const classAllocated = allocations.reduce((s, a) => s + a.gained, 0);
  const poolGained = poolBucket ? poolBucket.floored : 0;
  const laGained = laBucket ? laBucket.floored : 0;

  return {
    allocations,
    poolGained,
    poolPercent,
    laGained,
    laPercent,
    prevLaXp,
    newLaXp: prevLaXp + laGained,
    classAllocated,
    totalAllocated: classAllocated + poolGained + laGained,
    totalPercent,
    allocatedPercent,
    isBalanced,
    isOverAllocated,
  };
}

/**
 * Determine which classes (if any) have enough individual XP to advance a level
 * (including Level 0 apprentice classes that have met their unlock XP cost).
 * @param {Array<object>} classes
 * @param {{ xpCurve?: string, classXpCountMultiplier?: boolean, classUnlockXpBase?: number }} [opts]
 */
export function getClassLevelUpStatus(classes = [], opts = {}) {
  const { rows } = normalizeClassXpSplits(classes, opts);
  const readyClasses = rows
    .filter((r) => r.ready)
    .map((r) => ({
      id: r.id,
      name: r.name,
      level: r.level,
      xp: r.xp,
      xpNext: r.xpNext,
      isApprentice: r.isApprentice,
    }));
  return { readyClasses, anyReady: readyClasses.length > 0 };
}

/**
 * Build the per-class XP advancement reference table (Levels 1..maxLevel)
 * for the selected XP curve and class-count multiplier.
 * @param {number} [maxLevel=20]
 * @param {{ curve?: string, multiplier?: number }} [opts]
 * @returns {Array<{ level: number, xpRequired: number, xpFormatted: string, xpDelta: number, xpDeltaFormatted: string }>}
 */
export function buildClassXpTable(maxLevel = 20, { curve = "d35", multiplier = 1 } = {}) {
  const cap = Math.max(1, Math.min(40, Math.floor(Number(maxLevel) || 20)));
  const rows = [];
  for (let level = 1; level <= cap; level++) {
    const xpRequired = xpRequiredForCurve(level, curve, multiplier);
    const prev = level > 1 ? xpRequiredForCurve(level - 1, curve, multiplier) : 0;
    const xpDelta = Math.max(0, xpRequired - prev);
    rows.push({
      level,
      xpRequired,
      xpFormatted: xpRequired.toLocaleString("en-US"),
      xpDelta,
      xpDeltaFormatted: xpDelta.toLocaleString("en-US"),
    });
  }
  return rows;
}
