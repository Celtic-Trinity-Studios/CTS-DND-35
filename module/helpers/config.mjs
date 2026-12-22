/**
 * CTS 3.5e SRD — System Configuration Constants
 */

export const CTSDND35 = {};

/**
 * Ability score definitions
 */
CTSDND35.abilities = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

CTSDND35.abilityAbbreviations = {
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA",
};

/**
 * Saving throw definitions
 */
CTSDND35.saves = {
  fort: "Fortitude",
  ref: "Reflex",
  will: "Will",
};

CTSDND35.saveAbbreviations = {
  fort: "FORT",
  ref: "REF",
  will: "WILL",
};

/**
 * Size categories
 */
CTSDND35.sizes = {
  fine: "Fine",
  dim: "Diminutive",
  tiny: "Tiny",
  sm: "Small",
  med: "Medium",
  lg: "Large",
  huge: "Huge",
  grg: "Gargantuan",
  col: "Colossal",
  "col+": "Colossal+",
  "col+2": "Colossal+2",
  "col+3": "Colossal+3",
  "col+4": "Colossal+4",
};

/**
 * Size modifiers for attack / AC / grapple / hide
 */
CTSDND35.sizeMods = {
  fine: { attack: 8, grapple: -16, hide: 16 },
  dim:  { attack: 4, grapple: -12, hide: 12 },
  tiny: { attack: 2, grapple: -8,  hide: 8  },
  sm:   { attack: 1, grapple: -4,  hide: 4  },
  med:  { attack: 0, grapple: 0,   hide: 0  },
  lg:   { attack: -1, grapple: 4,  hide: -4 },
  huge: { attack: -2, grapple: 8,  hide: -8 },
  grg:  { attack: -4, grapple: 12, hide: -12},
  col:  { attack: -8, grapple: 16, hide: -16},
  "col+":  { attack: -8, grapple: 16, hide: -16},
  "col+2": { attack: -8, grapple: 16, hide: -16},
  "col+3": { attack: -8, grapple: 16, hide: -16},
  "col+4": { attack: -8, grapple: 16, hide: -16},
};

/** Default melee reach (feet) when not overridden — 3.5e SRD combat grid assumptions. */
CTSDND35.sizeReachFt = {
  fine: 0,
  dim: 0,
  tiny: 0,
  sm: 5,
  med: 5,
  lg: 10,
  huge: 15,
  grg: 20,
  col: 30,
  "col+": 30,
  "col+2": 30,
  "col+3": 30,
  "col+4": 30,
};

/**
 * BAB progression tables
 */
CTSDND35.babProgression = {
  high: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  med:  [0, 1, 2, 3, 3, 4, 5, 6, 6, 7,  8,  9,  9,  10, 11, 12, 12, 13, 14, 15],
  low:  [0, 1, 1, 2, 2, 3, 3, 4, 4, 5,  5,  6,  6,  7,  7,  8,  8,  9,  9,  10],
};

/**
 * Save progression tables
 */
