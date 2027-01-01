import assert from "node:assert/strict";
import { parseImportJson } from "../module/importer/json-import-parse.mjs";
import {
  bonusesForClassItem,
  bonusesForRaceLabel,
  bonusesFromItem,
  collectActorItemBonuses,
  naturalArmorFromHlFields,
  parseBonusText,
  parseHlEvals,
  toughnessHpFromBonuses,
} from "../module/helpers/item-bonuses.mjs";
import { CTSDND35 } from "../module/helpers/config.mjs";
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

const grantedInitFeature = collectActorItemBonuses([
  {
    type: "feature",
    name: "Improved Initiative",
    system: { description: "<p>Granted by Samurai at class level 8.</p>", featureType: "class" },
  },
]);
assert.equal(grantedInitFeature.init, 4);

const samuraiWriteup = collectActorItemBonuses([
  {
    type: "feature",
    name: "Improved Initiative",
    system: {
      description: "<p>At 8th level, the samurai has practiced iaijutsu techniques used in ritual duels between two samurai, and he is able to anticipate when any enemy will attack. He now has the Improved Initiative feat.</p>",
    },
  },
]);
assert.equal(samuraiWriteup.init, 4);

const featAndGrantedFeature = collectActorItemBonuses([
  { type: "feat", name: "Improved Initiative", system: { description: "" } },
  {
    type: "feature",
    name: "Improved Initiative",
    system: { description: "<p>Granted by Samurai at class level 8.</p>" },
  },
]);
assert.equal(featAndGrantedFeature.init, 4);

const superiorOverGranted = collectActorItemBonuses([
  { type: "feat", name: "Superior Initiative", system: { description: "" } },
  {
    type: "feature",
    name: "Improved Initiative",
    system: { description: "<p>Granted by Samurai at class level 8.</p>" },
  },
]);
assert.equal(superiorOverGranted.init, 8);

const samuraiClass = collectActorItemBonuses([
  {
    type: "class",
    name: "Samurai",
    system: {
      level: 8,
      featuresByLevel: { 8: ["Improved Initiative"] },
    },
  },
]);
assert.equal(samuraiClass.init, 4);

const samuraiBeforeGrant = collectActorItemBonuses([
  {
    type: "class",
    name: "Samurai",
    system: {
      level: 7,
      featuresByLevel: { 8: ["Improved Initiative"] },
    },
  },
]);
assert.equal(samuraiBeforeGrant.init, 0);

const samuraiClassAndFeat = collectActorItemBonuses([
  {
    type: "class",
    name: "Samurai",
    system: {
      level: 8,
      featuresByLevel: { 8: ["Improved Initiative"] },
    },
  },
  { type: "feat", name: "Improved Initiative", system: { description: "" } },
]);
assert.equal(samuraiClassAndFeat.init, 4);

const samuraiClassAndGrant = collectActorItemBonuses([
  {
    type: "class",
    name: "Samurai",
    system: {
      level: 8,
      featuresByLevel: { 8: ["Improved Initiative"] },
    },
  },
  {
    type: "feature",
    name: "Improved Initiative",
    system: { description: "<p>Granted by Samurai at class level 8.</p>" },
  },
]);
assert.equal(samuraiClassAndGrant.init, 4);

const objectDescriptionFeat = bonusesFromItem({
  type: "feat",
  name: "Imported Guard",
  system: { description: { value: "You get a +4 bonus on initiative checks." } },
});
assert.equal(objectDescriptionFeat.init, 4);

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

const catfolkRace = bonusesFromItem({
  type: "race",
  name: "Catfolk",
  system: {
    description: "Plains nomads.",
    modifiers: { lowLight: true, skills: { lis: 2, mov: 2 } },
  },
  flags: {
    "cts-dnd-35-local-hl": {
      fields: { rAC: "1" },
      evals: ["#skillbonus[kListen] += 2", "#skillbonus[kMoveSil] += 2"],
      bootstraps: ["rLowLight"],
    },
  },
});
assert.equal(catfolkRace.naturalArmor, 1);
assert.equal(catfolkRace.skills.lis, 2);
assert.equal(catfolkRace.lowLight, true);

