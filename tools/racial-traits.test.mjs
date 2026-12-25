import test from "node:test";
import assert from "node:assert/strict";

import { CTSDND35 } from "../module/helpers/config.mjs";
import { raceDefinitionFromDocument, registerRaceDocuments } from "../module/helpers/compendium-races.mjs";
import { bonusesForRaceLabel, parseBonusText } from "../module/helpers/item-bonuses.mjs";
import {
  parseFavoredClass,
  parseRacialTraits,
  raceAbilityDelta,
  racialAbilityAdjustments,
  racialProfile,
  racialTraitItemData,
} from "../module/helpers/racial-traits.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hasPowerfulBuild } from "../module/helpers/phb-rest.mjs";

const goliathDescription = `<h3>Racial Traits</h3><ul>
  <li>Monstrous Humanoid: As monstrous humanoids, goliaths are proficient with all simple weapons, but they have no proficiency with any armor or shield.</li>
  <li>Powerful Build: The physical stature of a goliath lets him function in many ways as if he were one size category larger. A goliath can use weapons designed for a creature one size larger without penalty.</li>
  <li>Mountain Movement: Goliaths can make standing long jumps and high jumps as if they were running long jumps and high jumps.</li>
  <li>Acclimated: Goliaths are automatically acclimated to life at high altitude.</li>
  <li>+2 bonus on Sense Motive checks: When speaking to one another, goliaths tend to augment their verbal communication with subtle body language.</li>
  <li>Favored Class: Barbarian. A multiclass goliath's barbarian class does not count when determining whether he takes an experience point penalty.</li>
  <li>Level adjustment +1.</li>
</ul>`;

test("parseRacialTraits keeps special abilities and drops bookkeeping lines", () => {
  const traits = parseRacialTraits(goliathDescription);
  assert.deepEqual(traits.map((trait) => trait.name), [
    "Monstrous Humanoid",
    "Powerful Build",
    "Mountain Movement",
    "Acclimated",
    "+2 bonus on Sense Motive checks",
  ]);
  assert.equal(parseFavoredClass(goliathDescription), "Barbarian");
});

test("racialAbilityAdjustments reads full and abbreviated adjustments", () => {
  assert.deepEqual(racialAbilityAdjustments("+4 Strength, -2 Dexterity, +2 Constitution."), {
    str: 4,
    dex: -2,
    con: 2,
  });
  assert.deepEqual(racialAbilityAdjustments("+4 Str, -2 Dex, +2 Con"), {
    str: 4,
    dex: -2,
    con: 2,
  });
  assert.deepEqual(racialAbilityAdjustments("Strength +4, Constitution +2, Intelligence -2, Charisma -2."), {
    str: 4,
    con: 2,
    int: -2,
    cha: -2,
  });
});

test("built-in races expose their SRD racial traits", () => {
  const dwarf = racialProfile("Dwarf");
  assert.equal(dwarf.traits.some((trait) => trait.name === "Darkvision"), true);
  assert.equal(dwarf.traits.some((trait) => trait.name === "Stonecunning"), true);
  assert.equal(dwarf.favoredClass, "Fighter");
  assert.equal(dwarf.identity.creatureSubtype, "dwarf");

  const halfGiant = racialProfile("Half-Giant");
  assert.equal(halfGiant.traits.some((trait) => trait.name === "Powerful Build"), true);
  assert.equal(halfGiant.identity.creatureType, "Giant");
  assert.equal(hasPowerfulBuild({ race: "Half-Giant" }), true);
});

test("an imported Goliath writeup grants Powerful Build and Sense Motive", () => {
  CTSDND35.races["pack-goliath"] = {
    label: "Goliath",
    description: goliathDescription,
    abilities: {},
  };
  const profile = racialProfile("Goliath");
  assert.equal(profile.traits.some((trait) => trait.name === "Powerful Build"), true);
  assert.equal(profile.favoredClass, "Barbarian");
  assert.equal(profile.identity.creatureType, "Monstrous Humanoid");

  const item = racialTraitItemData("Goliath", profile.traits.find((trait) => trait.name === "Powerful Build"));
  assert.equal(item.system.featureType, "racial");
  assert.equal(item.flags["cts-dnd-35"].racialTrait, true);
  assert.equal(hasPowerfulBuild({ race: "Human", items: [item] }), true);

  const sense = parseBonusText("+2 bonus on Sense Motive checks: When speaking to one another, goliaths tend to augment their verbal communication with subtle body language.");
  assert.equal(sense.skills.sen, 2);
  assert.equal(bonusesForRaceLabel("Goliath", CTSDND35.races["pack-goliath"]).skills.sen, 2);
  assert.equal(bonusesForRaceLabel("Goliath", {
    ...CTSDND35.races["pack-goliath"],
    modifiers: { skills: { sen: 2 } },
  }).skills.sen, 2);
  delete CTSDND35.races["pack-goliath"];
});

