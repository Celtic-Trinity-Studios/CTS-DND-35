import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const identity = [
  fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-identity.hbs"), "utf8"),
  fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-languages.hbs"), "utf8"),
].join("\n");
const languages = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-languages.hbs"), "utf8");
const css = fs.readFileSync(path.join(rootDir, "css/cts-dnd-35.css"), "utf8");
const pcSheet = fs.readFileSync(path.join(rootDir, "templates/actor/actor-character-sheet.hbs"), "utf8");
const npcBio = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-biography.hbs"), "utf8");
const actorSheetJs = fs.readFileSync(path.join(rootDir, "module/sheets/actor-sheet.mjs"), "utf8");

const SUBTABS = ["identity", "advancement", "creature", "abilities", "options", "biography"];
const FIELDS = [
  "system.details.age",
  "system.details.gender",
  "system.details.height",
  "system.details.weight",
  "system.details.eyes",
  "system.details.hair",
  "system.details.region",
  "system.details.reputation",
  "system.details.languages",
  "system.details.literate",
  "system.details.favoredClass",
  "system.details.racialFavoredClass",
  "system.details.levelAdjustment",
  "system.details.laBuyoffXp",
  "system.details.rebuildLog",
  "system.details.creatureType",
  "system.details.creatureSubtype",
  "system.details.humanoidSubtype",
  "system.details.racialHd",
  "system.details.racialBab",
  "system.details.companionId",
  "system.traits.senses.darkvision",
  "system.traits.senses.lowLightVision",
  "system.traits.senses.blindsense",
  "system.traits.senses.blindsight",
  "system.traits.senses.tremorsense",
  "system.traits.senses.scent",
  "system.traits.senses.notes",
  "system.details.ageCategory",
  "system.traits.applyAgingTable",
  "system.traits.applyRacialAdjustments",
  "system.traits.polymorph.enabled",
  "system.traits.polymorph.str",
  "system.traits.polymorph.dex",
  "system.traits.polymorph.con",
  "system.traits.polymorph.notes",
  "system.details.fractional",
  "system.details.combineSlots",
  "system.details.skillTricks",
  "system.details.gestalt",
  "system.spellcasting.forbiddenSchools",
  "system.spellcasting.powerPointsCurrent",
  "system.attributes.fortification",
  "system.details.biography",
  "system.details.notes",
];

test("details panel is split into category sub-tabs", () => {
  for (const tab of SUBTABS) {
    assert.match(identity, new RegExp(`data-cts-details-sub="${tab}"`));
  }
  assert.match(identity, /actor-ability-adjustments\.hbs/);
  assert.match(pcSheet, /data-tab="details"[\s\S]*actor-identity\.hbs/);
  assert.match(pcSheet, /data-tab="languages"[\s\S]*actor-languages\.hbs/);
  assert.match(languages, /cts-language-override/);
  assert.match(languages, /cts-language-slot/);
  assert.doesNotMatch(
    pcSheet,
    /data-tab="details"[\s\S]*actor-ability-adjustments\.hbs/,
    "ability adjustments should live inside the Abilities details category",
  );
  assert.match(npcBio, /actor-identity\.hbs/);
  assert.match(actorSheetJs, /_detailsSubTab/);
  assert.match(actorSheetJs, /cts-details-subtabs \[data-cts-details-sub\]/);
  assert.match(css, /\.cts-details-subtabs\s*\{[^}]*flex-direction:\s*row/s);
  assert.match(css, /\.cts-details-subtabs \.item\s*\{[^}]*width:\s*auto/s);
});

test("details categories keep the original character fields", () => {
  for (const field of FIELDS) {
    assert.ok(identity.includes(`name="${field}"`) || identity.includes(`target="${field}"`), `missing field ${field}`);
  }
});
