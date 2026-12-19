import assert from "node:assert/strict";
import fs from "node:fs";
import * as pdfjsLib from "../node_modules/pdfjs-dist/legacy/build/pdf.mjs";
import {
  buildActorImportPlan,
  computeCombatDeltas,
  extractPdfPagesFromBuffer,
  minXpForLevel,
  parseMythWeaverPdfPages,
  parseSubline,
  resolveSkillKey,
} from "../module/helpers/mythweaver-pdf-parser.mjs";

// 1. Subline parsing
{
  assert.deepEqual(parseSubline("Dwarf · Fighter · Level 8"), {
    race: "Dwarf",
    classes: [{ name: "Fighter", level: 8 }],
    totalLevel: 8,
  });
  assert.deepEqual(parseSubline("Human · Fighter 4 / Rogue 2 · Level 6"), {
    race: "Human",
    classes: [
      { name: "Fighter", level: 4 },
      { name: "Rogue", level: 2 },
    ],
    totalLevel: 6,
  });
  assert.deepEqual(parseSubline("Elf · Wizard 5"), {
    race: "Elf",
    classes: [{ name: "Wizard", level: 5 }],
    totalLevel: 5,
  });
  assert.deepEqual(parseSubline("Half-Orc · Barbarian 3 / Ranger · Level 5"), {
    race: "Half-Orc",
    classes: [
      { name: "Barbarian", level: 3 },
      { name: "Ranger", level: 2 },
    ],
    totalLevel: 5,
  });
}

// 2. Skill key resolution
{
  assert.equal(resolveSkillKey("Appraise").key, "apr");
  assert.equal(resolveSkillKey("★ Climb").key, "clm");
  assert.equal(resolveSkillKey("Knowledge (Arcana)").key, "kar");
  assert.equal(resolveSkillKey("Knowledge: The Planes").key, "kpl");
  assert.equal(resolveSkillKey("Knowledge (Architecture and Engineering)").key, "ken");
  assert.deepEqual(resolveSkillKey("Craft (Weaponsmithing)"), {
    key: "crf",
    subskill: "Weaponsmithing",
    isBareKnowledge: false,
  });
  assert.deepEqual(resolveSkillKey("Knowledge"), {
    key: null,
    subskill: null,
    isBareKnowledge: true,
  });
}

{
  const { actorPatch } = buildActorImportPlan({
    skills: [
      { key: "crf", subskill: "Alchemy", ranks: 4, classSkill: true },
      { key: "crf", subskill: "Weapons", ranks: 2, classSkill: true },
      { key: "pro", subskill: "Miner", ranks: 3, classSkill: false },
    ],
  });
  assert.equal(actorPatch["system.skills.crf--alchemy.ranks"], 4);
  assert.equal(actorPatch["system.skills.crf--alchemy.specialty"], "Alchemy");
  assert.equal(actorPatch["system.skills.crf--weapons.ranks"], 2);
  assert.equal(actorPatch["system.skills.pro--miner.ranks"], 3);
  assert.equal(actorPatch["system.skills.crf.ranks"], undefined);
}

// 3. Minimum XP for level
{
  assert.equal(minXpForLevel(1), 0);
  assert.equal(minXpForLevel(2), 1000);
  assert.equal(minXpForLevel(8), 28000);
}

// 4. Combat deltas
{
  const parsed = {
    saves: { fort: 13, ref: 3, will: 4 },
    initiative: 5,
    ac: { normal: 15 },
  };
  const derived = {
    attributes: {
      savingThrows: {
        fort: { total: 11, bonus: 0 },
        ref: { total: 3, bonus: 0 },
        will: { total: 4, bonus: 0 },
      },
      init: { total: 1, bonus: 0 },
      ac: { normal: 11, bonuses: { misc: 1 } },
    },
  };
  assert.deepEqual(computeCombatDeltas(parsed, derived), {
    "system.attributes.savingThrows.fort.bonus": 2,
    "system.attributes.init.bonus": 4,
    "system.attributes.ac.bonuses.misc": 5,
  });
}

