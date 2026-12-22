import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { CTSDND35 } from "../module/helpers/config.mjs";
import { SRD_SKILLS, skillReferenceNameForKey } from "../module/helpers/srd-skills.mjs";
import { getCompendiumEntryCategory } from "../module/helpers/compendium-packs.mjs";

test("every SRD character skill has a compendium reference with rules text", () => {
  const byKey = new Map(SRD_SKILLS.map((skill) => [skill.key, skill]));
  assert.equal(CTSDND35.skills.iaf, undefined);
  assert.equal(CTSDND35.skills.mlo, undefined);
  assert.equal(CTSDND35.skills.tru, undefined);
  for (const [key, def] of Object.entries(CTSDND35.skills)) {
    const entry = byKey.get(key);
    assert.ok(entry, `missing skill reference for ${key}`);
    assert.equal(entry.name, def.label);
    assert.match(entry.description, /Key ability:/);
    assert.ok(entry.description.replace(/<[^>]+>/g, "").trim().length > 80, `${def.label} description is too short`);
  }
  assert.equal(SRD_SKILLS.length, Object.keys(CTSDND35.skills).length);
});

test("imported skills join the character skill list", async () => {
  const { characterSkillCatalog, registerImportedSkillDocuments } = await import("../module/helpers/imported-skills.mjs");
  CTSDND35.importedSkills = {};
  assert.equal(characterSkillCatalog().iaf, undefined);
  registerImportedSkillDocuments([
    { name: "Iaijutsu Focus", type: "skill", system: { skillKey: "iaf", ability: "Cha", trainedOnly: true } },
  ]);
  assert.equal(characterSkillCatalog().iaf.label, "Iaijutsu Focus");
  assert.equal(characterSkillCatalog().iaf.ability, "cha");
  CTSDND35.importedSkills = {};
});

test("skill specialties look up the parent skill reference", () => {
  assert.equal(skillReferenceNameForKey("crf--alchemy"), "Craft");
  assert.equal(skillReferenceNameForKey("prf--sing"), "Perform");
  assert.equal(skillReferenceNameForKey("kar"), "Knowledge (Arcana)");
});

test("compendium search treats skill items as the Skills category", () => {
  assert.equal(getCompendiumEntryCategory({ documentName: "Item", type: "skill" }), "skill");
});

test("character sheet skill rows can open a skill reference without replacing the roll", () => {
  const skills = fs.readFileSync(path.resolve("templates/actor/parts/actor-skills.hbs"), "utf8");
  const sheet = fs.readFileSync(path.resolve("module/sheets/actor-sheet.mjs"), "utf8");
  const system = JSON.parse(fs.readFileSync(path.resolve("system.json"), "utf8"));
  assert.match(skills, /skill-info/);
  assert.match(skills, /skill-roll/);
  assert.match(sheet, /_onSkillInfo/);
  assert.match(sheet, /droppedItem\.type === "skill"/);
  assert.equal(system.packs.some((pack) => pack.name === "srd-skills"), true);
  assert.equal(Boolean(system.documentTypes.Item.skill), true);
});
