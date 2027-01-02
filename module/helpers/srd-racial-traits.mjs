/**
 * SRD racial traits granted as feature items.
 * Size, speed, ability adjustments, languages, favored class, and level
 * adjustment stay on the race itself and are omitted here.
 */

function trait(name, description) {
  return { name, description };
}

export const SRD_RACIAL_TRAITS = {
  human: [
    trait("Bonus Feat", "A human gains one extra feat at 1st level."),
    trait("Bonus Skill Points", "A human gains 4 extra skill points at 1st level and 1 extra skill point at each additional level."),
  ],
  dwarf: [
    trait("Darkvision", "Dwarves can see in the dark up to 60 feet. Darkvision is black and white only, but it is otherwise like normal sight, and dwarves can function just fine with no light at all."),
    trait("Stonecunning", "This ability grants a dwarf a +2 racial bonus on Search checks to notice unusual stonework, such as sliding walls, stonework traps, new construction (even when built to match the old), unsafe stone surfaces, shaky stone ceilings, and the like. Something that isn't stone but that is disguised as stone also counts as unusual stonework. A dwarf who merely comes within 10 feet of unusual stonework can make a Search check as if he were actively searching, and a dwarf can use the Search skill to find stonework traps as a rogue can. A dwarf can also intuit depth, sensing his approximate depth underground as naturally as a human can sense which way is up."),
    trait("Weapon Familiarity", "Dwarves may treat dwarven waraxes and dwarven urgroshes as martial weapons, rather than exotic weapons."),
    trait("Stability", "A dwarf gains a +4 bonus on ability checks made to resist being bull rushed or tripped when standing on the ground (but not when climbing, flying, riding, or otherwise not standing firmly on the ground)."),
    trait("Stability and Load", "A dwarf's base land speed is 20 feet. However, dwarves can move at this speed even when wearing medium or heavy armor or when carrying a medium or heavy load."),
    trait("Poison Resistance", "+2 racial bonus on saving throws against poison."),
    trait("Spell Resistance Bonus", "+2 racial bonus on saving throws against spells and spell-like effects."),
    trait("Hatred", "+1 racial bonus on attack rolls against orcs and goblinoids."),
    trait("Giant Dodge", "+4 dodge bonus to Armor Class against monsters of the giant type. Any time a creature loses its Dexterity bonus (if any) to Armor Class, such as when it's caught flat-footed, it loses its dodge bonus, too."),
    trait("Stone and Metal Lore", "+2 racial bonus on Appraise checks that are related to stone or metal items. +2 racial bonus on Craft checks that are related to stone or metal."),
  ],
  elf: [
    trait("Immunity to Sleep", "Immunity to magic sleep effects, and a +2 racial saving throw bonus against enchantment spells or effects."),
    trait("Low-Light Vision", "An elf can see twice as far as a human in starlight, moonlight, torchlight, and similar conditions of poor illumination. She retains the ability to distinguish color and detail under these conditions."),
    trait("Weapon Proficiency", "Elves receive the Martial Weapon Proficiency feats for the longsword, rapier, longbow (including composite longbow), and shortbow (including composite shortbow) as bonus feats."),
    trait("Keen Senses", "+2 racial bonus on Listen, Search, and Spot checks. An elf who merely passes within 5 feet of a secret or concealed door is entitled to a Search check to notice it as if she were actively looking for it."),
  ],
  gnome: [
    trait("Low-Light Vision", "A gnome can see twice as far as a human in starlight, moonlight, torchlight, and similar conditions of poor illumination. He retains the ability to distinguish color and detail under these conditions."),
    trait("Weapon Familiarity", "Gnomes may treat gnome hooked hammers as martial weapons rather than exotic weapons."),
    trait("Illusion Resistance", "+2 racial bonus on saving throws against illusions."),
    trait("Illusion Focus", "Add +1 to the Difficulty Class for all saving throws against illusion spells cast by gnomes. This adjustment stacks with those from similar effects."),
    trait("Hatred", "+1 racial bonus on attack rolls against kobolds and goblinoids."),
    trait("Giant Dodge", "+4 dodge bonus to Armor Class against monsters of the giant type. Any time a creature loses its Dexterity bonus (if any) to Armor Class, such as when it's caught flat-footed, it loses its dodge bonus, too."),
    trait("Keen Senses", "+2 racial bonus on Listen checks."),
    trait("Alchemy", "+2 racial bonus on Craft (alchemy) checks."),
    trait("Speak with Burrowing Mammals", "A gnome can speak with a burrowing mammal. This ability is innate to gnomes."),
    trait("Spell-Like Abilities", "1/day—speak with animals (burrowing mammal only, duration 1 minute). A gnome with a Charisma score of at least 10 also has the following spell-like abilities: 1/day—dancing lights, ghost sound, prestidigitation. Caster level 1st; save DC 10 + gnome's Cha modifier + spell level."),
  ],
  "half-elf": [
    trait("Immunity to Sleep", "Immunity to sleep spells and similar magical effects, and a +2 racial bonus on saving throws against enchantment spells or effects."),
    trait("Low-Light Vision", "A half-elf can see twice as far as a human in starlight, moonlight, torchlight, and similar conditions of poor illumination. She retains the ability to distinguish color and detail under these conditions."),
    trait("Keen Senses", "+1 racial bonus on Listen, Search, and Spot checks."),
    trait("Sociable", "+2 racial bonus on Diplomacy and Gather Information checks."),
    trait("Elven Blood", "For all effects related to race, a half-elf is considered an elf."),
  ],
  "half-orc": [
    trait("Darkvision", "Half-orcs (and orcs) can see in the dark up to 60 feet. Darkvision is black and white only, but it is otherwise like normal sight, and half-orcs can function just fine with no light at all."),
    trait("Orc Blood", "For all effects related to race, a half-orc is considered an orc."),
  ],
  halfling: [
    trait("Halfling Skills", "+2 racial bonus on Climb, Jump, Listen, and Move Silently checks."),
    trait("Luck", "+1 racial bonus on all saving throws."),
    trait("Fearless", "+2 morale bonus on saving throws against fear. This bonus stacks with the halfling's +1 bonus on saving throws in general."),
    trait("Thrown Weapons", "+1 racial bonus on attack rolls with thrown weapons and slings."),
  ],
  aasimar: [
    trait("Darkvision", "Aasimars can see in the dark up to 60 feet."),
    trait("Racial Skills", "Aasimars have a +2 racial bonus on Spot and Listen checks."),
    trait("Daylight", "An aasimar can use daylight once per day as a 1st-level caster or a caster of his class levels, whichever is higher."),
    trait("Celestial Resistance", "Resistance to acid 5, cold 5, and electricity 5."),
  ],
  tiefling: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Skills", "Tieflings have a +2 racial bonus on Bluff and Hide checks."),
    trait("Darkness", "A tiefling can use darkness once per day (caster level equal to class levels)."),
    trait("Fiendish Resistance", "Resistance to cold 5, electricity 5, and fire 5."),
  ],
  drow: [
    trait("Keen Senses", "+2 racial bonus on Listen, Search, and Spot checks. A drow who merely passes within 5 feet of a secret or concealed door is entitled to a Search check to notice it as if she were actively looking for it."),
    trait("Darkvision", "Darkvision out to 120 feet. This trait replaces the high elf's low-light vision."),
    trait("Spell Resistance", "Spell resistance equal to 11 + class levels."),
    trait("Spell Resistance Bonus", "+2 racial bonus on Will saves against spells and spell-like abilities."),
    trait("Spell-Like Abilities", "Drow can use the following spell-like abilities once per day: dancing lights, darkness, faerie fire. Caster level equals the drow's class levels."),
    trait("Weapon Proficiency", "A drow is automatically proficient with the hand crossbow, the rapier, and the short sword."),
    trait("Light Blindness", "Abrupt exposure to bright light (such as sunlight or a daylight spell) blinds drow for 1 round. On subsequent rounds, they are dazzled as long as they remain in the affected area."),
    trait("Immunity to Sleep", "Immunity to magic sleep effects, and a +2 racial saving throw bonus against enchantment spells or effects."),
  ],
  duergar: [
    trait("Darkvision", "Darkvision out to 120 feet."),
    trait("Immunities", "Immunity to paralysis, phantasms, and poison."),
    trait("Spell Resistance Bonus", "+2 racial bonus on saves against spells and spell-like effects."),
    trait("Stability", "A duergar receives a +4 bonus on ability checks made to resist being bull rushed or tripped when standing on the ground (but not when climbing, flying, riding, or otherwise not standing firmly on the ground)."),
    trait("Stonecunning", "This ability grants a duergar a +2 racial bonus on Search checks to notice unusual stonework. A gray dwarf who merely comes within 10 feet of unusual stonework can make a Search check as if he were actively searching, and a duergar can use the Search skill to find stonework traps as a rogue can. A duergar can also intuit depth."),
    trait("Spell-Like Abilities", "1/day—enlarge person and invisibility as a wizard of twice the duergar's class level (minimum caster level 3rd); these abilities affect only the duergar and whatever it carries."),
    trait("Hatred", "+1 racial bonus on attack rolls against orcs (including half-orcs) and goblinoids."),
    trait("Giant Dodge", "+4 dodge bonus to Armor Class against creatures of the giant type."),
    trait("Light Sensitivity", "Duergar are dazzled in bright sunlight or within the radius of a daylight spell."),
    trait("Racial Skills", "+4 racial bonus on Move Silently checks and a +1 racial bonus on Listen and Spot checks. +2 racial bonus on Appraise and Craft checks that are related to stone or metal."),
    trait("Steady Speed", "A duergar's base land speed is 20 feet. Gray dwarves can move at this speed even when wearing medium or heavy armor or when carrying a medium or heavy load."),
  ],
  svirfneblin: [
    trait("Stonecunning", "This ability grants deep gnomes a +2 racial bonus on Search checks to notice unusual stonework. A deep gnome who merely comes within 10 feet of unusual stonework can make a Search check as though actively searching, and can use the Search skill to find stonework traps as a rogue can. A svirfneblin can also intuit depth."),
    trait("Darkvision", "Darkvision out to 120 feet and low-light vision."),
    trait("Spell Resistance", "Spell resistance equal to 11 + class levels."),
    trait("Fortunate", "+2 racial bonus on all saving throws."),
    trait("Illusion Focus", "Add +1 to the Difficulty Class for all saving throws against illusion spells cast by svirfneblin."),
    trait("Hatred", "+1 racial bonus on attack rolls against kobolds and goblinoids."),
    trait("Dodge", "+4 dodge bonus to Armor Class against all creatures."),
    trait("Spell-Like Abilities", "1/day—blindness/deafness, blur, disguise self. Caster level equals the svirfneblin's class levels. The save DC is Charisma-based and includes a +4 racial modifier."),
    trait("Nondetection", "A svirfneblin has a continuous nondetection ability as the spell (caster level equal to class levels)."),
    trait("Racial Skills", "+2 racial bonus on Craft (alchemy) and Listen checks. +2 racial bonus on Hide checks, which improves to +4 underground."),
  ],
  goblin: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Skills", "+4 racial bonus on Move Silently and Ride checks."),
  ],
  hobgoblin: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Skills", "+4 racial bonus on Move Silently checks."),
  ],
  kobold: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Skills", "A kobold character has a +2 racial bonus on Craft (trapmaking), Profession (miner), and Search checks."),
    trait("Natural Armor", "+1 natural armor bonus."),
    trait("Light Sensitivity", "Kobolds are dazzled in bright sunlight or within the radius of a daylight spell."),
  ],
  orc: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Light Sensitivity", "Orcs are dazzled in bright sunlight or within the radius of a daylight spell."),
  ],
  lizardfolk: [
    trait("Racial Hit Dice", "A lizardfolk begins with two levels of humanoid, which provide 2d8 Hit Dice, a base attack bonus of +1, and base saving throw bonuses of Fort +0, Ref +3, and Will +0."),
    trait("Racial Skills", "A lizardfolk's humanoid levels give it skill points equal to 5 × (2 + Int modifier, minimum 1). Its class skills are Balance, Jump, and Swim. Lizardfolk have a +4 racial bonus on Balance, Jump, and Swim checks."),
    trait("Natural Armor", "+5 natural armor bonus."),
    trait("Natural Weapons", "2 claws (1d4) and bite (1d4)."),
    trait("Hold Breath", "A lizardfolk can hold its breath for a number of rounds equal to four times its Constitution score before it risks drowning."),
    trait("Weapon and Armor Proficiency", "A lizardfolk is automatically proficient with simple weapons and shields."),
  ],
  gnoll: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Hit Dice", "A gnoll begins with two levels of humanoid, which provide 2d8 Hit Dice, a base attack bonus of +1, and base saving throw bonuses of Fort +3, Ref +0, and Will +0."),
    trait("Natural Armor", "+1 natural armor bonus."),
  ],
  minotaur: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Hit Dice", "A minotaur begins with six levels of monstrous humanoid, which provide 6d8 Hit Dice, a base attack bonus of +6, and base saving throw bonuses of Fort +2, Ref +5, and Will +5."),
    trait("Racial Skills", "Minotaurs have a +4 racial bonus on Search, Spot, and Listen checks."),
    trait("Natural Armor", "+5 natural armor bonus."),
    trait("Natural Weapons", "Gore (1d8)."),
    trait("Powerful Charge", "In addition to the normal benefits and hazards of a charge, a minotaur can make a single gore attack that deals double damage."),
    trait("Natural Cunning", "Minotaurs are immune to maze spells, never become lost, and can track enemies. They are never caught flat-footed."),
    trait("Scent", "A minotaur has the scent ability."),
    trait("Weapon Proficiency", "A minotaur is proficient with the greataxe and all simple weapons."),
  ],
  centaur: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Racial Hit Dice", "A centaur begins with four levels of monstrous humanoid, which provide 4d8 Hit Dice, a base attack bonus of +4, and base saving throw bonuses of Fort +1, Ref +4, and Will +4."),
    trait("Natural Armor", "+3 natural armor bonus."),
    trait("Natural Weapons", "2 hooves (1d6)."),
  ],
  elan: [
    trait("Naturally Psionic", "Elans gain 2 bonus power points at 1st level. This benefit does not grant them the ability to manifest powers unless they gain that ability through another source, such as levels in a psionic class."),
    trait("Resistance", "As an immediate action, an elan can spend 1 power point to gain a +4 racial bonus on saving throws until the beginning of her next action."),
    trait("Resilience", "When an elan takes damage, she can spend power points to reduce the damage by 2 hit points for every 1 power point she spends."),
    trait("Repletion", "If she spends 1 power point, an elan does not need to eat or drink for 24 hours."),
  ],
  "half-giant": [
    trait("Low-Light Vision", "A half-giant can see twice as far as a human in starlight, moonlight, torchlight, and similar conditions of poor illumination. He retains the ability to distinguish color and detail under these conditions."),
    trait("Fire Acclimated", "Half-giants have a +2 racial bonus on saving throws against all fire spells and effects."),
    trait("Powerful Build", "The physical stature of half-giants lets them function in many ways as if they were one size category larger. Whenever a half-giant is subject to a size modifier or special size modifier for an opposed check (such as during grapple checks, bull rush attempts, and trip attempts), the half-giant is treated as one size larger if doing so is advantageous to him. A half-giant is also considered to be one size larger when determining whether a creature's special attacks based on size (such as improved grab or swallow whole) can affect him. A half-giant can use weapons designed for a creature one size larger without penalty. However, his space and reach remain those of a creature of his actual size. The benefits of this racial trait stack with the effects of powers, abilities, and spells that change the subject's size category."),
    trait("Naturally Psionic", "Half-giants gain 2 bonus power points at 1st level. This benefit does not grant them the ability to manifest powers unless they gain that ability through another source, such as levels in a psionic class."),
    trait("Psi-Like Ability", "1/day—stomp. Manifester level is equal to 1/2 Hit Dice (minimum 1st). The save DC is Charisma-based."),
  ],
  maenad: [
    trait("Naturally Psionic", "Maenads gain 2 bonus power points at 1st level. This does not by itself let them manifest powers."),
    trait("Psi-Like Ability", "1/day—energy ray (sonic damage only). Manifester level equals 1/2 Hit Dice (minimum 1st)."),
    trait("Outburst", "Once per day for up to 4 rounds, a maenad gains a +2 bonus to Strength and takes a −2 penalty to Intelligence and Wisdom."),
  ],
  xeph: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Naturally Psionic", "Xephs gain 1 bonus power point at 1st level. This does not by itself let them manifest powers."),
    trait("Magic Resistance", "+1 racial bonus on saving throws against powers, spells, and spell-like effects."),
    trait("Burst", "Three times per day, a xeph gains a +10 ft competence bonus to speed for 3 rounds. The bonus rises by 10 ft for every four character levels beyond 1st, to a maximum of +30 ft."),
  ],
  dromite: [
    trait("Natural Armor", "+3 natural armor bonus from chitin."),
    trait("Naturally Psionic", "Dromites gain 1 bonus power point at 1st level. This does not by itself let them manifest powers."),
    trait("Psi-Like Ability", "1/day—energy ray, matching the energy type of the dromite's resistance. Manifester level equals 1/2 Hit Dice (minimum 1st)."),
    trait("Energy Resistance", "Resistance 5 to one energy type chosen at creation: cold, electricity, fire, or sonic."),
    trait("Scent", "A dromite has the scent ability."),
    trait("Compound Eyes", "+2 racial bonus on Spot checks."),
    trait("Blind-Fight", "Dromites gain Blind-Fight as a bonus feat."),
  ],
  blue: [
    trait("Darkvision", "Darkvision out to 60 feet."),
    trait("Naturally Psionic", "Blues gain 1 bonus power point at 1st level. This does not by itself let them manifest powers."),
    trait("Racial Skills", "+4 racial bonus on Move Silently and Ride checks."),
  ],
};

