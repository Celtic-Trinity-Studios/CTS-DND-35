import assert from "node:assert/strict";
import { buildWeaponDerived } from "../module/helpers/combat-rules.mjs";
import { analyzeFeats, resolveTwf } from "../module/helpers/table-combat.mjs";

const longsword = {
  type: "weapon",
  name: "Longsword",
  system: { offHand: true, light: "false", twoHanded: false },
};
const dagger = {
  type: "weapon",
  name: "Dagger",
  system: { offHand: true },
};

const twfOnly = analyzeFeats([{ type: "feat", name: "Two-Weapon Fighting" }]);
assert.deepEqual(resolveTwf([longsword], twfOnly), { primary: 4, off: 4, extra: 0, light: false, ambidexterity: false });
assert.deepEqual(resolveTwf([dagger], twfOnly), { primary: 2, off: 2, extra: 0, light: true, ambidexterity: false });

const oversized = analyzeFeats([
  { type: "feat", name: "Two-Weapon Fighting" },
  { type: "feat", name: "Oversized Two-Weapon Fighting" },
]);
assert.equal(oversized.oversizedTwf, true);
assert.deepEqual(resolveTwf([longsword], oversized), { primary: 2, off: 2, extra: 0, light: true, ambidexterity: false });

const oversizedNoTwf = analyzeFeats([{ type: "feat", name: "Oversized Two Weapon Fighting" }]);
assert.deepEqual(resolveTwf([longsword], oversizedNoTwf), { primary: 4, off: 8, extra: 0, light: true, ambidexterity: false });

const twoHandedOff = {
  type: "weapon",
  name: "Greatsword",
  system: { offHand: true, light: "false", twoHanded: true },
};
assert.deepEqual(resolveTwf([twoHandedOff], oversized), { primary: 4, off: 4, extra: 0, light: false, ambidexterity: false });

const improved = analyzeFeats([
  { type: "feat", name: "Two Weapon Fighting" },
  { type: "feat", name: "Improved Two-Weapon Fighting" },
  { type: "feat", name: "Greater Two-Weapon Fighting" },
]);
assert.equal(improved.twf, true);
assert.equal(improved.itwf, true);
assert.equal(improved.gtwf, true);
assert.equal(resolveTwf([dagger], improved).extra, 2);

const ambidexterity = analyzeFeats([
  { type: "feat", name: "Two-Weapon Fighting" },
  { type: "feat", name: "Improved Two-Weapon Fighting" },
  { type: "feat", name: "Greater Two-Weapon Fighting" },
  { type: "feat", name: "Ambidexterity" },
]);
assert.equal(ambidexterity.ambidexterity, true);
assert.deepEqual(resolveTwf([dagger], ambidexterity), {
  primary: 0,
  off: 0,
  extra: 2,
  light: true,
  ambidexterity: true,
});
assert.deepEqual(resolveTwf([longsword], analyzeFeats([{ type: "feat", name: "Ambidextrous" }])), {
  primary: 4,
  off: 8,
  extra: 0,
  light: false,
  ambidexterity: true,
});

const twfCtx = {
  bab: 6,
  strMod: 2,
  twf: resolveTwf([dagger], ambidexterity),
  ambidexterity: true,
};
assert.deepEqual(buildWeaponDerived({ proficient: true }, twfCtx).attackBonuses, [8, 3]);
assert.deepEqual(buildWeaponDerived({ proficient: true, offHand: true }, twfCtx).attackBonuses, [8, 3, -2]);
assert.deepEqual(
  buildWeaponDerived({ proficient: true, double: true }, { bab: 6, strMod: 2, ambidexterity: true }).attackBonuses,
  [6, 1, 6],
);

console.log("two-weapon fighting tests passed");
