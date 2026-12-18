import assert from "node:assert/strict";
import {
  LEVEL0_COMMONER_CLASS_SKILLS,
  LEVEL0_POINT_BUY_COSTS,
  STANDARD_CLASS_NAMES,
  computeLevel0CommonerHp,
  computeLevel0CommonerSkillBudget,
  computeLevel0PointBuy,
  defaultLevel0Abilities,
  getLevel0AbilityPointsForLevel,
  isStandardClassName,
  level0AbilityCost,
  level0BoughtFeatsCost,
  level0NextFeatCost,
  validateLevel0AbilityAllocations,
} from "../module/helpers/level-zero.mjs";
import { CTSDND35 } from "../module/helpers/config.mjs";

// --- Point-buy table symmetry around 10 ---
assert.equal(level0AbilityCost(10), 0);
for (let d = 1; d <= 8; d++) {
  assert.equal(
    level0AbilityCost(10 - d),
    -level0AbilityCost(10 + d),
    `cost at ${10 - d} should mirror ${10 + d}`
  );
}
// Matches exact 3.5e SRD step deltas for 8..18 (shifted by -2 so 10 = 0)
const phb35 = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 6, 15: 8, 16: 10, 17: 13, 18: 16 };
for (const [score, cost] of Object.entries(phb35)) {
  assert.equal(level0AbilityCost(Number(score)), cost - 2);
}
assert.equal(level0AbilityCost(2), -14);
assert.equal(level0AbilityCost(3), -11);
assert.equal(level0AbilityCost(4), -8);
assert.equal(level0AbilityCost(5), -6);
assert.equal(level0AbilityCost(6), -4);
assert.equal(level0AbilityCost(7), -3);
assert.equal(level0AbilityCost(1), null);
assert.equal(level0AbilityCost(19), null);
assert.equal(level0AbilityCost(10.5), null);
assert.equal(Object.keys(LEVEL0_POINT_BUY_COSTS).length, 17); // 2..18 inclusive

// --- Progressive feat-buy costs (2, 3, 4, ...) ---
assert.equal(level0NextFeatCost(0), 2);
assert.equal(level0NextFeatCost(1), 3);
assert.equal(level0NextFeatCost(2), 4);
assert.equal(level0BoughtFeatsCost(0), 0);
assert.equal(level0BoughtFeatsCost(1), 2);
assert.equal(level0BoughtFeatsCost(2), 5);
assert.equal(level0BoughtFeatsCost(3), 9);
assert.equal(level0BoughtFeatsCost(4), 14);

// --- Full point-buy computation ---
{
  const base = computeLevel0PointBuy(defaultLevel0Abilities(), 0);
  assert.equal(base.valid, true);
  assert.equal(base.abilityCost, 0);
  assert.equal(base.featCost, 0);
  assert.equal(base.remaining, 0);
  assert.equal(base.nextFeatCost, 2);

  // Lowering STR 10 -> 8 gives +2 pts, enough for 1 extra feat
  const oneFeat = computeLevel0PointBuy({ ...defaultLevel0Abilities(), str: 8 }, 1);
  assert.equal(oneFeat.valid, true);
  assert.equal(oneFeat.abilityCost, -2);
  assert.equal(oneFeat.featCost, 2);
  assert.equal(oneFeat.remaining, 0);

  // Lowering CHA 10 -> 2 gives +14 pts, enough for 10 -> 18 (+14)
  const swap18 = computeLevel0PointBuy({ ...defaultLevel0Abilities(), cha: 2, int: 18 }, 0);
  assert.equal(swap18.valid, true);
  assert.equal(swap18.remaining, 0);

  // Overspent detection
  const over = computeLevel0PointBuy({ ...defaultLevel0Abilities(), str: 12 }, 0);
  assert.equal(over.valid, true);
  assert.equal(over.remaining, -2);

  // Out of range
  const bad = computeLevel0PointBuy({ ...defaultLevel0Abilities(), str: 1 }, 0);
  assert.equal(bad.valid, false);
  assert.deepEqual(bad.outOfRange, ["str"]);
}

// --- Standard classes (11 3.5e SRD classes) ---
assert.equal(STANDARD_CLASS_NAMES.size, 11);
for (const name of ["Barbarian", "Bard", "Cleric", "Druid", "Fighter", "Monk", "Paladin", "Ranger", "Rogue", "Sorcerer", "Wizard"]) {
  assert.equal(isStandardClassName(name), true, `${name} should be standard`);
  assert.equal(isStandardClassName(name.toUpperCase()), true);
}
assert.equal(isStandardClassName("Commoner"), false);
assert.equal(isStandardClassName("Aristocrat"), false);
assert.equal(isStandardClassName("Assassin"), false);
assert.equal(isStandardClassName("Psion"), false);

// --- Commoner class skill keys exist in CTSDND35.skills ---
for (const key of LEVEL0_COMMONER_CLASS_SKILLS) {
  assert.ok(CTSDND35.skills[key], `Missing skill key ${key} in CTSDND35.skills`);
}

// --- Ability points per level (levels 1..12 = 2 pts, max 1 per stat) ---
assert.deepEqual(getLevel0AbilityPointsForLevel(0, { isLevel0Origin: true }), { budget: 0, maxPerStat: 0 });
for (let lvl = 1; lvl <= 12; lvl++) {
  assert.deepEqual(getLevel0AbilityPointsForLevel(lvl, { isLevel0Origin: true }), { budget: 2, maxPerStat: 1 });
}
assert.deepEqual(getLevel0AbilityPointsForLevel(13, { isLevel0Origin: true }), { budget: 0, maxPerStat: 0 });
assert.deepEqual(getLevel0AbilityPointsForLevel(4, { isLevel0Origin: false }), { budget: 0, maxPerStat: 0 });

// --- One-point-per-stat validation ---
{
  const ok = validateLevel0AbilityAllocations({ str: 1, dex: 1 });
  assert.equal(ok.ok, true);
  assert.equal(ok.complete, true);
  assert.equal(ok.remaining, 0);

  const partial = validateLevel0AbilityAllocations({ str: 1 });
  assert.equal(partial.ok, true);
  assert.equal(partial.complete, false);
  assert.equal(partial.remaining, 1);

  const sameStat = validateLevel0AbilityAllocations({ str: 2 });
  assert.equal(sameStat.ok, false);

  const tooMany = validateLevel0AbilityAllocations({ str: 1, dex: 1, con: 1 });
  assert.equal(tooMany.ok, false);

  const negative = validateLevel0AbilityAllocations({ str: -1, dex: 1 });
  assert.equal(negative.ok, false);
}

// --- Commoner Level 0 HP & skills ---
assert.equal(computeLevel0CommonerHp(10), 4);
assert.equal(computeLevel0CommonerHp(14), 6);
assert.equal(computeLevel0CommonerHp(4), 1); // 4 + (-3) = 1
assert.equal(computeLevel0CommonerHp(3), 1); // 4 + (-4) -> min 1
assert.equal(computeLevel0CommonerHp(10, { hasFrail: true }), 3);
assert.equal(computeLevel0CommonerHp(3, { hasFrail: true }), 0);

assert.equal(computeLevel0CommonerSkillBudget(0), 2);
assert.equal(computeLevel0CommonerSkillBudget(0, { isHuman: true }), 3);
assert.equal(computeLevel0CommonerSkillBudget(-4), 1);
assert.equal(computeLevel0CommonerSkillBudget(2, { isHuman: true, extraSkillPointsPerLevel: 2 }), 7);

console.log("level-zero tests passed!");