test("a later race document fills ability adjustments an earlier import left blank", () => {
  const blank = raceDefinitionFromDocument({
    name: "Trailborn",
    type: "race",
    system: { description: "<p>A traveling people.</p>", abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 } },
  });
  const filled = raceDefinitionFromDocument({
    name: "Trailborn",
    type: "race",
    system: { description: "<p>+2 Str, -2 Dex</p>", abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 } },
  });
  assert.equal(blank.abilities.str, undefined);
  assert.equal(filled.abilities.str, 2);
  assert.equal(filled.abilities.dex, -2);
  assert.equal(filled.abilitiesFromText, true);

  const before = { ...CTSDND35.races };
  try {
    registerRaceDocuments([
      { name: "Trailborn", type: "race", system: { description: "<p>A traveling people.</p>", abilities: {} } },
      { name: "Trailborn", type: "race", system: { description: "<p>+2 Str, -2 Dex. Racial Traits</p>", abilities: {} } },
    ]);
    const registered = Object.values(CTSDND35.races).find((race) => race.label === "Trailborn");
    assert.equal(registered.abilities.str, 2);
    assert.equal(registered.abilities.dex, -2);
  } finally {
    for (const key of Object.keys(CTSDND35.races)) {
      if (!(key in before)) delete CTSDND35.races[key];
    }
  }
});

test("a blank racial ability record is caught up when the race later supplies mods", () => {
  assert.deepEqual(
    raceAbilityDelta({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, {
      abilities: { str: 4, dex: -2, con: 2 },
      abilitiesFromText: true,
    }),
    { str: 4, dex: -2, con: 2, int: 0, wis: 0, cha: 0 },
  );
  assert.equal(raceAbilityDelta({ str: 4, dex: -2, con: 2 }, { abilities: { str: 4, dex: -2, con: 2 } }), null);
  assert.equal(raceAbilityDelta(null, { abilities: { str: 2, con: -2 } }), null);
  assert.deepEqual(
    raceAbilityDelta(null, { abilities: { str: 2 }, abilitiesFromText: true }),
    { str: 2, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
  );
});

test("a blank imported Goliath keeps racial traits and gains the other copy's ability adjustments", () => {
  const worldGoliath = {
    name: "Goliath",
    type: "race",
    system: {
      description: goliathDescription,
      abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
      levelAdjustment: 1,
    },
  };
  const heroLabGoliath = {
    name: "Goliath",
    type: "race",
    system: {
      description: "<p><strong>Ability Adjustments:</strong> +4 Str, -2 Dex, +2 Con</p><p>Goliaths are massive creatures.</p>",
      abilities: { str: 4, dex: -2, con: 2, int: 0, wis: 0, cha: 0 },
      levelAdjustment: 1,
    },
  };
  const before = { ...CTSDND35.races };
  try {
    registerRaceDocuments([worldGoliath]);
    registerRaceDocuments([heroLabGoliath], { enrichOnly: true });
    const registered = Object.values(CTSDND35.races).find((race) => race.label === "Goliath");
    assert.equal(registered.abilities.str, 4);
    assert.equal(registered.abilities.dex, -2);
    assert.equal(registered.abilities.con, 2);
    assert.equal(racialProfile("Goliath").traits.some((trait) => trait.name === "Powerful Build"), true);
    assert.equal(bonusesForRaceLabel("Goliath", registered).skills.sen, 2);
    assert.deepEqual(
      raceAbilityDelta({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, registered),
      { str: 4, dex: -2, con: 2, int: 0, wis: 0, cha: 0 },
    );
  } finally {
    for (const key of Object.keys(CTSDND35.races)) {
      if (!(key in before)) delete CTSDND35.races[key];
    }
  }
});

test("the character Features tab lists racial traits", () => {
  const sheet = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "templates/actor/actor-character-sheet.hbs"), "utf8");
  assert.equal(sheet.includes("items.racialFeatures"), true);
  assert.equal(sheet.includes("Racial Traits"), true);
});
