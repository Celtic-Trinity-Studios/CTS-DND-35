/**
 * Special-case 3.5e classes whose magic does not use ordinary spell slots:
 * warlock invocations, artificer infusions, and incarnum meldshaping.
 * Pure functions so sheets, wizards, and tests share one path.
 */

export const INVOCATION_GRADES = Object.freeze(["least", "lesser", "greater", "dark"]);

const WARLOCK_INVOCATIONS_KNOWN = Object.freeze([
  0, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 7, 8, 8, 9, 10, 10, 11, 11, 12,
]);

const ARTIFICER_CRAFT_RESERVE = Object.freeze([
  0, 20, 40, 60, 80, 100, 150, 200, 250, 300, 400, 500, 700, 900, 1200, 1500, 2000, 2500, 3000, 4000, 5000,
]);

const ARTIFICER_INFUSIONS = Object.freeze({
  1: { 1: 2 },
  2: { 1: 3 },
  3: { 1: 3, 2: 1 },
  4: { 1: 3, 2: 2 },
  5: { 1: 3, 2: 3, 3: 1 },
  6: { 1: 3, 2: 3, 3: 2 },
  7: { 1: 3, 2: 3, 3: 2 },
  8: { 1: 3, 2: 3, 3: 3, 4: 1 },
  9: { 1: 3, 2: 3, 3: 3, 4: 2 },
  10: { 1: 3, 2: 3, 3: 3, 4: 2 },
  11: { 1: 3, 2: 3, 3: 3, 4: 2, 5: 1 },
  12: { 1: 3, 2: 3, 3: 3, 4: 2, 5: 2 },
  13: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 2 },
  14: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 1 },
  15: { 1: 4, 2: 4, 3: 3, 4: 3, 5: 3, 6: 2 },
  16: { 1: 4, 2: 4, 3: 4, 4: 3, 5: 3, 6: 2 },
  17: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 3, 6: 3 },
  18: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 3 },
  19: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 },
  20: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 },
});

const INCARNATE_TABLE = Object.freeze([
  null,
  { melds: 2, essentia: 1, binds: 0 },
  { melds: 3, essentia: 2, binds: 1 },
  { melds: 3, essentia: 3, binds: 1 },
  { melds: 4, essentia: 4, binds: 1 },
  { melds: 4, essentia: 5, binds: 1 },
  { melds: 4, essentia: 6, binds: 2 },
  { melds: 5, essentia: 7, binds: 2 },
  { melds: 5, essentia: 8, binds: 2 },
  { melds: 5, essentia: 9, binds: 2 },
  { melds: 6, essentia: 10, binds: 3 },
  { melds: 6, essentia: 11, binds: 3 },
  { melds: 6, essentia: 12, binds: 3 },
  { melds: 7, essentia: 13, binds: 3 },
  { melds: 7, essentia: 14, binds: 4 },
  { melds: 7, essentia: 16, binds: 4 },
  { melds: 8, essentia: 18, binds: 4 },
  { melds: 8, essentia: 20, binds: 4 },
  { melds: 8, essentia: 22, binds: 5 },
  { melds: 9, essentia: 24, binds: 5 },
  { melds: 9, essentia: 26, binds: 5 },
]);

const SOULBORN_TABLE = Object.freeze([
  null,
  { melds: 0, essentia: 0, binds: 0 },
  { melds: 0, essentia: 0, binds: 0 },
  { melds: 0, essentia: 0, binds: 0 },
  { melds: 1, essentia: 0, binds: 0 },
  { melds: 1, essentia: 0, binds: 0 },
  { melds: 1, essentia: 1, binds: 0 },
  { melds: 1, essentia: 1, binds: 0 },
  { melds: 2, essentia: 2, binds: 1 },
  { melds: 2, essentia: 2, binds: 1 },
  { melds: 2, essentia: 3, binds: 1 },
  { melds: 2, essentia: 3, binds: 1 },
  { melds: 3, essentia: 4, binds: 1 },
  { melds: 3, essentia: 4, binds: 1 },
  { melds: 3, essentia: 5, binds: 2 },
  { melds: 3, essentia: 5, binds: 2 },
  { melds: 4, essentia: 6, binds: 2 },
  { melds: 4, essentia: 7, binds: 2 },
  { melds: 4, essentia: 8, binds: 3 },
  { melds: 4, essentia: 9, binds: 3 },
  { melds: 5, essentia: 10, binds: 3 },
]);

