import assert from "node:assert/strict";
import {
  damagePartsForAttack,
  describeDamageRoll,
  describeRollTerm,
  mitigationSteps,
  resolveAttackDamage,
  resolveEnergyDamage,
} from "../module/helpers/damage-breakdown.mjs";
import { applyEnergyToDamage } from "../module/helpers/combat-rules.mjs";
import { resolveIncomingDamage } from "../module/helpers/combat-resolution.mjs";
import { buildWarlockAttackRows, HIDEOUS_BLOW_ATTACK_ID } from "../module/helpers/warlock-blast.mjs";

const roll = {
  total: 8,
  terms: [
    { number: 1, faces: 8, results: [{ result: 5, active: true }] },
    { operator: "+" },
    { number: 3 },
  ],
};
assert.equal(describeDamageRoll(roll, { formula: "1d8 + 3", total: 8 }), "1d8 [5] + 3 = 8");
assert.equal(describeDamageRoll(null, { formula: "1d8 + 3", total: 8, manual: true }), "manual 1d8 + 3 = 8");

const greatswordDie = (first, second) => ({
  number: 2,
  faces: 6,
  results: [{ result: first, active: true }, { result: second, active: true }],
});
const critCopy = (first, second, bonus) => ({
  term: `2d6 + ${bonus}`,
  expression: `(2d6 + ${bonus})`,
  roll: {
    terms: [greatswordDie(first, second), { operator: "+" }, { number: bonus }],
  },
});
const critRoll = {
  total: 15,
  terms: [critCopy(4, 3, 1), { operator: "+" }, critCopy(2, 4, 1)],
};
assert.equal(describeRollTerm(critRoll.terms[0]), "(2d6 [4, 3] + 1)");
assert.equal(
  describeDamageRoll(critRoll, { formula: "(2d6 + 1) + (2d6 + 1)", total: 15 }),
  "(2d6 [4, 3] + 1) + (2d6 [2, 4] + 1) = 15",
);
assert.equal(
  describeDamageRoll({
    total: 16,
    terms: [critCopy(5, 2, 1), { operator: "*" }, { number: 2 }],
  }, { formula: "(2d6 + 1) * 2", total: 16 }),
  "(2d6 [5, 2] + 1) * 2 = 16",
);

const vulnerable = applyEnergyToDamage(10, "fire", { vulnerable: { fire: true }, resist: { fire: 4 } });
assert.equal(vulnerable.afterVulnerability, 15);
assert.equal(vulnerable.amount, 11);
assert.equal(vulnerable.vulnerable, true);
assert.equal(vulnerable.resistance, 4);

const immune = applyEnergyToDamage(12, "cold", { immune: { cold: true } });
assert.equal(immune.amount, 0);
assert.equal(immune.immune, true);

const defense = {
  dr: [{ amount: 5, bypass: "magic" }],
  energy: { resist: { fire: 10 }, vulnerable: { fire: true }, immune: {} },
};
const fire = resolveIncomingDamage({ rawAmount: 10, damageType: "fire", derived: { magic: true }, targetDefense: defense });
assert.equal(fire.energy.afterVulnerability, 15);
assert.equal(fire.finalAmount, 5);
assert.deepEqual(mitigationSteps(fire), [
  "Fire vulnerability: 10 → 15",
  "Fire resistance 10: 15 → 5",
]);

const weapon = resolveAttackDamage({
  parts: [
    { label: "Longsword", formula: "1d8 + 3", detail: "1d8 [5] + 3 = 8", rolled: 8, damageType: "slashing", derived: { magic: false }, group: "weapon" },
    { label: "Sneak attack", formula: "2d6", detail: "2d6 [3, 4] = 7", rolled: 7, damageType: "slashing", derived: { magic: false }, group: "weapon" },
  ],
  targetDefense: { dr: [{ amount: 5, bypass: "magic" }], energy: {} },
});
assert.equal(weapon.finalAmount, 10);
assert.match(weapon.breakdown, /Longsword 1d8 \[5\] \+ 3 = 8 slashing/);
assert.match(weapon.breakdown, /Sneak attack 2d6 \[3, 4\] = 7 slashing/);
assert.match(weapon.breakdown, /DR 5\/magic: 15 → 10/);
assert.match(weapon.breakdown, /Total 10/);

const mixed = resolveAttackDamage({
  parts: [
    { label: "Unarmed Strike", detail: "1d3 [2] + 1 = 3", rolled: 3, damageType: "bludgeoning", derived: { magic: false }, ignoreDr: false, group: "weapon" },
    { label: "Eldritch blast", detail: "1d6 [6] = 6", rolled: 6, damageType: "", derived: { ignoreDr: true, magic: true }, ignoreDr: true, group: "blast" },
  ],
  targetDefense: { dr: [{ amount: 5, bypass: "—" }], energy: {} },
});
assert.equal(mixed.finalAmount, 6);
assert.match(mixed.breakdown, /DR 5\/—: 3 → 0/);
assert.match(mixed.breakdown, /Eldritch blast 1d6 \[6\] = 6/);
assert.match(mixed.breakdown, /Total 6/);

const spell = resolveEnergyDamage({
  rolled: 16,
  damageType: "fire",
  energy: { resist: { fire: 10 }, vulnerable: { fire: true } },
  halved: true,
});
assert.equal(spell.finalAmount, 2);
assert.match(spell.breakdown, /half on save: 16 → 8/);
assert.match(spell.breakdown, /Fire vulnerability: 8 → 12/);
assert.match(spell.breakdown, /Fire resistance 10: 12 → 2/);

const warlock = {
  items: [
    { type: "class", name: "Warlock", system: { level: 1 } },
    { type: "spell", name: "Hideous Blow (Least; 1st; Blast Shape)", system: { spellLevel: 1, school: "invocation", casterClass: "Warlock" } },
  ],
  system: {
    abilities: { str: { mod: 1 }, dex: { mod: 3 }, cha: { mod: 4 } },
    attributes: { bab: { total: 0 }, combat: {}, attackRollPenalty: 0 },
    traits: { size: "med" },
  },
};
const hideous = buildWarlockAttackRows(warlock).find((row) => row.id === HIDEOUS_BLOW_ATTACK_ID);
assert.equal(hideous.damageParts.length, 2);
assert.equal(hideous.damageParts[1].ignoreDr, true);
assert.equal(damagePartsForAttack(hideous).length, 2);
assert.match(damagePartsForAttack({ damageFormula: "1d8 + 2", damageType: "slashing", derived: { damageFormulaNoSneak: "1d8 + 2", sneakDamageFormula: "1d6" } })[0].sneakFormula, /1d6/);

console.log("damage-breakdown.test.mjs: all assertions passed");