/** Mechanics for the psionic races added by the world rules. */
export const PSIONIC_RACE_MECHANICS = {
  maenad: { powerPoints: 2, ray: "sonic", ability: "outburst" },
  // The +1 save against spells and powers is read from the trait text.
  xeph: { powerPoints: 1, darkvision: 60, ability: "burst" },
  dromite: { powerPoints: 1, naturalArmor: 3, skills: { spt: 2 }, scent: true, resist: 5, ray: "chosen" },
  blue: { powerPoints: 1, darkvision: 60, skills: { mov: 4, rid: 4 } },
};

export const SRD_RACIAL_IDENTITY = {
  human: { creatureType: "Humanoid", creatureSubtype: "human" },
  dwarf: { creatureType: "Humanoid", creatureSubtype: "dwarf" },
  elf: { creatureType: "Humanoid", creatureSubtype: "elf" },
  gnome: { creatureType: "Humanoid", creatureSubtype: "gnome" },
  "half-elf": { creatureType: "Humanoid", creatureSubtype: "elf" },
  "half-orc": { creatureType: "Humanoid", creatureSubtype: "orc" },
  halfling: { creatureType: "Humanoid", creatureSubtype: "halfling" },
  aasimar: { creatureType: "Outsider", creatureSubtype: "native" },
  tiefling: { creatureType: "Outsider", creatureSubtype: "native" },
  drow: { creatureType: "Humanoid", creatureSubtype: "elf" },
  duergar: { creatureType: "Humanoid", creatureSubtype: "dwarf" },
  svirfneblin: { creatureType: "Humanoid", creatureSubtype: "gnome" },
  goblin: { creatureType: "Humanoid", creatureSubtype: "goblinoid" },
  hobgoblin: { creatureType: "Humanoid", creatureSubtype: "goblinoid" },
  kobold: { creatureType: "Humanoid", creatureSubtype: "dragonblood, reptilian" },
  orc: { creatureType: "Humanoid", creatureSubtype: "orc" },
  lizardfolk: { creatureType: "Humanoid", creatureSubtype: "reptilian" },
  gnoll: { creatureType: "Humanoid", creatureSubtype: "gnoll" },
  minotaur: { creatureType: "Monstrous Humanoid", creatureSubtype: "" },
  centaur: { creatureType: "Monstrous Humanoid", creatureSubtype: "" },
  elan: { creatureType: "Aberration", creatureSubtype: "" },
  "half-giant": { creatureType: "Giant", creatureSubtype: "psionic" },
  maenad: { creatureType: "Humanoid", creatureSubtype: "maenad, psionic" },
  xeph: { creatureType: "Humanoid", creatureSubtype: "xeph, psionic" },
  dromite: { creatureType: "Monstrous Humanoid", creatureSubtype: "psionic" },
  blue: { creatureType: "Humanoid", creatureSubtype: "goblinoid, psionic" },
};

