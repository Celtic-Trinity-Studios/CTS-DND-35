import assert from "node:assert/strict";
import {
  extractSpellLevelLine,
  formatSpellClassLevelEntries,
  getSpellClassLevelEntries,
  getSpellPickCapsByLevel,
  maxSpellLevelForClass,
  mergeChoiceListsWithWorld,
  normalizeCustomClassSpells,
  normalizeSpellClassAlias,
  organizeWizardSpells,
  parseClassSpellLists,
  parseSpellClassLevelEntries,
  resolveSpellLevelForClass,
  spellClassLevelMap,
  upsertSpellLevelInDescription,
} from "../module/helpers/spell-list.mjs";

const SRD_FIREBALL = `<div topic='Fireball' level='5'><p><h5>Fireball</h5></p><table width='100%'><tr><td><b>Level:</b><br/></td><td>Sorcerer/Wizard 3<br/></td></tr><tr><td><b>Components:</b></td><td>V, S, M</td></tr></table><p>Boom.</p></div>`;

// Alias normalization
assert.equal(normalizeSpellClassAlias("Sor"), "sorcerer");
assert.equal(normalizeSpellClassAlias("Wiz."), "wizard");
assert.equal(normalizeSpellClassAlias("Clr"), "cleric");
assert.equal(normalizeSpellClassAlias("Warlock"), "warlock");
assert.equal(normalizeSpellClassAlias("Dread  Necromancer"), "dread necromancer");

// Extracting & parsing SRD table Level line
assert.equal(extractSpellLevelLine(SRD_FIREBALL), "Sorcerer/Wizard 3");
assert.deepEqual(parseSpellClassLevelEntries("Sorcerer/Wizard 3, Warlock 2"), [
  { label: "Sorcerer/Wizard", level: 3 },
  { label: "Warlock", level: 2 },
]);
assert.equal(
  formatSpellClassLevelEntries([
    { label: "Sorcerer/Wizard", level: 3 },
    { label: "Warlock", level: 2 },
  ]),
  "Sorcerer/Wizard 3, Warlock 2"
);

// Upserting into SRD table preserves table markup and trailing <br/>
const updatedSrd = upsertSpellLevelInDescription(SRD_FIREBALL, [
  { label: "Sorcerer/Wizard", level: 3 },
  { label: "Warlock", level: 2 },
]);
assert.ok(updatedSrd.includes("<td>Sorcerer/Wizard 3, Warlock 2<br/></td>"));
assert.equal(extractSpellLevelLine(updatedSrd), "Sorcerer/Wizard 3, Warlock 2");

// Upserting into empty or description without Level line
assert.equal(
  upsertSpellLevelInDescription("", [{ label: "Warlock", level: 1 }]),
  "<p><strong>Level:</strong> Warlock 1</p>"
);
const withInserted = upsertSpellLevelInDescription("<p>Eldritch energy.</p>", [
  { label: "Warlock", level: 1 },
]);
assert.equal(withInserted, "<p><strong>Level:</strong> Warlock 1</p>\n<p>Eldritch energy.</p>");

// Updating inline HTML Level line and removing all entries
const updatedInline = upsertSpellLevelInDescription(withInserted, [
  { label: "Warlock", level: 1 },
  { label: "Sorcerer", level: 2 },
]);
assert.equal(updatedInline, "<p><strong>Level:</strong> Warlock 1, Sorcerer 2</p>\n<p>Eldritch energy.</p>");
assert.equal(upsertSpellLevelInDescription(updatedInline, []), "<p>Eldritch energy.</p>");

// Plain text Level line
assert.equal(
  upsertSpellLevelInDescription("Level: Bard 1\nSings loudly.", [
    { label: "Bard", level: 1 },
    { label: "Skald", level: 1 },
  ]),
  "Level: Bard 1, Skald 1\nSings loudly."
);

// HTML escaping in upserted label
const escaped = upsertSpellLevelInDescription("", [{ label: "A & B", level: 2 }]);
assert.equal(escaped, "<p><strong>Level:</strong> A &amp; B 2</p>");
assert.equal(extractSpellLevelLine(escaped), "A & B 2");

