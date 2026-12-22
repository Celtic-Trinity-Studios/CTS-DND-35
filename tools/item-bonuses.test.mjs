import assert from "node:assert/strict";
import { parseImportJson } from "../module/importer/json-import-parse.mjs";
import {
  bonusesForClassItem,
  bonusesForRaceLabel,
  bonusesFromItem,
  collectActorItemBonuses,
  parseBonusText,
  parseHlEvals,
  toughnessHpFromBonuses,
} from "../module/helpers/item-bonuses.mjs";
import { toughnessFeatHp, toughnessHpFromItems } from "../module/helpers/table-combat.mjs";

const alertness = parseBonusText("<p><b>Benefit:</b> You get a +2 bonus on all Listen checks and Spot checks.</p>");
assert.equal(alertness.skills.lis, 2);
assert.equal(alertness.skills.spt, 2);

const weaponFocus = parseBonusText("You gain a +1 bonus on all attack rolls you make using the selected weapon.");
assert.equal(weaponFocus.attack, 0);

const prowess = parseBonusText("Gain a +1 bonus on all attacks.");
assert.equal(prowess.attack, 1);

const drawback = parseBonusText("You gain a +1 bonus on Intimidate checks. You take a -1 penalty on Diplomacy checks and Bluff checks.");
assert.equal(drawback.skills.int, 1);
assert.equal(drawback.skills.dip, -1);
assert.equal(drawback.skills.blf, -1);

const dodge = parseBonusText("During your action, you designate an opponent and receive a +1 dodge bonus to Armor Class against attacks from that opponent.");
assert.equal(dodge.dodge, 0);

const initiative = parseBonusText("You get a +4 bonus on initiative checks.");
assert.equal(initiative.init, 4);

const saves = parseBonusText("The character gains a +4 bonus on all Fortitude saving throws.");
assert.equal(saves.fort, 4);

const hp = parseBonusText("You gain +9 hit points.");
assert.equal(hp.hp, 9);

const perHd = parseBonusText("You gain a number of hit points equal to your current Hit Dice.");
assert.equal(perHd.hpPerHd, 1);
assert.equal(perHd.hp, 0);

const situational = parseBonusText("You get a +2 bonus on saving throws against poison.");
assert.equal(situational.fort, 0);

const focus = bonusesFromItem({
  type: "feat",
  name: "Skill Focus",
  system: {
    selection: "Listen",
    description: "Choose a skill. Benefit: You get a +3 bonus on all checks involving that skill.",
  },
});
assert.equal(focus.skills.lis, 3);

const imported = bonusesFromItem({
  type: "feat",
  name: "Trail Sense",
  system: { description: "<p>Benefit: You gain +6 hit points.</p>" },
});
assert.equal(imported.hp, 6);
assert.equal(toughnessFeatHp({ type: "feat", name: "Trail Sense", system: { description: "You gain +6 hit points." } }), 6);
assert.equal(toughnessFeatHp("Toughness"), 3);

const stacked = toughnessHpFromItems([
  { type: "feat", name: "Toughness", system: { description: "You gain +3 hit points." } },
  { type: "feat", name: "Trail Sense", system: { description: "Benefit: You gain +9 hit points." } },
  { type: "feat", name: "Trail Sense", system: { description: "Benefit: You gain +9 hit points." } },
], 4);
assert.equal(stacked.classic, 3);
assert.equal(stacked.extra, 18);
assert.equal(stacked.total, 21);

const hdFeat = toughnessHpFromBonuses([
  { type: "feat", name: "Hardy", system: { description: "You gain a number of hit points equal to your current Hit Dice." } },
], 5);
assert.equal(hdFeat.total, 5);

const hl = parseHlEvals([
  "hero.child[kListen].field[Racial].value += 2\n#skillbonus[kSpot] += 2",
]);
assert.equal(hl.skills.lis, 2);
assert.equal(hl.skills.spt, 2);

const elf = bonusesForRaceLabel("Elf");
assert.equal(elf.skills.lis, 2);
assert.equal(elf.skills.src, 2);
assert.equal(elf.lowLight, true);

const halfling = bonusesForRaceLabel("Halfling");
assert.equal(halfling.fort, 1);
assert.equal(halfling.skills.lis, 2);

const dwarf = bonusesForRaceLabel("Dwarf");
assert.equal(dwarf.darkvision, 60);
assert.equal(dwarf.steadySpeed, true);

const importedRace = bonusesForRaceLabel("Trail Folk", {
  label: "Trail Folk",
  description: "+2 racial bonus on Survival checks. Darkvision 60 ft.",
});
assert.equal(importedRace.skills.sur, 2);
assert.equal(importedRace.darkvision, 60);

const monk = bonusesForClassItem(
  { type: "class", name: "Monk", system: { level: 6, featuresByLevel: { 1: ["AC Bonus"], 3: ["Fast Movement"] } } },
  { items: [], systemData: { abilities: { wis: { mod: 2 } }, attributes: { encumbrance: { speedTier: "light" } } } },
);
assert.equal(monk.landSpeed, 20);
assert.equal(monk.ac, 3);

const barbarian = bonusesForClassItem(
  { type: "class", name: "Barbarian", system: { level: 1, featuresByLevel: { 1: ["Fast Movement"] } } },
  { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } },
);
assert.equal(barbarian.landSpeed, 10);

const collected = collectActorItemBonuses([
  { type: "feat", name: "Alertness", system: { description: "You get a +2 bonus on all Listen checks and Spot checks." } },
  { type: "feat", name: "Improved Initiative", system: { description: "You get a +4 bonus on initiative checks." } },
  { type: "feat", name: "Superior Initiative", system: { description: "The character gets a +8 bonus on initiative checks." } },
], { details: { race: "Human" } });
assert.equal(collected.skills.lis, 2);
assert.equal(collected.init, 8);

