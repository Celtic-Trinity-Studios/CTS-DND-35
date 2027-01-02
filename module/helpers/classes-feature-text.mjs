/**
 * Concise rules summaries for core class features.
 * Wording is deliberately kept outside the patterns the bonus parser reads,
 * because the numbers are applied by the class rules code.
 */

export const CORE_CLASSES = ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "wizard"];

/** Core class key for a class name ("Barbarian", "Epic Barbarian", "Wizard (Evoker)"), or "". */
export function coreClassKey(name) {
  const raw = String(name || "").trim().toLowerCase().replace(/^epic\s+/, "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  return CORE_CLASSES.includes(raw) ? raw : "";
}

/** Normalize a feature name to a lookup key: "1st favored enemy" -> "favored enemy". */
export function featureKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/^\s*\d+(?:st|nd|rd|th)\s+/, "")
    .replace(/\(.*$/, "")
    .replace(/\)\s*$/, "")
    .replace(/\s+\+?\d.*$/, "")
    .replace(/\s+any distance.*$/, "")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TEXT = {
  "fast movement": "Your land speed is 10 ft. faster than normal for your race while you wear no armor, light armor, or medium armor and carry no heavy load.",
  "illiteracy": "You cannot read or write. Spending 2 skill points teaches you to read and write every language you speak. Gaining a level in any other class also makes you literate.",
  "rage": "Fly into a rage for a number of rounds equal to 3 + your new Constitution modifier. While raging you gain +4 Strength, +4 Constitution, a +2 morale bonus on Will saves, and take a -2 penalty to AC. You become fatigued afterward and cannot rage again until the encounter ends.",
  "greater rage": "While raging, the bonuses rise to +6 Strength, +6 Constitution, and a +3 morale bonus on Will saves.",
  "mighty rage": "While raging, the bonuses rise to +8 Strength, +8 Constitution, and a +4 morale bonus on Will saves.",
  "tireless rage": "You no longer become fatigued at the end of your rage.",
  "indomitable will": "While raging, you gain a +4 bonus on Will saves against enchantment spells.",
  "uncanny dodge": "You keep your Dexterity bonus to AC when caught flat-footed or struck by an invisible attacker. Gaining uncanny dodge from a second class grants improved uncanny dodge instead.",
  "improved uncanny dodge": "You can no longer be flanked. A rogue can still sneak attack you by flanking if they have at least four more rogue levels than your combined levels in classes that grant uncanny dodge.",
  "trap sense": "Gain this bonus on Reflex saves made to avoid traps and as a dodge bonus to AC against attacks made by traps. Trap sense from multiple classes stacks.",
  "damage reduction": "Subtract this amount from the damage of each weapon or natural attack that hits you. Damage reduction can reduce damage to 0.",
  "bardic music": "Once per day per bard level, use song or poetics to produce magical effects. Each ability requires a minimum number of Perform ranks. Starting an effect is a standard action.",
  "bardic knowledge": "Make a bardic knowledge check (1d20 + bard level + Intelligence modifier) to recall information about notable people, legendary items, or noteworthy places. DC 10 common, 20 uncommon, 25 obscure, 30 extremely obscure.",
  "countersong": "Requires 3 Perform ranks. Make a Perform check. Creatures within 30 ft. may use your result in place of their saving throw against sonic or language-dependent magical attacks. Lasts up to 10 rounds.",
  "fascinate": "Requires 3 Perform ranks. Make a Perform check. One creature within 90 ft. (plus one per three bard levels beyond 1st) must succeed on a Will save against that result or sit quietly and listen for up to 1 round per bard level.",
  "inspire courage": "Requires 3 Perform ranks. Allies who hear you, including yourself, gain this morale bonus on saves against charm and fear and on attack and weapon damage rolls. Lasts while you perform and 5 rounds after.",
  "inspire competence": "Requires 6 Perform ranks. One ally within 30 ft. gains a +4 competence bonus on checks with one skill while you concentrate, up to 2 minutes.",
  "suggestion": "Requires 9 Perform ranks. Make a suggestion to a creature you have fascinated (Will negates, DC 10 + half bard level + Charisma modifier). This does not use an additional daily use of bardic music.",
  "mass suggestion": "Requires 21 Perform ranks. Make a suggestion to any number of creatures you have already fascinated at the same time.",
  "inspire greatness": "Requires 12 Perform ranks. You or one ally within 30 ft. (plus one per three levels beyond 9th) gains 2 bonus d10 Hit Dice as temporary hit points, a +2 competence bonus on attacks while inspired, and a +1 competence bonus on Fortitude saves while inspired.",
  "song of freedom": "Requires 15 Perform ranks. After 1 minute of uninterrupted performance, affect one target within 30 ft. as the break enchantment spell at your bard level.",
  "inspire heroics": "Requires 18 Perform ranks. You or one ally within 30 ft. (plus one per three levels beyond 15th) gains a +4 morale bonus on saves and a +4 dodge bonus to AC while inspired.",
  "turn or rebuke undead": "Turn (good) or rebuke (evil) undead a number of times per day equal to 3 + your Charisma modifier. Roll 1d20 + Charisma to find the strongest undead affected, then 2d6 + cleric level + Charisma for the total Hit Dice affected. Undead with half your level or fewer Hit Dice are destroyed or commanded.",
  "turn undead": "Turn undead as a cleric of three levels lower would, a number of times per day equal to 3 + your Charisma modifier.",
  "animal companion": "Gain a loyal animal companion. As you advance it gains bonus Hit Dice, natural armor, Strength and Dexterity, bonus tricks, and special abilities. A ranger's effective druid level is half their ranger level.",
  "nature sense": "Gain a +2 bonus on Knowledge (nature) and Survival checks when you become a druid.",
  "wild empathy": "Improve an animal's attitude like a Diplomacy check: 1d20 + class level + Charisma modifier. Works on magical beasts with Intelligence 1 or 2 at a -4 penalty.",
  "woodland stride": "Move through natural undergrowth at full speed without taking damage. Magically manipulated terrain still affects you.",
  "trackless step": "You leave no trail in natural surroundings and cannot be tracked unless you choose to leave one.",
  "resist nature's lure": "Gain a +4 bonus on saving throws against the spell-like abilities of fey.",
  "wild shape": "Take the form of an animal whose Hit Dice do not exceed your druid level, for up to 1 hour per level. You gain its physical ability scores, size, natural armor, movement, and natural attacks, and heal as if you had rested for a night.",
  "elemental": "Use wild shape to become an air, earth, fire, or water elemental. These uses are separate from normal wild shape, and you gain the elemental's abilities and feats.",
  "huge elemental": "Your elemental wild shape can now take the form of a Huge elemental.",
  "venom immunity": "You are immune to all poisons.",
  "a thousand faces": "Change your appearance at will, as if using alter self, but only while in your normal form.",
  "timeless body": "You no longer take ability score penalties for aging and cannot be magically aged. Bonuses still accrue and you still die of old age.",
  "bonus feat": "Gain an additional feat chosen from the list your class allows. You must meet its prerequisites unless your class says otherwise.",
  "flurry of blows": "While unarmored, make one extra attack in a full attack with unarmed strikes or monk weapons. Every attack in the flurry takes -2 (-1 at 5th level, none at 9th).",
  "greater flurry": "Your flurry of blows grants a second extra attack at your full base attack bonus.",
  "unarmed strike": "You gain Improved Unarmed Strike. Your unarmed strikes deal lethal or nonlethal damage without penalty, use your full Strength bonus, and grow stronger with monk level.",
  "ac bonus": "While unarmored and unencumbered, add your Wisdom bonus to AC, plus 1 for every five monk levels.",
  "evasion": "When you succeed on a Reflex save against an attack that normally deals half damage on a success, you take no damage. Works only in light or no armor and not while helpless.",
  "improved evasion": "As evasion, and you take only half damage on a failed Reflex save. Does not work while helpless.",
  "still mind": "Gain a +2 bonus on saving throws against spells and effects from the school of enchantment.",
  "ki strike": "Your unarmed strikes count as magic (4th), lawful (10th), and adamantine (16th) weapons for overcoming damage reduction.",
  "slow fall": "When within arm's reach of a wall, treat a fall as this many feet shorter than it actually is.",
  "purity of body": "You are immune to all diseases except supernatural and magical diseases.",
  "wholeness of body": "Heal your own wounds. Each day you can cure up to twice your monk level in hit points, spread among several uses.",
  "diamond body": "You are immune to poisons of all kinds.",
  "abundant step": "Once per day, travel magically as if using dimension door, with a caster level equal to half your monk level.",
  "diamond soul": "Gain spell resistance equal to your monk level + 10.",
  "quivering palm": "Once per week, declare a quivering palm before an unarmed strike. If it damages a living target, you may later will the target to die (Fortitude negates, DC 10 + half monk level + Wisdom modifier). Creatures immune to critical hits are unaffected.",
  "tongue of the sun and moon": "You can speak with any living creature.",
  "empty body": "Become ethereal, as the etherealness spell, for a total of 1 round per monk level each day, split across as many uses as you like.",
  "perfect self": "You are treated as an outsider for spells and magical effects and gain damage reduction of 10 that magic weapons overcome.",
  "aura of good": "The power of your aura of good equals your paladin level.",
  "detect evil": "Use detect evil at will, as the spell.",
  "smite evil": "On one melee attack against an evil creature, add your Charisma bonus to the attack roll and 1 damage per paladin level. The use is spent even against a creature that is not evil.",
  "divine grace": "Add your Charisma bonus, if positive, to every saving throw.",
  "lay on hands": "Each day, heal a total number of hit points equal to your paladin level times your Charisma bonus. You may instead deal that damage to undead with a melee touch attack.",
  "aura of courage": "You are immune to fear. Each ally within 10 ft. gains a +4 morale bonus on saving throws against fear effects while you are conscious.",
  "divine health": "You are immune to all diseases, including supernatural and magical diseases.",
  "special mount": "Once per day, call an unusually intelligent and strong steed for 2 hours per paladin level. It arrives in full health and grows stronger as you advance.",
  "remove disease": "Produce a remove disease effect, as the spell, the listed number of times per week.",
  "favored enemy": "Choose a creature type. Against it, gain +2 on Bluff, Listen, Sense Motive, Spot, and Survival checks and on weapon damage. Each later favored enemy also raises the bonus against one chosen type by 2.",
  "track": "You gain Track as a bonus feat and can find and follow tracks with Survival checks.",
  "combat style": "Choose archery (treated as having Rapid Shot) or two-weapon combat (treated as having Two-Weapon Fighting). The benefit applies only in light or no armor.",
  "improved combat style": "Your combat style also grants Manyshot (archery) or Improved Two-Weapon Fighting, only in light or no armor.",
  "combat style mastery": "Your combat style also grants Improved Precise Shot (archery) or Greater Two-Weapon Fighting, only in light or no armor.",
  "endurance": "You gain Endurance as a bonus feat: +4 on checks and saves against exhaustion, forced marches, starvation, thirst, extreme temperatures, and suffocation.",
  "swift tracker": "Follow tracks at your normal speed without the usual -5 penalty, and at only -10 when moving up to twice your speed.",
  "camouflage": "Use the Hide skill in any sort of natural terrain, even if the terrain grants no cover or concealment.",
  "hide in plain sight": "In natural terrain, you can use the Hide skill even while being observed.",
  "sneak attack": "Deal this extra damage when your target is denied its Dexterity bonus to AC or when you flank it. Ranged sneak attacks work only within 30 ft. Creatures immune to critical hits are unaffected.",
  "trapfinding": "Use Search to find traps with a DC higher than 20 and Disable Device to disarm magic traps.",
  "special ability": "Choose a rogue special ability: crippling strike, defensive roll, improved evasion, opportunist, skill mastery, slippery mind, or a bonus feat.",
  "crippling strike": "An opponent damaged by your sneak attack also takes 2 points of Strength damage.",
  "defensive roll": "Once per day, when a blow would reduce you to 0 or fewer hit points, attempt a Reflex save (DC = damage dealt) to take half damage.",
  "opportunist": "Once per round, make an attack of opportunity against an opponent just struck for damage in melee by another character.",
  "skill mastery": "Choose 3 + Intelligence modifier skills. You may take 10 with them even when stress and distractions would normally prevent it.",
  "slippery mind": "If you fail a save against an enchantment, you may attempt the save again 1 round later at the same DC.",
  "summon familiar": "Obtain a familiar, a magical beast that serves you. It uses your base attack bonus and half your hit points, grows with your level, and grants you a benefit while nearby.",
  "scribe scroll": "You gain Scribe Scroll as a bonus feat and can create a scroll of any spell you know.",
};

