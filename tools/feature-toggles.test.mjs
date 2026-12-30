import test from "node:test";
import assert from "node:assert/strict";
import {
  concealmentFromActiveFeatures,
  featureConcealment,
  featureIsOn,
  featureIsToggleable,
} from "../module/helpers/feature-toggles.mjs";
import { collectActorItemBonuses } from "../module/helpers/item-bonuses.mjs";
import { templateSpecialAbilities } from "../module/helpers/creature-templates.mjs";
import { parseImportJson } from "../module/importer/json-import-parse.mjs";
import fs from "node:fs";

test("toggleable features store on/off in system.active", () => {
  const off = { type: "feature", name: "Shadow Blend", system: { toggleable: true, active: false } };
  const on = { type: "feature", name: "Shadow Blend", system: { toggleable: "true", active: "true" } };
  const always = { type: "feature", name: "Darkvision", system: { active: false } };
  assert.equal(featureIsToggleable(off), true);
  assert.equal(featureIsOn(off), false);
  assert.equal(featureIsOn(on), true);
  assert.equal(featureIsToggleable(always), false);
  assert.equal(featureIsOn(always), true);
});

test("martial stances can be turned on and off", () => {
  const stance = { type: "feature", name: "Punishing Stance", system: { featureType: "stance", active: false } };
  const imported = { type: "feature", name: "Punishing Stance", system: { featureType: "custom", source: "3.5 - Tome of Battle", active: false } };
  assert.equal(featureIsToggleable(stance), true);
  assert.equal(featureIsToggleable(imported), true);
  assert.equal(featureIsOn(stance), false);
  assert.equal(featureIsOn({ ...stance, system: { featureType: "stance", active: true } }), true);
});

test("older Shadow Blend features without the flag can still be turned off", () => {
  const legacy = { type: "feature", name: "Shadow Blend", system: {} };
  assert.equal(featureIsToggleable(legacy), true);
  assert.equal(featureIsOn(legacy), false);
  assert.equal(featureConcealment(legacy), 0);
  assert.equal(featureConcealment({ ...legacy, system: { active: true } }), 50);
});

test("inactive toggleable features do not grant stored bonuses", () => {
  const collected = collectActorItemBonuses([
    {
      type: "feature",
      name: "Shadow Creature Luck Saves",
      system: { toggleable: true, active: false, modifiers: { fort: 2, ref: 2, will: 2 } },
    },
    {
      type: "feature",
      name: "Shadow Creature Luck Saves On",
      system: { toggleable: true, active: true, modifiers: { fort: 2, ref: 2, will: 2 } },
    },
  ]);
  assert.equal(collected.fort, 2);
  assert.equal(collected.ref, 2);
  assert.equal(collected.will, 2);
});

test("active feature concealment is the highest on ability", () => {
  assert.equal(concealmentFromActiveFeatures([
    { type: "feature", name: "Shadow Blend", system: { toggleable: true, active: true, concealment: 50 } },
    { type: "feature", name: "Blur", system: { toggleable: true, active: false, concealment: 20 } },
  ]), 50);
});

test("Shadow Creature templates grant Shadow Blend as a toggleable ability", () => {
  const rows = templateSpecialAbilities({ name: "Shadow Creature", system: {} });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Shadow Blend");
  assert.equal(rows[0].toggleable, true);
  assert.equal(rows[0].concealment, 50);
});

test("Shadow Creature import stores Shadow Blend on the feature and template", () => {
  const payload = JSON.parse(fs.readFileSync(new URL("../docs/import-shadow-creature.json", import.meta.url), "utf8"));
  const parsed = parseImportJson(payload);
  assert.equal(parsed.errors.length, 0);
  const template = parsed.documents.find((doc) => doc.data.type === "template");
  const blend = parsed.documents.find((doc) => doc.data.name === "Shadow Blend" && doc.data.type === "feature");
  assert.equal(template.data.system.specialAbilities[0].name, "Shadow Blend");
  assert.equal(template.data.system.specialAbilities[0].toggleable, true);
  assert.equal(blend.data.system.toggleable, true);
  assert.equal(blend.data.system.active, false);
  assert.equal(blend.data.system.concealment, 50);
  assert.equal((template.data.system.spellLike || []).length, 0);
  assert.equal(template.data.system.specialAbilityChoices.options.length, 7);
});
