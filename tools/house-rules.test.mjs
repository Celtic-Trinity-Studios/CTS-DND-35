import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_HOUSE_RULES,
  HOUSE_RULE_PRESETS,
  RAW_D35_RULES,
  advanceNpcCrForLevelUp,
  applyLevelUpHpRollFloor,
  buildClassXpTable,
  buildCriticalDamageFormula,
  buildHouseRuleInitiativeFormula,
  combineTypedBonus,
  computeClassCountXpMultiplier,
  computeClassUnlockCost,
  computeDeathThreshold,
  computeMulticlassXpPenalty,
  computeNaturalRestHealing,
  computeThreatRange,
  countActiveHouseRules,
  createTypedBonusPool,
  equalPercentages,
  evaluateSkillNaturalRoll,
  getClassLevelUpStatus,
  hasExplicitNpcXp,
  isGeneralFeatLevel,
  levelUpHpRollFormula,
  normalizeBonusType,
  maximizeDiceFormula,
  monsterXpForCr,
  normalizeClassXpSplits,
  normalizeHouseRules,
  normalizeItemWeightPercent,
  parseCrNumber,
  scaleItemWeightLb,
  splitXpByClassPercentage,
  xpLevelFromEcl,
  xpRequiredForCurve,
  xpToReachNextLevelForCurve,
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
assert.equal(getSkillPointCost(false, 0.5, { crossClassCost1: false }), 1);
assert.equal(getSkillPointCost(false, 1, { crossClassCost1: true }), 1);
assert.equal(getSkillPointCost(false, 1, { ableLearner: true }), 1);
assert.equal(getSkillPointCost(false, 2.5, { ableLearner: true }), 3);
assert.equal(getSkillRankCap(5, false, { crossClassFullCap: false }), 4);
assert.equal(getSkillRankCap(2, false, { crossClassFullCap: false }), 2.5);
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
assert.equal(DEFAULT_HOUSE_RULES.divineHealingWarlock, false);
assert.equal(normalizeHouseRules({ divineHealingWarlock: "true" }).divineHealingWarlock, true);
assert.equal(normalizeHouseRules({ stackAllBonuses: "true" }).stackAllBonuses, true);
assert.equal(normalizeHouseRules({ stackAllBonuses: "false" }).stackAllBonuses, false);
assert.equal(countActiveHouseRules({ ...RAW_D35_RULES, stackAllBonuses: true }), 1);

assert.equal(DEFAULT_HOUSE_RULES.itemWeightPercent, 100);
assert.equal(RAW_D35_RULES.itemWeightPercent, 100);
assert.equal(normalizeItemWeightPercent(undefined), 100);
assert.equal(normalizeItemWeightPercent("50"), 50);
assert.equal(normalizeItemWeightPercent(-4), 0);
assert.equal(normalizeItemWeightPercent(140), 100);
assert.equal(normalizeHouseRules({ itemWeightPercent: "25" }).itemWeightPercent, 25);
assert.equal(normalizeHouseRules({ itemWeightPercent: "" }).itemWeightPercent, 100);
assert.equal(scaleItemWeightLb(10, 100), 10);
assert.equal(scaleItemWeightLb(10, 50), 5);
assert.equal(scaleItemWeightLb(10, 0), 0);
assert.equal(scaleItemWeightLb(1, 25), 0.3);
assert.equal(countActiveHouseRules({ ...RAW_D35_RULES, itemWeightPercent: 50 }), 1);

assert.equal(combineTypedBonus(2, 3, { stackAll: false }), 3);
assert.equal(combineTypedBonus(3, 2, { stackAll: false }), 3);
assert.equal(combineTypedBonus(2, -1, { stackAll: false }), 1);
assert.equal(combineTypedBonus(-2, 3, { stackAll: false }), 1);
assert.equal(combineTypedBonus(2, 0, { stackAll: false }), 2);
assert.equal(combineTypedBonus(2, 3, { stackAll: true }), 5);
assert.equal(combineTypedBonus(3, 2, { stackAll: true }), 5);
assert.equal(combineTypedBonus(2, -1, { stackAll: true }), 1);
assert.equal(combineTypedBonus(-2, -3, { stackAll: true }), -5);