const BY_CLASS = {
  monk: {
    "fast movement": "While wearing no armor and carrying no medium or heavy load, your speed increases by 10 ft. for every three monk levels.",
    "bonus feat": "Gain a monk bonus feat without meeting its prerequisites: Improved Grapple or Stunning Fist at 1st, Combat Reflexes or Deflect Arrows at 2nd, Improved Disarm or Improved Trip at 6th.",
  },
  fighter: { "bonus feat": "Gain a bonus feat from the fighter bonus feat list. You must still meet its prerequisites." },
  wizard: { "bonus feat": "Gain a bonus metamagic feat, item creation feat, or Spell Mastery. You must still meet its prerequisites." },
  ranger: { "animal companion": "Gain an animal companion as a druid of half your ranger level." },
};

const ALIASES = {
  "favored enemies": "favored enemy",
  "turn rebuke undead": "turn or rebuke undead",
  "rebuke undead": "turn or rebuke undead",
  "familiar": "summon familiar",
  "bonus feats": "bonus feat",
  "special abilities": "special ability",
  "wild shape elemental": "elemental",
  "elemental wild shape": "elemental",
  "resist natures lure": "resist nature's lure",
  "ki strike magic": "ki strike",
  "ki strike lawful": "ki strike",
  "ki strike adamantine": "ki strike",
};