// 5. Synthetic full-page test
{
  const page1 = {
    pageNumber: 1,
    width: 612,
    height: 792,
    items: [
      { str: "Sheet · Lyra Vance · MythWeaver", x: 250, y: 775, width: 140, height: 8, fontName: "f0" },
      { str: "LYRA VANCE", x: 150, y: 690, width: 200, height: 32, fontName: "f1" },
      { str: "Elf · Wizard 3 / Rogue 2 · Level 5", x: 150, y: 670, width: 180, height: 10, fontName: "f2" },
      { str: "Speed 30 ft., fly 60 ft.", x: 150, y: 650, width: 120, height: 9.5, fontName: "f2" },
      { str: "HP", x: 75, y: 600, width: 12, height: 7, fontName: "f3" },
      { str: "24", x: 92, y: 595, width: 18, height: 18, fontName: "f3" },
      { str: "/", x: 112, y: 598, width: 6, height: 11, fontName: "f3" },
      { str: "28", x: 120, y: 598, width: 14, height: 11, fontName: "f3" },
      { str: "ARMOR CLASS", x: 165, y: 610, width: 60, height: 8.5, fontName: "f3" },
      { str: "14", x: 185, y: 586, width: 18, height: 19, fontName: "f3" },
      { str: "INITIATIVE", x: 270, y: 610, width: 50, height: 8.5, fontName: "f3" },
      { str: "+3", x: 285, y: 586, width: 18, height: 19, fontName: "f3" },
      { str: "STR", x: 120, y: 500, width: 20, height: 8.5, fontName: "f3" },
      { str: "-1", x: 120, y: 478, width: 18, height: 20, fontName: "f3" },
      { str: "8", x: 125, y: 462, width: 10, height: 9.5, fontName: "f3" },
      { str: "STRENGTH", x: 105, y: 448, width: 50, height: 8, fontName: "f3" },
      { str: "DEX", x: 280, y: 500, width: 20, height: 8.5, fontName: "f3" },
      { str: "+3", x: 280, y: 478, width: 18, height: 20, fontName: "f3" },
      { str: "16", x: 285, y: 462, width: 12, height: 9.5, fontName: "f3" },
      { str: "DEXTERITY", x: 265, y: 448, width: 50, height: 8, fontName: "f3" },
      { str: "SKILL", x: 50, y: 200, width: 30, height: 8.5, fontName: "f3" },
      { str: "KEY", x: 440, y: 200, width: 20, height: 8.5, fontName: "f3" },
      { str: "RANKS", x: 475, y: 200, width: 30, height: 8.5, fontName: "f3" },
      { str: "TOTAL", x: 515, y: 200, width: 30, height: 8.5, fontName: "f3" },
      { str: "★", x: 50, y: 175, width: 8, height: 9.5, fontName: "f3" },
      { str: "Knowledge (Arcana)", x: 60, y: 175, width: 90, height: 9.5, fontName: "f3" },
      { str: "INT", x: 442, y: 175, width: 18, height: 8.5, fontName: "f3" },
      { str: "8", x: 478, y: 175, width: 8, height: 8.5, fontName: "f3" },
      { str: "+8", x: 520, y: 175, width: 14, height: 10, fontName: "f3" },
      { str: "Knowledge", x: 50, y: 150, width: 50, height: 9.5, fontName: "f3" },
      { str: "INT", x: 442, y: 150, width: 18, height: 8.5, fontName: "f3" },
      { str: "2", x: 478, y: 150, width: 8, height: 8.5, fontName: "f3" },
    ],
  };
  const parsed = parseMythWeaverPdfPages([page1], { title: "Sheet · Lyra Vance · MythWeaver" });
  assert.equal(parsed.name, "Lyra Vance");
  assert.equal(parsed.speed.land, 30);
  assert.equal(parsed.speed.fly, 60);
  assert.deepEqual(parsed.hp, { value: 24, max: 28 });
  assert.equal(parsed.abilities.str.value, 8);
  assert.equal(parsed.abilities.dex.value, 16);
  assert.equal(parsed.classes.length, 2);
  assert.ok(parsed.warnings.some((w) => w.includes('Skill "Knowledge"')));

  const { actorPatch } = buildActorImportPlan(parsed, { setMinXp: true });
  assert.equal(actorPatch["system.traits.applyRacialAdjustments"], false);
  assert.equal(actorPatch["system.skills.kar.ranks"], 8);
  assert.equal(actorPatch["system.skills.kar.classSkill"], true);
  assert.equal(actorPatch["system.attributes.speed.fly.base"], 60);
  assert.equal(actorPatch["system.details.level.xp"], 10000);
}