// --- Typed bonus pool (RAW vs stackAll) ---
assert.equal(normalizeBonusType("  Enhancement "), "enhancement");
assert.equal(normalizeBonusType("Untyped"), "");
assert.equal(normalizeBonusType("none"), "");
assert.equal(normalizeBonusType("natural armor"), "natural");

{
  // Bull's Strength (+4 enh) + Strength of Stone (+8 enh) + Divine Power (+6 enh) + Enlarge (+2 size) + Rage (+2 morale) + Reduce (-2 size pen)
  const rawPool = createTypedBonusPool({ stackAll: false });
  rawPool.add("str", 4, "enhancement");
  rawPool.add("str", 8, "enhancement");
  rawPool.add("str", 6, "enhancement");
  rawPool.add("str", 2, "size");
  rawPool.add("str", 4, "size"); // Righteous Might overlaps Enlarge
  rawPool.add("str", 2, "morale");
  rawPool.add("str", -2, "size"); // Penalties always stack
  rawPool.add("str", 1, ""); // Untyped stacks
  rawPool.add("str", 1, "untyped");
  // max(4,8,6)=8 + max(2,4)=4 + 2 morale - 2 penalty + 2 untyped = 14
  assert.equal(rawPool.total("str"), 14);
  assert.equal(rawPool.total("dex"), 0);

  // Dodge and circumstance always stack under RAW
  rawPool.add("ref", 1, "dodge");
  rawPool.add("ref", 2, "dodge");
  rawPool.add("ref", 1, "resistance");
  rawPool.add("ref", 2, "resistance");
  assert.equal(rawPool.total("ref"), 5); // 1 + 2 dodge + max(1,2) resistance

  // With stackAll: true, every positive and negative bonus adds
  const allPool = createTypedBonusPool({ stackAll: true });
  allPool.add("str", 4, "enhancement");
  allPool.add("str", 8, "enhancement");
  allPool.add("str", 2, "size");
  allPool.add("str", -2, "size");
  assert.equal(allPool.total("str"), 12);
}

assert.equal(skillTypedBonus({ circumstance: 1, masterwork: true }, { stackAll: false }).total, 2);
assert.equal(skillTypedBonus({ circumstance: 1, masterwork: true }, { stackAll: true }).total, 3);
assert.equal(buildWeaponDerived({ masterwork: true, enhancement: 1, proficient: true }, { bab: 0, stackAllBonuses: false }).attackBonuses[0], 1);
assert.equal(buildWeaponDerived({ masterwork: true, enhancement: 1, proficient: true }, { bab: 0, stackAllBonuses: true }).attackBonuses[0], 2);

// --- Separate XP & leveling per class ---
assert.equal(DEFAULT_HOUSE_RULES.classLevelXp, false);
assert.equal(RAW_D35_RULES.classLevelXp, false);
assert.equal(normalizeHouseRules({ classLevelXp: "true" }).classLevelXp, true);
assert.equal(countActiveHouseRules({ ...RAW_D35_RULES, classLevelXp: true }), 1);

assert.deepEqual(equalPercentages(0), []);
assert.deepEqual(equalPercentages(1), [100]);
assert.deepEqual(equalPercentages(2), [50, 50]);
assert.deepEqual(equalPercentages(3), [34, 33, 33]);

{
  // Unset percentages split evenly
  const norm = normalizeClassXpSplits([
    { id: "a", name: "Fighter", level: 2, xp: 1000 },
    { id: "b", name: "Wizard", level: 1, xp: 0 },
  ]);
  assert.equal(norm.totalPercent, 100);
  assert.equal(norm.isBalanced, true);
  assert.deepEqual(norm.rows.map((r) => r.percent), [50, 50]);
  assert.equal(norm.rows[0].xpNext, 3000);
  assert.equal(norm.rows[1].xpNext, 1000);
}

