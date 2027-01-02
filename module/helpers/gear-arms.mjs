/**
 * Base weapon and armor statistics and the specific SRD arms built on them.
 * Used at runtime (by name) and by the magic item pack builder.
 */

// [damage, threat, multiplier, type, category, handedness, range, weight]
const W = (dmg, threat, mult, type, cat, hand, range = 0, weight = 0) => ({ dmg, threat, mult, type, cat, hand, range, weight });
export const BASE_WEAPONS = {
  dagger: W("1d4", 19, 2, "piercing or slashing", "simple", "light", 10, 1),
  "light mace": W("1d6", 20, 2, "bludgeoning", "simple", "light", 0, 4),
  "heavy mace": W("1d8", 20, 2, "bludgeoning", "simple", "one", 0, 8),
  morningstar: W("1d8", 20, 2, "bludgeoning and piercing", "simple", "one", 0, 6),
  shortspear: W("1d6", 20, 2, "piercing", "simple", "one", 20, 3),
  quarterstaff: W("1d6", 20, 2, "bludgeoning", "simple", "two", 0, 4),
  javelin: W("1d6", 20, 2, "piercing", "simple", "thrown", 30, 2),
  "short sword": W("1d6", 19, 2, "piercing", "martial", "light", 0, 2),
  battleaxe: W("1d8", 20, 3, "slashing", "martial", "one", 0, 6),
  longsword: W("1d8", 19, 2, "slashing", "martial", "one", 0, 4),
  "heavy pick": W("1d6", 20, 4, "piercing", "martial", "one", 0, 6),
  rapier: W("1d6", 18, 2, "piercing", "martial", "one", 0, 2),
  scimitar: W("1d6", 18, 2, "slashing", "martial", "one", 0, 4),
  trident: W("1d8", 20, 2, "piercing", "martial", "one", 10, 4),
  warhammer: W("1d8", 20, 3, "bludgeoning", "martial", "one", 0, 5),
  greataxe: W("1d12", 20, 3, "slashing", "martial", "two", 0, 12),
  greatclub: W("1d10", 20, 2, "bludgeoning", "martial", "two", 0, 8),
  greatsword: W("2d6", 19, 2, "slashing", "martial", "two", 0, 8),
  longbow: W("1d8", 20, 3, "piercing", "martial", "ranged", 100, 3),
  "composite longbow": W("1d8", 20, 3, "piercing", "martial", "ranged", 110, 3),
  "light crossbow": W("1d8", 19, 2, "piercing", "simple", "ranged", 80, 4),
  "bastard sword": W("1d10", 19, 2, "slashing", "exotic", "one", 0, 6),
  "dwarven waraxe": W("1d10", 20, 3, "slashing", "exotic", "one", 0, 8),
  "spiked chain": W("2d4", 20, 2, "piercing", "exotic", "two", 0, 10),
  "dire flail": W("1d8", 20, 2, "bludgeoning", "exotic", "two", 0, 10),
  "two-bladed sword": W("1d8", 19, 2, "slashing", "exotic", "two", 0, 10),
  net: W("", 20, 2, "", "exotic", "thrown", 10, 6),
};

// [type, ac, maxDex, acp, asf, weight]
const A = (type, ac, maxDex, acp, asf, weight) => ({ type, ac, maxDex, acp, asf, weight });
export const BASE_ARMOR = {
  "chain shirt": A("light", 4, 4, 2, 20, 25),
  hide: A("medium", 3, 4, 3, 20, 25),
  chainmail: A("medium", 5, 2, 5, 30, 40),
  breastplate: A("medium", 5, 3, 4, 25, 30),
  "banded mail": A("heavy", 6, 1, 6, 35, 35),
  "full plate": A("heavy", 8, 1, 6, 35, 50),
  buckler: A("shield", 1, null, 1, 5, 5),
  "light wooden shield": A("shield", 1, null, 1, 5, 5),
  "heavy wooden shield": A("shield", 2, null, 2, 15, 10),
  "heavy steel shield": A("shield", 2, null, 2, 15, 15),
};