const stamped = parseImportJson({
  feats: [{ name: " imported Guard", kind: "feat", description: "Benefit: You get a +2 bonus on all Spot checks." }],
  races: [{ name: "Trail Folk", kind: "race", description: "+2 racial bonus on Survival checks.", size: "med", speed: 30 }],
});
assert.equal(stamped.errors.length, 0);
assert.equal(stamped.documents[0].data.system.modifiers.skills.spt, 2);
assert.equal(stamped.documents[1].data.system.modifiers.skills.sur, 2);

const listenTo = parseBonusText("+2 to Listen, Search and Spot checks.");
assert.equal(listenTo.skills.lis, 2);
assert.equal(listenTo.skills.src, 2);
assert.equal(listenTo.skills.spt, 2);

const pairedRacial = parseBonusText("Duergar have a +4 racial bonus on Move Silently checks and a +1 racial bonus on Listen and Spot checks.");
assert.equal(pairedRacial.skills.mov, 4);
assert.equal(pairedRacial.skills.lis, 1);
assert.equal(pairedRacial.skills.spt, 1);

const knowledge = parseBonusText("You gain a +1 bonus on Knowledge checks (although this does not let you use a Knowledge skill untrained).");
assert.equal(knowledge.skills.kna, 1);
assert.equal(knowledge.skills["klo--although-this-does-not-let-you-use-a-knowledge-untrained"], undefined);

const hotSave = parseBonusText("You receive a +2 competence bonus on Fortitude saves made to avoid nonlethal damage in hot environments.");
assert.equal(hotSave.fort, 0);

const hide = parseBonusText("Your natural armor increases by 1.");
assert.equal(hide.naturalArmor, 1);

const hlEval = parseHlEvals([
  "container.childfound[kListen].field[Bonus].value = container.childfound[kListen].field[Bonus].value + 1\n#skillbonus[kMoveSil] += 4\nhero.child[ArmorClass].field[tACNatural].value += 1",
]);
assert.equal(hlEval.skills.lis, 1);
assert.equal(hlEval.skills.mov, 4);
assert.equal(hlEval.naturalArmor, 1);

const hlRace = bonusesFromItem({
  type: "race",
  name: "Trail Folk",
  system: { description: "A traveling people." },
  flags: { hl: { bootstraps: ["rDarkVis2", "rLowLight", "rSturdy"], evals: ["#skillbonus[kListen] += 2"] } },
});
assert.equal(hlRace.darkvision, 60);
assert.equal(hlRace.lowLight, true);
assert.equal(hlRace.steadySpeed, true);
assert.equal(hlRace.skills.lis, 2);

const databaseFeat = parseImportJson({
  records: [{
    kind: "feats",
    name: "Trail Guard",
    databaseData: {
      descriptionText: "A trail guard.",
      fields: {
        field_rule_benefit: { field_rule_benefit_value: ["<p>You gain a +2 bonus on all Listen checks and Spot checks.</p>"] },
      },
    },
  }],
});
assert.equal(databaseFeat.errors.length, 0);
assert.match(databaseFeat.documents[0].data.system.description, /Listen checks/);
assert.equal(databaseFeat.documents[0].data.system.modifiers.skills.lis, 2);
assert.equal(databaseFeat.documents[0].data.system.modifiers.skills.spt, 2);

const defender = bonusesForClassItem({
  type: "class",
  name: "Dwarven Defender",
  system: {
    level: 10,
    featuresByLevel: { 1: ["Defensive stance 1/day"], 6: ["Damage reduction 3/-"], 10: ["Damage reduction 6/-"] },
    description: `<table><tr><td>Level</td><td>AC Bonus</td><td>Special</td></tr><tr><td>1st</td><td>+1</td><td>Defensive stance 1/day</td></tr><tr><td>10th</td><td>+4</td><td>Damage reduction 6/-</td></tr></table>
      <p>AC Bonus (Ex): The dwarven defender receives a dodge bonus to Armor Class that starts at +1 and improves as the defender gains levels, until it reaches +4 at 10th level.</p>`,
  },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(defender.dodge, 4);
assert.equal(defender.dr, 6);

const blessing = bonusesForClassItem({
  type: "class",
  name: "Blackguard",
  system: {
    level: 2,
    featuresByLevel: { 2: ["Dark blessing"] },
    description: "Dark Blessing (Su): A blackguard applies his Charisma modifier (if positive) as a bonus on all saving throws. A blackguard can freely choose which spells to prepare.",
  },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(blessing.chaToSaves, true);

const disciple = bonusesForClassItem({
  type: "class",
  name: "Dragon Disciple",
  system: {
    level: 10,
    featuresByLevel: {
      1: ["Natural armor increase (+1)"],
      2: ["Ability boost (Str +2)"],
      4: ["Ability boost (Str +2)", "natural armor increase (+2)"],
      5: ["Blindsense 30 ft."],
      6: ["Ability boost (Con +2)"],
      7: ["natural armor increase (+3)"],
      8: ["Ability boost (Int +2)"],
      10: ["Blindsense 60 ft.", "dragon apotheosis"],
    },
    description: "Apotheosis: At 10th level, a dragon disciple takes on the half-dragon template. He gains +4 to Strength and +2 to Charisma. His natural armor bonus increases to +4, and he acquires low-light vision, 60-foot darkvision.",
  },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(disciple.naturalArmor, 4);
assert.equal(disciple.abilities.str, 8);
assert.equal(disciple.abilities.cha, 2);
assert.equal(disciple.darkvision, 60);
assert.equal(disciple.lowLight, true);

console.log("item bonus tests passed");
