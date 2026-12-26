import assert from "node:assert/strict";
import {
  actorHasFeatChoice,
  applyFeatChoiceToData,
  baseFeatName,
  featChoiceOptions,
  featChoiceSpec,
  featDisplayName,
  featNeedsChoice,
  isRepeatableChoiceFeat,
  recordedFeatChoices,
  spellSchoolChoices,
} from "../module/helpers/feat-choices.mjs";
import { schoolBonus } from "../module/helpers/table-combat.mjs";

assert.equal(baseFeatName("Spell Focus (Evocation)"), "Spell Focus");
assert.equal(featChoiceSpec("Spell Focus")?.kind, "school");
assert.equal(featChoiceSpec("Greater Spell Focus")?.kind, "school");
assert.equal(featChoiceSpec("Skill Focus")?.kind, "skill");
assert.equal(featChoiceSpec("Weapon Focus")?.kind, "weapon");
assert.equal(isRepeatableChoiceFeat("Spell Focus"), true);
assert.equal(featNeedsChoice({ type: "feat", name: "Spell Focus", system: {} }), true);
assert.equal(featNeedsChoice({ type: "feat", name: "Spell Focus (Evocation)", system: {} }), false);
assert.equal(featNeedsChoice({ type: "feat", name: "Spell Focus", system: { selection: "Evocation" } }), false);
assert.equal(featDisplayName("Spell Focus", "Evocation"), "Spell Focus (Evocation)");

const schools = spellSchoolChoices();
assert.equal(schools.includes("Evocation"), true);
assert.equal(schools.includes("Universal"), false);
assert.equal(schools.length, 8);

const spellFocusOptions = featChoiceOptions({ feat: { type: "feat", name: "Spell Focus", system: {} } });
assert.deepEqual(spellFocusOptions, schools);

const owned = [
  { id: "a", type: "feat", name: "Spell Focus (Evocation)", system: { selection: "Evocation" } },
];
assert.deepEqual(recordedFeatChoices(owned, /^spell focus$/i), ["Evocation"]);
assert.equal(featChoiceOptions({ feat: { type: "feat", name: "Spell Focus", system: {} }, items: owned }).includes("Evocation"), false);
assert.deepEqual(
  featChoiceOptions({ feat: { type: "feat", name: "Greater Spell Focus", system: {} }, items: owned }),
  ["Evocation"],
);
assert.deepEqual(
  featChoiceOptions({ feat: { type: "feat", name: "Greater Spell Focus", system: {} }, items: [] }),
  [],
);

const skillOptions = featChoiceOptions({ feat: { type: "feat", name: "Skill Focus", system: {} } });
assert.equal(skillOptions.includes("Spellcraft"), true);
assert.equal(skillOptions.includes("Craft (Alchemy)"), true);

const weaponOptions = featChoiceOptions({ feat: { type: "feat", name: "Weapon Focus", system: {} } });
assert.equal(weaponOptions.includes("Longsword"), true);
assert.equal(weaponOptions.includes("Unarmed Strike"), true);
assert.equal(weaponOptions.includes("Ray"), true);

const data = applyFeatChoiceToData({ name: "Spell Focus", type: "feat", system: {} }, "Conjuration");
assert.equal(data.name, "Spell Focus (Conjuration)");
assert.equal(data.system.selection, "Conjuration");

assert.equal(actorHasFeatChoice({ items: owned }, "Spell Focus", "Evocation"), true);
assert.equal(actorHasFeatChoice({ items: owned }, "Spell Focus", "Necromancy"), false);

assert.equal(schoolBonus("Evocation", { spellFocus: ["evocation"], greaterSpellFocus: [], epicSpellFocus: ["evocation"] }), 2);

console.log("feat-choices tests passed");
