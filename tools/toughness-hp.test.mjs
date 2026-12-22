import assert from "node:assert/strict";
import { analyzeFeats, toughnessFeatHp, toughnessHpFromItems } from "../module/helpers/table-combat.mjs";

assert.equal(toughnessFeatHp("Toughness"), 3);
assert.equal(toughnessFeatHp("Giant's Toughness"), 9);
assert.equal(toughnessFeatHp("Giants Toughness"), 9);
assert.equal(toughnessFeatHp("Giant’s Toughness"), 9);
assert.equal(toughnessFeatHp("Giant's Toughness (Masters of the Wild)"), 9);
assert.equal(toughnessFeatHp("Dwarf's Toughness"), 6);
assert.equal(toughnessFeatHp("Dragon's Toughness"), 12);
assert.equal(toughnessFeatHp("Epic Toughness"), 30);
assert.equal(toughnessFeatHp("Improved Toughness"), 0);
assert.equal(toughnessFeatHp("Weapon Focus"), 0);

const stacked = toughnessHpFromItems([
  { type: "feat", name: "Toughness" },
  { type: "feat", name: "Giant's Toughness" },
  { type: "feat", name: "Giant's Toughness" },
  { type: "feature", name: "Giant's Toughness" },
]);
assert.equal(stacked.classic, 3);
assert.equal(stacked.extra, 18);
assert.equal(stacked.total, 21);

const profile = analyzeFeats([
  { type: "feat", name: "Toughness" },
  { type: "feat", name: "Giant's Toughness" },
]);
assert.equal(profile.toughness, 1);
assert.equal(profile.toughnessHp, 12);

console.log("toughness-hp tests passed");
