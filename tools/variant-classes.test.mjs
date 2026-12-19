import assert from "node:assert/strict";
import {
  SRD_VARIANT_CLASSES,
  SRD_VARIANT_CLASS_NAMES,
  deriveVariantSpellProgression,
  isVariantClass,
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

console.log("variant-classes.test.mjs passed!");
