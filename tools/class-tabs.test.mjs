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
import {
  clampPreparedSpellCount,
  formatPreparedLimitMessage,
  getPreparedSpellAllowance,
} from "../module/helpers/combat-rules.mjs";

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
          source: "3.5e SRD",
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

test("buildClassTabEntries tracks sacrificed domains and drops domain slots when none remain", () => {
  const [kept, givenUp] = [
    buildClassTabEntries({
      classes: [{ _id: "c1", name: "Cleric", system: { level: 1, hitDie: "d8" } }],
      features: [
        { _id: "d1", name: "Healing", type: "feature", system: { featureType: "domain", grantedPower: "Heal." } },
      ],
      sacrificedDomains: ["War"],
    })[0],
    buildClassTabEntries({
      classes: [{ _id: "c1", name: "Cleric", system: { level: 1, hitDie: "d8" } }],
      features: [],
      sacrificedDomains: ["Healing", "War"],
    })[0],
  ];
  assert.equal(kept.domainAllowance, 2);
  const [imported] = buildClassTabEntries({
    classes: [{ _id: "c1", name: "Cleric", system: { level: 1, hitDie: "d8", spellcasting: { domainSlots: 0 } } }],
    features: [],
  });
  assert.equal(imported.domainAllowance, 2);
  assert.deepEqual(kept.sacrificedDomains, ["War"]);
  assert.equal(kept.ownedDomains.length, 1);
  assert.equal(kept.hasDomainSlots, true);
  assert.equal(givenUp.hasDomainSlots, false);
  assert.deepEqual(givenUp.sacrificedDomains, ["Healing", "War"]);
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
  assert.match(sheetHbs, /data-tab="factions"/);
  assert.match(sheetHbs, /actor-faction-items-block\.hbs/);
  assert.doesNotMatch(sheetHbs, /data-tab="features"[\s\S]*actor-faction-items-block\.hbs[\s\S]*data-tab="factions"/);
  const templatesMjs = fs.readFileSync(path.join(rootDir, "module/helpers/templates.mjs"), "utf8");
  assert.match(sheetHbs, /actor-class-tab\.hbs/);
  assert.match(sheetHbs, /data-cts-jump-tab/);
  assert.match(sheetHbs, /cts-class-tab-item/);
  assert.match(templatesMjs, /actor-class-tab\.hbs/);
});

test("resistances and mount have their own sheet tabs", () => {
  const read = (file) => fs.readFileSync(path.join(rootDir, file), "utf8");
  const combat = read("templates/actor/parts/actor-combat.hbs");
  const resistances = read("templates/actor/parts/actor-resistances.hbs");
  assert.doesNotMatch(combat, /encumbrance\.weightLb|cts-add-dr|data-energy-immune/);
  for (const marker of ["cts-add-dr", "cts-remove-dr", "system.attributes.energy.resist.fire", "data-energy-immune", "data-energy-vulnerable"]) {
    assert.ok(resistances.includes(marker), `${marker} is missing from the Resistances tab`);
  }
  assert.match(read("module/helpers/templates.mjs"), /actor-resistances\.hbs/);
  for (const file of ["actor-character-sheet.hbs", "actor-npc-sheet.hbs"]) {
    const sheet = read(`templates/actor/${file}`);
    for (const [tab, partial] of [["resistances", "actor-resistances"], ["mount", "actor-mounts"]]) {
      assert.match(sheet, new RegExp(`<a class="item" data-tab="${tab}"`));
      assert.match(sheet, new RegExp(`data-group="primary" data-tab="${tab}">\\s*\\{\\{> "[^"]*${partial}\\.hbs"`));
      assert.equal(sheet.split(`${partial}.hbs`).length, 2);
    }
  }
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
  assert.match(npcHbs, /data-tab="factions"/);
  assert.match(npcHbs, /actor-factions-relations\.hbs/);
  assert.match(npcHbs, /actor-faction-items-block\.hbs/);
  assert.match(npcHbs, /data-tab="features"[\s\S]*data-tab="factions"[\s\S]*data-tab="inventory"/);
  assert.match(npcHbs, /data-group="primary" data-tab="factions"[\s\S]*actor-faction-items-block\.hbs/);
  assert.doesNotMatch(npcHbs, /cts-npc-root-tabs[\s\S]*data-tab="factions"[\s\S]*cts-npc-root-body/);
  assert.match(npcHbs, /items\.attacks/);
  // Sheet builds classTabs and defaults to main for NPCs
  assert.match(actorSheetJs, /this\.actor\.type === "character" \|\| this\.actor\.type === "npc"/);
  assert.match(actorSheetJs, /const tabInitial = "main"/);
  // Actor computes class level sum for NPCs and stacks NPC racial save base with class save base
  assert.match(actorJs, /_prepareNpcData\(actorData, systemData\)[\s\S]{0,300}systemData\.details\.level\.value = totalLevel/);
  assert.match(actorJs, /const racialBase = isNpc \? Math\.floor\(Number\(save\.base\) \|\| 0\) : 0/);
});