const w = (base, enh, o = {}) => ({ kind: "weapon", base, enh, ...o });
const a = (base, enh, o = {}) => ({ kind: "armor", base, enh, ...o });
const CHA = ["blf", "dip", "dis", "gai", "han", "int", "prf", "umd"];
const chaSkills = (v, t) => CHA.map((k) => [`skill:${k}`, v, t]);
const allRes = (v) => ["Acid", "Cold", "Electricity", "Fire", "Sonic"].map((e) => [`resist${e}`, v, ""]);
const neg = (n) => ["attack", "saves", "allSkills"].map((k) => [k, -n, "", { note: "negative levels" }]).concat([["hp", -5 * n, ""]]);

/**
 * Specific arms. `abilities` is text read by findAbilities; `fx` is a passive effect;
 * `alt(ctx)` adjusts the entry for the wielder; `uses` are activated powers.
 */
export const SPECIFIC_ARMS = {
  // Armor and shields
  "adamantine breastplate": a("breastplate", 0, { material: "adamantine" }),
  "banded mail of luck": a("banded mail", 3),
  "breastplate of command": a("breastplate", 2, { fx: { changes: chaSkills(2, "competence") } }),
  "celestial armor": a("chainmail", 3, { over: { type: "light", maxDex: 8, acp: 2, asf: 15, weight: 20 }, uses: [{ spell: "Fly", perDay: 1, cl: 5 }] }),
  "demon armor": a("full plate", 4, { fx: { when: (c) => (c.tags.includes("evil") ? [] : neg(1)) } }),
  "dragonhide plate": a("full plate", 0, { material: "dragonhide" }),
  "dwarven plate": a("full plate", 0, { material: "adamantine" }),
  "elven chain": a("chainmail", 0, { material: "mithral" }),
  "mithral full plate of speed": a("full plate", 1, { material: "mithral", uses: [{ spell: "Haste", perDay: 1, cl: 5, self: true }] }),
  "mithral shirt": a("chain shirt", 0, { material: "mithral" }),
  "plate armor of the deep": a("full plate", 1, { fx: { traits: ["waterBreathing"], swimUnarmored: true } }),
  "rhino hide": a("hide", 2, { over: { acp: 1 }, fx: { chargeDamage: "2d6" } }),
  "absorbing shield": a("heavy steel shield", 1),
  "caster's shield": a("light wooden shield", 1),
  "darkwood buckler": a("buckler", 0, { material: "darkwood" }),
  "darkwood shield": a("heavy wooden shield", 0, { material: "darkwood" }),
  "lion's shield": a("heavy steel shield", 2, { uses: [{ label: "Lion bite", perDay: 3, attack: { bonus: 10, formula: "2d6", type: "piercing" } }] }),
  "mithral heavy shield": a("heavy steel shield", 0, { material: "mithral" }),
  "spined shield": a("heavy steel shield", 1, { uses: [{ label: "Fire a spine", perDay: 3, attack: { bonus: null, ranged: true, formula: "1d10+1", type: "piercing" } }] }),
  "winged shield": a("heavy wooden shield", 3, { uses: [{ spell: "Fly", perDay: 1, cl: 5, self: true }] }),
  "antimagic armor": a("full plate", 1, { material: "adamantine", abilities: "invulnerability" }),
  "armor of the abyssal horde": a("full plate", 6, { fx: { when: (c) => (c.tags.includes("evil") ? [] : neg(2)) } }),
  "armor of the celestial battalion": a("chainmail", 7, { over: { type: "light", maxDex: 10, acp: 0, asf: 10 }, uses: [{ spell: "Fly", cl: 20, self: true }] }),
  "dragonskin armor": a("full plate", 5, { material: "dragonhide", fx: { choose: "immune" }, uses: [{ label: "Dragon wings", perDay: 1, buff: { changes: [["flySpeed", 90, ""]], rounds: 24000 } }] }),
  "shapeshifter's armor": a("hide", 6, { abilities: "wild" }),
  "warlord's breastplate": a("breastplate", 6, { material: "mithral", fx: { changes: [["cha", 4, "enhancement"]] } }),
  "bulwark of the great dragon": a("heavy steel shield", 6, { fx: { choose: "resist", resist: 50 }, uses: [{ label: "Breath weapon", perDay: 1, blast: { formula: "20d6", type: "chosen", save: "ref", dc: 24, half: true } }] }),
  "golem armor": a("full plate", 10, { fx: { changes: [["str", 10, "enhancement"], ["dr", 15, "", { note: "adamantine" }], ["fortification", 100, ""]], immune: ["mind-affecting", "poison", "disease", "energy-drain", "critical", "ability-damage"] } }),
  "invulnerable coat": a("chain shirt", 5, { abilities: "heavy fortification", fx: { changes: [["dr", 10, "", { note: "epic" }], ...allRes(20)], turnLevels: 4 } }),
  "armor of arrow attraction": a("full plate", 3, { fx: { vsRanged: -15 } }),
  "armor of rage": a("full plate", 1, { fx: { changes: [["cha", -4, ""]] } }),

  // Weapons
  "adamantine battleaxe": w("battleaxe", 0, { material: "adamantine" }),
  "adamantine dagger": w("dagger", 0, { material: "adamantine" }),
  "assassin's dagger": w("dagger", 2, { fx: { traits: ["assassinDagger"] } }),
  "dagger of venom": w("dagger", 1, { uses: [{ spell: "Poison", perDay: 1, cl: 5, dc: 14 }] }),
  "dwarven thrower": w("warhammer", 2, {
    alt: (c) => (c.race === "dwarf" || c.race === "duergar"
      ? { enh: 3, abilities: "returning", range: 30, toggle: { key: "hurled", extra: [["1d8", ""], ["1d8", "", "giant"]] } } : {}),
  }),
  "flame tongue": w("longsword", 1, { abilities: "flaming burst", uses: [{ label: "Fiery ray", perDay: 1, attack: { bonus: null, ranged: true, touch: true, formula: "4d6", type: "fire" } }] }),
  "frost brand": w("greatsword", 3, { abilities: "frost", fx: { changes: [["resistFire", 10, ""]] } }),
  "holy avenger": w("longsword", 2, {
    material: "coldIron",
    alt: (c) => (c.cls("paladin") ? { enh: 5, abilities: "holy", fx: { changes: [["sr", 5 + c.cls("paladin"), ""]] }, uses: [{ spell: "Dispel Magic, Greater", cl: c.cls("paladin") }] } : {}),
  }),
  "javelin of lightning": w("javelin", 0, { uses: [{ label: "Lightning bolt", consume: true, blast: { formula: "5d6", type: "electricity", save: "ref", dc: 14, half: true } }] }),
  "life-drinker": w("greataxe", 1, { riders: [{ kind: "drain", levels: 2, selfLevels: 1 }] }),
  "luck blade": w("short sword", 2, { fx: { changes: [["saves", 1, "luck"]] } }),
  "mace of smiting": w("heavy mace", 3, { material: "adamantine", vs: [["construct", 2]], extra: [["@x2", "", "outsider", true]], riders: [{ kind: "slay", vs: "construct", onCrit: true }] }),
  "mace of terror": w("heavy mace", 2, { uses: [{ spell: "Fear", perDay: 3, cl: 13, dc: 16 }] }),
  "masterwork cold iron longsword": w("longsword", 0, { material: "coldIron" }),
  "nine lives stealer": w("longsword", 2, { charges: 9, riders: [{ kind: "slay", onCrit: true, save: "fort", dc: 20, tags: ["death"], charge: true, living: true }], fx: { when: (c) => (c.tags.includes("good") ? neg(2) : []) } }),
  oathbow: w("composite longbow", 2, { str: 2, toggle: { key: "sworn enemy", enh: 3, mult: 4, extra: [["2d6", ""]] } }),
  "rapier of puncturing": w("rapier", 2, { abilities: "wounding", uses: [{ label: "Puncture", perDay: 3, rider: { kind: "ability", ability: "con", formula: "1d6", critOnly: true } }] }),
  shatterspike: w("longsword", 1),
  "shifter's sorrow": w("two-bladed sword", 1, { material: "alchemicalSilver", extra: [["2d6", "", "shapechanger,lycanthrope"]] }),
  "silver dagger": w("dagger", 0, { material: "alchemicalSilver" }),
  "sun blade": w("bastard sword", 2, { over: { hand: "light", cat: "martial" }, vs: [["evil", 2]], extra: [["@x1", "", "undead"]], uses: [{ spell: "Daylight", perDay: 1, cl: 10 }] }),
  "sword of life stealing": w("longsword", 2, { riders: [{ kind: "drain", onCrit: true, levels: 1, temp: "1d6" }] }),
  "sword of the planes": w("longsword", 1, { vs: [["elemental", 1], ["outsider", 3]] }),
  "sword of subtlety": w("short sword", 1, { sneak: 4 }),
  "sylvan scimitar": w("scimitar", 3, { toggle: { key: "outdoors", extra: [["1d6", ""]] } }),
  "trident of fish command": w("trident", 1, { uses: [{ spell: "Charm Animal", perDay: 3, cl: 7, dc: 16 }] }),
  "trident of warning": w("trident", 2),
  "mace of blood": w("heavy mace", 3),
  "net of snaring": w("net", 3),
  "cursed backbiter spear": w("shortspear", 2),
  "berserking sword": w("greatsword", 2),
  "hammer of thunderbolts": w("warhammer", 3, { abilities: "returning", over: { dmg: "4d6" } }),
  "saint's mace": w("heavy mace", 5, { abilities: "holy, axiomatic, disruption", uses: [{ spell: "Searing Light", cl: 20 }] }),
  "mattock of the titans": w("heavy pick", 3, { material: "adamantine", over: { dmg: "4d6", hand: "two" } }),
  "maul of the titans": w("greatclub", 3),
  backstabber: w("short sword", 6, { sneakDice: 2 }),
  chaosbringer: w("greataxe", 6, { abilities: "anarchic power" }),
  "elven greatbow": w("composite longbow", 2, { abilities: "keen", alt: (c) => (["elf", "half-elf", "drow"].includes(c.race) ? { enh: 5, abilities: "keen, unerring accuracy", str: 99 } : {}) }),
  "everwhirling chain": w("spiked chain", 4, { abilities: "defending, speed" }),
  finaldeath: w("morningstar", 5, { abilities: "undead dread, ghost touch", fx: { immune: ["energy-drain"] } }),
  gripsoul: w("longsword", 6, { abilities: "keen" }),
  "holy devastator": w("longsword", 3, { abilities: "holy", alt: (c) => (c.cls("paladin") ? { enh: 7, abilities: "holy power", fx: { changes: [["saves", 5, "sacred", { condition: "vs:evil" }]] } } : {}) }),
  "unholy despoiler": w("longsword", 3, { abilities: "unholy", alt: (c) => (c.cls("blackguard") ? { enh: 7, abilities: "unholy power", fx: { changes: [["saves", 5, "profane", { condition: "vs:good" }]] } } : {}) }),
  "mace of ruin": w("heavy mace", 7, { ignoreDr: true }),
  "quarterstaff of alacrity": w("quarterstaff", 5, { abilities: "speed", fx: { changes: [["ref", 5, "resistance"]], traits: ["arrowDeflection"] } }),
  souldrinker: w("bastard sword", 5, { riders: [{ kind: "drain", levels: "2d4", tempPerLevel: 5 }] }),
  stormbrand: w("greatsword", 4, { abilities: "thundering, shocking burst", fx: { changes: [["resistElectricity", 30, ""], ["resistSonic", 30, ""]] }, uses: [{ spell: "Fly", cl: 21, self: true }] }),
  "axe of the dwarvish lords": w("dwarven waraxe", 6, { abilities: "keen, throwing, goblinoid bane" }),
};