const TOTEMIST_TABLE = Object.freeze([
  null,
  { melds: 2, essentia: 1, binds: 0 },
  { melds: 3, essentia: 2, binds: 1 },
  { melds: 3, essentia: 2, binds: 1 },
  { melds: 4, essentia: 3, binds: 1 },
  { melds: 4, essentia: 3, binds: 1 },
  { melds: 4, essentia: 4, binds: 2 },
  { melds: 5, essentia: 5, binds: 2 },
  { melds: 5, essentia: 5, binds: 2 },
  { melds: 5, essentia: 6, binds: 2 },
  { melds: 6, essentia: 7, binds: 3 },
  { melds: 6, essentia: 8, binds: 3 },
  { melds: 6, essentia: 9, binds: 3 },
  { melds: 7, essentia: 10, binds: 3 },
  { melds: 7, essentia: 11, binds: 4 },
  { melds: 7, essentia: 12, binds: 4 },
  { melds: 8, essentia: 13, binds: 4 },
  { melds: 8, essentia: 14, binds: 4 },
  { melds: 8, essentia: 16, binds: 5 },
  { melds: 9, essentia: 18, binds: 5 },
  { melds: 9, essentia: 20, binds: 5 },
]);

const CHAKRA_UNLOCKS = Object.freeze({
  incarnate: [
    { level: 2, chakras: ["crown"] },
    { level: 4, chakras: ["feet", "hands"] },
    { level: 9, chakras: ["arms", "brow", "shoulders"] },
    { level: 14, chakras: ["throat", "waist"] },
    { level: 16, chakras: ["heart"] },
    { level: 19, chakras: ["soul"] },
  ],
  soulborn: [
    { level: 8, chakras: ["crown", "feet", "hands"] },
    { level: 14, chakras: ["arms", "brow", "shoulders"] },
    { level: 18, chakras: ["throat", "waist"] },
  ],
  totemist: [
    { level: 2, chakras: ["totem"] },
    { level: 5, chakras: ["crown", "feet", "hands"] },
    { level: 9, chakras: ["arms", "brow", "shoulders"] },
    { level: 14, chakras: ["throat", "waist"] },
    { level: 17, chakras: ["heart"] },
  ],
});

function meld(name, chakras, alignment = "") {
  return Object.freeze({ name, chakras: Object.freeze(chakras), alignment });
}

