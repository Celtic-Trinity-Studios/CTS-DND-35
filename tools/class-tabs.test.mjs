import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildClassTabEntries,
  classTabId,
  formatClassLevelSummary,
} from "../module/helpers/class-tabs.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("classTabId produces stable unique class-prefixed ids", () => {
  assert.equal(classTabId("abc123"), "class-abc123");
  assert.equal(classTabId(" xyz "), "class-xyz");
});

test("buildClassTabEntries sorts by level desc then name asc and formats summary", () => {
  const tabs = buildClassTabEntries({
    classes: [
      { _id: "c1", name: "Wizard", system: { level: 2, hitDie: "d4" } },
      { _id: "c2", name: "Fighter", system: { level: 4, hitDie: "d10" } },
      { _id: "c3", name: "Cleric", system: { level: 2, hitDie: "d8" } },
    ],
  });

  assert.deepEqual(
    tabs.map((t) => `${t.name}:${t.level}:${t.tabId}`),
    ["Fighter:4:class-c2", "Cleric:2:class-c3", "Wizard:2:class-c1"],
  );
  assert.equal(formatClassLevelSummary(tabs), "Fighter 4 / Cleric 2 / Wizard 2");
  assert.equal(formatClassLevelSummary([]), "");
});

test("buildClassTabEntries resolves core SRD stub progression and explicit custom progression", () => {
  const [fighter, custom] = buildClassTabEntries({
    classes: [
      {
        _id: "f1",
        name: "Fighter",
        system: {
          level: 5,
          hitDie: "d10",
          bab: "med",
          saves: { fort: "low", ref: "low", will: "low" },
          skillRanksPerLevel: 2,
          source: "PHB",
        },
      },
      {
        _id: "x1",
        name: "Spellblade",
        system: {
          level: 4,
          hitDie: "d8",
          bab: "high",
          saves: { fort: "high", ref: "low", will: "high" },
          skillRanksPerLevel: 4,
          classSkills: ["Arcane Lore", "Custom Craft"],
        },
      },
    ],
  });

  assert.equal(fighter.progressionFromCore, true);
  assert.equal(fighter.bab, 5);
  assert.equal(fighter.fort, 4);
  assert.equal(fighter.ref, 1);
  assert.equal(fighter.will, 1);
  assert.equal(fighter.icon, "fas fa-shield-alt");

  assert.equal(custom.progressionFromCore, false);
  assert.equal(custom.bab, 4);
  assert.equal(custom.fort, 4);
  assert.equal(custom.ref, 1);
  assert.equal(custom.will, 4);
  assert.equal(custom.skillRanksPerLevel, 4);
  assert.deepEqual(
    custom.classSkills.map((s) => s.label),
    ["Arcane Lore", "Custom Craft"],
  );
});

test("buildClassTabEntries handles level 0 classes without negative progression indexes", () => {
  const [rogue] = buildClassTabEntries({
    classes: [{ _id: "r0", name: "Rogue", system: { level: 0, hitDie: "d6" } }],
  });
  assert.equal(rogue.level, 0);
  assert.equal(rogue.bab, 0);
  assert.equal(rogue.fort, 0);
  assert.equal(rogue.ref, 0);
  assert.equal(rogue.will, 0);
  assert.equal(formatClassLevelSummary([rogue]), "Rogue 0");
});

test("buildClassTabEntries partitions owned features, unlocked grants, and upcoming features", () => {
  const [rogue] = buildClassTabEntries({
    classes: [
      {
        _id: "r1",
        name: "Rogue",
        system: {
          level: 2,
          hitDie: "d6",
          featuresByLevel: {
            1: ["Sneak Attack +1d6", "Trapfinding"],
            2: ["Evasion"],
            3: ["Sneak Attack +2d6", "Trap Sense +1"],
            4: ["Uncanny Dodge"],
          },
          classSkills: ["Hide", "Move Silently", "Tumble"],
        },
      },
    ],
    features: [
      { _id: "ft1", name: "Trapfinding", system: { classSource: "rogue" } },
      { _id: "ft2", name: "Sneak Attack +1d6", system: { featureType: "class", source: "Rogue" } },
      { _id: "ft3", name: "Rage", system: { classSource: "Barbarian" } },
    ],
  });

  assert.deepEqual(rogue.ownedFeatures.map((f) => f.name), ["Trapfinding", "Sneak Attack +1d6"]);
  assert.deepEqual(rogue.unlockedGrants.map((g) => `${g.name}@${g.level}`), ["Evasion@2"]);
  assert.deepEqual(rogue.upcomingFeatures, [
    { level: 3, names: ["Sneak Attack +2d6", "Trap Sense +1"], summary: "Sneak Attack +2d6, Trap Sense +1" },
    { level: 4, names: ["Uncanny Dodge"], summary: "Uncanny Dodge" },
  ]);
  assert.deepEqual(rogue.classSkills.map((s) => s.label), ["Hide", "Move Silently", "Tumble"]);
  assert.equal(rogue.hasFeatures, true);
});

