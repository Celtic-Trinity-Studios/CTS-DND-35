import test from "node:test";
import assert from "node:assert/strict";
import {
  classFeatureAttackItem,
  getClassFeatureGrants,
  hydrateClassSystem,
  parseClassProgressionTables,
} from "../module/helpers/progression-rules.mjs";
import { maxSpellLevelForClass, resolveSpellLevelForClass, unionSpellClassLevels } from "../module/helpers/spell-list.mjs";
import { preparationForClass } from "../module/helpers/table-combat.mjs";
import { buildClassTabEntries } from "../module/helpers/class-tabs.mjs";

const dreadNecromancerHtml = `
<h3>Advancement</h3>
<table>
  <tr>
    <th rowspan="2">Class Level </th>
    <th rowspan="2">Base Attack Bonus </th>
    <th rowspan="2">Fort Save </th>
    <th rowspan="2">Ref Save </th>
    <th rowspan="2">Will Save </th>
    <th rowspan="2">Special </th>
    <th colspan="9">Spellcasting</th>
  </tr>
  <tr>
    <th>1st </th><th>2nd </th><th>3rd </th><th>4th </th><th>5th </th><th>6th </th><th>7th </th><th>8th </th><th>9th </th>
  </tr>
  <tr><td>1st</td><td>+0</td><td>+0</td><td>+0</td><td>+2</td><td>Charnel touch, rebuke undead</td><td>3</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>
  <tr><td>4th</td><td>+2</td><td>+1</td><td>+1</td><td>+4</td><td>Advanced learning, mental bastion +2</td><td>6</td><td>3</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>
</table>
<p>A dread necromancer casts arcane spells, which are drawn from the dread necromancer's spell list. Like a sorcerer, she can cast any spell she knows without preparing it ahead of time. When a dread necromancer gains access to a new level of spells, she automatically knows all the spells for that level given on the dread necromancer's spell list. To cast a spell, a dread necromancer must have a Charisma score of 10 + the spell's level.</p>
<p><strong>Charnel Touch (Su):</strong> Negative energy flows through a dread necromancer's body. At will, but no more than once per round, she can make a melee touch attack against a living foe that deals 1d8 points of damage, +1 per four class levels.</p>
`;

test("class progression tables read Class Level headers and a following spell-level row", () => {
  const parsed = parseClassProgressionTables(dreadNecromancerHtml);
  assert.deepEqual(parsed.featuresByLevel[1], ["Charnel touch", "rebuke undead"]);
  assert.deepEqual(parsed.spellsPerDayByLevel[1].spellsPerDay, { 1: 3 });
  assert.deepEqual(parsed.spellsPerDayByLevel[4].spellsPerDay, { 1: 6, 2: 3 });
});

test("blank imported caster classes gain spellcasting, features, and known spells from the rules text", () => {
  const system = {
    description: dreadNecromancerHtml,
    spellcasting: { type: "", ability: "", spellLists: "", customSpells: [] },
  };
  hydrateClassSystem("Dread Necromancer", system);
  assert.equal(system.spellcasting.type, "Arcane");
  assert.equal(system.spellcasting.ability, "cha");
  assert.equal(system.spellcasting.spellLists, "Dread Necromancer");
  assert.equal(system.spellcasting.preparation, "spontaneous");
  assert.equal(system.spellcasting.knowsAllSpells, true);
  const beguiler = {
    description: "<p>When you gain access to a new level of spells, you automatically know all the spells for that level on the beguiler's spell list.</p><table><tr><td>Level</td><td>Special</td><td>1st</td></tr><tr><td>1st</td><td>Armored mage</td><td>3</td></tr></table><p>casts arcane spells. must have a Charisma score of 10. without preparing it ahead of time.</p>",
    spellcasting: { type: "", ability: "", spellLists: "" },
  };
  hydrateClassSystem("Beguiler", beguiler);
  assert.equal(beguiler.spellcasting.knowsAllSpells, true);
  assert.equal(maxSpellLevelForClass(system, 1), 1);
  assert.deepEqual(getClassFeatureGrants(system, 0, 1).map((grant) => grant.name), ["Charnel touch", "rebuke undead"]);
  assert.equal(preparationForClass("Dread Necromancer", system.spellcasting.type, system.spellcasting.preparation), "spontaneous");

  const spell = { name: "Cause Fear", system: { classLevels: "Dread Necromancer 1, Sorcerer 1, Wizard 1", spellLevel: 1 } };
  assert.equal(resolveSpellLevelForClass(spell, { name: "Dread Necromancer", system }), 1);

  const [tab] = buildClassTabEntries({
    classes: [{ _id: "dn1", name: "Dread Necromancer", system: { ...system, level: 1 } }],
    spells: [{ _id: "sp1", name: "Cause Fear", system: { spellLevel: 1, casterClass: "Dread Necromancer" } }],
    spellcastingSummary: [{
      key: "dread-necromancer",
      className: "Dread Necromancer",
      type: "Arcane",
      ability: "cha",
      preparation: "spontaneous",
      perDay: [{ level: 1, total: 3, base: 3 }],
    }],
  });
  assert.equal(tab.spellcasting.hasSpells, true);
  assert.equal(tab.spellcasting.isSpontaneous, true);
  assert.equal(tab.unlockedGrants.some((grant) => grant.name === "Charnel touch"), true);
});

test("charnel touch becomes a melee touch attack with class-level damage", () => {
  const level1 = classFeatureAttackItem("Dread Necromancer", 1, "Charnel touch", dreadNecromancerHtml);
  const level4 = classFeatureAttackItem("Dread Necromancer", 4, "Charnel touch", dreadNecromancerHtml);
  assert.equal(level1.system.weaponSubtype, "touch");
  assert.equal(level1.system.damageFormula, "1d8");
  assert.equal(level1.system.spellLike, true);
  assert.equal(level4.system.damageFormula, "1d8+1");
  assert.equal(classFeatureAttackItem("Dread Necromancer", 1, "rebuke undead", dreadNecromancerHtml), null);
});

test("duplicate spell copies keep every class level", () => {
  assert.equal(
    unionSpellClassLevels("Sorcerer 1, Wizard 1", "Dread Necromancer 1, Sorcerer 1, Wizard 1"),
    "Sorcerer 1, Wizard 1, Dread Necromancer 1",
  );
});

test("configured SRD spellcasting is left unchanged", () => {
  const system = {
    description: "<table><tr><td>Level</td><td>Special</td><td>1st</td></tr><tr><td>1st</td><td>Summon familiar</td><td>1</td></tr></table>",
    featuresByLevel: { 1: ["Summon familiar", "Scribe Scroll"] },
    spellcasting: { type: "Arcane", ability: "Int", spellLists: "Wizard", progression: { 1: { spellsPerDay: { 0: 3, 1: 1 } } } },
  };
  hydrateClassSystem("Wizard", system);
  assert.equal(system.spellcasting.ability, "Int");
  assert.equal(system.spellcasting.spellLists, "Wizard");
  assert.deepEqual(system.featuresByLevel[1], ["Summon familiar", "Scribe Scroll"]);
  assert.equal(system.spellcasting.knowsAllSpells, undefined);
});