export const SOULMELD_CATALOG = Object.freeze({
  incarnate: Object.freeze([
    meld("Crystal Helm", ["crown"]),
    meld("Diadem of Purelight", ["crown"]),
    meld("Enigma Helm", ["crown"]),
    meld("Necrocarnum Circlet", ["crown"], "evil"),
    meld("Soulspark Familiar", ["crown", "brow", "throat"]),
    meld("Acrobat Boots", ["feet"]),
    meld("Airstep Sandals", ["feet"]),
    meld("Cerulean Sandals", ["feet"]),
    meld("Impulse Boots", ["feet"]),
    meld("Bloodwar Gauntlets", ["hands", "arms"], "evil"),
    meld("Lightning Gauntlets", ["hands"]),
    meld("Lucky Dice", ["hands"]),
    meld("Necrocarnum Weapon", ["hands"], "evil"),
    meld("Sighting Gloves", ["hands"]),
    meld("Theft Gloves", ["hands"]),
    meld("Armguards of Disruption", ["arms"], "good"),
    meld("Bluesteel Bracers", ["arms"]),
    meld("Incarnate Weapon", ["arms"]),
    meld("Lammasu Mantle", ["arms", "shoulders"], "good"),
    meld("Lifebond Vestments", ["arms", "heart"]),
    meld("Necrocarnum Touch", ["arms"], "evil"),
    meld("Riding Bracers", ["arms"]),
    meld("Sailor's Bracers", ["arms"]),
    meld("Illusion Veil", ["brow"]),
    meld("Keeneye Lenses", ["brow", "soul"]),
    meld("Mage's Spectacles", ["brow"]),
    meld("Planar Chasuble", ["brow", "soul"]),
    meld("Silvertongue Mask", ["brow", "throat"]),
    meld("Truthseeker Goggles", ["brow"]),
    meld("Adamant Pauldrons", ["shoulders"]),
    meld("Mantle of Flame", ["shoulders"]),
    meld("Pauldrons of Health", ["shoulders"]),
    meld("Therapeutic Mantle", ["shoulders"]),
    meld("Wind Cloak", ["shoulders"]),
    meld("Apparition Ribbon", ["throat"]),
    meld("Arcane Focus", ["throat"]),
    meld("Dissolving Spittle", ["throat"]),
    meld("Necrocarnum Mantle", ["throat"], "evil"),
    meld("Planar Ward", ["throat"]),
    meld("Flame Cincture", ["waist"]),
    meld("Necrocarnum Shroud", ["waist", "soul"], "evil"),
    meld("Necrocarnum Vestments", ["waist", "heart"], "evil"),
    meld("Strongheart Vest", ["waist", "heart"]),
    meld("Vitality Belt", ["waist"]),
    meld("Spellward Shirt", ["heart"]),
    meld("Fellmist Robe", ["soul"]),
    meld("Incarnate Avatar", ["soul"]),
  ]),
  soulborn: Object.freeze([
    meld("Crystal Helm", ["crown"]),
    meld("Diadem of Purelight", ["crown"]),
    meld("Enigma Helm", ["crown"]),
    meld("Hunter's Circlet", ["crown"]),
    meld("Necrocarnum Circlet", ["crown"], "evil"),
    meld("Soulspark Familiar", ["crown", "brow", "throat"]),
    meld("Soulspeaker Circlet", ["crown", "throat"]),
    meld("Cerulean Sandals", ["feet"]),
    meld("Impulse Boots", ["feet"]),
    meld("Thunderstep Boots", ["feet"]),
    meld("Gloves of the Poisoned Soul", ["hands"]),
    meld("Lucky Dice", ["hands"]),
    meld("Mauling Gauntlets", ["hands", "arms"]),
    meld("Necrocarnum Weapon", ["hands"], "evil"),
    meld("Sighting Gloves", ["hands"]),
    meld("Armguards of Disruption", ["arms"], "good"),
    meld("Bluesteel Bracers", ["arms"]),
    meld("Necrocarnum Touch", ["arms"], "evil"),
    meld("Riding Bracers", ["arms"]),
    meld("Sailor's Bracers", ["arms"]),
    meld("Fearsome Mask", ["brow"]),
    meld("Illusion Veil", ["brow"]),
    meld("Silvertongue Mask", ["brow", "throat"]),
    meld("Truthseeker Goggles", ["brow"]),
    meld("Pauldrons of Health", ["shoulders"]),
    meld("Therapeutic Mantle", ["shoulders"]),
    meld("Wind Cloak", ["shoulders"]),
    meld("Arcane Focus", ["throat"]),
    meld("Necrocarnum Mantle", ["throat"], "evil"),
    meld("Flame Cincture", ["waist"]),
    meld("Necrocarnum Shroud", ["waist", "soul"], "evil"),
    meld("Necrocarnum Vestments", ["waist", "heart"], "evil"),
    meld("Strongheart Vest", ["waist", "heart"]),
    meld("Spellward Shirt", ["heart"]),
  ]),
  totemist: Object.freeze([
    meld("Beast Tamer Circlet", ["crown"]),
    meld("Frost Helm", ["crown"]),
    meld("Hunter's Circlet", ["crown"]),
    meld("Shedu Crown", ["crown", "heart"]),
    meld("Threefold Mask of the Chimera", ["crown", "soul"]),
    meld("Dread Carapace", ["feet", "arms", "heart"]),
    meld("Landshark Boots", ["feet"]),
    meld("Totem Avatar", ["feet", "arms", "shoulders", "heart"]),
    meld("Urskan Greaves", ["feet"]),
    meld("Worg Pelt", ["feet", "hands"]),
    meld("Bloodtalons", ["hands"]),
    meld("Kruthik Claws", ["hands", "shoulders"]),
    meld("Rageclaws", ["hands"]),
    meld("Sphinx Claws", ["hands"]),
    meld("Girallon Arms", ["arms"]),
    meld("Kraken Mantle", ["arms"]),
    meld("Lammasu Mantle", ["arms", "shoulders"], "good"),
    meld("Riding Bracers", ["arms"]),
    meld("Basilisk Mask", ["brow"]),
    meld("Disenchanter Mask", ["brow"]),
    meld("Great Raptor Mask", ["brow"]),
    meld("Krenshar Mask", ["brow"]),
    meld("Unicorn Horn", ["brow"]),
    meld("Yrthak Mask", ["brow"]),
    meld("Displacer Mantle", ["shoulders"]),
    meld("Pegasus Cloak", ["shoulders"]),
    meld("Phase Cloak", ["shoulders"]),
    meld("Shadow Mantle", ["shoulders"]),
    meld("Ankheg Breastplate", ["throat"]),
    meld("Behir Gorget", ["throat"]),
    meld("Brass Mane", ["throat"]),
    meld("Gorgon Mask", ["throat"]),
    meld("Winter Mask", ["throat"]),
    meld("Heart of Fire", ["waist"]),
    meld("Lamia Belt", ["waist"]),
    meld("Manticore Belt", ["waist"]),
    meld("Phoenix Belt", ["waist"]),
    meld("Wormtail Belt", ["waist"]),
    meld("Blink Shirt", ["heart"]),
  ]),
});