test("buildClassTabEntries attaches matching spellcasting summary and ignores combined row", () => {
  const [wizard] = buildClassTabEntries({
    classes: [
      {
        _id: "w1",
        name: "Wizard",
        system: {
          level: 3,
          hitDie: "d4",
          spellcasting: {
            type: "arcane",
            ability: "int",
            spellLists: "Wizard",
            customSpells: [{ name: "Magic Missile", level: 1 }],
          },
          description: { value: "<p>Arcane scholar.</p>" },
        },
      },
    ],
    spellcastingSummary: [
      { key: "combined", className: "Combined slots", type: "combined", casterLevel: 9, perDay: [] },
      {
        key: "wizard",
        className: "Wizard",
        type: "arcane",
        ability: "int",
        abilityMod: 4,
        casterLevel: 3,
        preparation: "prepared",
        perDay: [{ level: 0, dc: 14, total: 4, remaining: 3, base: 4, bonus: 0 }],
      },
    ],
  });

  assert.equal(wizard.icon, "fas fa-hat-wizard");
  assert.ok(wizard.spellcasting);
  assert.equal(wizard.spellcasting.key, "wizard");
  assert.equal(wizard.spellcasting.casterLevel, 3);
  assert.equal(wizard.spellcasting.abilityLabel, "INT");
  assert.equal(wizard.spellcasting.preparation, "prepared");
  assert.equal(wizard.spellcasting.customSpellCount, 1);
  assert.equal(wizard.spellcasting.perDay.length, 1);
  assert.equal(wizard.hasDescription, true);
  assert.equal(wizard.openDescriptionByDefault, true);
});

test("character sheet template and preloader wire actor-class-tab partial", () => {
  const sheetHbs = fs.readFileSync(path.join(rootDir, "templates/actor/actor-character-sheet.hbs"), "utf8");
  const templatesMjs = fs.readFileSync(path.join(rootDir, "module/helpers/templates.mjs"), "utf8");
  assert.match(sheetHbs, /actor-class-tab\.hbs/);
  assert.match(sheetHbs, /data-cts-jump-tab/);
  assert.match(sheetHbs, /cts-class-tab-item/);
  assert.match(templatesMjs, /actor-class-tab\.hbs/);
});

test("NPC sheet uses card layout with classes, level up, skills, and NPC-only sections", () => {
  const npcHbs = fs.readFileSync(path.join(rootDir, "templates/actor/actor-npc-sheet.hbs"), "utf8");
  const actorSheetJs = fs.readFileSync(path.join(rootDir, "module/sheets/actor-sheet.mjs"), "utf8");
  const actorJs = fs.readFileSync(path.join(rootDir, "module/documents/actor.mjs"), "utf8");
  assert.match(npcHbs, /cts-card-sheet/);
  assert.match(npcHbs, /sheet-theme--\{\{sheetVisualTheme\}\}/);
  assert.match(npcHbs, /open-levelup/);
  assert.match(npcHbs, /data-tab="main"/);
  assert.match(npcHbs, /data-tab="skills"/);
  assert.match(npcHbs, /actor-skills\.hbs/);
  assert.match(npcHbs, /actor-class-tab\.hbs/);
  assert.match(npcHbs, /actor-class-xp\.hbs/);
  assert.match(npcHbs, /cts-class-tab-item/);
  assert.match(npcHbs, /data-cts-jump-tab/);
  // NPC-only features preserved (CR uses type="text" so fractional CRs like "1/4" aren't wiped)
  assert.match(npcHbs, /<input[^>]*type="text"[^>]*name="system\.details\.cr"/);
  assert.match(npcHbs, /name="system\.details\.xpValue"/);
  assert.match(npcHbs, /name="system\.traits\.type"/);
  assert.match(npcHbs, /name="system\.details\.source"/);
  assert.match(npcHbs, /actor-merchant\.hbs/);
  assert.match(npcHbs, /data-tab="trade"/);
  assert.match(npcHbs, /actor-factions-relations\.hbs/);
  assert.match(npcHbs, /actor-faction-items-block\.hbs/);
  assert.match(npcHbs, /items\.attacks/);
  // Sheet builds classTabs and defaults to main for NPCs
  assert.match(actorSheetJs, /this\.actor\.type === "character" \|\| this\.actor\.type === "npc"/);
  assert.match(actorSheetJs, /const tabInitial = "main"/);
  // Actor computes class level sum for NPCs and stacks NPC racial save base with class save base
  assert.match(actorJs, /_prepareNpcData\(actorData, systemData\)[\s\S]{0,300}systemData\.details\.level\.value = totalLevel/);
  assert.match(actorJs, /const racialBase = isNpc \? Math\.floor\(Number\(save\.base\) \|\| 0\) : 0/);
});