{
  // Partially set percentages allocate remaining to unset classes
  const norm = normalizeClassXpSplits([
    { id: "a", name: "Fighter", level: 2, xp: 0, xpPercent: 70 },
    { id: "b", name: "Wizard", level: 1, xp: 0 },
  ]);
  assert.deepEqual(norm.rows.map((r) => r.percent), [70, 30]);
  assert.equal(norm.isBalanced, true);
}

{
  // Largest-remainder split preserves total XP and detects individual class level-up
  const split = splitXpByClassPercentage(1000, [
    { id: "a", name: "Fighter", level: 1, xp: 500, xpPercent: 60 },
    { id: "b", name: "Wizard", level: 2, xp: 1000, xpPercent: 40 },
  ]);
  assert.equal(split.totalAllocated, 1000);
  assert.equal(split.allocations[0].gained, 600);
  assert.equal(split.allocations[0].newXp, 1100);
  assert.equal(split.allocations[0].leveledUp, true); // 1100 >= 1000 (lvl 1 -> 2)
  assert.equal(split.allocations[1].gained, 400);
  assert.equal(split.allocations[1].newXp, 1400);
  assert.equal(split.allocations[1].leveledUp, false); // 1400 < 3000 (lvl 2 -> 3)
}

{
  // Under-allocated percentages route the remainder into the Spell & Crafting Pool
  const split = splitXpByClassPercentage(100, [
    { id: "a", name: "Fighter", level: 1, xp: 0, xpPercent: 25 },
    { id: "b", name: "Wizard", level: 1, xp: 0, xpPercent: 25 },
  ]);
  assert.equal(split.isBalanced, false);
  assert.equal(split.isOverAllocated, false);
  assert.equal(split.totalPercent, 50);
  assert.equal(split.poolPercent, 50);
  assert.equal(split.classAllocated, 50);
  assert.equal(split.poolGained, 50);
  assert.equal(split.totalAllocated, 100);
  assert.deepEqual(split.allocations.map((a) => a.gained), [25, 25]);
}

{
  // Over-allocated percentages (> 100%) normalize proportionally with 0 to the pool
  const split = splitXpByClassPercentage(100, [
    { id: "a", name: "Fighter", level: 1, xp: 0, xpPercent: 60 },
    { id: "b", name: "Wizard", level: 1, xp: 0, xpPercent: 60 },
  ]);
  assert.equal(split.isOverAllocated, true);
  assert.equal(split.totalPercent, 120);
  assert.equal(split.poolPercent, 0);
  assert.equal(split.poolGained, 0);
  assert.equal(split.totalAllocated, 100);
  assert.deepEqual(split.allocations.map((a) => a.gained), [50, 50]);
}

{
  // Zero total explicit percent routes 100% into the Spell & Crafting Pool
  const split = splitXpByClassPercentage(500, [
    { id: "a", name: "Fighter", level: 1, xp: 0, xpPercent: 0 },
  ]);
  assert.equal(split.poolPercent, 100);
  assert.equal(split.poolGained, 500);
  assert.equal(split.totalAllocated, 500);
  assert.equal(split.allocations[0].gained, 0);
}

{
  // LA buyoff takes an explicit share; leftover still goes to the crafting pool
  const split = splitXpByClassPercentage(100, [
    { id: "a", name: "Fighter", level: 1, xp: 0, xpPercent: 50 },
    { id: "b", name: "Wizard", level: 1, xp: 0, xpPercent: 20 },
  ], { laPercent: 10, laXp: 40 });
  assert.equal(split.totalPercent, 70);
  assert.equal(split.laPercent, 10);
  assert.equal(split.poolPercent, 20);
  assert.equal(split.laGained, 10);
  assert.equal(split.newLaXp, 50);
  assert.equal(split.poolGained, 20);
  assert.equal(split.totalAllocated, 100);
  assert.deepEqual(split.allocations.map((a) => a.gained), [50, 20]);
}

{
  // Unset class shares split the remaining leveling budget after LA buyoff
  const norm = normalizeClassXpSplits([
    { id: "a", name: "Fighter", level: 1, xp: 0 },
    { id: "b", name: "Wizard", level: 1, xp: 0 },
  ], { laPercent: 20 });
  assert.deepEqual(norm.rows.map((r) => r.percent), [40, 40]);
  assert.equal(norm.laPercent, 20);
  assert.equal(norm.poolPercent, 0);
  assert.equal(norm.isBalanced, true);
}