export const SPECIAL_CASE_CLASSES = Object.freeze([
  {
    name: "Incarnate",
    source: "Magic of Incarnum",
    classType: "base",
    startingGold: "5d4*10",
    hitDie: "d6",
    bab: "med",
    saves: { fort: "high", ref: "low", will: "high" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Concentration", "Craft", "Knowledge (Arcana)", "Knowledge (Religion)",
      "Knowledge (The Planes)", "Profession", "Spellcraft",
    ],
    alignment: "neutral good, neutral evil, lawful neutral, chaotic neutral",
    featuresByLevel: {
      1: ["Aura", "Detect opposition", "Meldshaping"],
      2: ["Chakra bind (crown)"],
      3: ["Expanded soulmeld capacity +1", "Incarnum radiance 1/day"],
      4: ["Chakra binds (feet, hands)"],
      5: ["Rapid meldshaping 1/day"],
      7: ["Share incarnum radiance"],
      8: ["Incarnum radiance 2/day"],
      9: ["Chakra binds (arms, brow, shoulders)"],
      11: ["Rapid meldshaping 2/day"],
      13: ["Incarnum radiance 3/day"],
      14: ["Chakra binds (throat, waist)"],
      15: ["Expanded soulmeld capacity +2"],
      16: ["Chakra bind (heart)"],
      17: ["Rapid meldshaping 3/day"],
      18: ["Incarnum radiance 4/day"],
      19: ["Chakra bind (soul)"],
      20: ["Perfect meldshaper"],
    },
    description: "<h2>Incarnate</h2><p>A meldshaper who shapes soulmelds from incarnum. Save DCs use Wisdom. Meldshaper level equals incarnate level.</p>",
  },
  {
    name: "Soulborn",
    source: "Magic of Incarnum",
    classType: "base",
    startingGold: "6d4*10",
    hitDie: "d10",
    bab: "high",
    saves: { fort: "high", ref: "low", will: "low" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Climb", "Concentration", "Craft", "Handle Animal", "Heal", "Jump",
      "Knowledge (Arcana)", "Knowledge (The Planes)", "Profession", "Ride", "Spellcraft", "Swim",
    ],
    alignment: "lawful good, chaotic good, lawful evil, chaotic evil",
    featuresByLevel: {
      1: ["Aura", "Smite opposition 1/day"],
      2: ["Incarnum defense"],
      3: ["Bonus feat"],
      4: ["Meldshaping"],
      5: ["Smite opposition 2/day"],
      6: ["Essentia pool"],
      7: ["Bonus feat"],
      8: ["Chakra binds (crown, feet, hands)"],
      9: ["Share incarnum defense 1/day"],
      10: ["Smite opposition 3/day"],
      11: ["Bonus feat"],
      13: ["Share incarnum defense 2/day"],
      14: ["Chakra binds (arms, brow, shoulders)"],
      15: ["Smite opposition 4/day"],
      17: ["Share incarnum defense 3/day"],
      18: ["Chakra binds (throat, waist)"],
      19: ["Timeless body"],
      20: ["Smite opposition 5/day"],
    },
    description: "<h2>Soulborn</h2><p>A martial meldshaper. Soulmelds begin at 4th level. Meldshaper level equals half soulborn level. Save DCs use Constitution.</p>",
  },
  {
    name: "Totemist",
    source: "Magic of Incarnum",
    classType: "base",
    startingGold: "2d4*10",
    hitDie: "d8",
    bab: "med",
    saves: { fort: "high", ref: "high", will: "low" },
    skillRanksPerLevel: 4,
    classSkills: [
      "Concentration", "Craft", "Handle Animal", "Knowledge (Arcana)", "Knowledge (Nature)",
      "Knowledge (The Planes)", "Listen", "Profession", "Ride", "Spellcraft", "Spot", "Survival", "Swim",
    ],
    alignment: "any",
    featuresByLevel: {
      1: ["Wild empathy", "Illiteracy", "Meldshaping"],
      2: ["Totem chakra bind"],
      3: ["Totem's protection"],
      5: ["Chakra binds (crown, feet, hands)"],
      6: ["Totem chakra bind (+1 meldshaper level)"],
      8: ["Rebind totem soulmeld 1/day"],
      9: ["Chakra binds (arms, brow, shoulders)"],
      11: ["Totem chakra bind (double bind)"],
      12: ["Rebind totem soulmeld 2/day"],
      14: ["Chakra binds (throat, waist)"],
      15: ["Totem chakra bind (+2 capacity)"],
      16: ["Rebind totem soulmeld 3/day"],
      17: ["Chakra bind (heart)"],
      20: ["Totem embodiment", "Rebind totem soulmeld 4/day"],
    },
    description: "<h2>Totemist</h2><p>A meldshaper who shapes beast soulmelds and can bind them to the totem chakra. Save DCs use Constitution. Meldshaper level equals totemist level.</p>",
  },
]);

export const SPECIAL_CASE_CLASS_NAMES = Object.freeze(
  new Set(SPECIAL_CASE_CLASSES.map((row) => row.name.toLowerCase())),
);

function clampLevel(level) {
  const n = Math.floor(Number(level) || 0);
  if (n < 1) return 0;
  return Math.min(20, n);
}

function classKey(name) {
  return String(name || "").trim().toLowerCase();
}

