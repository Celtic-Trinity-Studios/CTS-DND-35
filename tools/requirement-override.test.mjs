import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  allowUnmetRequirement,
  canGmOverrideRequirements,
  evaluateActorItemRequirements,
  gmRequirementOverrideActive,
} from "../module/helpers/requirement-override.mjs";

assert.equal(canGmOverrideRequirements({ isGM: true }), true);
assert.equal(canGmOverrideRequirements({ isGM: false }), false);
assert.equal(gmRequirementOverrideActive({ gmOverrideRequirements: true }, { isGM: true }), true);
assert.equal(gmRequirementOverrideActive({ gmOverrideRequirements: true }, { isGM: false }), false);
assert.equal(gmRequirementOverrideActive({ gmOverrideRequirements: false }, { isGM: true }), false);
assert.equal(allowUnmetRequirement(false, true), true);
assert.equal(allowUnmetRequirement(false, false), false);
assert.equal(allowUnmetRequirement(true, false), true);

const fighter = {
  system: {
    details: { alignment: "tn", race: "Human", level: { value: 1 } },
    attributes: { bab: { total: 1 } },
    abilities: { str: { value: 10 }, dex: { value: 10 } },
    skills: {},
  },
  items: [{ type: "class", name: "Fighter", system: { level: 1 } }],
};

const paladin = {
  type: "class",
  name: "Paladin",
  system: {
    classType: "base",
    requirements: { req_alignment: "lawful good" },
  },
};
assert.equal(evaluateActorItemRequirements(paladin, fighter).ok, false);

const powerAttack = {
  type: "feat",
  name: "Power Attack",
  system: { prerequisites: "Str 13", featType: "General" },
};
assert.equal(evaluateActorItemRequirements(powerAttack, fighter).ok, false);

const torch = { type: "equipment", name: "Torch", system: {} };
assert.equal(evaluateActorItemRequirements(torch, fighter).ok, true);

const wizardJs = fs.readFileSync(path.resolve("module/apps/character-wizard.mjs"), "utf8");
const levelJs = fs.readFileSync(path.resolve("module/apps/level-up-wizard.mjs"), "utf8");
const sheetJs = fs.readFileSync(path.resolve("module/sheets/actor-sheet.mjs"), "utf8");
const wizardHbs = fs.readFileSync(path.resolve("templates/apps/character-wizard.hbs"), "utf8");
const levelHbs = fs.readFileSync(path.resolve("templates/apps/level-up-wizard.hbs"), "utf8");
const overrideHbs = fs.readFileSync(path.resolve("templates/apps/wizard-gm-override.hbs"), "utf8");
const featuresHbs = fs.readFileSync(path.resolve("templates/actor/parts/actor-features.hbs"), "utf8");
const characterHbs = fs.readFileSync(path.resolve("templates/actor/actor-character-sheet.hbs"), "utf8");

assert.match(wizardJs, /gmRequirementOverrideActive/);
assert.match(wizardJs, /_gmOverrideActive/);
assert.match(levelJs, /_gmOverrideActive/);
assert.match(wizardHbs, /wizard-gm-override\.hbs/);
assert.match(levelHbs, /wizard-gm-override\.hbs/);
assert.match(overrideHbs, /gm-override-requirements/);
assert.match(sheetJs, /ActorAddItemDialog/);
assert.match(featuresHbs, /actor-gm-add-bar\.hbs/);
assert.match(characterHbs, /actor-gm-add-bar\.hbs/);