test("buildClassTabEntries groups spells, tracks prepared totals per slot level, and routes multiclass spells", () => {
  const tabs = buildClassTabEntries({
    classes: [
      { _id: "w1", name: "Wizard", system: { level: 3, hitDie: "d4", spellcasting: { type: "arcane", ability: "int" } } },
      { _id: "c1", name: "Cleric", system: { level: 1, hitDie: "d8", spellcasting: { type: "divine", ability: "wis" } } },
    ],
    spells: [
      {
        _id: "s1",
        name: "Magic Missile",
        system: { spellLevel: 1, school: "evocation", prepared: 2, derived: { classKey: "wizard", prepared: 2, slotLevel: 1, dc: 14 } },
      },
      {
        _id: "s2",
        name: "Grease",
        system: { spellLevel: 1, school: "conjuration", prepared: 1, derived: { classKey: "wizard", prepared: 1, slotLevel: 2, dc: 14 } },
      },
      {
        _id: "s3",
        name: "Detect Magic",
        system: { spellLevel: 0, school: "divination", prepared: 0, derived: { classKey: "wizard", prepared: 0, slotLevel: 0, dc: 13 } },
      },
      {
        _id: "s4",
        name: "Cure Light Wounds",
        system: { spellLevel: 1, school: "conjuration", prepared: 1, derived: { classKey: "cleric", prepared: 1, slotLevel: 1, dc: 13 } },
      },
    ],
    spellcastingSummary: [
      {
        key: "wizard",
        className: "Wizard",
        type: "arcane",
        ability: "int",
        casterLevel: 3,
        preparation: "prepared",
        perDay: [
          { level: 0, dc: 13, total: 4, remaining: 4, base: 4, bonus: 0 },
          { level: 1, dc: 14, total: 1, remaining: 1, base: 1, bonus: 0 },
          { level: 2, dc: 15, total: 2, remaining: 2, base: 2, bonus: 0 },
        ],
      },
      {
        key: "cleric",
        className: "Cleric",
        type: "divine",
        ability: "wis",
        casterLevel: 1,
        preparation: "prepared",
        perDay: [{ level: 1, dc: 13, total: 2, remaining: 2, base: 2, bonus: 0 }],
      },
    ],
  });

  const wizard = tabs.find((t) => t.id === "w1");
  const cleric = tabs.find((t) => t.id === "c1");
  assert.equal(wizard.spellcasting.isPrepared, true);
  assert.equal(wizard.spellcasting.spellsHeading, "Spellbook & Preparation");
  assert.equal(wizard.spellcasting.spellCount, 3);
  assert.equal(wizard.spellcasting.totalPrepared, 3);
  assert.equal(wizard.spellcasting.perDay[0].preparedCount, 0);
  assert.equal(wizard.spellcasting.perDay[1].preparedCount, 2);
  assert.equal(wizard.spellcasting.perDay[1].overPrepared, true);
  // Metamagic slot level 2 counted against level 2 slots, while grouped under spell level 1
  assert.equal(wizard.spellcasting.perDay[2].preparedCount, 1);
  assert.equal(wizard.spellcasting.perDay[2].overPrepared, false);
  const lvl1 = wizard.spellcasting.spellGroups.find((g) => g.level === 1);
  assert.deepEqual(lvl1.spells.map((s) => s.name), ["Grease", "Magic Missile"]);
  assert.equal(lvl1.spells[0].hasMetamagicSlot, true);
  assert.equal(lvl1.spells[0].slotLevel, 2);
  assert.equal(lvl1.overPrepared, true);

  assert.equal(cleric.spellcasting.spellsHeading, "Prepared Spells");
  assert.equal(cleric.spellcasting.spellCount, 1);
  assert.equal(cleric.spellcasting.totalPrepared, 1);
});