export function specialClassKind(name) {
  const key = classKey(name);
  if (key === "warlock" || key.startsWith("warlock ")) return "warlock";
  if (key === "artificer" || key.startsWith("artificer ")) return "artificer";
  if (key === "incarnate" || key.startsWith("incarnate ")) return "incarnate";
  if (key === "soulborn" || key.startsWith("soulborn ")) return "soulborn";
  if (key === "totemist" || key.startsWith("totemist ")) return "totemist";
  if (key === "dragonfire adept" || key.startsWith("dragonfire adept ")) return "dragonfire";
  if (key === "crusader" || key.startsWith("crusader ")) return "crusader";
  if (key === "swordsage" || key.startsWith("swordsage ")) return "swordsage";
  if (key === "warblade" || key.startsWith("warblade ")) return "warblade";
  if (key === "binder" || key.startsWith("binder ")) return "binder";
  if (key === "shadowcaster" || key.startsWith("shadowcaster ")) return "shadowcaster";
  if (key === "truenamer" || key.startsWith("truenamer ")) return "truenamer";
  return "";
}

export function isMartialAdeptClass(name) {
  const kind = specialClassKind(name);
  return kind === "crusader" || kind === "swordsage" || kind === "warblade";
}

export function isPactMagicClass(name) {
  const kind = specialClassKind(name);
  return kind === "binder" || kind === "shadowcaster" || kind === "truenamer";
}

export function isMeldshaperClass(name) {
  const kind = specialClassKind(name);
  return kind === "incarnate" || kind === "soulborn" || kind === "totemist";
}

export function warlockInvocationsKnown(level) {
  return WARLOCK_INVOCATIONS_KNOWN[clampLevel(level)] || 0;
}

export function warlockMaxInvocationGrade(level) {
  const lvl = clampLevel(level);
  if (lvl >= 16) return "dark";
  if (lvl >= 11) return "greater";
  if (lvl >= 6) return "lesser";
  if (lvl >= 1) return "least";
  return "";
}

export function warlockMaxInvocationLevel(level) {
  const grade = warlockMaxInvocationGrade(level);
  if (grade === "dark") return 9;
  if (grade === "greater") return 6;
  if (grade === "lesser") return 4;
  if (grade === "least") return 2;
  return -1;
}

const WARLOCK_BLAST_DICE = Object.freeze([
  0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9,
]);

export function warlockEldritchBlast(level) {
  const lvl = clampLevel(level);
  if (!lvl) return null;
  const dice = WARLOCK_BLAST_DICE[lvl] || 1;
  const spellLevel = Math.min(9, Math.max(1, Math.floor(lvl / 2) || 1));
  return {
    dice,
    damage: `${dice}d6`,
    rangeFt: 60,
    spellLevel,
    casterLevel: lvl,
  };
}

export function healingBlastEffect(creatureType = "") {
  const type = String(creatureType || "").toLowerCase();
  if (/\b(construct|object)\b/.test(type)) return "none";
  if (/\bundead\b/.test(type)) return "damage";
  return "heal";
}

export function warlockDamageReduction(level) {
  const lvl = clampLevel(level);
  if (lvl >= 19) return 5;
  if (lvl >= 15) return 4;
  if (lvl >= 11) return 3;
  if (lvl >= 7) return 2;
  if (lvl >= 3) return 1;
  return 0;
}

export function warlockEnergyResistance(level) {
  const lvl = clampLevel(level);
  if (lvl >= 20) return 10;
  if (lvl >= 10) return 5;
  return 0;
}

export function warlockFiendishResilience(level) {
  const lvl = clampLevel(level);
  if (lvl >= 18) return 5;
  if (lvl >= 13) return 2;
  if (lvl >= 8) return 1;
  return 0;
}