const stampedArmor = bonusesFromItem({
  type: "race",
  name: "Kir-Lanan",
  system: {
    description: "A winged folk.",
    modifiers: { naturalArmor: 3, skills: { lis: 2 } },
  },
  flags: { hl: { fields: { rAC: "2" }, evals: ["#skillbonus[kListen] += 2"] } },
});
assert.equal(stampedArmor.naturalArmor, 3);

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

const initiativePenalty = parseBonusText("Drawback: You take a -2 penalty on initiative checks.");
assert.equal(initiativePenalty.init, -2);

const grapple = parseBonusText("You gain a +2 racial bonus on grapple checks.");
assert.equal(grapple.grapple, 2);

const insightAc = parseBonusText("You gain a +1 insight bonus to Armor Class.");
assert.equal(insightAc.ac, 1);
assert.equal(insightAc.dodge, 0);

const reckless = parseBonusText("You gain a +1 bonus on damage rolls after successful melee attacks. Drawback: You take a -1 penalty on melee attack rolls.");
assert.equal(reckless.meleeDamage, 1);
assert.equal(reckless.meleeAttack, -1);
assert.equal(reckless.attack, 0);

const hpLoss = parseBonusText("Subtract 1 from your hit points gained at each level.");
assert.equal(hpLoss.hpPerHd, -1);

const night = parseBonusText("Add 10 feet to the range of your darkvision.");
assert.equal(night.darkvisionAdd, 10);

const doubled = parseBonusText("The range of the character's darkvision doubles.");
assert.equal(doubled.darkvisionDouble, 1);

const psionicDodge = parseBonusText("You must be psionically focused to use this feat. You receive a +1 dodge bonus to your Armor Class. This bonus stacks with the bonus from the Dodge feat (but only applies on attacks made by the opponent you have designated).");
assert.equal(psionicDodge.dodge, 0);

const deepRace = collectActorItemBonuses([
  { type: "race", name: "Dwarf, Duergar", system: { description: "Darkvision." }, flags: { hl: { bootstraps: ["rDarkVis2", "rSturdy"] } } },
], { details: { race: "Dwarf, Duergar" } });
assert.equal(deepRace.darkvision, 120);
assert.equal(deepRace.skills.mov, 4);

const halfOrcText = parseBonusText("Darkvision: Half-orcs (and orcs) can see in the dark up to 60 feet.");
assert.equal(halfOrcText.darkvision, 60);