// getSpellClassLevelEntries prefers description when present, falls back to classLevels
assert.deepEqual(
  getSpellClassLevelEntries({ description: updatedInline, classLevels: "Old 9" }),
  [
    { label: "Warlock", level: 1 },
    { label: "Sorcerer", level: 2 },
  ]
);
assert.deepEqual(
  getSpellClassLevelEntries({ description: "<p>No level line.</p>", classLevels: "Warlock 4" }),
  [{ label: "Warlock", level: 4 }]
);

// spellClassLevelMap expands Sorcerer/Wizard and custom classes
const map = spellClassLevelMap({ description: updatedSrd });
assert.equal(map["sorcerer/wizard"], 3);
assert.equal(map.sorcerer, 3);
assert.equal(map.wizard, 3);
assert.equal(map.warlock, 2);

// normalizeCustomClassSpells deduplicates by lowercase name and sorts by level then name
assert.deepEqual(
  normalizeCustomClassSpells([
    { name: "Fireball", level: 3, uuid: "Compendium.a" },
    { name: "Darkness", level: 2 },
    { name: "fireball", level: 2, uuid: "Compendium.b" },
    { name: "   ", level: 1 },
  ]),
  [
    { name: "Darkness", level: 2, uuid: "" },
    { name: "fireball", level: 2, uuid: "Compendium.b" },
  ]
);

// parseClassSpellLists
assert.deepEqual(parseClassSpellLists("Wizard, Cleric, wizard"), ["Wizard", "Cleric"]);

// resolveSpellLevelForClass
const fireball = { uuid: "Item.fb", name: "Fireball", description: SRD_FIREBALL };
const cureLight = {
  uuid: "Item.clw",
  name: "Cure Light Wounds",
  description: "<p><strong>Level:</strong> Bard 1, Cleric 1, Ranger 2</p>",
};
const warlock = {
  name: "Warlock",
  system: {
    spellcasting: {
      type: "arcane",
      ability: "cha",
      spellLists: "Bard",
      customSpells: [
        { name: "Fireball", level: 2, uuid: "" }, // overrides standard Wizard 3
      ],
    },
  },
};
assert.equal(resolveSpellLevelForClass(fireball, warlock), 2);
assert.equal(resolveSpellLevelForClass(cureLight, warlock), 1); // inherited from Bard
assert.equal(resolveSpellLevelForClass(fireball, "Wizard"), 3);
assert.equal(resolveSpellLevelForClass(fireball, "Cleric"), null);

// Custom spell matched by UUID even if renamed
const renamedSpell = { uuid: "Item.secret", name: "Shadow Blast", description: "" };
const uuidClass = {
  name: "Hex",
  system: { spellcasting: { customSpells: [{ name: "Old Name", level: 4, uuid: "Item.secret" }] } },
};
assert.equal(resolveSpellLevelForClass(renamedSpell, uuidClass), 4);

// maxSpellLevelForClass
assert.equal(maxSpellLevelForClass({ spellcasting: { type: "none" } }, 5), -1);
assert.equal(maxSpellLevelForClass({ spellcasting: { type: "arcane" } }, 1), 9); // custom class without progression
const paladinSys = {
  spellcasting: {
    type: "divine",
    progression: { 1: { spellsPerDay: {} }, 4: { spellsPerDay: { 1: 0 } }, 6: { spellsPerDay: { 1: 1 } } },
  },
};
assert.equal(maxSpellLevelForClass(paladinSys, 1), -1);
assert.equal(maxSpellLevelForClass(paladinSys, 6), 1);

// maxSpellLevelForClass + getSpellPickCapsByLevel for spontaneous casters with spellsKnown
const sorcererSys = {
  spellcasting: {
    type: "arcane",
    progression: {
      1: { spellsPerDay: { 0: 5, 1: 3 }, spellsKnown: { 0: 4, 1: 2 } },
      4: { spellsPerDay: { 0: 6, 1: 6, 2: 3 }, spellsKnown: { 0: 6, 1: 3, 2: 1 } },
      5: { spellsPerDay: { 0: 6, 1: 6, 2: 4 }, spellsKnown: { 0: 6, 1: 4, 2: 2 } },
      6: { spellsPerDay: { 0: 6, 1: 6, 2: 5, 3: 3 }, spellsKnown: { 0: 7, 1: 4, 2: 2, 3: 1 } },
    },
  },
};
assert.equal(maxSpellLevelForClass(sorcererSys, 5), 2);
assert.equal(maxSpellLevelForClass(sorcererSys, 6), 3);
assert.deepEqual(getSpellPickCapsByLevel(sorcererSys, 0, 1), { 0: 4, 1: 2 });
assert.deepEqual(getSpellPickCapsByLevel(sorcererSys, 4, 5), { 1: 1, 2: 1 });
assert.deepEqual(getSpellPickCapsByLevel(sorcererSys, 5, 6), { 0: 1, 3: 1 });