export function parseInvocationLabel(name) {
  const raw = String(name || "").trim();
  const match = raw.match(/\((Least|Lesser|Greater|Dark);\s*(\d+)(?:st|nd|rd|th)?/i);
  if (!match) return null;
  return {
    grade: match[1].toLowerCase(),
    level: Math.max(1, Math.min(9, Number(match[2]) || 1)),
    blastShape: /blast shape/i.test(raw),
    eldritchEssence: /eldritch essence/i.test(raw),
    baseName: raw.replace(/\s*\(.*\)\s*$/, "").trim() || raw,
  };
}

export function isInvocationFeature(item) {
  if (!item) return false;
  if (parseInvocationLabel(item.name)) return true;
  const blob = `${item.name || ""} ${item.system?.classSource || ""} ${item.system?.description || ""}`;
  return /\binvocation\b/i.test(blob) && /\b(least|lesser|greater|dark)\b/i.test(blob);
}

export function artificerCraftReserve(level) {
  return ARTIFICER_CRAFT_RESERVE[clampLevel(level)] || 0;
}

export function artificerInfusionsPerDay(level) {
  return { ...(ARTIFICER_INFUSIONS[clampLevel(level)] || {}) };
}

export function artificerInfusionProgression() {
  const progression = {};
  for (let level = 1; level <= 20; level++) {
    progression[level] = { spellsPerDay: artificerInfusionsPerDay(level) };
  }
  return progression;
}

export function warlockInvocationProgression() {
  const progression = {};
  for (let level = 1; level <= 20; level++) {
    const known = warlockInvocationsKnown(level);
    const maxLevel = warlockMaxInvocationLevel(level);
    progression[level] = {
      spellsKnown: maxLevel > 0 ? { [maxLevel]: known } : {},
      spellsPerDay: {},
    };
  }
  return progression;
}

export function essentiaCapacity(characterLevel) {
  const lvl = Math.max(1, Math.floor(Number(characterLevel) || 1));
  if (lvl >= 18) return 4;
  if (lvl >= 12) return 3;
  if (lvl >= 6) return 2;
  return 1;
}

function meldTable(kind) {
  if (kind === "incarnate") return INCARNATE_TABLE;
  if (kind === "soulborn") return SOULBORN_TABLE;
  if (kind === "totemist") return TOTEMIST_TABLE;
  return null;
}

export function meldshaperProfile(kind, classLevel, { conScore = 10, characterLevel = classLevel } = {}) {
  const table = meldTable(kind);
  const lvl = clampLevel(classLevel);
  if (!table || !lvl) return null;
  const row = table[lvl];
  const con = Math.floor(Number(conScore) || 10);
  const conLimit = Math.max(0, con - 10);
  const meldCap = Math.min(row.melds, conLimit);
  const meldshaperLevel = kind === "soulborn" ? Math.floor(lvl / 2) : lvl;
  const ability = kind === "incarnate" ? "wis" : "con";
  return {
    kind,
    classLevel: lvl,
    meldshaperLevel,
    soulmelds: row.melds,
    soulmeldLimit: meldCap,
    essentia: row.essentia,
    binds: row.binds,
    capacity: essentiaCapacity(characterLevel),
    ability,
    chakras: unlockedChakras(kind, lvl),
  };
}

export function unlockedChakras(kind, classLevel) {
  const lvl = clampLevel(classLevel);
  const rows = CHAKRA_UNLOCKS[kind] || [];
  const out = [];
  for (const row of rows) {
    if (lvl >= row.level) out.push(...row.chakras);
  }
  return out;
}

const ALIGNMENT_LABELS = Object.freeze({
  lg: "lawful good",
  ng: "neutral good",
  cg: "chaotic good",
  ln: "lawful neutral",
  tn: "true neutral",
  cn: "chaotic neutral",
  le: "lawful evil",
  ne: "neutral evil",
  ce: "chaotic evil",
});

export function alignmentAllowsSoulmeld(entryAlignment, actorAlignment = "") {
  const needed = String(entryAlignment || "").trim().toLowerCase();
  if (!needed) return true;
  const raw = String(actorAlignment || "").trim().toLowerCase();
  if (!raw) return true;
  const label = ALIGNMENT_LABELS[raw] || raw;
  return new RegExp(`\\b${needed}\\b`).test(label);
}

export function soulmeldsForClass(kind, alignment = "") {
  const list = SOULMELD_CATALOG[kind] || [];
  return list.filter((entry) => alignmentAllowsSoulmeld(entry.alignment, alignment));
}

export function findSoulmeld(kind, name) {
  const key = String(name || "").trim().toLowerCase();
  return (SOULMELD_CATALOG[kind] || []).find((entry) => entry.name.toLowerCase() === key) || null;
}

export function warlockInvocationPickGain(fromLevel, toLevel) {
  return Math.max(0, warlockInvocationsKnown(toLevel) - warlockInvocationsKnown(fromLevel));
}

export function invocationChoiceData(doc, className = "Warlock") {
  const parsed = parseInvocationLabel(doc?.name);
  if (!parsed && !isInvocationFeature(doc)) return null;
  const level = parsed?.level || Math.max(1, Math.floor(Number(doc?.system?.spellLevel) || 1));
  return {
    uuid: doc.uuid,
    name: doc.name,
    source: doc.system?.source || "",
    spellLevel: level,
    classLevels: `${className} ${level}`,
    invocation: true,
    grade: parsed?.grade || "",
    description: typeof doc.system?.description === "string" ? doc.system.description : "",
  };
}

export function infusionItemData({ name, level = 1, uuid = "", description = "" } = {}) {
  return {
    name: String(name || "Infusion").trim() || "Infusion",
    type: "spell",
    img: "icons/svg/explosion.svg",
    system: {
      description: description || `<p>Artificer infusion.</p>`,
      source: "Artificer",
      spellLevel: Math.max(1, Math.min(6, Math.floor(Number(level) || 1))),
      classLevels: `Artificer ${Math.max(1, Math.min(6, Math.floor(Number(level) || 1)))}`,
      school: "infusion",
      casterClass: "Artificer",
      components: { verbal: false, somatic: false, material: false },
      uuidHint: uuid || "",
    },
  };
}

export function soulmeldSaveDc({ essentia = 0, abilityMod = 0 } = {}) {
  return 10 + Math.max(0, Math.floor(Number(essentia) || 0)) + Math.floor(Number(abilityMod) || 0);
}

function progressionLooksEmpty(progression) {
  if (!progression || typeof progression !== "object") return true;
  return Object.keys(progression).length === 0;
}

/**
 * Fill missing special-class spellcasting and requirement data on a class system object.
 * Safe to call repeatedly. Does not overwrite a progression table that is already present,
 * except when a warlock was imported as a non-caster.
 */
export function hydrateSpecialClassSystem(name, system = {}) {
  const kind = specialClassKind(name);
  if (!kind || !system || typeof system !== "object") return system;
  system.spellcasting ??= {};
  const sc = system.spellcasting;

  if (kind === "warlock" || kind === "dragonfire") {
    sc.type = "invocation";
    sc.ability = sc.ability || "cha";
    sc.spellLists = sc.spellLists || (kind === "warlock" ? "Warlock" : "Dragonfire Adept");
    if (progressionLooksEmpty(sc.progression)) sc.progression = warlockInvocationProgression();
    if (kind === "warlock") {
      const align = String(system.requirements?.req_alignment || "").trim().toLowerCase();
      if (!align || align === "chaotic, evil" || align === "chaotic,evil") {
        system.requirements ??= {};
        system.requirements.req_alignment = "any";
      }
    }
  }

  if (kind === "artificer") {
    sc.type = "infusion";
    sc.ability = sc.ability || "int";
    sc.spellLists = sc.spellLists || "Artificer";
    if (progressionLooksEmpty(sc.progression)) sc.progression = artificerInfusionProgression();
  }

  if (kind === "incarnate" || kind === "soulborn" || kind === "totemist") {
    sc.type = "incarnum";
    sc.ability = kind === "incarnate" ? "wis" : "con";
    sc.spellLists = sc.spellLists || name;
  }

  return system;
}

export function preparationForSpecialClass(name, type = "") {
  const kind = specialClassKind(name);
  const casting = String(type || "").toLowerCase();
  if (kind === "warlock" || kind === "dragonfire" || casting === "invocation") return "invocation";
  if (kind === "artificer" || casting === "infusion") return "infusion";
  if (isMeldshaperClass(name) || casting === "incarnum") return "incarnum";
  return "";
}

export function invocationSpellItemData(source, className = "Warlock") {
  const parsed = parseInvocationLabel(source?.name) || { level: Number(source?.system?.spellLevel) || 1, grade: "least" };
  const description = source?.system?.description || source?.description || "";
  return {
    name: source?.name || "Invocation",
    type: "spell",
    img: source?.img || "icons/svg/daze.svg",
    system: {
      description,
      source: source?.system?.source || "",
      spellLevel: parsed.level,
      classLevels: `${className} ${parsed.level}`,
      school: "invocation",
      casterClass: className,
      components: { verbal: false, somatic: true, material: false },
      save: source?.system?.save || {},
      range: source?.system?.range || { value: "" },
    },
  };
}

export function classLevelsForSpecialClasses(actor) {
  const levels = {
    warlock: 0, artificer: 0, incarnate: 0, soulborn: 0, totemist: 0, dragonfire: 0,
    crusader: 0, swordsage: 0, warblade: 0, binder: 0, shadowcaster: 0, truenamer: 0,
  };
  for (const item of actor?.items || []) {
    if (item?.type !== "class") continue;
    const kind = specialClassKind(item.name);
    if (!kind) continue;
    levels[kind] += Math.max(0, Math.floor(Number(item.system?.level) || 0));
  }
  return levels;
}

export function shapedSoulmelds(actorSystem = {}) {
  const rows = actorSystem?.incarnum?.shaped;
  return Array.isArray(rows) ? rows : [];
}

export function essentiaInvested(shaped = []) {
  return shaped.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row?.essentia) || 0)), 0);
}