// 6. Real MythWeaver PDF integration check (when fixture is present locally)
const samplePdfPath = "C:\\Users\\Draco\\Downloads\\Sheet · Kyril Stormbrow · MythWeaver.pdf";
if (fs.existsSync(samplePdfPath)) {
  const buf = fs.readFileSync(samplePdfPath);
  const { pages, metadata, portrait } = await extractPdfPagesFromBuffer(buf, pdfjsLib, { includePortrait: true });
  const parsed = parseMythWeaverPdfPages(pages, metadata);

  assert.ok(portrait, "expected embedded portrait image on page 1");
  assert.equal(portrait.width, 1024);
  assert.equal(portrait.height, 1024);
  assert.ok(portrait.data?.length === 1024 * 1024 * 3 || portrait.bitmap, "expected RGB pixel data or ImageBitmap");

  assert.equal(parsed.name, "Kyril Stormbrow");
  assert.equal(parsed.race, "Dwarf");
  assert.equal(parsed.matchedRaceKey, "dwarf");
  assert.equal(parsed.size, "med");
  assert.deepEqual(parsed.classes, [{ name: "Fighter", level: 8 }]);
  assert.equal(parsed.totalLevel, 8);
  assert.equal(parsed.speed.land, 20);
  assert.deepEqual(parsed.hp, { value: 92, max: 92 });
  assert.deepEqual(parsed.ac, { normal: 11, touch: 11, flatFooted: 10 });
  assert.equal(parsed.initiative, 1);
  assert.deepEqual(parsed.saves, { fort: 11, ref: 3, will: 4 });
  assert.equal(parsed.grapple, 11);
  assert.equal(parsed.attackRoutine.bab, 8);
  assert.equal(parsed.attackRoutine.babText, "+8/+3");

  assert.equal(parsed.abilities.str.value, 17);
  assert.equal(parsed.abilities.dex.value, 13);
  assert.equal(parsed.abilities.con.value, 21);
  assert.equal(parsed.abilities.int.value, 15);
  assert.equal(parsed.abilities.wis.value, 15);
  assert.equal(parsed.abilities.cha.value, 14);

  assert.equal(parsed.senses.darkvision, 60);
  assert.equal(parsed.languages, "Common, Dwarven");
  assert.equal(parsed.favoredClass, "Fighter");

  const trained = Object.fromEntries(parsed.skills.filter((s) => s.ranks > 0).map((s) => [s.key, s.ranks]));
  assert.deepEqual(trained, { apr: 5, blf: 5, dip: 5, hea: 5, lis: 2 });

  const classSkills = parsed.skills.filter((s) => s.classSkill).map((s) => s.key).sort();
  assert.deepEqual(classSkills, ["clm", "crf", "han", "int", "jmp", "rid", "swm"]);

  assert.deepEqual(
    parsed.feats.map((f) => f.name),
    ["Additional Magic Item Space", "Agile", "Acrobatic", "Aligned Attack"]
  );
  assert.equal(parsed.classFeatures.length, 1);
  assert.equal(parsed.classFeatures[0].name, "Bonus feat");
  assert.equal(parsed.classFeatures[0].count, 5);
  assert.equal(parsed.racialFeatures.length, 11);
  assert.ok(parsed.racialFeatures.some((r) => r.name === "Darkvision"));
  assert.ok(parsed.racialFeatures.some((r) => r.name === "Stonecunning"));
  assert.ok(parsed.racialFeatures.some((r) => r.name === "+2 racial bonus on Appraise checks that are related to stone or metal items"));
}

console.log("mythweaver-pdf-parser.test.mjs: all assertions passed");