export function canonicalFeatureKey(name) {
  const raw = String(name || "").toLowerCase();
  if (/wild shape/.test(raw) && /elemental/.test(raw)) return "elemental";
  const key = featureKey(name);
  return ALIASES[key] || key;
}

export function featureSummary(name, className = "") {
  const key = canonicalFeatureKey(name);
  return BY_CLASS[coreClassKey(className)]?.[key] || TEXT[key] || "";
}

export function allFeatureSummaries() {
  return [...Object.entries(TEXT), ...Object.values(BY_CLASS).flatMap((m) => Object.entries(m))];
}

const STUB = /^\s*(?:<p>)?\s*Granted by (.+?) at class level (\d+)\.?\s*(?:<\/p>)?\s*$/i;

export function parseStub(description) {
  const m = STUB.exec(String(description ?? ""));
  return m ? { className: m[1].trim(), level: Number(m[2]) } : null;
}

/** HTML summary for a core class feature, or "". */
export function featureSummaryHtml(name, className, level = 0) {
  if (!coreClassKey(className)) return "";
  const text = featureSummary(name, className);
  if (!text) return "";
  return `<p>${text}</p>${level ? `<p><em>${className} ${level}</em></p>` : ""}`;
}

/** Replacement description for a stub feature item, or "". */
export function stubReplacement(item) {
  if (item?.type !== "feature") return "";
  const stub = parseStub(item.system?.description);
  if (!stub) return "";
  return featureSummaryHtml(item.name, item.system?.classSource || stub.className, stub.level);
}
