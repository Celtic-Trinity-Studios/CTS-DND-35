import assert from "node:assert/strict";
import {
  DEFAULT_HOUSE_RULES,
  HOUSE_RULE_PRESETS,
  RAW_D35_RULES,
  applyLevelUpHpRollFloor,
  buildCriticalDamageFormula,
  buildHouseRuleInitiativeFormula,
  combineTypedBonus,
  computeDeathThreshold,
  computeMulticlassXpPenalty,
  computeNaturalRestHealing,
  computeThreatRange,
  countActiveHouseRules,
  evaluateSkillNaturalRoll,
  isGeneralFeatLevel,
  levelUpHpRollFormula,
  maximizeDiceFormula,
  normalizeHouseRules,
} from "../module/helpers/house-rules.mjs";
import { computeVitalityFromHp } from "../module/helpers/status-effects.mjs";
import { getSkillPointCost, getSkillRankCap } from "../module/helpers/progression-rules.mjs";
import { itemCreation, naturalHealing, skillTypedBonus } from "../module/helpers/phb-rest.mjs";
import { buildWeaponDerived } from "../module/helpers/combat-rules.mjs";
import { resolveTargetDefenseForAttack } from "../module/helpers/crit-fumble.mjs";

// --- Normalization & presets ---
assert.equal(countActiveHouseRules(RAW_D35_RULES), 0);
assert.ok(countActiveHouseRules(DEFAULT_HOUSE_RULES) > 0);
assert.ok(countActiveHouseRules(HOUSE_RULE_PRESETS.modern.values) > countActiveHouseRules(DEFAULT_HOUSE_RULES));

{
  const norm = normalizeHouseRules({
    flankingBonus: 99,
    maxFlaws: 12,
    critDamageMode: "bogus",
    nat20AutoCrit: "false",
    critConfirmDrawsTable: "true",
    initiativeDie: "2d10",
  });
  assert.equal(norm.flankingBonus, 2);
  assert.equal(norm.maxFlaws, 4);
  assert.equal(norm.critDamageMode, "standard");
  assert.equal(norm.nat20AutoCrit, false);
  assert.equal(norm.critConfirmDrawsTable, true);
  assert.equal(norm.initiativeDie, "2d10");
}

// --- Critical damage modes ---
assert.equal(maximizeDiceFormula("1d8 + 4"), "8 + 4");
assert.equal(maximizeDiceFormula("2d6 + 3"), "12 + 3");
assert.equal(maximizeDiceFormula("d12"), "12");
assert.equal(buildCriticalDamageFormula("1d8 + 4", 2, "standard"), "(1d8 + 4) + (1d8 + 4)");
assert.equal(buildCriticalDamageFormula("1d8 + 4", 2, "maxBase"), "(8 + 4) + (1d8 + 4)");
assert.equal(buildCriticalDamageFormula("1d8 + 4", 3, "maxBase"), "(8 + 4) + (1d8 + 4) + (1d8 + 4)");
assert.equal(buildCriticalDamageFormula("1d8 + 4", 2, "maxAll"), "(8 + 4) + (8 + 4)");
assert.equal(buildCriticalDamageFormula("1d8 + 4", 2, "doubleTotal"), "(1d8 + 4) * 2");

// --- Death threshold ---
assert.equal(computeDeathThreshold({ conScore: 16, rule: "neg10" }), -10);
assert.equal(computeDeathThreshold({ conScore: 16, rule: "negCon" }), -16);
assert.equal(computeDeathThreshold({ level: 7, rule: "neg10MinusLevel" }), -17);
assert.equal(computeDeathThreshold({ hpMax: 60, rule: "negHalfMax" }), -30);
assert.equal(computeDeathThreshold({ hpMax: 10, rule: "negHalfMax" }), -10);
assert.equal(computeVitalityFromHp({ hpValue: -12, hpMax: 40, deathThreshold: -16 }).vitality, "dying");
assert.equal(computeVitalityFromHp({ hpValue: -16, hpMax: 40, deathThreshold: -16 }).vitality, "dead");

// --- Feat progression ---
assert.equal(isGeneralFeatLevel(3, "every3"), true);
assert.equal(isGeneralFeatLevel(5, "every3"), false);
assert.equal(isGeneralFeatLevel(6, "every3"), true);
assert.equal(isGeneralFeatLevel(3, "odd"), true);
assert.equal(isGeneralFeatLevel(5, "odd"), true);
assert.equal(isGeneralFeatLevel(6, "odd"), false);
assert.equal(isGeneralFeatLevel(2, "every2"), true);
assert.equal(isGeneralFeatLevel(4, "every2"), true);
assert.equal(isGeneralFeatLevel(5, "every2"), false);

// --- Skills ---
assert.equal(getSkillPointCost(false, 1, { crossClassCost1: false }), 2);
assert.equal(getSkillPointCost(false, 1, { crossClassCost1: true }), 1);
assert.equal(getSkillRankCap(5, false, { crossClassFullCap: false }), 4);
assert.equal(getSkillRankCap(5, false, { crossClassFullCap: true }), 8);

