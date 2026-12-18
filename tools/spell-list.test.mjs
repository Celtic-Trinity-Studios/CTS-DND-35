import assert from "node:assert/strict";
import {
  extractSpellLevelLine,
  formatSpellClassLevelEntries,
  getSpellClassLevelEntries,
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