// Bard 2 has 0 base 1st-level spells/day (bonus slots only) but 2 1st-level spells known
const bardSys = {
  spellcasting: {
    type: "arcane",
    progression: {
      1: { spellsPerDay: { 0: 2 }, spellsKnown: { 0: 4 } },
      2: { spellsPerDay: { 0: 3, 1: 0 }, spellsKnown: { 0: 5, 1: 2 } },
      5: { spellsPerDay: { 0: 3, 1: 3, 2: 1 }, spellsKnown: { 0: 6, 1: 4, 2: 3 } },
      6: { spellsPerDay: { 0: 3, 1: 3, 2: 2 }, spellsKnown: { 0: 6, 1: 4, 2: 3 } },
    },
  },
};
assert.equal(maxSpellLevelForClass(bardSys, 2), 1);
assert.deepEqual(getSpellPickCapsByLevel(bardSys, 1, 2), { 0: 1, 1: 2 });
assert.deepEqual(getSpellPickCapsByLevel(bardSys, 5, 6), {});

// Custom spontaneous class without spellsKnown falls back to spellsPerDay diff
const customSpont = {
  spellcasting: {
    type: "arcane",
    progression: {
      1: { spellsPerDay: { 0: 3, 1: 1 } },
      2: { spellsPerDay: { 0: 4, 1: 2 } },
    },
  },
};
assert.deepEqual(getSpellPickCapsByLevel(customSpont, 1, 2), { 0: 1, 1: 1 });

// parseClassProgressionTables handles self-closing <td/>, Spells Known table, and secondary tables
const { parseClassProgressionTables } = await import("../module/helpers/progression-rules.mjs");
const sampleClassHtml = `
<table>
  <tr><td colspan="9"><b>Table: The Sorcerer</b></td></tr>
  <tr><td>Level</td><td>BAB</td><td>Fort</td><td>Ref</td><td>Will</td><td>Special</td><td>0</td><td>1st</td><td>2nd</td></tr>
  <tr><td>1st</td><td>+0</td><td>+0</td><td>+0</td><td>+2</td><td>Summon familiar</td><td>5</td><td>3</td><td>-</td></tr>
  <tr><td>4th</td><td>+2</td><td>+1</td><td>+1</td><td>+4</td><td/><td>6</td><td>6</td><td>3<sup>1</sup></td></tr>
  <tr><td>5th</td><td>+2</td><td>+1</td><td>+1</td><td>+4</td><td/><td>6</td><td>6</td><td>4</td></tr>
</table>
<table>
  <tr><td colspan="4"><b>Table: Sorcerer Spells Known</b></td></tr>
  <tr><td>Level</td><td>0</td><td>1st</td><td>2nd</td></tr>
  <tr><td>1st</td><td>4</td><td>2</td><td>-</td></tr>
  <tr><td>4th</td><td>6</td><td>3</td><td>1</td></tr>
  <tr><td>5th</td><td>6</td><td>4</td><td>2</td></tr>
  <tr><td colspan="4">1 Footnote line should not match level 1.</td></tr>
</table>
<table>
  <tr><td>Class Level</td><td>Special</td></tr>
  <tr><td>1st-2nd</td><td>Should not overwrite</td></tr>
</table>
`;
const parsedProg = parseClassProgressionTables(sampleClassHtml);
assert.deepEqual(parsedProg.featuresByLevel, { 1: ["Summon familiar"] });
assert.deepEqual(parsedProg.spellsPerDayByLevel[4], {
  spellsPerDay: { 0: 6, 1: 6, 2: 3 },
  spellsKnown: { 0: 6, 1: 3, 2: 1 },
});
assert.deepEqual(parsedProg.spellsPerDayByLevel[5], {
  spellsPerDay: { 0: 6, 1: 6, 2: 4 },
  spellsKnown: { 0: 6, 1: 4, 2: 2 },
});

