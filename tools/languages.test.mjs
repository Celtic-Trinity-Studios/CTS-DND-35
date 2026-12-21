import assert from "node:assert/strict";
import {
  actorKnowsLanguage,
  actorStartsIlliterate,
  automaticLanguagesFor,
  bonusLanguageOptions,
  bonusLanguageSlots,
  buildLanguageStepContext,
  composeKnownLanguages,
  languageSelectionError,
  missingLanguageRequirements,
  speakLanguageOptions,
  speakLanguagePointCost,
  speakLanguageRankCap,
} from "../module/helpers/languages.mjs";
import { evaluateClassAvailability } from "../module/helpers/progression-rules.mjs";

assert.deepEqual(automaticLanguagesFor({ raceKey: "elf" }), ["Common", "Elven"]);
assert.deepEqual(automaticLanguagesFor({ raceKey: "human", classNames: ["Druid"] }), ["Common", "Druidic"]);
assert.equal(bonusLanguageSlots(10), 0);
assert.equal(bonusLanguageSlots(14), 2);
assert.equal(bonusLanguageSlots(8), 0);

assert.equal(speakLanguagePointCost(true, 2), 2);
assert.equal(speakLanguagePointCost(false, 2), 4);
assert.equal(speakLanguagePointCost(false, 2, { crossClassCost1: true }), 2);
assert.equal(speakLanguageRankCap(1, true), 4);
assert.equal(speakLanguageRankCap(1, false), 2);

const dwarfBonus = bonusLanguageOptions({ raceKey: "dwarf", classNames: ["Fighter"], known: ["Common", "Dwarven"] });
assert.equal(dwarfBonus.includes("Giant"), true);
assert.equal(dwarfBonus.includes("Elven"), false);

const humanWizardBonus = bonusLanguageOptions({ raceKey: "human", classNames: ["Wizard"], known: ["Common"] });
assert.equal(humanWizardBonus.includes("Draconic"), true);
assert.equal(humanWizardBonus.includes("Druidic"), false);

const speakOpts = speakLanguageOptions({ known: ["Common"] });
assert.equal(speakOpts.includes("Elven"), true);
assert.equal(speakOpts.includes("Druidic"), false);

assert.equal(actorStartsIlliterate(["Barbarian"]), true);
assert.equal(actorStartsIlliterate(["Barbarian", "Fighter"]), false);
assert.equal(actorStartsIlliterate(["Wizard"]), false);

const known = composeKnownLanguages({
  raceKey: "dwarf",
  classNames: ["Cleric"],
  bonus: ["Giant"],
  learned: ["Elven"],
});
assert.deepEqual(known, ["Common", "Dwarven", "Giant", "Elven"]);

const step = buildLanguageStepContext({
  raceKey: "human",
  classNames: ["Wizard"],
  intScore: 14,
  bonusPicks: ["Draconic", "Sylvan"],
  learnedPicks: ["Elven"],
  learnedSlots: 1,
});
assert.equal(step.bonusSlots, 2);
assert.equal(languageSelectionError(step), "");
assert.match(languageSelectionError({ ...step, bonusFilled: 1 }), /bonus language/);

const actor = {
  system: { details: { languages: "Common, Draconic" } },
  items: [],
};
assert.equal(actorKnowsLanguage(actor, "Draconic"), true);
assert.deepEqual(missingLanguageRequirements(actor, "Draconic"), []);
assert.deepEqual(missingLanguageRequirements(actor, "Elven"), ["Elven"]);

assert.equal(evaluateClassAvailability({
  requirements: { req_languages: "Draconic" },
  actor,
  knownFeatNames: new Set(),
}).ok, true);

assert.equal(evaluateClassAvailability({
  requirements: { req_languages: "Elven" },
  actor,
  knownFeatNames: new Set(),
}).ok, false);

console.log("languages tests passed");