// --- Level-up HP ---
assert.equal(levelUpHpRollFormula("d10", "standard"), "1d10");
assert.equal(levelUpHpRollFormula("d10", "reroll1"), "1d10r1");
assert.equal(applyLevelUpHpRollFloor(2, 10, "standard"), 2);
assert.equal(applyLevelUpHpRollFloor(2, 10, "minHalf"), 6);
assert.equal(applyLevelUpHpRollFloor(2, 10, "max"), 10);

// --- Keen & Improved Critical stacking ---
assert.equal(computeThreatRange(19, { keen: true, improvedCritical: true, stack: false }), 17);
assert.equal(computeThreatRange(19, { keen: true, improvedCritical: true, stack: true }), 13);

// --- Multiclass XP penalty ---
const classes = [
  { name: "Fighter", level: 5 },
  { name: "Rogue", level: 1 },
];
assert.equal(computeMulticlassXpPenalty(classes, "", { disabled: false }).percent, 20);
assert.equal(computeMulticlassXpPenalty(classes, "", { disabled: true }).percent, 0);

// --- Critting undead/constructs ---
const undead = { details: { creatureType: "Undead" }, attributes: { ac: { normal: 14 } } };
assert.equal(resolveTargetDefenseForAttack(undead, {}, { crittingUndeadConstructs: false }).critImmune, true);
assert.equal(resolveTargetDefenseForAttack(undead, {}, { crittingUndeadConstructs: true }).critImmune, false);
const ooze = { details: { creatureType: "Ooze" }, attributes: { ac: { normal: 10 } } };
assert.equal(resolveTargetDefenseForAttack(ooze, {}, { crittingUndeadConstructs: true }).critImmune, true);

// --- Rest healing & item creation ---
assert.equal(computeNaturalRestHealing({ level: 4, conMod: 3, hpMax: 40, rule: "raw" }), 4);
assert.equal(computeNaturalRestHealing({ level: 4, conMod: 3, hpMax: 40, rule: "double" }), 8);
assert.equal(computeNaturalRestHealing({ level: 4, conMod: 3, hpMax: 40, rule: "levelPlusCon" }), 7);
assert.equal(computeNaturalRestHealing({ level: 4, conMod: 3, hpMax: 40, rule: "full" }), 40);
assert.equal(naturalHealing(4, false, { rule: "double" }).hp, 8);
assert.equal(itemCreation(1000, { ignoreXp: false }).xp, 40);
assert.equal(itemCreation(1000, { ignoreXp: true }).xp, 0);

// --- Skill nat 20/1 & initiative die ---
assert.equal(evaluateSkillNaturalRoll(20, "none").label, "");
assert.equal(evaluateSkillNaturalRoll(20, "auto").bonus, 0);
assert.ok(evaluateSkillNaturalRoll(20, "auto").label.includes("Automatic Success"));
assert.equal(evaluateSkillNaturalRoll(20, "plusMinus10").bonus, 10);
assert.equal(evaluateSkillNaturalRoll(1, "plusMinus10").bonus, -10);
assert.equal(buildHouseRuleInitiativeFormula(3, "1d20"), "1d20 + 3");
assert.equal(buildHouseRuleInitiativeFormula(3, "2d10"), "2d10 + 3");
assert.equal(buildHouseRuleInitiativeFormula(-2, "1d10"), "1d10 - 2");

// --- All bonuses stack ---
assert.equal(DEFAULT_HOUSE_RULES.stackAllBonuses, false);
assert.equal(RAW_D35_RULES.stackAllBonuses, false);
assert.equal(normalizeHouseRules({ stackAllBonuses: "true" }).stackAllBonuses, true);
assert.equal(normalizeHouseRules({ stackAllBonuses: "false" }).stackAllBonuses, false);
assert.equal(countActiveHouseRules({ ...RAW_D35_RULES, stackAllBonuses: true }), 1);

assert.equal(combineTypedBonus(2, 3, { stackAll: false }), 3);
assert.equal(combineTypedBonus(3, 2, { stackAll: false }), 3);
assert.equal(combineTypedBonus(2, -1, { stackAll: false }), 1);
assert.equal(combineTypedBonus(-2, 3, { stackAll: false }), 1);
assert.equal(combineTypedBonus(2, 0, { stackAll: false }), 2);
assert.equal(combineTypedBonus(2, 3, { stackAll: true }), 5);
assert.equal(combineTypedBonus(3, 2, { stackAll: true }), 5);
assert.equal(combineTypedBonus(2, -1, { stackAll: true }), 1);
assert.equal(combineTypedBonus(-2, -3, { stackAll: true }), -5);

assert.equal(skillTypedBonus({ circumstance: 1, masterwork: true }, { stackAll: false }).total, 2);
assert.equal(skillTypedBonus({ circumstance: 1, masterwork: true }, { stackAll: true }).total, 3);
assert.equal(buildWeaponDerived({ masterwork: true, enhancement: 1, proficient: true }, { bab: 0, stackAllBonuses: false }).attackBonuses[0], 1);
assert.equal(buildWeaponDerived({ masterwork: true, enhancement: 1, proficient: true }, { bab: 0, stackAllBonuses: true }).attackBonuses[0], 2);

console.log("house-rules tests passed");