export const SRD_FAVORED_CLASS = {
  human: "Any",
  dwarf: "Fighter",
  elf: "Wizard",
  gnome: "Bard",
  "half-elf": "Any",
  "half-orc": "Barbarian",
  halfling: "Rogue",
  aasimar: "Paladin",
  tiefling: "Rogue",
  drow: "Wizard",
  duergar: "Fighter",
  svirfneblin: "Rogue",
  goblin: "Rogue",
  hobgoblin: "Fighter",
  kobold: "Sorcerer",
  orc: "Barbarian",
  lizardfolk: "Druid",
  gnoll: "Ranger",
  minotaur: "Barbarian",
  centaur: "Ranger",
  elan: "Psion",
  "half-giant": "Psychic Warrior",
  maenad: "Wilder",
  xeph: "Soulknife",
  dromite: "Wilder",
  blue: "Psion",
};

export const DROMITE_ENERGIES = ["fire", "cold", "electricity", "sonic"];

/** Mechanics entry for a psionic race label, or null. */
export function psionicRace(label) {
  const key = String(label || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PSIONIC_RACE_MECHANICS, key) ? { key, ...PSIONIC_RACE_MECHANICS[key] } : null;
}

/** Xeph burst bonus in feet. */
export function xephBurstSpeed(level) {
  return Math.min(30, 10 + 10 * Math.floor(Math.max(0, (Math.trunc(Number(level) || 1) - 1)) / 4));
}

/** Energy ray damage for a psi-like ability at half Hit Dice. */
export function energyRay(level, type) {
  const ml = Math.max(1, Math.floor((Math.trunc(Number(level) || 1)) / 2));
  const adj = type === "cold" || type === "fire" ? ml : type === "sonic" ? -ml : 0;
  return { manifesterLevel: ml, formula: `${ml}d6${adj > 0 ? `+${adj}` : adj < 0 ? adj : ""}` };
}
