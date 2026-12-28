import assert from "node:assert/strict";
import {
  actorKnowsLanguage,
  actorStartsIlliterate,
  automaticLanguagesFor,
  bonusLanguageOptions,
  bonusLanguageSlots,
  buildActorLanguageSheet,
  buildLanguageStepContext,
  composeKnownLanguages,
  languageSelectionError,
  masterLinguistSlots,
  missingLanguageRequirements,
  speakLanguageOptions,
  speakLanguagePointCost,
  speakLanguageRankCap,
} from "../module/helpers/languages.mjs";
import { evaluateFeatPrerequisites } from "../module/helpers/progression-rules.mjs";
import { evaluateClassAvailability } from "../module/helpers/progression-rules.mjs";
import { CTSDND35 } from "../module/helpers/config.mjs";

assert.deepEqual(automaticLanguagesFor({ raceKey: "elf" }), ["Common", "Elven"]);
assert.deepEqual(automaticLanguagesFor({ raceKey: "kobold" }), ["Common", "Draconic"]);
CTSDND35.races["pack-imported-draconic"] = {
  label: "Imported Draconic Folk",
  automaticLanguages: "Common, Draconic",
  bonusLanguages: "Elven, Gnome",
};
assert.deepEqual(automaticLanguagesFor({ raceKey: "pack-imported-draconic" }), ["Common", "Draconic"]);
assert.deepEqual(automaticLanguagesFor({ raceKey: "Imported Draconic Folk" }), ["Common", "Draconic"]);
delete CTSDND35.races["pack-imported-draconic"];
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
assert.equal(dwarfBonus.includes("Elven"), true);
assert.equal(dwarfBonus.includes("Druidic"), false);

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

CTSDND35.races.catfolk = {
  label: "Catfolk",
  automaticLanguages: "Common, Feline",
  bonusLanguages: "Draconic, Gnoll, Halfling, Sylvan",
};
const catfolkBonus = bonusLanguageOptions({
  raceKey: "catfolk",
  classNames: ["Warblade"],
  known: ["Common", "Feline"],
});
assert.equal(catfolkBonus.includes("Elven"), true);
assert.equal(catfolkBonus.includes("Draconic"), true);
const catfolkStep = buildLanguageStepContext({
  raceKey: "catfolk",
  classNames: ["Warblade"],
  intScore: 20,
  bonusPicks: ["Draconic", "Gnoll", "Halfling", "Sylvan", "Elven"],
});
assert.equal(catfolkStep.bonusSlots, 5);
assert.equal(catfolkStep.bonusRows.length, 5);
assert.equal(catfolkStep.bonusRows[0].options.some((option) => option.name === "Abyssal"), true);
assert.equal(languageSelectionError(catfolkStep), "");
const catfolkSheet = buildActorLanguageSheet({
  actor: {
    system: {
      details: {
        race: "Catfolk",
        level: { value: 1 },
        languages: "Common, Feline, Draconic, Gnoll, Halfling, Sylvan, Elven",
        languageBuild: {
          bonus: ["Draconic", "Gnoll", "Halfling", "Sylvan", "Elven"],
          learned: [],
          masterLinguist: [],
          extra: [],
        },
        literate: true,
      },
      abilities: { int: { value: 20, effective: 20 } },
      skills: { spl: { ranks: 0 } },
    },
    items: [{ type: "class", name: "Warblade" }],
  },
  canEdit: true,
  isGM: false,
});
assert.equal(catfolkSheet.bonusSlots, 5);
assert.equal(catfolkSheet.bonusRows.length, 5);
assert.equal(catfolkSheet.openSlots, 0);
delete CTSDND35.races.catfolk;

const humanHighInt = buildLanguageStepContext({
  raceKey: "human",
  classNames: ["Warblade"],
  intScore: 20,
  bonusPicks: ["Elven", "Dwarven", "Giant", "Gnome", "Goblin"],
});
assert.equal(humanHighInt.bonusSlots, 5);
assert.equal(languageSelectionError(humanHighInt), "");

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

assert.equal(masterLinguistSlots({ hasFeat: false, characterLevel: 5, takenAtLevel: 1 }), 0);
assert.equal(masterLinguistSlots({ hasFeat: true, characterLevel: 1, takenAtLevel: 1 }), 1);
assert.equal(masterLinguistSlots({ hasFeat: true, characterLevel: 5, takenAtLevel: 3 }), 3);
assert.equal(masterLinguistSlots({ hasFeat: true, characterLevel: 5, takenAtLevel: 5 }), 1);

const linguistActor = {
  system: {
    details: {
      race: "Human",
      level: { value: 4 },
      languages: "Common, Elven, Dwarven, Giant",
      languageBuild: {
        bonus: ["Elven"],
        learned: [],
        masterLinguist: ["Dwarven"],
        extra: ["Giant"],
        masterLinguistTakenLevel: 3,
      },
      literate: true,
    },
    abilities: { int: { value: 12, effective: 12 } },
    skills: { spl: { ranks: 0 } },
  },
  items: [{ type: "feat", name: "Master Linguist" }],
};
const sheet = buildActorLanguageSheet({ actor: linguistActor, canEdit: true, isGM: false });
assert.equal(sheet.masterSlots, 2);
assert.equal(sheet.masterRows[0].selected, "Dwarven");
assert.equal(sheet.masterRows[0].locked, true);
assert.equal(sheet.masterRows[0].editable, false);
assert.equal(sheet.masterRows[1].selected, "");
assert.equal(sheet.masterRows[1].editable, true);
assert.equal(sheet.bonusRows[0].locked, true);

const gmSheet = buildActorLanguageSheet({ actor: linguistActor, canEdit: true, isGM: true, gmOverride: true });
assert.equal(gmSheet.masterRows[0].editable, true);
assert.equal(gmSheet.bonusRows[0].locked, false);

const linguistStep = buildLanguageStepContext({
  raceKey: "human",
  classNames: ["Fighter"],
  intScore: 10,
  masterPicks: ["Goblin"],
  masterSlots: 1,
});
assert.equal(linguistStep.masterSlots, 1);
assert.equal(languageSelectionError(linguistStep, { requireBonus: false }), "");
assert.match(languageSelectionError({ ...linguistStep, masterFilled: 0 }, { requireBonus: false }), /Master Linguist/);

const fewLanguages = {
  system: { details: { languages: "Common, Elven, Dwarven" } },
  items: [],
};
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Ability to speak four or more languages.",
  abilities: {},
  bab: 1,
  totalLevel: 3,
  knownFeatNames: new Set(),
  featName: "Master Linguist",
  actor: fewLanguages,
}).ok, false);
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Ability to speak four or more languages.",
  abilities: {},
  bab: 1,
  totalLevel: 3,
  knownFeatNames: new Set(),
  featName: "Master Linguist",
  actor: { system: { details: { languages: "Common, Elven, Dwarven, Giant" } }, items: [] },
}).ok, true);

console.log("languages tests passed");