export function buildSpecialClassState(actor, systemData = {}) {
  const levels = classLevelsForSpecialClasses(actor);
  const characterLevel = Math.max(
    0,
    Math.floor(Number(systemData.details?.level?.value) || 0),
    Object.values(levels).reduce((sum, n) => sum + n, 0),
  );
  const alignment = String(systemData.details?.alignment || "");
  const state = {
    warlock: null,
    artificer: null,
    meldshapers: [],
    martialAdepts: [],
    pactMagic: [],
    essentiaPool: 0,
    essentiaCapacity: essentiaCapacity(characterLevel || 1),
  };

  if (levels.warlock > 0) {
    const stored = systemData.spellcasting?.warlock || {};
    state.warlock = {
      level: levels.warlock,
      invocationsKnown: warlockInvocationsKnown(levels.warlock),
      maxGrade: warlockMaxInvocationGrade(levels.warlock),
      maxLevel: warlockMaxInvocationLevel(levels.warlock),
      blast: warlockEldritchBlast(levels.warlock),
      dr: warlockDamageReduction(levels.warlock),
      energyResist: warlockEnergyResistance(levels.warlock),
      energyTypes: Array.isArray(stored.energyTypes) ? stored.energyTypes.slice(0, 2) : [],
      resilience: warlockFiendishResilience(levels.warlock),
      resilienceUsed: stored.resilienceUsed === true,
      detectMagic: levels.warlock >= 2,
      deceiveItem: levels.warlock >= 4,
      divine: stored.divine === true,
    };
  }

  if (levels.artificer > 0) {
    const stored = systemData.spellcasting?.craftReserve || {};
    const max = artificerCraftReserve(levels.artificer);
    const current = Number(stored.level) === levels.artificer
      ? Math.max(0, Math.floor(Number(stored.current) || 0))
      : max;
    state.artificer = {
      level: levels.artificer,
      craftReserveMax: max,
      craftReserve: Math.min(max, current),
      infusions: artificerInfusionsPerDay(levels.artificer),
      itemCasterLevel: levels.artificer + 2,
    };
  }

  const conScore = systemData.abilities?.con?.effective ?? systemData.abilities?.con?.value ?? 10;
  for (const kind of ["incarnate", "soulborn", "totemist"]) {
    if (!levels[kind]) continue;
    const profile = meldshaperProfile(kind, levels[kind], { conScore, characterLevel: characterLevel || levels[kind] });
    if (!profile) continue;
    state.meldshapers.push({
      ...profile,
      className: kind[0].toUpperCase() + kind.slice(1),
      soulmeldChoices: soulmeldsForClass(kind, alignment),
    });
    state.essentiaPool += profile.essentia;
  }

  const shaped = shapedSoulmelds(systemData);
  state.shaped = shaped;
  state.essentiaInvested = essentiaInvested(shaped);
  state.essentiaFree = Math.max(0, state.essentiaPool - state.essentiaInvested);

  const storedSpecial = systemData.specialClasses || {};
  for (const kind of ["crusader", "swordsage", "warblade"]) {
    if (!levels[kind]) continue;
    const stored = storedSpecial[kind] || {};
    state.martialAdepts.push({
      kind,
      className: kind[0].toUpperCase() + kind.slice(1),
      level: levels[kind],
      maneuversKnown: Array.isArray(stored.maneuversKnown) ? stored.maneuversKnown : [],
      maneuversReadied: Array.isArray(stored.maneuversReadied) ? stored.maneuversReadied : [],
      stancesKnown: Array.isArray(stored.stancesKnown) ? stored.stancesKnown : [],
    });
  }
  for (const kind of ["binder", "shadowcaster", "truenamer"]) {
    if (!levels[kind]) continue;
    const stored = storedSpecial[kind] || {};
    state.pactMagic.push({
      kind,
      className: kind[0].toUpperCase() + kind.slice(1),
      level: levels[kind],
      known: Array.isArray(stored.known) ? stored.known : [],
      active: Array.isArray(stored.active) ? stored.active : [],
    });
  }
  return state;
}