const plainBarbarian = bonusesForClassItem({
  type: "class",
  name: "Barbarian",
  system: {
    level: 7,
    description: "1st +1 +2 +0 +0 Fast movement, illiteracy, rage 1/day 2nd +2 +3 +0 +0 Uncanny dodge 7th +7/+2 +5 +2 +2 Damage reduction 1/— Fast Movement (Ex): A barbarian's land speed is faster than the norm for his race by +10 feet.",
  },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(plainBarbarian.landSpeed, 10);
assert.equal(plainBarbarian.dr, 1);

const plainPaladin = bonusesForClassItem({
  type: "class",
  name: "Paladin",
  system: { level: 2, description: "1st +1 +2 +0 +0 Aura of good 2nd +2 +3 +0 +0 Divine grace, lay on hands" },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(plainPaladin.chaToSaves, true);

const variantPaladin = bonusesForClassItem({
  type: "class",
  name: "Paladin of Tyranny",
  system: { level: 2, description: "Level Special 1st Aura of evil, detect good 2nd Divine grace, deadly touch 3rd Debilitating aura, divine health" },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(variantPaladin.chaToSaves, true);

assert.equal(parseBonusText("You gain a +4 bonus on all Reflex saving throw.").ref, 4);
assert.equal(parseBonusText("You gain a +10 bonus on all skill checks with the selected skill.").chosenSkill, 10);
assert.equal(parseBonusText("You gain damage reduction 3/bludgeoning.").dr, 3);

const those = parseBonusText("Add Gather Information and Sense Motive to your cleric class skills and gain a +1 competence bonus on those checks.");
assert.equal(those.skills.gai, 1);
assert.equal(those.skills.sen, 1);

const visage = parseBonusText("You gain a +1 bonus on Bluff, Diplomacy, Gather Information, Intimidate, and Perform checks, and Charisma checks made to alter an NPC's attitude.");
assert.equal(visage.skills.blf, 1);
assert.equal(visage.skills.prf, 1);

const untrained = parseBonusText("You gain a +1 bonus on all untrained skill checks.");
assert.equal(untrained.untrainedSkills, 1);

const shadow = parseBonusText("At 2nd level, a shadowdancer can see in the dark as though she were permanently under the effect of a darkvision spell.");
assert.equal(shadow.darkvision, 60);

const freedom = bonusesForClassItem({
  type: "class",
  name: "Paladin of Freedom",
  system: { level: 2, featuresByLevel: { 2: ["Divine Grace"] }, description: "Paladin of Freedom. Divine Grace is granted at 2nd level." },
}, { items: [], systemData: { attributes: { encumbrance: { speedTier: "light" } } } });
assert.equal(freedom.chaToSaves, true);

const heavyBarbarian = bonusesForClassItem(
  { type: "class", name: "Barbarian", system: { level: 1, featuresByLevel: { 1: ["Fast Movement"] } } },
  { items: [], systemData: { attributes: { encumbrance: { speedTier: "heavy" } } } },
);
assert.equal(heavyBarbarian.landSpeed, 0);

const hlRange = bonusesFromItem({
  type: "race",
  name: "Trail Elf",
  system: { description: "Low-light vision." },
  flags: { hl: { bootstraps: ["rDarkVis2"], evals: ["hero.child[rDarkVis2].field[Value].value = maximum(30, hero.child[rDarkVis2].field[Value].value)"] } },
});
assert.equal(hlRange.darkvision, 30);

const hlSaves = bonusesFromItem({
  type: "race",
  name: "Trail Folk",
  system: { description: "A traveling people." },
  flags: { hl: { bootstraps: ["rHlSaves"], evals: ["hero.child[ArmorClass].field[tACDodge].value += 4\ncontainer.child[vFort].field[vBase].value = container.child[vFort].field[vBase].value + 2"] } },
});
assert.equal(hlSaves.fort, 1);
assert.equal(hlSaves.ref, 1);
assert.equal(hlSaves.dodge, 4);

const hlSaveEval = bonusesFromItem({
  type: "race",
  name: "Deep Folk",
  system: { description: "A deep people." },
  flags: { hl: { evals: ["container.child[vFort].field[vBase].value = container.child[vFort].field[vBase].value + 2\ncontainer.child[vRef].field[vBase].value = container.child[vRef].field[vBase].value + 2\ncontainer.child[vWill].field[vBase].value = container.child[vWill].field[vBase].value + 2"] } },
});
assert.equal(hlSaveEval.fort, 2);
assert.equal(hlSaveEval.will, 2);

assert.equal(naturalArmorFromHlFields({ rAC: "+1" }), 1);
assert.equal(naturalArmorFromHlFields({ rAC: "2" }), 2);

CTSDND35.races["pack-catfolk"] = {
  label: "Catfolk",
  modifiers: { naturalArmor: 1, lowLight: true, skills: { lis: 2, mov: 2 } },
  description: "Plains nomads.",
};
const catfolkSheet = collectActorItemBonuses([], { details: { race: "Catfolk" } });
assert.equal(catfolkSheet.naturalArmor, 1);
delete CTSDND35.races["pack-catfolk"];

console.log("item bonus tests passed");
