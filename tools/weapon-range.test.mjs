import assert from "node:assert/strict";
import { collectAvailableAttacks, isAttackOutOfReach } from "../module/helpers/combat-resolution.mjs";
import { analyzeFeats, weaponChosen } from "../module/helpers/table-combat.mjs";
import { collectActorItemBonuses } from "../module/helpers/item-bonuses.mjs";
import { evaluateFeatPrerequisites } from "../module/helpers/progression-rules.mjs";
import { featNeedsChoice } from "../module/helpers/feat-choices.mjs";
import { reachFtForAoo } from "../module/helpers/aoo-provoke.mjs";
import {
  resolveAttackCombatRange,
  threateningReachFt,
  weaponMeleeReach,
  wieldsTwoWeaponsOrDouble,
} from "../module/helpers/weapon-range.mjs";

const actor = {
  items: [],
  system: { traits: { reachFt: 5, size: "med" } },
};

const chain = { name: "Spiked Chain", type: "weapon", system: { weaponSubtype: "melee", equipped: true } };
const commaChain = { name: "Chain, spiked", type: "weapon", system: { weaponSubtype: "melee", equipped: true } };
const glaive = { name: "Glaive", type: "weapon", system: { weaponSubtype: "melee", equipped: true } };
const dagger = { name: "Dagger", type: "weapon", system: { weaponSubtype: "melee", equipped: true, range: { value: 10 } } };
const longbow = { name: "Longbow", type: "weapon", system: { weaponSubtype: "ranged", equipped: true, range: { value: 100 }, rangeIncrements: 1 } };

assert.equal(weaponMeleeReach(actor, chain).reachFt, 10);
assert.equal(weaponMeleeReach(actor, chain).minReachFt, 0);
assert.equal(weaponMeleeReach(actor, commaChain).reachFt, 10);
assert.equal(weaponMeleeReach(actor, glaive).reachFt, 10);
assert.equal(weaponMeleeReach(actor, glaive).minReachFt, 10);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 10, reachFt: 10, minReachFt: 0 }), false);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 5, reachFt: 10, minReachFt: 10 }), true);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 15, reachFt: 10 }), true);

const thrownDagger = resolveAttackCombatRange(actor, dagger, { distanceFt: 20, isRanged: false });
assert.equal(thrownDagger.thrownFromMelee, true);
assert.equal(thrownDagger.rangeFt, 50);
assert.equal(resolveAttackCombatRange(actor, dagger, { distanceFt: 5, isRanged: false }).thrownFromMelee, false);
assert.equal(resolveAttackCombatRange(actor, longbow, { distanceFt: 250, isRanged: true }).rangeFt, 1000);
assert.equal(isAttackOutOfReach({ isRanged: true, distanceFt: 60, rangeFt: 50 }), true);

const chainActor = {
  items: [{
    id: "chain",
    name: "Spiked Chain",
    type: "weapon",
    system: {
      weaponSubtype: "melee",
      equipped: true,
      derived: { attackBonuses: [6], attackLabel: "+6", damageFormula: "2d4", damageType: "piercing", threat: 20, multiplier: 2, notes: [] },
    },
  }],
  system: { traits: { reachFt: 5, size: "med" }, abilities: { str: { mod: 2 }, dex: { mod: 1 } }, attributes: { bab: { total: 4 }, combat: {} } },
};
const chainAttacks = collectAvailableAttacks(chainActor, { distanceFt: 10 });
const chainRow = chainAttacks.find((row) => row.id === "chain");
assert.equal(chainRow.reachFt, 10);
assert.equal(chainRow.minReachFt, 0);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 10, reachFt: chainRow.reachFt, minReachFt: chainRow.minReachFt }), false);

const bowActor = {
  items: [{
    id: "bow",
    name: "Longbow",
    type: "weapon",
    system: {
      weaponSubtype: "ranged",
      equipped: true,
      range: { value: 100 },
      rangeIncrements: 1,
      derived: { attackBonuses: [5], attackLabel: "+5", damageFormula: "1d8", damageType: "piercing", threat: 20, multiplier: 3, notes: [] },
    },
  }],
  system: { traits: { reachFt: 5 }, abilities: { str: { mod: 0 }, dex: { mod: 2 } }, attributes: { bab: { total: 3 }, combat: {} } },
};
const bowRow = collectAvailableAttacks(bowActor, { distanceFt: 250 }).find((row) => row.id === "bow");
assert.equal(bowRow.rangeFt, 1000);
assert.equal(bowRow.attackBonuses[0], 1);
assert.equal(isAttackOutOfReach({ isRanged: true, distanceFt: 250, rangeFt: bowRow.rangeFt }), false);
assert.equal(isAttackOutOfReach({ isRanged: true, distanceFt: 1100, rangeFt: bowRow.rangeFt }), true);

assert.equal(threateningReachFt({ ...chainActor, items: chainActor.items }), 10);
assert.equal(reachFtForAoo({ ...chainActor, items: chainActor.items }), 10);
assert.equal(threateningReachFt({
  items: [{ name: "Whip", type: "weapon", system: { equipped: true } }],
  system: { traits: { reachFt: 5 } },
}), 5);

assert.equal(weaponChosen("Spiked Chain", ["Chain, spiked"]), true);
assert.equal(weaponChosen("Chain, spiked", ["Spiked Chain"]), true);
assert.equal(weaponChosen("Masterwork Spiked Chain", ["spiked chain"]), true);

const focusFeats = analyzeFeats([
  { type: "feature", name: "Weapon Focus (Spiked Chain)", system: { selection: "Spiked Chain" } },
  { type: "feat", name: "Two-Weapon Defense", system: {} },
]);
assert.deepEqual(focusFeats.weaponFocus, ["spiked chain"]);
assert.equal(focusFeats.twoWeaponDefense, true);
assert.equal(featNeedsChoice({ type: "feature", name: "Skill Focus", system: {} }), true);
assert.equal(featNeedsChoice({ type: "feature", name: "Skill Focus (Listen)", system: { selection: "Listen" } }), false);

const skillFocus = collectActorItemBonuses([
  { type: "feature", name: "Skill Focus", system: { selection: "Listen", description: "" } },
]);
assert.equal(skillFocus.skills.lis, 3);

assert.equal(wieldsTwoWeaponsOrDouble([
  { type: "weapon", name: "Katana", system: { equipped: true, weaponSubtype: "melee" } },
  { type: "weapon", name: "Wakizashi", system: { equipped: true, weaponSubtype: "melee" } },
]), true);
assert.equal(wieldsTwoWeaponsOrDouble([
  { type: "weapon", name: "Longsword", system: { equipped: true, weaponSubtype: "melee" } },
]), false);

const lowFort = evaluateFeatPrerequisites({
  prereqText: "",
  featName: "Giant's Toughness",
  abilities: {},
  bab: 6,
  totalLevel: 8,
  knownFeatNames: new Set(),
  allFeatNames: [],
  actor: { system: { attributes: { savingThrows: { fort: { baseUsed: 2, total: 9 } } } } },
});
assert.equal(lowFort.ok, false);
assert.match(lowFort.reasons.join(" "), /Base Fort save \+8/);

const highFort = evaluateFeatPrerequisites({
  prereqText: "Base Fort save bonus +8",
  featName: "Giant's Toughness",
  abilities: {},
  bab: 12,
  totalLevel: 16,
  knownFeatNames: new Set(),
  allFeatNames: [],
  actor: { system: { attributes: { savingThrows: { fort: { baseUsed: 8, total: 12 } } } } },
});
assert.equal(highFort.ok, true, highFort.reasons.join("; "));

console.log("weapon range tests passed");