export function applySpecialClassDefenses(systemData, special) {
  if (!special?.warlock) return;
  const dr = special.warlock.dr;
  if (dr > 0) {
    systemData.attributes.dr ??= [];
    const already = systemData.attributes.dr.some((row) => String(row?.bypass || "").toLowerCase() === "cold iron" && Number(row?.amount) >= dr);
    if (!already) systemData.attributes.dr.push({ amount: dr, bypass: "cold iron", source: "Warlock" });
  }
  const resist = special.warlock.energyResist;
  if (resist > 0) {
    systemData.attributes.energy ??= { resist: {}, immune: {} };
    systemData.attributes.energy.resist ??= {};
    for (const type of special.warlock.energyTypes || []) {
      const key = String(type || "").toLowerCase();
      if (!key) continue;
      const current = Math.max(0, Math.floor(Number(systemData.attributes.energy.resist[key]) || 0));
      systemData.attributes.energy.resist[key] = Math.max(current, resist);
    }
  }
}

export function specialClassItemData(entry, id) {
  return {
    _id: id,
    name: entry.name,
    type: "class",
    img: "systems/cts-dnd-35/assets/compendium/srd-classes.png",
    system: {
      description: entry.description || "",
      source: entry.source || "",
      classType: entry.classType || "base",
      startingGold: entry.startingGold || "",
      level: 0,
      hitDie: entry.hitDie || "d8",
      bab: entry.bab || "med",
      saves: entry.saves || { fort: "low", ref: "low", will: "low" },
      skillRanksPerLevel: entry.skillRanksPerLevel ?? 2,
      classSkills: Array.isArray(entry.classSkills) ? [...entry.classSkills] : [],
      requirements: {
        req_base_attack_bonus: "",
        req_feat: "",
        req_race: "",
        req_skill: "",
        req_alignment: entry.alignment || "",
        req_spells: "",
        req_special: "",
        req_languages: "",
        req_psionics: "",
        req_weapon_proficiency: "",
        req_epic_feat: "",
      },
      featuresByLevel: entry.featuresByLevel || {},
      spellcasting: {
        type: "incarnum",
        ability: entry.name === "Incarnate" ? "wis" : "con",
        spellLists: entry.name,
        customSpells: [],
        progression: {},
      },
      quantity: 1,
      weight: 0,
      price: 0,
      identified: true,
    },
  };
}
