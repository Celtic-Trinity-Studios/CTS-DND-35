import assert from "node:assert/strict";
import { analyzeFeats, toughnessFeatHp, toughnessHpFromItems } from "../module/helpers/table-combat.mjs";

assert.equal(toughnessFeatHp("Toughness"), 3);
assert.equal(toughnessFeatHp({ type: "feat", name: "Trail Sense", system: { description: "You gain +9 hit points." } }), 9);
assert.equal(toughnessFeatHp({ type: "feat", name: "Epic Toughness", system: { description: "The character gains +30 hit points." } }), 30);
assert.equal(toughnessFeatHp("Weapon Focus"), 0);

const stacked = toughnessHpFromItems([
  { type: "feat", name: "Toughness", system: { description: "You gain +3 hit points." } },
  { type: "feat", name: "Trail Sense", system: { description: "Benefit: You gain +9 hit points." } },
  { type: "feat", name: "Trail Sense", system: { description: "Benefit: You gain +9 hit points." } },
  { type: "feature", name: "Trail Sense", system: { description: "Benefit: You gain +9 hit points." } },
]);
assert.equal(stacked.classic, 3);
assert.equal(stacked.extra, 18);
assert.equal(stacked.total, 21);

const profile = analyzeFeats([
  { type: "feat", name: "Toughness", system: { description: "You gain +3 hit points." } },
  { type: "feat", name: "Trail Sense", system: { description: "Benefit: You gain +9 hit points." } },
]);
assert.equal(profile.toughness, 1);
assert.equal(profile.toughnessHp, 12);

console.log("toughness-hp tests passed");