{
  // Character-level XP rows are not treated as Level 0 apprentices
  const split = splitXpByClassPercentage(100, [
    { id: "__character__", name: "Character XP", level: 0, xp: 0, isCharacter: true },
  ], { laPercent: 25 });
  assert.equal(split.allocations[0].isApprentice, false);
  assert.equal(split.allocations[0].percent, 75);
  assert.equal(split.allocations[0].gained, 75);
  assert.equal(split.laGained, 25);
  assert.equal(split.poolGained, 0);
}

{
  // Rounding remainder with pool preserves total XP without loss
  const split = splitXpByClassPercentage(10, [
    { id: "a", name: "Fighter", level: 1, xp: 0, xpPercent: 33 },
    { id: "b", name: "Wizard", level: 1, xp: 0, xpPercent: 33 },
  ]);
  assert.equal(split.poolPercent, 34);
  assert.equal(split.totalAllocated, 10);
  assert.equal(split.allocations[0].gained + split.allocations[1].gained + split.poolGained, 10);
}

{
  // 3-way split of 100 XP with 34/33/33 sums cleanly to 100
  const split = splitXpByClassPercentage(100, [
    { id: "a", name: "Fighter", level: 1, xp: 0, xpPercent: 34 },
    { id: "b", name: "Rogue", level: 1, xp: 0, xpPercent: 33 },
    { id: "c", name: "Wizard", level: 1, xp: 0, xpPercent: 33 },
  ]);
  assert.equal(split.totalAllocated, 100);
  assert.deepEqual(split.allocations.map((a) => a.gained), [34, 33, 33]);
}

{
  // Ready-to-level-up status checks each class independently
  const status = getClassLevelUpStatus([
    { id: "a", name: "Fighter", system: { level: 2, xp: 2000 } },
    { id: "b", name: "Wizard", system: { level: 1, xp: 1000 } },
  ]);
  assert.equal(status.anyReady, true);
  assert.deepEqual(status.readyClasses.map((c) => c.name), ["Wizard"]);
}

{
  // Per-class XP advancement table matches 3.5e SRD Table 3-2
  const table = buildClassXpTable(20);
  assert.equal(table.length, 20);
  assert.equal(table[0].level, 1);
  assert.equal(table[0].xpRequired, 0);
  assert.equal(table[0].xpDelta, 0);
  assert.equal(table[1].level, 2);
  assert.equal(table[1].xpRequired, 1000);
  assert.equal(table[1].xpDelta, 1000);
  assert.equal(table[19].level, 20);
  assert.equal(table[19].xpRequired, 190000);
  assert.equal(table[19].xpFormatted, "190,000");
}

