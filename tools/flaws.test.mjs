import assert from "node:assert/strict";
import {
  UA_OGL_FLAWS,
  computeFeatSlotBudget,
  evaluateFlawEligibility,
  isFlawItem,
  isFlawType,
  normalizeMaxFlaws,
  slowFlawSpeed,
  totalAbilityModifier,
} from "../module/helpers/flaws.mjs";
import { analyzeFeats } from "../module/helpers/table-combat.mjs";
import { buildWeaponDerived } from "../module/helpers/combat-rules.mjs";
import { mergeChoiceListsWithWorld } from "../module/helpers/spell-list.mjs";

// 13 Unearthed Arcana OGL flaws
assert.equal(UA_OGL_FLAWS.length, 13);
const names = new Set(UA_OGL_FLAWS.map((f) => f.name));
assert.equal(names.size, 13);
for (const flaw of UA_OGL_FLAWS) {
  assert.equal(flaw.featType, "flaw");
  assert.ok(flaw.source.includes("Unearthed Arcana"));
  assert.ok(flaw.description.includes("<p>"));
}

// isFlawType / isFlawItem
assert.equal(isFlawType("flaw"), true);
assert.equal(isFlawType("Flaw"), true);
assert.equal(isFlawType("flaw, general"), true);
assert.equal(isFlawType("general, Flaw"), true);
assert.equal(isFlawType("general"), false);
assert.equal(isFlawType("fighter"), false);
assert.equal(isFlawType("flawless"), false);
assert.equal(isFlawType(""), false);

assert.equal(isFlawItem({ type: "feat", system: { featType: "flaw" } }), true);
assert.equal(isFlawItem({ type: "feat", system: { featType: "General" } }), false);
assert.equal(isFlawItem({ type: "spell", system: { featType: "flaw" } }), false);
assert.equal(isFlawItem(null), false);

// normalizeMaxFlaws
assert.equal(normalizeMaxFlaws(undefined), 2);
assert.equal(normalizeMaxFlaws(null), 2);
assert.equal(normalizeMaxFlaws(""), 2);
assert.equal(normalizeMaxFlaws(0), 0);
assert.equal(normalizeMaxFlaws(2), 2);
assert.equal(normalizeMaxFlaws(3.9), 3);
assert.equal(normalizeMaxFlaws(-1), 0);
assert.equal(normalizeMaxFlaws(99), 10);

// computeFeatSlotBudget
assert.deepEqual(
  computeFeatSlotBudget({ isHuman: false, bonusFeatSlots: 0, flawCount: 0, maxFlaws: 2 }),
  { base: 1, bonus: 0, flawBonus: 0, total: 1 },
);
assert.deepEqual(
  computeFeatSlotBudget({ isHuman: true, bonusFeatSlots: 1, flawCount: 2, maxFlaws: 2 }),
  { base: 2, bonus: 1, flawBonus: 2, total: 5 },
);
assert.deepEqual(
  computeFeatSlotBudget({ isHuman: false, bonusFeatSlots: 0, flawCount: 3, maxFlaws: 2 }),
  { base: 1, bonus: 0, flawBonus: 2, total: 3 },
);
assert.deepEqual(
  computeFeatSlotBudget({ isHuman: false, bonusFeatSlots: 0, flawCount: 2, maxFlaws: 0 }),
  { base: 1, bonus: 0, flawBonus: 0, total: 1 },
);

// totalAbilityModifier
assert.equal(totalAbilityModifier({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }), 0);
assert.equal(totalAbilityModifier({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }), 2 + 2 + 1 + 1 + 0 - 1);
assert.equal(totalAbilityModifier({ str: 18, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }), 8);

// evaluateFlawEligibility
assert.equal(evaluateFlawEligibility("Frail", { abilities: { con: 4 } }).ok, true);
assert.equal(evaluateFlawEligibility("Frail", { abilities: { con: 3 } }).ok, false);

