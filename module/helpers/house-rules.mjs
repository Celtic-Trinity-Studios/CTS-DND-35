/**
 * Pure D&D 3.5 House Rules catalog, normalization, presets, and mechanical helpers.
 * Zero Foundry globals so everything can be unit-tested directly with Node.
 */

import { multiclassXpPenalty, expandedThreat } from "./open-rules.mjs";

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

  // --- Character & Skills ---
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
 * Pure D&D 3.5 RAW baseline (used for "RAW" preset and counting active house rules).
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
    label: "D&D 3.5 RAW",
    description: "Strict 3.5e PHB rules — no crit/fumble tables, no flaws, standard multiclassing and skills.",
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
  const flankNum = Number(src.flankingBonus);
  const extraSpNum = Number(src.extraSkillPointsPerLevel);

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
 * Count how many house rules differ from strict D&D 3.5 RAW.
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