test("buildClassTabEntries labels spontaneous casters as Spells Known", () => {
  const [sorc] = buildClassTabEntries({
    classes: [{ _id: "so1", name: "Sorcerer", system: { level: 1, hitDie: "d4", spellcasting: { type: "arcane", ability: "cha" } } }],
    spells: [{ _id: "s1", name: "Magic Missile", system: { spellLevel: 1 } }],
    spellcastingSummary: [{ key: "sorcerer", className: "Sorcerer", type: "arcane", preparation: "spontaneous", perDay: [] }],
  });
  assert.equal(sorc.spellcasting.isPrepared, false);
  assert.equal(sorc.spellcasting.isSpontaneous, true);
  assert.equal(sorc.spellcasting.spellsHeading, "Spells Known");
  assert.equal(sorc.spellcasting.spellCount, 1);
});

test("class tab spellbook and status spells sub-tab persistence are wired", () => {
  const classTabHbs = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-class-tab.hbs"), "utf8");
  const statusHbs = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-status.hbs"), "utf8");
  const actorSheetJs = fs.readFileSync(path.join(rootDir, "module/sheets/actor-sheet.mjs"), "utf8");
  assert.match(classTabHbs, /cts-class-spellbook/);
  assert.match(classTabHbs, /cts-prepare-plus/);
  assert.match(classTabHbs, /cts-prepare-minus/);
  assert.match(classTabHbs, /cts-prepare-clear/);
  assert.match(classTabHbs, /\{\{#if \.\.\/spellcasting\.isPrepared\}\}/);
  assert.match(classTabHbs, /\{\{#if \.\.\/\.\.\/spellcasting\.isPrepared\}\}/);
  assert.match(statusHbs, /isStatusSpellsTab/);
  assert.match(actorSheetJs, /this\._statusSubTab/);
  assert.match(actorSheetJs, /cts-prepare-clear/);
  assert.match(classTabHbs, /cts-maneuver-initiate/);
  assert.match(classTabHbs, /cts-maneuver-stance/);
  assert.match(classTabHbs, /cts-maneuver-recover/);
  assert.match(actorSheetJs, /initiateMartialManeuver/);
  assert.match(actorSheetJs, /recoverMartialManeuvers/);
});

test("prepared spell allowance enforces class/level slot caps while allowing step-down", () => {
  const summary = [
    {
      key: "wizard",
      className: "Wizard",
      preparation: "prepared",
      perDay: [
        { level: 0, total: 3 },
        { level: 1, total: 2 },
      ],
    },
    {
      key: "cleric",
      className: "Cleric",
      preparation: "prepared",
      perDay: [{ level: 1, total: 1 }],
    },
  ];
  const mm = { id: "mm", type: "spell", name: "Magic Missile", system: { spellLevel: 1, prepared: 1, derived: { classKey: "wizard", slotLevel: 1, prepared: 1 } } };
  const shield = { id: "sh", type: "spell", name: "Shield", system: { spellLevel: 1, prepared: 1, derived: { classKey: "wizard", slotLevel: 1, prepared: 1 } } };
  const fireball = { id: "fb", type: "spell", name: "Fireball", system: { spellLevel: 3, prepared: 0, derived: { classKey: "wizard", slotLevel: 3, prepared: 0 } } };
  const detect = { id: "dm", type: "spell", name: "Detect Magic", system: { spellLevel: 0, prepared: 6, derived: { classKey: "wizard", slotLevel: 0, prepared: 6 } } };
  const clw = { id: "clw", type: "spell", name: "Cure Light Wounds", system: { spellLevel: 1, prepared: 0, derived: { classKey: "cleric", slotLevel: 1, prepared: 0 } } };
  const allSpells = [mm, shield, fireball, detect, clw];

  // Level 1 wizard slots are full (1 + 1 = 2/2)
  const mmAllow = getPreparedSpellAllowance({ spell: mm, allSpells, summary });
  assert.equal(mmAllow.enforced, true);
  assert.equal(mmAllow.maxSlots, 2);
  assert.equal(mmAllow.totalPrepared, 2);
  assert.equal(mmAllow.canPrepareMore, false);
  assert.equal(clampPreparedSpellCount(2, mmAllow), 1);
  assert.equal(clampPreparedSpellCount(0, mmAllow), 0);
  assert.match(formatPreparedLimitMessage(mmAllow), /All 2 level 1 slots prepared/);

  // Level 3 spell is unavailable at Wizard 1 (0 slots)
  const fbAllow = getPreparedSpellAllowance({ spell: fireball, allSpells, summary });
  assert.equal(fbAllow.maxSlots, 0);
  assert.equal(fbAllow.canPrepareMore, false);
  assert.equal(clampPreparedSpellCount(1, fbAllow), 0);
  assert.match(formatPreparedLimitMessage(fbAllow), /No level 3 slots available/);

  // Already over-prepared cantrip (6/3) blocks increases, allows stepping down by 1
  const dmAllow = getPreparedSpellAllowance({ spell: detect, allSpells, summary });
  assert.equal(dmAllow.canPrepareMore, false);
  assert.equal(clampPreparedSpellCount(7, dmAllow), 6);
  assert.equal(clampPreparedSpellCount(5, dmAllow), 5);

  // Cleric level 1 slot is independent of Wizard level 1 slots
  const clwAllow = getPreparedSpellAllowance({ spell: clw, allSpells, summary });
  assert.equal(clwAllow.canPrepareMore, true);
  assert.equal(clampPreparedSpellCount(1, clwAllow), 1);
  assert.equal(clampPreparedSpellCount(4, clwAllow), 1);
});

test("buildClassTabEntries lists martial adept maneuvers and pact options", () => {
  const [swordsage, binder] = buildClassTabEntries({
    classes: [
      { _id: "s1", name: "Swordsage", system: { level: 3, hitDie: "d8" } },
      { _id: "b1", name: "Binder", system: { level: 2, hitDie: "d8" } },
    ],
    features: [
      { _id: "m1", name: "Burning Blade", type: "feature", system: { source: "3.5 - Tome of Battle" } },
      { _id: "v1", name: "Amon", type: "feature", system: { source: "3.5 - Tome of Magic" } },
    ],
    specialClasses: {
      martialAdepts: [{
        kind: "swordsage",
        className: "Swordsage",
        level: 3,
        maneuversKnown: [],
        maneuversReadied: ["Burning Blade"],
        stancesKnown: [],
      }],
      pactMagic: [{
        kind: "binder",
        className: "Binder",
        level: 2,
        known: [],
        active: ["Amon"],
      }],
    },
  });

  assert.equal(swordsage.special.martialAdept.owned[0].name, "Burning Blade");
  assert.equal(swordsage.special.martialAdept.owned[0].readied, true);
  assert.equal(binder.special.pactMagic.owned[0].name, "Amon");
  assert.equal(binder.special.pactMagic.owned[0].active, true);
});