CTSDND35.saveProgression = {
  high: [2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  low:  [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5,  5,  6,  6,  6 ],
};

/**
 * Weapon types
 */
CTSDND35.weaponTypes = {
  simple: "Simple",
  martial: "Martial",
  exotic: "Exotic",
  natural: "Natural",
};

/**
 * Armor types
 */
CTSDND35.armorTypes = {
  light: "Light",
  medium: "Medium",
  heavy: "Heavy",
  shield: "Shield",
};

/** Skills that take armor check penalty & load check penalty (SRD). Swim is doubled in code. */
CTSDND35.skillsArmorCheck = new Set(["bal", "clm", "esc", "hid", "jmp", "mov", "soh", "swm", "tmb"]);

/** Max Dex bonus to AC and check penalty magnitude by load (excluding armor); light = no extra limit. */
CTSDND35.loadEncumbranceEffects = {
  light: { maxDexBonus: Number.POSITIVE_INFINITY, checkPenalty: 0 },
  medium: { maxDexBonus: 3, checkPenalty: 3 },
  heavy: { maxDexBonus: 1, checkPenalty: 6 },
  overload: { maxDexBonus: 0, checkPenalty: 6 },
};

/**
 * Land speed from load encumbrance (SRD Table: Carrying Loads).
 * Medium and heavy load share the same movement column for a given base speed.
 * @param {number} baseFt
 * @returns {number}
 */
CTSDND35.speedFromLoadEncumbrance = function speedFromLoadEncumbrance(baseFt) {
  const b = Math.max(0, Math.floor(Number(baseFt) || 0));
  if (b <= 0) return 0;
  const table = [
    [15, 10],
    [20, 15],
    [30, 20],
    [40, 30],
    [50, 35],
    [60, 40],
    [70, 50],
    [80, 55],
    [90, 60],
    [100, 70],
  ];
  if (b > 100) {
    return Math.max(5, Math.ceil(((b * 2) / 3) / 5) * 5);
  }
  let enc = Math.max(5, Math.floor((b * 2) / 3));
  for (const [base, spd] of table) {
    if (b >= base) enc = spd;
  }
  return Math.max(5, enc);
};

/**
 * Spell schools
 */
CTSDND35.spellSchools = {
  abj: "Abjuration",
  con: "Conjuration",
  div: "Divination",
  enc: "Enchantment",
  evo: "Evocation",
  ill: "Illusion",
  nec: "Necromancy",
  trs: "Transmutation",
  uni: "Universal",
};

/**
 * Alignments
 */
CTSDND35.alignments = {
  lg: "Lawful Good",
  ng: "Neutral Good",
  cg: "Chaotic Good",
  ln: "Lawful Neutral",
  tn: "True Neutral",
  cn: "Chaotic Neutral",
  le: "Lawful Evil",
  ne: "Neutral Evil",
  ce: "Chaotic Evil",
};

/**
 * Actor Status tab & Foundry Token HUD — 3.5e SRD conditions.
 * Persisted as `system.details.status.conditions.<key>` (boolean) and synced
 * two-way with Foundry ActiveEffect statuses on the actor.
 */
CTSDND35.statusConditions = [
  { key: "blinded", label: "Blinded", img: "icons/svg/blind.svg", summary: "−2 AC, loses Dex bonus to AC, half speed, 50% miss chance." },
  { key: "charmed", label: "Charmed", img: "icons/svg/angel.svg", summary: "Treats charmer as a trusted friend and ally." },
  { key: "confused", label: "Confused", img: "icons/svg/daze.svg", summary: "Roll 1d100 each round to determine action." },
  { key: "cowering", label: "Cowering", img: "icons/svg/terror.svg", summary: "Frozen in fear: no actions, −2 AC, loses Dex bonus to AC." },
  { key: "dazed", label: "Dazed", img: "icons/svg/daze.svg", summary: "Unable to act normally; no penalty to AC." },
  { key: "dazzled", label: "Dazzled", img: "icons/svg/sun.svg", summary: "−1 penalty on attack rolls, Search, and Spot checks." },
  { key: "dead", label: "Dead", img: "icons/svg/skull.svg", summary: "At −10 HP or lower (0 HP for undead/constructs); slain." },
  { key: "deafened", label: "Deafened", img: "icons/svg/deaf.svg", summary: "−4 initiative, cannot hear, 20% spell failure with verbal components." },
  { key: "disabled", label: "Disabled", img: "icons/svg/downgrade.svg", summary: "0 HP: single move or standard action only; strenuous action deals 1 damage." },
  { key: "dying", label: "Dying", img: "icons/svg/blood.svg", summary: "−1 to −9 HP: unconscious, near death, loses 1 HP/round until stabilized." },
  { key: "entangled", label: "Entangled", img: "icons/svg/net.svg", summary: "Half speed, cannot run/charge, −2 attack, −4 Dex." },
  { key: "exhausted", label: "Exhausted", img: "icons/svg/sleep.svg", summary: "Half speed, cannot run/charge, −6 Str and −6 Dex." },
  { key: "fascinated", label: "Fascinated", img: "icons/svg/eye.svg", summary: "Entranced; takes no actions and −4 on reactive skill checks." },
  { key: "fatigued", label: "Fatigued", img: "icons/svg/sleep.svg", summary: "Cannot run or charge; −2 Str and −2 Dex." },
  { key: "frightened", label: "Frightened", img: "icons/svg/terror.svg", summary: "Flees from source of fear; −2 on attacks, saves, skills, and ability checks." },
  { key: "grappled", label: "Grappled", img: "icons/svg/net.svg", summary: "Restrained in a grapple; −4 Dex and limited actions." },
  { key: "helpless", label: "Helpless", img: "icons/svg/padlock.svg", summary: "Effective Dex 0 (−5 modifier); vulnerable to coup de grace." },
  { key: "incorporeal", label: "Incorporeal", img: "icons/svg/cowled.svg", summary: "No physical body; 50% miss chance against nonmagical/magic attacks." },
  { key: "invisible", label: "Invisible", img: "icons/svg/invisible.svg", summary: "Visually undetectable; 50% miss chance for attackers who cannot see you." },
  { key: "levelup", label: "Level Up", img: "icons/svg/upgrade.svg", summary: "Enough XP to advance to the next level." },
  { key: "nauseated", label: "Nauseated", img: "icons/svg/poison.svg", summary: "Unable to attack, cast spells, or concentrate; single move action only." },
  { key: "panicked", label: "Panicked", img: "icons/svg/terror.svg", summary: "Drops held items and flees; −2 on saves, skills, and ability checks." },
  { key: "paralyzed", label: "Paralyzed", img: "icons/svg/paralysis.svg", summary: "Frozen and helpless; effective Str and Dex 0." },
  { key: "petrified", label: "Petrified", img: "icons/svg/statue.svg", summary: "Turned to stone; unconscious and helpless." },
  { key: "pinned", label: "Pinned", img: "icons/svg/net.svg", summary: "Held immobile in a grapple; −4 AC vs non-grapplers." },
  { key: "prone", label: "Prone", img: "icons/svg/falling.svg", summary: "Lying on the ground: −4 melee attack, −4 AC vs melee, +4 AC vs ranged." },
  { key: "restrained", label: "Restrained", img: "icons/svg/net.svg", summary: "Movement restricted; −2 attack, −4 Dex." },
  { key: "shaken", label: "Shaken", img: "icons/svg/hazard.svg", summary: "−2 penalty on attack rolls, saves, skills, and ability checks." },
  { key: "sickened", label: "Sickened", img: "icons/svg/poison.svg", summary: "−2 on attacks, weapon damage, saves, skills, and ability checks." },
  { key: "slowed", label: "Slowed", img: "icons/svg/frozen.svg", summary: "Land speed halved; single move or standard action only." },
  { key: "staggered", label: "Staggered", img: "icons/svg/downgrade.svg", summary: "Nonlethal equals current HP: single move or standard action only." },
  { key: "stunned", label: "Stunned", img: "icons/svg/lightning.svg", summary: "Drops everything held, cannot act, −2 AC, loses Dex bonus to AC." },
  { key: "turned", label: "Turned", img: "icons/svg/terror.svg", summary: "Flees from the turning character at full speed." },
  { key: "unconscious", label: "Unconscious", img: "icons/svg/unconscious.svg", summary: "Knocked out and helpless (Dex 0 / −5); no actions." },
];

/**
 * Standard & Common Non-Standard 3.5e Playable Races
 */
CTSDND35.races = {
  // Core 3.5e SRD races
  human:       { label: "Human",       size: "med", speed: 30, la: 0, category: "standard",    source: "SRD", abilities: {} },
  dwarf:       { label: "Dwarf",       size: "med", speed: 20, la: 0, category: "standard",    source: "SRD", abilities: { con: 2, cha: -2 } },
  elf:         { label: "Elf",         size: "med", speed: 30, la: 0, category: "standard",    source: "SRD", abilities: { dex: 2, con: -2 } },
  gnome:       { label: "Gnome",       size: "sm",  speed: 20, la: 0, category: "standard",    source: "SRD", abilities: { con: 2, str: -2 } },
  halfElf:     { label: "Half-Elf",    size: "med", speed: 30, la: 0, category: "standard",    source: "SRD", abilities: {} },
  halfOrc:     { label: "Half-Orc",    size: "med", speed: 30, la: 0, category: "standard",    source: "SRD", abilities: { str: 2, int: -2, cha: -2 } },
  halfling:    { label: "Halfling",    size: "sm",  speed: 20, la: 0, category: "standard",    source: "SRD", abilities: { dex: 2, str: -2 } },

  // Common non-standard 3.5e races (SRD / MM / XPH / classic supplements)
  aasimar:     { label: "Aasimar",     size: "med", speed: 30, la: 1, category: "nonstandard", source: "MM",  abilities: { wis: 2, cha: 2 } },
  tiefling:    { label: "Tiefling",    size: "med", speed: 30, la: 1, category: "nonstandard", source: "MM",  abilities: { dex: 2, int: 2, cha: -2 } },
  drow:        { label: "Drow",        size: "med", speed: 30, la: 2, category: "nonstandard", source: "MM",  abilities: { dex: 2, con: -2, int: 2, cha: 2 } },
  duergar:     { label: "Duergar",     size: "med", speed: 20, la: 1, category: "nonstandard", source: "MM",  abilities: { con: 2, cha: -4 } },
  svirfneblin: { label: "Svirfneblin", size: "sm",  speed: 20, la: 3, category: "nonstandard", source: "MM",  abilities: { str: -2, dex: 2, wis: 2, cha: -4 } },
  goblin:      { label: "Goblin",      size: "sm",  speed: 30, la: 0, category: "nonstandard", source: "MM",  abilities: { str: -2, dex: 2, cha: -2 } },
  hobgoblin:   { label: "Hobgoblin",   size: "med", speed: 30, la: 1, category: "nonstandard", source: "MM",  abilities: { dex: 2, con: 2 } },
  kobold:      { label: "Kobold",      size: "sm",  speed: 30, la: 0, category: "nonstandard", source: "MM",  abilities: { str: -4, dex: 2, con: -2 } },
  spellscale:  { label: "Spellscale",  size: "med", speed: 30, la: 0, category: "nonstandard", source: "RDr", abilities: { cha: 2, con: -2 } },
  draconianBaaz:  { label: "Draconian (Baaz)",  size: "med", speed: 30, la: 1, rhd: 2, category: "nonstandard", source: "DLCS", abilities: { con: 2, int: -2, wis: -2 } },
  draconianKapak: { label: "Draconian (Kapak)", size: "med", speed: 30, la: 2, rhd: 2, category: "nonstandard", source: "DLCS", abilities: { dex: 2, con: 2, int: -2, wis: -2 } },
  draconianBozak: { label: "Draconian (Bozak)", size: "med", speed: 30, la: 3, rhd: 4, category: "nonstandard", source: "DR315", abilities: { str: 2, int: 2, cha: 2 } },
  orc:         { label: "Orc",         size: "med", speed: 30, la: 0, category: "nonstandard", source: "MM",  abilities: { str: 4, int: -2, wis: -2, cha: -2 } },
  lizardfolk:  { label: "Lizardfolk",  size: "med", speed: 30, la: 1, rhd: 2, category: "nonstandard", source: "MM",  abilities: { str: 2, con: 2, int: -2 } },
  gnoll:       { label: "Gnoll",       size: "med", speed: 30, la: 1, rhd: 2, category: "nonstandard", source: "MM",  abilities: { str: 4, con: 2, int: -2, cha: -2 } },
  minotaur:    { label: "Minotaur",    size: "lg",  speed: 30, la: 2, rhd: 6, category: "nonstandard", source: "MM",  abilities: { str: 8, con: 4, int: -4, cha: -2 } },
  centaur:     { label: "Centaur",     size: "lg",  speed: 50, la: 2, rhd: 4, category: "nonstandard", source: "MM",  abilities: { str: 8, dex: 4, con: 4, int: -2, wis: 2 } },
  githyanki:   { label: "Githyanki",   size: "med", speed: 30, la: 2, category: "nonstandard", source: "MM",  abilities: { dex: 2, con: 2, wis: -2 } },
  githzerai:   { label: "Githzerai",   size: "med", speed: 30, la: 2, category: "nonstandard", source: "MM",  abilities: { dex: 6, int: -2, wis: 2 } },
  elan:        { label: "Elan",        size: "med", speed: 30, la: 0, category: "nonstandard", source: "XPH", abilities: { cha: -2 } },
  halfGiant:   { label: "Half-Giant",  size: "med", speed: 30, la: 1, category: "nonstandard", source: "XPH", abilities: { str: 2, dex: -2, con: 2 } },
  warforged:   { label: "Warforged",   size: "med", speed: 30, la: 0, category: "nonstandard", source: "ECS", abilities: { con: 2, wis: -2, cha: -2 } },
  changeling:  { label: "Changeling",  size: "med", speed: 30, la: 0, category: "nonstandard", source: "ECS", abilities: {} },
  shifter:     { label: "Shifter",     size: "med", speed: 30, la: 0, category: "nonstandard", source: "ECS", abilities: { dex: 2, int: -2, cha: -2 } },
  kalashtar:   { label: "Kalashtar",   size: "med", speed: 30, la: 1, category: "nonstandard", source: "ECS", abilities: {} },
  goliath:     { label: "Goliath",     size: "med", speed: 30, la: 1, category: "nonstandard", source: "RoS", abilities: { str: 4, dex: -2, con: 2 } },
  catfolk:     { label: "Catfolk",     size: "med", speed: 40, la: 1, category: "nonstandard", source: "RotW", abilities: { dex: 4, cha: 2 } },
  genasiAir:   { label: "Air Genasi",   size: "med", speed: 30, la: 1, category: "nonstandard", source: "FRCS", abilities: { dex: 2, int: 2, wis: -2, cha: -2 } },
  genasiEarth: { label: "Earth Genasi", size: "med", speed: 30, la: 1, category: "nonstandard", source: "FRCS", abilities: { str: 2, con: 2, wis: -2, cha: -2 } },
  genasiFire:  { label: "Fire Genasi",  size: "med", speed: 30, la: 1, category: "nonstandard", source: "FRCS", abilities: { int: 2, cha: -2 } },
  genasiWater: { label: "Water Genasi", size: "med", speed: 30, la: 1, category: "nonstandard", source: "FRCS", abilities: { con: 2, cha: -2 } },
};

/**
 * 3.5e SRD Skill definitions
 * key: { label, ability, untrained }
 */
CTSDND35.skills = {
  apr: { label: "Appraise",              ability: "int", untrained: true  },
  bal: { label: "Balance",               ability: "dex", untrained: true  },
  blf: { label: "Bluff",                 ability: "cha", untrained: true  },
  clm: { label: "Climb",                 ability: "str", untrained: true  },
  con: { label: "Concentration",         ability: "con", untrained: true  },
  crf: { label: "Craft",                 ability: "int", untrained: true  },
  dcp: { label: "Decipher Script",       ability: "int", untrained: false },
  dip: { label: "Diplomacy",             ability: "cha", untrained: true  },
  dsb: { label: "Disable Device",        ability: "int", untrained: false },
  dis: { label: "Disguise",              ability: "cha", untrained: true  },
  esc: { label: "Escape Artist",         ability: "dex", untrained: true  },
  for: { label: "Forgery",               ability: "int", untrained: true  },
  gai: { label: "Gather Information",    ability: "cha", untrained: true  },
  han: { label: "Handle Animal",         ability: "cha", untrained: false },
  hea: { label: "Heal",                  ability: "wis", untrained: true  },
  hid: { label: "Hide",                  ability: "dex", untrained: true  },
  int: { label: "Intimidate",            ability: "cha", untrained: true  },
  jmp: { label: "Jump",                  ability: "str", untrained: true  },
  kar: { label: "Knowledge (Arcana)",    ability: "int", untrained: false },
  kdu: { label: "Knowledge (Dungeoneering)", ability: "int", untrained: false },
  ken: { label: "Knowledge (Engineering)", ability: "int", untrained: false },
  kps: { label: "Knowledge (Psionics)", ability: "int", untrained: false },
  kge: { label: "Knowledge (Geography)", ability: "int", untrained: false },
  khi: { label: "Knowledge (History)",   ability: "int", untrained: false },
  klo: { label: "Knowledge (Local)",     ability: "int", untrained: false },
  kna: { label: "Knowledge (Nature)",    ability: "int", untrained: false },
  kno: { label: "Knowledge (Nobility)",  ability: "int", untrained: false },
  kpl: { label: "Knowledge (The Planes)", ability: "int", untrained: false },
  kre: { label: "Knowledge (Religion)",  ability: "int", untrained: false },
  lis: { label: "Listen",                ability: "wis", untrained: true  },
  mov: { label: "Move Silently",         ability: "dex", untrained: true  },
  opn: { label: "Open Lock",             ability: "dex", untrained: false },
  prf: { label: "Perform",               ability: "cha", untrained: true  },
  pro: { label: "Profession",            ability: "wis", untrained: false },
  rid: { label: "Ride",                  ability: "dex", untrained: true  },
  src: { label: "Search",                ability: "int", untrained: true  },
  sen: { label: "Sense Motive",          ability: "wis", untrained: true  },
  soh: { label: "Sleight of Hand",       ability: "dex", untrained: false },
  spc: { label: "Spellcraft",            ability: "int", untrained: false },
  spt: { label: "Spot",                  ability: "wis", untrained: true  },
  sur: { label: "Survival",              ability: "wis", untrained: true  },
  swm: { label: "Swim",                  ability: "str", untrained: true  },
  tmb: { label: "Tumble",                ability: "dex", untrained: false },
  umd: { label: "Use Magic Device",      ability: "cha", untrained: false },
  uro: { label: "Use Rope",              ability: "dex", untrained: true  },
  ahp: { label: "Autohypnosis",          ability: "wis", untrained: false },
  psc: { label: "Psicraft",              ability: "int", untrained: false },
  upd: { label: "Use Psionic Device",    ability: "cha", untrained: false },
  iaf: { label: "Iaijutsu Focus",        ability: "cha", untrained: false },
  mlo: { label: "Martial Lore",          ability: "int", untrained: false },
  tru: { label: "Truespeak",             ability: "int", untrained: false },
  spl: { label: "Speak Language",        ability: "int", untrained: false, noCheck: true },
};

/** Common 3.5e languages for the identity picker. Extra names can still be typed. */
CTSDND35.languages = [
  "Abyssal", "Aquan", "Auran", "Celestial", "Common", "Draconic", "Druidic", "Dwarven",
  "Elven", "Giant", "Gnoll", "Gnome", "Goblin", "Halfling", "Ignan", "Infernal",
  "Orc", "Sylvan", "Terran", "Undercommon",
  "Aboleth", "Aglarondan", "Alzhedo", "Ancient Suloise", "Aragrahk", "Argon", "Armandish",
  "Asherati", "Bakemono", "Balok", "Beholder", "Bhuka", "Blink Dog", "Buso", "Chessentan",
  "Chondathan", "Chultan", "Daan", "Daelkyr", "Damaran", "Dambrathan", "Dargonesti",
  "Darkonese", "Derro", "Dimernesti", "Durpari", "Entomic", "Ergot", "Ettin's Pidgin",
  "Feline", "Formian", "Gith", "Githyanki", "Githzerai", "Gol-Kaa", "Halruaan", "Hammertalk",
  "Hengeyokai", "Hulgorkyn", "Ice Weird", "Icefolk", "Illumian", "Illuskan", "Irial",
  "Kappa", "Kenderspeak", "Khen-Zai", "Khurish", "Kolshet (High Ogre)", "Kreen", "Kuo-toun",
  "Kythric", "Lantanese", "Loross", "Mabran", "Midani", "Mordentish", "Mulhorandi",
  "Nerakese", "Netherese", "Nexalan (Maztica)", "Nezumi", "Nordmaarian", "Ogre", "Quor", "Quori", "Rashemi",
  "Rhul-thaun", "Riedran", "Risian", "Roushoum", "Sahuagin", "Saurian", "Seldruin",
  "Serusan", "Shaaran", "Shadowlands", "Shou", "Slaad", "Snow Weird", "Spirit Tongue",
  "Synad", "Syranian", "Tashalan", "Tasloi", "Tengu", "Thanoi", "Thorass", "Treant",
  "Tuigan", "Tuilvilanuue", "Turmic", "Uluik", "Untheric", "Vaasi", "Vanara", "Worg", "Yuan-Ti",
  "Drow Sign Language", "Gol-Kaa", "Quori",
];

/** Special weapon and armor materials that can be chosen on item sheets. */
CTSDND35.materials = [
  "Adamantine", "Alchemical silver", "Cold iron", "Darkwood", "Dragonhide", "Ironwood", "Mithral",
  "Arandur", "Astral driftmetal", "Aurorum", "Baatorian green steel", "Blended quartz", "Blue ice",
  "Bronzewood", "Byeshk", "Chitin", "Copper", "Darkleaf", "Darksteel", "Densewood",
  "Dragoncraft", "Dragonshard", "Dwarvencraft", "Elukian clay", "Entropium", "Fever iron",
  "Flametouched iron", "Frystalline", "Gehennan morghuth-iron", "Glassteel", "Hizagkuur", "Jade",
  "Leafweave", "Livewood", "Living metal", "Obsidian", "Pandemonic silver", "Riedran crysteel",
  "Rimefire", "Serren", "Shadow silk", "Silvered", "Solanian truesteel", "Starmetal",
  "Susalian chainweave", "Targath", "Thinuan", "Umbral blade", "Wildwood", "Ysgardian heartwire",
];