/** Rods that also strike as weapons. They stay rods in the pack; the wielder can draw the weapon form. */
export const ROD_ARMS = {
  "rod of alertness": w("light mace", 1),
  "rod of flailing": w("dire flail", 3),
  "rod of lordly might": w("heavy mace", 2),
  "rod of thunder and lightning": w("light mace", 2),
  "rod of the viper": w("heavy mace", 2),
  "rod of fortification": w("light mace", 3),
  "staff of power": w("quarterstaff", 2),
  "staff of the woodlands": w("quarterstaff", 2),
  "staff of nature's fury": w("quarterstaff", 5),
  "staff of planar might": w("quarterstaff", 5, { abilities: "outsider bane" }),
};

export function armsKey(name) {
  let k = String(name || "").toLowerCase().replace(/[’`]/g, "'").replace(/\s*\([^)]*\)/g, "").replace(/^\+\d+\s+/, "").replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
  k = k.replace(/^silver dagger,? masterwork$|^masterwork silver dagger$/, "silver dagger");
  const m = /^(spear|sword), (.+)$/.exec(k);
  if (m) k = `${m[2]} ${m[1]}`;
  if (/backbiter/.test(k)) k = "cursed backbiter spear";
  if (k === "lifedrinker" || k === "life drinker") k = "life-drinker";
  return k;
}

export function specificArms(name) {
  const k = armsKey(name);
  return SPECIFIC_ARMS[k] || ROD_ARMS[k] || null;
}

export function weaponSystemFor(entry) {
  const b = { ...BASE_WEAPONS[entry.base], ...(entry.over || {}) };
  const ranged = b.hand === "ranged" || b.hand === "thrown";
  const range = entry.range || b.range;
  return {
    weaponType: b.cat,
    weaponSubtype: b.hand === "thrown" ? "thrown" : ranged ? "ranged" : "melee",
    actionType: ranged ? "rwak" : "mwak",
    proficient: true,
    enhancement: entry.enh,
    masterwork: true,
    magic: entry.enh > 0,
    material: entry.material || "",
    size: "med",
    ...(entry.base === "spiked chain" ? { properties: "reach weapon, adjacent foe" } : {}),
    ...(["dire flail", "two-bladed sword"].includes(entry.base) ? { double: true } : {}),
    twoHanded: b.hand === "two",
    light: b.hand === "light" ? "true" : "false",
    finesse: entry.base === "rapier",
    thrown: b.hand === "thrown",
    range: range ? { value: range, units: "ft" } : { value: null, units: "" },
    damageFormula: b.dmg,
    damageType: b.type,
    damage: { parts: b.dmg ? [[b.dmg, b.type]] : [] },
    critRange: b.threat,
    critMultiplier: b.mult,
    critical: { range: b.threat, multiplier: b.mult },
    weight: b.weight,
    baseWeapon: entry.base,
    ...(entry.charges ? { charges: { value: entry.charges, max: entry.charges } } : {}),
  };
}

export function armorSystemFor(entry) {
  const b = { ...BASE_ARMOR[entry.base], ...(entry.over || {}) };
  return {
    armorType: b.type, acBonus: b.ac, maxDex: b.maxDex,
    checkPenalty: b.acp, acp: b.acp, arcaneSpellFailure: b.asf, spellFailure: b.asf,
    enhancement: entry.enh, masterwork: true, material: entry.material || "",
    slot: b.type === "shield" ? "shield" : "armor", equipped: false, size: "med", weight: b.weight,
  };
}