assert.equal(
  evaluateFlawEligibility("Pathetic", { abilities: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 } }).ok,
  true,
);
assert.equal(
  evaluateFlawEligibility("Pathetic", { abilities: { str: 18, dex: 14, con: 14, int: 10, wis: 10, cha: 10 } }).ok,
  false,
);

assert.equal(evaluateFlawEligibility("Slow", { baseSpeed: 30 }).ok, true);
assert.equal(evaluateFlawEligibility("Slow", { baseSpeed: 20 }).ok, true);
assert.equal(evaluateFlawEligibility("Slow", { baseSpeed: 15 }).ok, false);
assert.equal(evaluateFlawEligibility("Slow (Flaw)", { baseSpeed: 15 }).ok, false);

assert.equal(evaluateFlawEligibility("Weak Will", { abilities: { wis: 8 } }).ok, true);

// slowFlawSpeed (halved, round down to nearest 5 ft, min 5 ft)
assert.equal(slowFlawSpeed(40), 20);
assert.equal(slowFlawSpeed(30), 15);
assert.equal(slowFlawSpeed(25), 10);
assert.equal(slowFlawSpeed(20), 10);
assert.equal(slowFlawSpeed(15), 5);
assert.equal(slowFlawSpeed(5), 5);
assert.equal(slowFlawSpeed(0), 0);

// analyzeFeats detects all 13 UA flaws (including "(Flaw)" suffix)
const allFlawItems = UA_OGL_FLAWS.map((f) => ({
  type: "feat",
  name: f.name === "Inattentive" || f.name === "Slow" ? `${f.name} (Flaw)` : f.name,
  system: { featType: "flaw" },
}));
const profile = analyzeFeats(allFlawItems);
for (const key of [
  "flawFeeble",
  "flawFrail",
  "flawInattentive",
  "flawMeagerFortitude",
  "flawMurkyEyed",
  "flawNoncombatant",
  "flawPathetic",
  "flawPoorReflexes",
  "flawShaky",
  "flawSlow",
  "flawUnreactive",
  "flawVulnerable",
  "flawWeakWill",
]) {
  assert.equal(profile[key], true, `Expected ${key} to be true`);
}

// buildWeaponDerived separates melee (Noncombatant) and ranged (Shaky) penalties
const meleeBase = buildWeaponDerived({ weaponSubtype: "melee", proficient: true }, { bab: 4, strMod: 2 });
const meleeNoncomb = buildWeaponDerived(
  { weaponSubtype: "melee", proficient: true },
  { bab: 4, strMod: 2, meleeAttackPenalty: 2, rangedAttackPenalty: 2 },
);
assert.equal(meleeBase.attackBonuses[0] - meleeNoncomb.attackBonuses[0], 2);

const rangedBase = buildWeaponDerived({ weaponSubtype: "ranged", proficient: true }, { bab: 4, dexMod: 2 });
const rangedShaky = buildWeaponDerived(
  { weaponSubtype: "ranged", proficient: true },
  { bab: 4, dexMod: 2, meleeAttackPenalty: 5, rangedAttackPenalty: 2 },
);
assert.equal(rangedBase.attackBonuses[0] - rangedShaky.attackBonuses[0], 2);

// mergeChoiceListsWithWorld merges custom world feats/flaws and lets world override by name
const merged = mergeChoiceListsWithWorld(
  [
    { uuid: "pack.1", name: "Power Attack", type: "feat", system: { featType: "general" } },
    { uuid: "pack.2", name: "Weak Will", type: "feat", system: { featType: "flaw" } },
  ],
  [
    { uuid: "world.1", name: "Weak Will", type: "feat", system: { featType: "flaw" } },
    { uuid: "world.2", name: "Homebrew Flaw", type: "feat", system: { featType: "flaw" } },
  ],
);
assert.equal(merged.length, 3);
assert.equal(merged.find((d) => d.name === "Weak Will").uuid, "world.1");
assert.equal(isFlawItem(merged.find((d) => d.name === "Homebrew Flaw")), true);

console.log("flaws.test.mjs: all assertions passed");