{
  // PC character sheet, class tab, and preloader wire up actor-class-xp partial & tables
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const pcSheet = fs.readFileSync(path.join(rootDir, "templates/actor/actor-character-sheet.hbs"), "utf8");
  const classTab = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-class-tab.hbs"), "utf8");
  const classXpPartial = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-class-xp.hbs"), "utf8");
  const templatesMjs = fs.readFileSync(path.join(rootDir, "module/helpers/templates.mjs"), "utf8");
  const actorSheetJs = fs.readFileSync(path.join(rootDir, "module/sheets/actor-sheet.mjs"), "utf8");

  assert.ok(pcSheet.includes("actor-class-xp.hbs"), "PC sheet must render actor-class-xp.hbs");
  assert.ok(pcSheet.includes('data-tab="xp-split"'), "PC sheet must provide dedicated XP Split tab");
  assert.ok(!/\{\{#if classLevelXp\}\}\s*<a class="item cts-xp-split-tab-item"/.test(pcSheet), "XP Split tab must stay available when class-level XP is off");
  assert.ok(templatesMjs.includes("actor-class-xp.hbs"), "templates.mjs must preload actor-class-xp.hbs");
  assert.ok(classXpPartial.includes("cts-class-xp-pct-input"), "XP Split partial must include XP % input");
  assert.ok(classXpPartial.includes("cts-class-xp-pct-step"), "XP Split partial must include +/- step buttons");
  assert.ok(classXpPartial.includes("cts-spell-crafting-pool-input"), "XP Split partial must include Spell & Crafting Pool input");
  assert.ok(classXpPartial.includes("cts-la-buyoff-pct-input"), "XP Split partial must include LA buyoff percentage");
  assert.ok(classXpPartial.includes("cts-la-buyoff-xp-input"), "XP Split partial must include LA buyoff XP");
  assert.ok(classXpPartial.includes("cts-character-xp-pct-input"), "XP Split partial must include character XP share when class-level XP is off");
  assert.ok(classXpPartial.includes("cts-class-xp-ref-grid"), "XP Split partial must include 1-20 XP table");
  assert.ok(classTab.includes("cts-class-tab-xp-box"), "class tab must include per-class XP box");
  assert.ok(classTab.includes("cts-class-xp-share-link"), "class tab must link to XP Split tab");
  assert.ok(!classTab.includes("cts-class-xp-pct-input"), "class tab must not embed editable XP share input");
  assert.ok(classTab.includes("cts-class-xp-ref-grid"), "class tab must include 1-20 XP table");
  assert.match(actorSheetJs, /cts-class-xp-award-input.*[\s\S]{0,80}stopPropagation/);

  // Only GMs can edit XP boxes or add XP; players can still adjust XP share percentages
  const featuresPartial = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-features.hbs"), "utf8");
  const identityPartial = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-identity.hbs"), "utf8");
  const npcSheet = fs.readFileSync(path.join(rootDir, "templates/actor/actor-npc-sheet.hbs"), "utf8");
  assert.ok(npcSheet.includes('data-tab="xp-split"'), "NPC sheet must provide dedicated XP Split tab");
  assert.ok(!/\{\{#if classLevelXp\}\}\s*<a class="item cts-xp-split-tab-item"/.test(npcSheet), "NPC XP Split tab must stay available when class-level XP is off");
  assert.match(actorSheetJs, /context\.canEditXp\s*=\s*Boolean\(this\.isEditable\s*&&\s*game\.user\?\.isGM\)/);
  assert.match(pcSheet, /\{\{#if canEditXp\}\}[\s\S]*?cts-class-xp-award-input[\s\S]*?cts-class-xp-award-btn/);
  assert.match(pcSheet, /name="system\.details\.level\.xp"[^>]*\{\{#unless canEditXp\}\}disabled/);
  assert.match(classTab, /class="cts-class-xp-input"[^>]*\{\{#unless @root\.canEditXp\}\}disabled/);
  assert.match(classXpPartial, /class="cts-class-xp-input"[^>]*\{\{#unless @root\.canEditXp\}\}disabled/);
  assert.match(classXpPartial, /cts-spell-crafting-pool-input[^>]*\{\{#unless canEditXp\}\}disabled/);
  assert.match(classXpPartial, /cts-la-buyoff-xp-input[^>]*\{\{#unless canEditXp\}\}disabled/);
  assert.match(classXpPartial, /cts-character-xp-input[^>]*\{\{#unless canEditXp\}\}disabled/);
  assert.match(classXpPartial, /\{\{#if canEditXp\}\}[\s\S]*?cts-class-xp-award-wrap/);
  assert.match(classXpPartial, /class="cts-class-xp-pct-input"[^>]*\{\{#unless @root\.editable\}\}disabled/);
  assert.match(classXpPartial, /cts-la-buyoff-pct-input[^>]*\{\{#unless editable\}\}disabled/);
  assert.match(featuresPartial, /class="cts-class-xp-input"[^>]*\{\{#unless @root\.canEditXp\}\}disabled/);
  assert.match(featuresPartial, /\{\{#if canEditXp\}\}[\s\S]*?cts-class-xp-award-wrap/);
  assert.match(identityPartial, /name="system\.details\.laBuyoffXp"[^>]*\{\{#unless canEditXp\}\}disabled/);
  assert.match(npcSheet, /name="system\.details\.xpValue"[^>]*\{\{#unless canEditXp\}\}disabled/);
  assert.match(actorSheetJs, /html\.on\("change",\s*"\.cts-class-xp-input"[\s\S]{0,120}!game\.user\?\.isGM/);
  assert.match(actorSheetJs, /html\.on\("change",\s*"\.cts-spell-crafting-pool-input"[\s\S]{0,120}!game\.user\?\.isGM/);
  assert.match(actorSheetJs, /html\.on\("change",\s*"\.cts-la-buyoff-xp-input"[\s\S]{0,120}!game\.user\?\.isGM/);
  assert.match(actorSheetJs, /html\.on\("change",\s*"\.cts-character-xp-input"[\s\S]{0,120}!game\.user\?\.isGM/);
  assert.match(actorSheetJs, /html\.on\("click",\s*"\.cts-class-xp-award-btn"[\s\S]{0,120}!game\.user\?\.isGM/);
  assert.match(actorSheetJs, /html\.on\("keydown",\s*"\.cts-class-xp-award-input"[\s\S]{0,160}!game\.user\?\.isGM/);
  assert.match(actorSheetJs, /_updateObject[\s\S]{0,400}!game\.user\?\.isGM[\s\S]{0,300}delete updateData\.system\.details\.level\.xp/);
}

{
  // PF1e XP curves, monster flat XP, class-count multiplier, and unlock cost
  assert.equal(DEFAULT_HOUSE_RULES.xpCurve, "d35");
  assert.equal(DEFAULT_HOUSE_RULES.classXpCountMultiplier, false);
  assert.equal(DEFAULT_HOUSE_RULES.classUnlockXpBase, 0);
  assert.equal(DEFAULT_HOUSE_RULES.requireTrainerForNewClass, false);
  assert.equal(normalizeHouseRules({ xpCurve: "pf1Medium", classUnlockXpBase: "500" }).xpCurve, "pf1Medium");
  assert.equal(normalizeHouseRules({ xpCurve: "bogus" }).xpCurve, "d35");

  assert.equal(xpRequiredForCurve(2, "d35"), 1000);
  assert.equal(xpRequiredForCurve(2, "pf1Fast"), 1300);
  assert.equal(xpRequiredForCurve(2, "pf1Medium"), 2000);
  assert.equal(xpRequiredForCurve(2, "pf1Slow"), 3000);
  assert.equal(xpRequiredForCurve(20, "pf1Medium"), 3600000);
  assert.equal(xpToReachNextLevelForCurve(1, "pf1Medium", 1.5), 3000);
  assert.equal(xpLevelFromEcl(4), 4);
  assert.equal(xpRequiredForCurve(4, "d35"), 6000);
  assert.equal(xpToReachNextLevelForCurve(4, "d35"), 10000);

{
  const halfDragon = normalizeClassXpSplits([
    { id: "__character__", name: "Character XP", level: 1, ecl: 4, xp: 6000, isCharacter: true },
  ]);
  assert.equal(halfDragon.rows[0].xpNext, 10000);
  assert.equal(halfDragon.rows[0].ready, false);
  assert.equal(halfDragon.rows[0].ecl, 4);
}

  assert.equal(monsterXpForCr("1/3", "d35"), 100);
  assert.equal(monsterXpForCr("1/3", "pf1Medium"), 135);
  assert.equal(monsterXpForCr(1, "pf1Medium"), 400);
  assert.equal(monsterXpForCr(5, "pf1Fast"), 1600);
  assert.equal(monsterXpForCr(20, "pf1Slow"), 307200);
  assert.equal(monsterXpForCr(27, "pf1Medium"), 3276800);

  assert.equal(hasExplicitNpcXp(undefined), false);
  assert.equal(hasExplicitNpcXp(null), false);
  assert.equal(hasExplicitNpcXp(""), false);
  assert.equal(hasExplicitNpcXp(0), false);
  assert.equal(hasExplicitNpcXp("0"), false);
  assert.equal(hasExplicitNpcXp(-10), false);
  assert.equal(hasExplicitNpcXp(NaN), false);
  assert.equal(hasExplicitNpcXp(100), true);
  assert.equal(hasExplicitNpcXp("250"), true);

  assert.equal(parseCrNumber("1/4"), 0.25);
  assert.equal(parseCrNumber("1/2"), 0.5);
  assert.equal(parseCrNumber("3"), 3);
  assert.equal(parseCrNumber(0), 0);
  assert.equal(parseCrNumber(""), null);
  assert.equal(parseCrNumber("1/0"), null);

  assert.equal(advanceNpcCrForLevelUp("1/4", 1), "1");
  assert.equal(advanceNpcCrForLevelUp("1/2", 1), "1");
  assert.equal(advanceNpcCrForLevelUp("0", 1), "1");
  assert.equal(advanceNpcCrForLevelUp("", 3), "3");
  assert.equal(advanceNpcCrForLevelUp("1", 2), "2");
  assert.equal(advanceNpcCrForLevelUp("5", 1), "6");
  assert.equal(advanceNpcCrForLevelUp("20", 1), "21");
  assert.equal(advanceNpcCrForLevelUp("1", 1, { isFreeLevel1: true }), "1");
  assert.equal(advanceNpcCrForLevelUp("1/4", 1, { isFreeLevel1: true }), "1");

  assert.equal(computeClassCountXpMultiplier(1, true), 1);
  assert.equal(computeClassCountXpMultiplier(2, true), 1.5);
  assert.equal(computeClassCountXpMultiplier(3, true), 2);
  assert.equal(computeClassCountXpMultiplier(4, true), 2.5);
  assert.equal(computeClassCountXpMultiplier(4, false), 1);

  assert.equal(computeClassUnlockCost(0, 500), 0); // 1st class free
  assert.equal(computeClassUnlockCost(1, 500), 500); // 1st additional (2nd class)
  assert.equal(computeClassUnlockCost(2, 500), 1000); // 2nd additional (3rd class)
  assert.equal(computeClassUnlockCost(3, 500), 1500); // 3rd additional (4th class)
  assert.equal(computeClassUnlockCost(3, 0), 0);

  // Multiplier applies to active (lvl >= 1) classes; apprentice (lvl 0) does not inflate multiplier
  const norm = normalizeClassXpSplits(
    [
      { id: "a", name: "Fighter", level: 2, xp: 5000, xpPercent: 50 },
      { id: "b", name: "Wizard", level: 1, xp: 2000, xpPercent: 30 },
      { id: "c", name: "Rogue", level: 0, xp: 800, xpPercent: 20, unlockXp: 1000, trained: true },
    ],
    { xpCurve: "pf1Medium", classXpCountMultiplier: true, classUnlockXpBase: 500 }
  );
  assert.equal(norm.activeClassCount, 2);
  assert.equal(norm.multiplier, 1.5);
  assert.equal(norm.rows[0].xpNext, 7500); // PF1e Med lvl 3 (5000) * 1.5
  assert.equal(norm.rows[1].xpNext, 3000); // PF1e Med lvl 2 (2000) * 1.5
  assert.equal(norm.rows[2].isApprentice, true);
  assert.equal(norm.rows[2].xpNext, 1000); // unlock cost NOT multiplied
  assert.equal(norm.rows[2].ready, false);

  const split = splitXpByClassPercentage(
    1000,
    [
      { id: "a", name: "Fighter", level: 2, xp: 5000, xpPercent: 80 },
      { id: "c", name: "Rogue", level: 0, xp: 800, xpPercent: 20, unlockXp: 1000, trained: true },
    ],
    { xpCurve: "pf1Medium", classXpCountMultiplier: true, classUnlockXpBase: 500 }
  );
  assert.equal(split.allocations[1].gained, 200);
  assert.equal(split.allocations[1].newXp, 1000);
  assert.equal(split.allocations[1].leveledUp, true);

  const pfTable = buildClassXpTable(20, { curve: "pf1Medium", multiplier: 1.5 });
  assert.equal(pfTable[1].xpRequired, 3000);
  assert.equal(pfTable[1].xpFormatted, "3,000");
}

console.log("house-rules tests passed");
