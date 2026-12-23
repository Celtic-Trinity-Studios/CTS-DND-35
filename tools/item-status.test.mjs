import assert from "node:assert/strict";
import {
  armorCheckPenaltyMagnitude,
  armorPieceAcBonus,
  armorSpellFailurePercent,
  effectiveItemEnhancement,
  normalizeItemStatuses,
  removeItemStatus,
  upsertItemStatus,
} from "../module/helpers/item-status.mjs";
import {
  infusionChoiceAllowed,
  infusionChoicesForItem,
  infusionChoiceEquivalent,
  infusionNeedsChoice,
} from "../module/helpers/infusion-choices.mjs";
import { listInfusionItems } from "../module/helpers/infusion-items.mjs";

const statuses = upsertItemStatus([], {
  id: "mw",
  key: "infusion",
  label: "Magic Weapon",
  spellName: "Magic Weapon",
  enhancement: 1,
});
assert.equal(effectiveItemEnhancement({ enhancement: 0, statuses }), 1);
assert.equal(effectiveItemEnhancement({ enhancement: 3, statuses }), 3);

const replaced = upsertItemStatus(statuses, {
  id: "mw2",
  key: "infusion",
  label: "Magic Weapon",
  spellName: "Magic Weapon",
  enhancement: 1,
  roundsRemaining: 10,
});
assert.equal(replaced.length, 1);
assert.equal(replaced[0].id, "mw2");

const broken = upsertItemStatus(replaced, { id: "br", key: "broken", label: "Broken" });
assert.equal(normalizeItemStatuses(broken).some((status) => status.key === "broken"), true);
assert.equal(removeItemStatus(broken, "br").some((status) => status.key === "broken"), false);

assert.equal(armorPieceAcBonus({ acBonus: 5, enhancement: 1, statuses: [{ key: "broken", label: "Broken" }] }), 3);
assert.equal(armorCheckPenaltyMagnitude({ checkPenalty: -4, statuses: [{ key: "broken", label: "Broken" }] }), 8);
assert.equal(armorCheckPenaltyMagnitude({ acp: -2 }), 2);
assert.equal(armorCheckPenaltyMagnitude({ checkPenalty: 0, acp: -2 }), 2);
assert.equal(armorCheckPenaltyMagnitude({ checkPenalty: 2, acp: -2 }), 2);
assert.equal(armorSpellFailurePercent({ spellFailure: 20 }), 20);
assert.equal(armorSpellFailurePercent({ arcaneSpellFailure: 0, spellFailure: 20 }), 20);

const lesser = { name: "Armor Enhancement, Lesser" };
assert.equal(infusionNeedsChoice(lesser), true);
assert.equal(infusionChoiceEquivalent(lesser), 1);
assert.equal(infusionChoiceEquivalent({ name: "Magic Vestment" }), 0);

const breastplate = { type: "armor", system: { armorType: "medium" } };
const shield = { type: "armor", system: { armorType: "shield" } };
assert.equal(infusionChoicesForItem(lesser, breastplate).some((entry) => entry.name === "Light fortification"), true);
assert.equal(infusionChoicesForItem(lesser, breastplate).some((entry) => entry.name === "Shadow"), true);
assert.equal(infusionChoicesForItem(lesser, breastplate).some((entry) => entry.name === "Bashing"), false);
assert.equal(infusionChoiceAllowed(lesser, shield, "Bashing"), true);
assert.equal(infusionChoiceAllowed(lesser, breastplate, "Bashing"), false);
assert.equal(infusionChoiceAllowed(lesser, breastplate, "Heavy fortification"), false);

const gear = [
  { id: "a1", name: "Chain shirt", type: "armor", system: { armorType: "light", equipped: false } },
  { id: "w1", name: "Dagger", type: "weapon", system: {} },
];
assert.equal(listInfusionItems(gear, "armor").length, 1);
assert.equal(listInfusionItems(gear, "armor")[0].name, "Chain shirt");

console.log("item status tests passed");
