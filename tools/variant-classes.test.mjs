import assert from "node:assert/strict";
import {
  SRD_VARIANT_CLASSES,
  SRD_VARIANT_CLASS_NAMES,
  deriveVariantSpellProgression,
  groupClassesWithVariants,
  inferClassVariantParent,
  isIncompleteClassVariantShell,
  isVariantClass,
  resolveClassVariant,
} from "../module/helpers/srd-variant-classes.mjs";
import { preparationForClass } from "../module/helpers/table-combat.mjs";

assert.equal(SRD_VARIANT_CLASSES.length, 16);
assert.ok(SRD_VARIANT_CLASS_NAMES.has("cloistered cleric"));
assert.ok(SRD_VARIANT_CLASS_NAMES.has("battle sorcerer"));
assert.ok(SRD_VARIANT_CLASS_NAMES.has("paladin of freedom"));

assert.equal(isVariantClass({ system: { isVariant: true } }), true);
assert.equal(isVariantClass({ system: { classType: "variant" } }), true);
assert.equal(isVariantClass({ system: { classType: "base" } }), false);

// Battle Sorcerer spell slot delta (-1)
const baseProg = {
  "1": { spellsPerDay: { "0": 5, "1": 3 } },
  "2": { spellsPerDay: { "0": 6, "1": 4 } },
};
const derived = deriveVariantSpellProgression(baseProg, -1);
assert.equal(derived["1"].spellsPerDay["0"], 4);
assert.equal(derived["1"].spellsPerDay["1"], 2);
assert.equal(derived["2"].spellsPerDay["1"], 3);

// Preparation mode matching for variants
assert.equal(preparationForClass("Cloistered Cleric"), "prepared");
assert.equal(preparationForClass("Domain Wizard"), "prepared");
assert.equal(preparationForClass("Druidic Avenger"), "prepared");
assert.equal(preparationForClass("Battle Sorcerer"), "spontaneous");
assert.equal(preparationForClass("Bardic Sage"), "spontaneous");
assert.equal(preparationForClass("Divine Bard"), "spontaneous");

// Grouping variants under their main parent class
const sampleClasses = [
  { uuid: "u-cleric", name: "Cleric", isVariant: false, variantOf: "" },
  { uuid: "u-cloistered", name: "Cloistered Cleric", isVariant: true, variantOf: "Cleric" },
  { uuid: "u-bard", name: "Bard", isVariant: false, variantOf: "" },
  { uuid: "u-sage", name: "Bardic Sage", isVariant: true, variantOf: "Bard" },
  { uuid: "u-savage", name: "Savage Bard", isVariant: true, variantOf: "Bard" },
  { uuid: "u-fighter", name: "Fighter", isVariant: false, variantOf: "" },
  { uuid: "u-freedom", name: "Paladin of Freedom", isVariant: true, variantOf: "Paladin" },
];

const grouped = groupClassesWithVariants(sampleClasses);
assert.deepEqual(
  grouped.map((g) => g.name),
  ["Bard", "Cleric", "Fighter", "Paladin of Freedom"]
);
const bardGroup = grouped.find((g) => g.name === "Bard");
assert.equal(bardGroup.hasVariants, true);
assert.equal(bardGroup.variantCount, 2);
assert.equal(bardGroup.expanded, false);
assert.deepEqual(bardGroup.variants.map((v) => v.name), ["Bardic Sage", "Savage Bard"]);

const orphan = grouped.find((g) => g.name === "Paladin of Freedom");
assert.equal(orphan.isOrphanVariant, true);

// Searching a variant matches and auto-expands its parent
const searchGrouped = groupClassesWithVariants(sampleClasses, { searchQuery: "cloistered" });
assert.deepEqual(searchGrouped.map((g) => g.name), ["Cleric"]);
assert.equal(searchGrouped[0].expanded, true);
assert.deepEqual(searchGrouped[0].variants.map((v) => v.name), ["Cloistered Cleric"]);

// Active or selected variant auto-expands its parent
const activeGrouped = groupClassesWithVariants(sampleClasses, { activeUuid: "u-savage" });
assert.equal(activeGrouped.find((g) => g.name === "Bard").expanded, true);
assert.equal(activeGrouped.find((g) => g.name === "Cleric").expanded, false);

assert.equal(inferClassVariantParent("Cloistered Cleric"), "Cleric");
assert.equal(inferClassVariantParent("Paladin Variant"), "");
assert.equal(
  inferClassVariantParent(
    "Paladin Variant",
    "Gain: smite evil as a paladin of freedom. Lose: detect evil and divine grace."
  ),
  ""
);
assert.equal(inferClassVariantParent("Monk Variant: Fighting Styles"), "Monk");
assert.equal(inferClassVariantParent("Erudite (variant Psion)"), "Psion");
assert.equal(resolveClassVariant({ name: "Cloistered Cleric", system: { classType: "base" } }).variantOf, "Cleric");
assert.equal(resolveClassVariant({ name: "Cloistered Cleric", system: { classType: "base" } }).isVariant, true);

const filledDruidVariant = {
  uuid: "u-druid-variant",
  name: "Druid Variant",
  system: {
    classType: "base, variant",
    isVariant: true,
    variantOf: "Druid",
    description: "Gain: Bonus to Armor Class when unarmored. Lose: Armor and shield proficiency, wild shape.",
  },
};
assert.equal(isIncompleteClassVariantShell(filledDruidVariant), true);
assert.deepEqual(resolveClassVariant(filledDruidVariant), { isVariant: false, variantOf: "" });

const importedGrouped = groupClassesWithVariants([
  { uuid: "u-cleric", name: "Cleric", isVariant: false, variantOf: "" },
  { uuid: "u-cloistered-import", name: "Cloistered Cleric", classType: "base", variantOf: "" },
]);
assert.deepEqual(importedGrouped.map((group) => group.name), ["Cleric"]);
assert.deepEqual(importedGrouped[0].variants.map((entry) => entry.name), ["Cloistered Cleric"]);

const druidGrouped = groupClassesWithVariants([
  { uuid: "u-druid", name: "Druid", isVariant: false, variantOf: "" },
  filledDruidVariant,
  { uuid: "u-avenger", name: "Druidic Avenger", isVariant: true, variantOf: "Druid" },
]);
assert.deepEqual(druidGrouped.map((group) => group.name), ["Druid"]);
assert.deepEqual(druidGrouped[0].variants.map((entry) => entry.name), ["Druidic Avenger"]);
assert.equal(druidGrouped[0].variantCount, 1);

console.log("variant-classes.test.mjs passed!");