// mergeChoiceListsWithWorld
const merged = mergeChoiceListsWithWorld(
  [
    { uuid: "Compendium.fb", name: "Fireball" },
    { uuid: "Compendium.mm", name: "Magic Missile" },
  ],
  [
    { uuid: "Item.fb-custom", name: "fireball" },
    { uuid: "Item.eb", name: "Eldritch Blast" },
  ]
);
assert.deepEqual(
  merged.map((d) => d.uuid).sort(),
  ["Compendium.mm", "Item.eb", "Item.fb-custom"]
);

const keptSrd = mergeChoiceListsWithWorld(
  [{ uuid: "Compendium.monk", name: "Monk", system: { description: "<p>SRD monk.</p>" } }],
  [{ uuid: "Item.monk-blank", name: "Monk", system: { description: "" } }],
);
assert.equal(keptSrd.find((d) => d.name === "Monk").uuid, "Compendium.monk");

// organizeWizardSpells (multiclass level/class/name sorting and filtering)
const sampleSpells = [
  {
    uuid: "s-mm",
    name: "Magic Missile",
    spellLevel: 1,
    casterClasses: ["Sorcerer"],
    casterClassLevels: { sorcerer: 1 },
    classNames: ["Sorcerer/Wizard"],
  },
  {
    uuid: "s-dm",
    name: "Detect Magic",
    spellLevel: 0,
    casterClasses: ["Cleric", "Sorcerer"],
    casterClassLevels: { cleric: 0, sorcerer: 0 },
    classNames: ["Cleric", "Sorcerer/Wizard"],
  },
  {
    uuid: "s-clw",
    name: "Cure Light Wounds",
    spellLevel: 1,
    casterClasses: ["Cleric"],
    casterClassLevels: { cleric: 1 },
    classNames: ["Cleric", "Bard"],
  },
  {
    uuid: "s-aid",
    name: "Aid",
    spellLevel: 2,
    casterClasses: ["Cleric"],
    casterClassLevels: { cleric: 2 },
    classNames: ["Cleric"],
  },
];

const byLevel = organizeWizardSpells(sampleSpells, {
  sortBy: "level",
  casterClassNames: ["Sorcerer", "Cleric"],
  collapsedMap: { "0": true },
});
assert.equal(byLevel.isFlat, false);
assert.deepEqual(
  byLevel.groups.map((g) => ({ key: g.key, label: g.label, collapsed: g.collapsed, names: g.spells.map((s) => s.name) })),
  [
    { key: "0", label: "Level 0", collapsed: true, names: ["Detect Magic"] },
    { key: "1", label: "Level 1", collapsed: false, names: ["Cure Light Wounds", "Magic Missile"] },
    { key: "2", label: "Level 2", collapsed: false, names: ["Aid"] },
  ]
);
assert.deepEqual(
  byLevel.classOptions.map((o) => o.value),
  ["Cleric", "Sorcerer"]
);

const byClass = organizeWizardSpells(sampleSpells, {
  sortBy: "class",
  casterClassNames: ["Sorcerer", "Cleric"],
});
assert.deepEqual(
  byClass.groups.map((g) => ({ label: g.label, names: g.spells.map((s) => s.name) })),
  [
    { label: "Cleric", names: ["Detect Magic", "Cure Light Wounds", "Aid"] },
    { label: "Sorcerer", names: ["Detect Magic", "Magic Missile"] },
  ]
);

const filteredClericL1 = organizeWizardSpells(sampleSpells, {
  sortBy: "level",
  classFilter: "Cleric",
  levelFilter: "1",
  casterClassNames: ["Sorcerer", "Cleric"],
});
assert.deepEqual(
  filteredClericL1.spells.map((s) => s.name),
  ["Cure Light Wounds"]
);

const byName = organizeWizardSpells(sampleSpells, {
  sortBy: "name",
  casterClassNames: ["Sorcerer", "Cleric"],
});
assert.equal(byName.isFlat, true);
assert.deepEqual(
  byName.spells.map((s) => s.name),
  ["Aid", "Cure Light Wounds", "Detect Magic", "Magic Missile"]
);

console.log("spell-list tests passed");
