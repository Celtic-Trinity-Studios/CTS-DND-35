import assert from "node:assert/strict";
import {
  infusionEnhancementBonus,
  infusionTargetNeed,
  isArtificerInfusion,
  listInfusionItems,
  pickInfusionItem,
  targetIsConstruct,
} from "../module/helpers/infusion-items.mjs";

const magicWeapon = {
  name: "Magic Weapon",
  system: {
    casterClass: "Artificer",
    school: "Transmutation",
    description: "<table><tr><td><b>Target:</b></td><td>Weapon touched</td></tr></table>",
    derived: { preparation: "infusion" },
  },
};

assert.equal(isArtificerInfusion(magicWeapon), true);
assert.equal(infusionTargetNeed(magicWeapon).kind, "weapon");
assert.equal(
  infusionTargetNeed({
    name: "Magic Vestment",
    system: { description: "<table><tr><td><b>Target:</b></td><td>Armor or shield touched</td></tr></table>" },
  }).kind,
  "armorOrShield",
);
assert.equal(infusionEnhancementBonus("Magic Weapon", 1), 1);
assert.equal(infusionEnhancementBonus("Magic Vestment", 1), 1);
assert.equal(infusionEnhancementBonus("Magic Vestment", 8), 2);

const items = [
  { id: "w1", name: "Dagger", type: "weapon", system: { equipped: false } },
  { id: "w2", name: "Longsword", type: "weapon", system: {} },
  { id: "a1", name: "Chain shirt", type: "armor", system: { armorType: "light", equipped: false } },
  { id: "a2", name: "Breastplate", type: "armor", system: { armorType: "medium", equipped: true } },
  { id: "s1", name: "Heavy shield", type: "armor", system: { armorType: "shield", equipped: true } },
];

assert.equal(pickInfusionItem(items, "weapon").item.name, "Longsword");
assert.equal(pickInfusionItem(items, "armor").item.name, "Breastplate");
assert.equal(pickInfusionItem(items, "armorOrShield").item.name, "Breastplate");
assert.equal(pickInfusionItem(items.filter((item) => item.id !== "a2"), "armor").item, null);
assert.equal(pickInfusionItem(items.filter((item) => item.id !== "a2"), "armor").owned.length, 1);
assert.equal(listInfusionItems(items, "armorOrShield").length, 3);
assert.equal(targetIsConstruct({ system: { details: { creatureType: "Construct" } } }), true);
assert.equal(targetIsConstruct({ system: { details: { race: "Warforged", creatureType: "Humanoid" } } }), true);
assert.equal(targetIsConstruct({ system: { details: { race: "Human", creatureType: "Humanoid" } } }), false);

console.log("infusion item tests passed");
