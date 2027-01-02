/**
 * SRD 3.5 treasure generation by encounter level.
 * Each row lists the upper bound of a d% range; "-" means nothing.
 */

const VALUES = [0, 300, 600, 900, 1200, 1600, 2000, 2600, 3400, 4500, 5800, 7500, 9800, 13000, 17000, 22000, 28000, 36000, 47000, 61000, 80000];
const EPIC_EXTRA = [1, 2, 4, 6, 9, 12, 17, 23, 31, 42];

const TABLE = [
  ["14 -; 29 1d6x1000 cp; 52 1d8x100 sp; 95 2d8x10 gp; 100 1d4x10 pp", "90 -; 95 1 gem; 100 1 art", "71 -; 95 1 mundane; 100 1 minor"],
  ["13 -; 23 1d10x1000 cp; 43 2d10x100 sp; 95 4d10x10 gp; 100 2d8x10 pp", "81 -; 95 1d3 gem; 100 1d3 art", "49 -; 85 1 mundane; 100 1 minor"],
  ["11 -; 21 2d10x1000 cp; 41 4d8x100 sp; 95 1d4x100 gp; 100 1d10x10 pp", "77 -; 95 1d3 gem; 100 1d3 art", "49 -; 79 1d3 mundane; 100 1 minor"],
  ["11 -; 21 3d10x1000 cp; 41 4d12x1000 sp; 95 1d6x100 gp; 100 1d8x10 pp", "70 -; 95 1d4 gem; 100 1d3 art", "42 -; 62 1d4 mundane; 100 1 minor"],
  ["10 -; 19 1d4x10000 cp; 38 1d6x1000 sp; 95 1d8x100 gp; 100 1d10x10 pp", "60 -; 95 1d4 gem; 100 1d4 art", "57 -; 67 1d4 mundane; 100 1d3 minor"],
  ["10 -; 18 1d6x10000 cp; 37 1d8x1000 sp; 95 1d10x100 gp; 100 1d12x10 pp", "56 -; 92 1d4 gem; 100 1d4 art", "54 -; 59 1d4 mundane; 99 1d3 minor; 100 1 medium"],
  ["11 -; 18 1d10x10000 cp; 35 1d12x1000 sp; 93 2d6x100 gp; 100 3d4x10 pp", "48 -; 88 1d4 gem; 100 1d4 art", "51 -; 97 1d3 minor; 100 1 medium"],
  ["10 -; 15 1d12x10000 cp; 29 2d6x1000 sp; 87 2d8x100 gp; 100 3d6x10 pp", "45 -; 85 1d6 gem; 100 1d4 art", "48 -; 96 1d4 minor; 100 1 medium"],
  ["10 -; 15 2d6x10000 cp; 29 2d8x1000 sp; 85 5d4x100 gp; 100 2d12x10 pp", "40 -; 80 1d8 gem; 100 1d4 art", "43 -; 91 1d4 minor; 100 1 medium"],
  ["10 -; 24 2d10x1000 sp; 79 6d4x100 gp; 100 5d6x10 pp", "35 -; 79 1d8 gem; 100 1d6 art", "40 -; 88 1d4 minor; 99 1 medium; 100 1 major"],
  ["8 -; 14 3d10x1000 sp; 75 4d8x100 gp; 100 4d10x10 pp", "24 -; 74 1d10 gem; 100 1d6 art", "31 -; 84 1d4 minor; 98 1 medium; 100 1 major"],
  ["8 -; 14 3d12x1000 sp; 75 1d4x1000 gp; 100 1d4x100 pp", "17 -; 70 1d10 gem; 100 1d8 art", "27 -; 82 1d6 minor; 97 1 medium; 100 1 major"],
  ["8 -; 75 1d4x1000 gp; 100 1d10x100 pp", "11 -; 66 1d12 gem; 100 1d10 art", "19 -; 73 1d6 minor; 95 1 medium; 100 1 major"],
  ["8 -; 75 1d6x1000 gp; 100 1d12x100 pp", "11 -; 66 2d8 gem; 100 2d6 art", "19 -; 58 1d6 minor; 92 1 medium; 100 1 major"],
  ["3 -; 74 1d8x1000 gp; 100 3d4x100 pp", "9 -; 65 2d10 gem; 100 2d8 art", "11 -; 46 1d10 minor; 90 1 medium; 100 1 major"],
  ["3 -; 74 1d12x1000 gp; 100 3d4x100 pp", "7 -; 64 4d6 gem; 100 2d10 art", "40 -; 46 1d10 minor; 90 1d3 medium; 100 1 major"],
  ["3 -; 68 3d4x1000 gp; 100 2d10x100 pp", "4 -; 63 4d8 gem; 100 3d8 art", "33 -; 83 1d3 medium; 100 1 major"],
  ["2 -; 65 3d6x1000 gp; 100 5d4x100 pp", "4 -; 54 3d12 gem; 100 3d10 art", "24 -; 80 1d4 medium; 100 1 major"],
  ["2 -; 65 3d8x1000 gp; 100 3d10x100 pp", "3 -; 50 6d6 gem; 100 6d6 art", "4 -; 70 1d4 medium; 100 1 major"],
  ["2 -; 65 4d8x1000 gp; 100 4d10x100 pp", "2 -; 38 4d10 gem; 100 7d6 art", "25 -; 65 1d4 medium; 100 1d3 major"],
];

export const AVERAGE_VALUES = Object.freeze({ gem: 275, art: 1100, mundane: 350, minor: 1000, medium: 10000, major: 40000 });
const COIN_GP = { cp: 0.01, sp: 0.1, gp: 1, pp: 10 };

const parseColumn = (text) => text.split("; ").map((cell) => {
  const [max, amount, kind] = cell.split(" ");
  if (amount === "-") return { max: Number(max), kind: "none", dice: "0", mult: 0 };
  const [dice, mult] = amount.split("x");
  return { max: Number(max), kind, dice, mult: Number(mult) || 1 };
});
const ROWS = TABLE.map(([c, g, i], idx) => ({ el: idx + 1, value: VALUES[idx + 1], coins: parseColumn(c), goods: parseColumn(g), items: parseColumn(i) }));

const GEMS = [
  [25, "4d4", 1, "Banded agate|Eye agate|Moss agate|Azurite|Blue quartz|Hematite|Lapis lazuli|Malachite|Obsidian|Rhodochrosite|Tiger eye turquoise|Freshwater pearl"],
  [50, "2d4", 10, "Bloodstone|Carnelian|Chalcedony|Chrysoprase|Citrine|Iolite|Jasper|Moonstone|Onyx|Peridot|Rock crystal|Sard|Sardonyx|Rose quartz|Smoky quartz|Star rose quartz|Zircon"],
  [70, "4d4", 10, "Amber|Amethyst|Chrysoberyl|Coral|Red garnet|Brown-green garnet|Jade|Jet|White pearl|Golden pearl|Pink pearl|Silver pearl|Red spinel|Deep green spinel|Tourmaline"],
  [90, "2d4", 100, "Alexandrite|Aquamarine|Violet garnet|Black pearl|Deep blue spinel|Golden yellow topaz"],
  [99, "4d4", 100, "Emerald|White opal|Black opal|Fire opal|Blue sapphire|Fiery yellow corundum|Rich purple corundum|Blue star sapphire|Black star sapphire|Star ruby"],
  [100, "2d4", 1000, "Clearest bright green emerald|Blue-white diamond|Canary diamond|Pink diamond|Brown diamond|Blue diamond|Jacinth"],
];
const ART = [
  [10, "1d10", 10, "Silver ewer|Carved bone statuette|Carved ivory statuette|Finely wrought small gold bracelet"],
  [25, "3d6", 10, "Cloth of gold vestments|Black velvet mask with citrines|Silver chalice with lapis lazuli"],
  [40, "1d6", 100, "Large well-done wool tapestry|Brass mug with jade inlays"],
  [50, "1d10", 100, "Silver comb with moonstones|Silver-plated steel longsword with jet in hilt"],
  [60, "2d6", 100, "Carved exotic wood harp with ivory inlay|Solid gold idol"],
  [70, "3d6", 100, "Gold dragon comb with red garnet eye|Gold and topaz bottle stopper|Ceremonial electrum dagger with star ruby"],
  [80, "4d6", 100, "Eyepatch with sapphire and moonstone eye|Fire opal pendant on a fine gold chain|Old masterpiece painting"],
  [85, "5d6", 100, "Embroidered silk and velvet mantle with moonstones|Sapphire pendant on gold chain"],
  [90, "1d4", 1000, "Embroidered and bejeweled glove|Jeweled anklet|Gold music box"],
  [95, "1d6", 1000, "Golden circlet with four aquamarines|String of small pink pearls"],
  [99, "2d4", 1000, "Jeweled gold crown|Jeweled electrum ring"],
  [100, "2d6", 1000, "Gold and ruby ring|Gold cup set with emeralds"],
];

// [max, compendium name, price, quantity dice, options]
const ALCHEMY = [
  [12, "Alchemist's fire (flask)", 20, "1d4"], [24, "Acid (flask)", 10, "2d4"], [36, "Smokestick", 20, "1d4"], [48, "Holy water (flask)", 25, "1d4"],
  [62, "Antitoxin (vial)", 50, "1d4"], [74, "Everburning torch", 110, "1"], [88, "Tanglefoot bag", 50, "1d4"], [100, "Thunderstone", 30, "1d4"],
];
const ARMOR = [
  [12, "Chain shirt", 100], [18, "Studded leather", 175, "1", { masterwork: true }], [26, "Breastplate", 200], [34, "Banded mail", 250],
  [54, "Half-plate", 600], [80, "Full plate", 1500],
];
const DARKWOOD = [[50, "Buckler", 205, "1", { material: "darkwood" }], [100, "Shield, heavy wooden", 257, "1", { material: "darkwood" }]];
const SHIELDS = [[17, "Buckler", 165], [40, "Shield, light wooden", 153], [60, "Shield, light steel", 159], [83, "Shield, heavy wooden", 157], [100, "Shield, heavy steel", 170]]
  .map(([m, n, p]) => [m, n, p, "1", { masterwork: true }]);
const TOOLS = [
  [3, "Backpack (empty)", 2], [6, "Crowbar", 2], [11, "Lantern, bullseye", 12], [16, "Lock, Very simple", 20], [21, "Lock, Average", 40],
  [28, "Lock, Good", 80], [35, "Lock, Amazing", 150], [40, "Manacles, masterwork", 50], [43, "Mirror, small steel", 10], [46, "Rope, silk (50 ft.)", 10],
  [53, "Spyglass", 1000], [58, "Artisan's tools, masterwork", 55], [63, "Climber's kit", 80], [68, "Disguise kit", 50], [73, "Healer's kit", 50],
  [77, "Holy symbol, silver", 25], [81, "Hourglass", 25], [88, "Magnifying glass", 100], [95, "Musical instrument, masterwork", 100], [100, "Thieves' tools, masterwork", 50],
];
const WEAPONS = {
  common: [["Dagger", 2], ["Greataxe", 20], ["Greatsword", 50], ["Kama", 2], ["Longsword", 15], ["Mace, light", 5], ["Mace, heavy", 12], ["Nunchaku", 2], ["Quarterstaff", 0], ["Rapier", 20], ["Scimitar", 15], ["Shortspear", 1], ["Siangham", 3], ["Sword, bastard", 35], ["Sword, short", 10], ["Waraxe, dwarven", 30]],
  uncommon: [["Axe, orc double", 60], ["Battleaxe", 10], ["Chain, spiked", 25], ["Club", 0], ["Dagger, punching", 2], ["Falchion", 75], ["Flail, dire", 90], ["Flail, heavy", 15], ["Flail", 8], ["Glaive", 8], ["Greatclub", 5], ["Guisarme", 9], ["Halberd", 10], ["Spear", 2], ["Hammer, gnome hooked", 20], ["Hammer, light", 1], ["Handaxe", 6], ["Kukri", 8], ["Lance", 10], ["Longspear", 5], ["Morningstar", 8], ["Pick, heavy", 8], ["Pick, light", 6], ["Ranseur", 10], ["Sap", 1], ["Scythe", 18], ["Sword, two-bladed", 100], ["Trident", 15], ["Urgrosh, dwarven", 50], ["Warhammer", 12], ["Whip", 1]],
  ranged: [["Axe, throwing", 8], ["Crossbow, heavy", 50], ["Crossbow, light", 35], ["Dart", 0.5], ["Javelin", 1], ["Shortbow", 30], ["Shortbow, composite", 75], ["Sling", 0], ["Longbow", 75], ["Longbow, composite", 100]],
};
const MAGIC_ARMOR = [["Chain shirt", 100], ["Breastplate", 200], ["Splint mail", 200], ["Full plate", 1500], ["Full plate", 1500], ["Studded leather", 25], ["Chainmail", 150], ["Shield, heavy steel", 20], ["Shield, heavy wooden", 7], ["Buckler", 15], ["Shield, light steel", 9], ["Shield, tower", 30]];

// Random magic item generation by tier.
const MAGIC_KINDS = {
  minor: [[4, "armor"], [9, "weapon"], [44, "potion"], [46, "ring"], [81, "scroll"], [91, "wand"], [100, "wondrous"]],
  medium: [[10, "armor"], [20, "weapon"], [30, "potion"], [40, "ring"], [50, "rod"], [65, "scroll"], [68, "staff"], [83, "wand"], [100, "wondrous"]],
  major: [[10, "armor"], [20, "weapon"], [25, "potion"], [35, "ring"], [45, "rod"], [55, "scroll"], [75, "staff"], [80, "wand"], [100, "wondrous"]],
};
const BANDS = {
  potion: { minor: [0, 750], medium: [700, 3000], major: [700, 3000] },
  scroll: { minor: [0, 400], medium: [150, 1200], major: [1000, 4500] },
  wand: { minor: [0, 4500], medium: [3750, 13500], major: [11250, 40000] },
  ring: { minor: [0, 9000], medium: [8000, 28000], major: [25000, 200000] },
  rod: { minor: [0, 9000], medium: [0, 25000], major: [25000, 200000] },
  staff: { minor: [0, 30000], medium: [0, 50000], major: [45000, 250000] },
  wondrous: { minor: [0, 7500], medium: [7500, 28000], major: [28000, 200000] },
  weapon: { minor: [0, 6000], medium: [6000, 30000], major: [30000, 200000] },
  armor: { minor: [0, 5000], medium: [5000, 20000], major: [20000, 200000] },
};
const ENHANCE = {
  weapon: { minor: [1, 1, 1, 1, 2], medium: [2, 2, 2, 3, 3, 4], major: [3, 4, 4, 5, 5] },
  armor: { minor: [1, 1, 1, 1, 2], medium: [1, 2, 2, 2, 3, 3, 4], major: [3, 3, 4, 4, 5, 5] },
};

const set = (s) => new Set(s.toLowerCase().split("|"));
const RINGS = set("Animal Friendship|Blinking|Chameleon Power|Climbing|Climbing, Improved|Counterspells|Djinni Calling|Energy Resistance, Minor|Energy Resistance, Major|Energy Resistance, Greater|Evasion|Feather Falling|Force Shield|Freedom of Movement|Friend Shield|Invisibility|Jumping|Jumping, Improved|Mind Shielding|Ram|Regeneration|Shooting Stars|Spell Storing, Minor|Spell Storing|Spell Storing, Major|Spell Turning|Sustenance|Swimming|Swimming, Improved|Telekinesis|Three Wishes|Water Walking|Wizardry I|Wizardry II|Wizardry III|Wizardry IV|X-Ray Vision");
const RODS = set("Absorption|Alertness|Cancellation|Enemy Detection|Flailing|Flame Extinguishing|Immovable Rod|Lordly Might|Metal and Mineral Detection|Negation|Python|Rulership|Security|Splendor|Thunder and Lightning|Viper|Withering|Wonder");
const STAFFS = set("Abjuration|Charming|Conjuration|Defense|Divination|Earth and Stone|Enchantment|Evocation|Fire|Frost|Healing|Illusion|Illumination|Life|Necromancy|Passage|Power|Size Alteration|Swarming Insects|Transmutation|Woodlands");
const OILS = set("Magic Stone|Magic Weapon|Shillelagh|Bless Weapon|Darkness|Daylight|Flame Arrow|Keen Edge");
const PROPERTIES = set("etherealness|glamered|undead controlling");
const SPECIFIC_ARMOR = /breastplate|mail|armor|plate|chain|shirt|hide|shield|buckler/i;
const WAND_PRICES = new Set([2250, 3750, 5250, 6750, 11250, 13500, 18000, 21000, 22500, 24000, 26000, 33500]);
const WANDS_750 = set("Burning Hands|Charm Animal|Charm Person|Color Spray|Cure Light Wounds|Detect Secret Doors|Enlarge Person|Magic Missile (1st)|Shocking Grasp|Summon Monster I");
const WANDS_4500 = set("Bear's Endurance|Bull's Strength|Cat's Grace|Cure Moderate Wounds|Darkness|Daylight|Delay Poison|Eagle's Splendor|False Life|Fox's Cunning|Ghoul Touch|Hold Person|Invisibility|Knock|Levitate|Acid Arrow|Mirror Image|Owl's Wisdom|Shatter|Silence|Summon Monster II|Web");

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function titled(kind, name) {
  const word = cap(kind);
  if (new RegExp(`\\b${kind}\\b`, "i").test(name) && !/^protection, ring/i.test(name)) return name;
  let m = /^Protection, Ring (\+\d+)$/i.exec(name);
  if (m) return `Ring of Protection ${m[1]}`;
  m = /^Metamagic, (\w+), (\w+)$/i.exec(name);
  if (m) return `Metamagic Rod, ${m[2] === "Normal" ? "" : `${m[2]} `}${m[1]}`;
  m = /^(.*?), (Improved|Minor|Major|Greater|Lesser)$/.exec(name);
  if (m && kind !== "scroll" && kind !== "wand" && kind !== "potion") return `${word} of ${m[2]} ${m[1]}`;
  return `${word} of ${name}`;
}

/**
 * Classify a compendium magic item. Accepts the bare SRD names and already-titled ones.
 * @returns {{kind, name, price, id, spell?} | null}
 */
export function classifyMagicItem(doc) {
  const s = doc?.system || {};
  const name = String(doc?.name || "").trim();
  const price = Number(s.price) || 0;
  const source = String(s.source || "");
  if (!name || price < 10 || /epic|psionic|MagicItemsVI\b/i.test(source)) return null;
  const low = name.toLowerCase();
  const declared = String(s.category || s.consumableType || s.subType || s.subtype || s.itemCategory || "").toLowerCase();
  const out = (kind, title = name, spell = "") => ({ kind, name: title, price, id: doc._id ?? doc.id, spell, source: name });
  const titledMatch = /^(?:(?:arcane|divine)\s+)?(potion|oil|scroll|wand|staff|rod|ring) of (.+)$/i.exec(name);
  const pre = titledMatch?.[1].toLowerCase();
  const spell = (titledMatch?.[2] || name).replace(/\s*\(.*\)$/, "");

  if (/MagicItemsII$/i.test(source)) {
    if (PROPERTIES.has(low) || /^(acid|cold|electricity|fire|sonic) resistance|^(shadow|slick|silent moves)/.test(low) || doc.type === "enhancement") return null;
    if (doc.type === "weapon" || doc.type === "armor") return out(doc.type);
    return out(SPECIFIC_ARMOR.test(name) ? "armor" : "weapon");
  }
  if (/MagicItemsIII$/i.test(source)) {
    if (/^protection, ring/i.test(name) || pre === "ring" || declared === "ring") return out("ring", titled("ring", name));
    if (/^metamagic/i.test(name) || RODS.has(low) || pre === "rod" || /\brod\b/i.test(name) || declared === "rod") return out("rod", titled("rod", name));
    if (RINGS.has(low) && price >= 2000) return out("ring", titled("ring", name));
    if (pre === "potion" || pre === "oil") return out("potion", name, spell);
    const oil = OILS.has(low) || /^greater magic weapon|^magic vestment/i.test(name);
    return out("potion", titled(oil ? "oil" : "potion", name), spell);
  }
  if (/MagicItemsIV$/i.test(source)) {
    if (pre === "staff" || declared === "staff" || (STAFFS.has(low) && price >= 16000)) return out("staff", titled("staff", name));
    if (pre === "scroll" || pre === "wand") return out(pre, name, spell);
    if (declared === "scroll" || declared === "wand") return out(declared, titled(declared, name), spell);
    const wand = WAND_PRICES.has(price) || (price === 750 && WANDS_750.has(low)) || (price === 4500 && WANDS_4500.has(low)) || (price === 375 && (low === "detect magic" || low === "light"));
    const kind = wand ? "wand" : "scroll";
    return out(kind, titled(kind, name), spell);
  }
  if (/MagicItemsV$/i.test(source)) return out("wondrous");
  if (pre) return out(pre === "oil" ? "potion" : pre, name, ["potion", "oil", "scroll", "wand"].includes(pre) ? spell : "");
  if (doc.type === "weapon" || doc.type === "armor") return Number(s.enhancement) > 0 || price >= 1000 ? out(doc.type) : null;
  return null;
}

/** Group compendium documents by magic item kind, dropping duplicates. */
export function buildMagicCatalog(docs) {
  const cat = {};
  const seen = new Set();
  for (const d of docs ?? []) {
    const row = classifyMagicItem(d);
    if (!row) continue;
    const k = `${row.name}|${row.price}`;
    if (seen.has(k)) continue;
    seen.add(k);
    (cat[row.kind] ??= []).push(row);
  }
  return cat;
}

function clampEl(el) {
  return Math.min(30, Math.max(1, Math.floor(Number(el) || 1)));
}

export function rollDice(formula, rng = Math.random) {
  const m = /^(\d+)d(\d+)$/.exec(String(formula));
  if (!m) return Number(formula) || 0;
  let total = 0;
  for (let i = 0; i < Number(m[1]); i++) total += 1 + Math.floor(rng() * Number(m[2]));
  return total;
}
const avgDice = (f) => {
  const m = /^(\d+)d(\d+)$/.exec(String(f));
  return m ? (Number(m[1]) * (Number(m[2]) + 1)) / 2 : Number(f) || 0;
};
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const d100 = (rng) => rollDice("1d100", rng);
const lookup = (table, roll) => table.find((r) => roll <= (Array.isArray(r) ? r[0] : r.max)) ?? table[table.length - 1];

export function treasureRow(el) {
  return ROWS[Math.min(20, clampEl(el)) - 1];
}

/** Published average treasure value for an encounter level. */
export function averageTreasureGp(el) {
  const n = clampEl(el);
  return n <= 20 ? VALUES[n] : VALUES[20] + EPIC_EXTRA[n - 21] * AVERAGE_VALUES.major;
}

/** Expected value of the dice table using the published average item values. */
export function expectedTreasureGp(el) {
  const row = treasureRow(el);
  let total = 0;
  for (const col of [row.coins, row.goods, row.items]) {
    let prev = 0;
    for (const c of col) {
      const p = (c.max - prev) / 100;
      prev = c.max;
      if (c.kind !== "none") total += p * avgDice(c.dice) * c.mult * (COIN_GP[c.kind] ?? AVERAGE_VALUES[c.kind]);
    }
  }
  return Math.round(total);
}

function good(kind, rng) {
  const [, dice, mult, names] = lookup(kind === "gem" ? GEMS : ART, d100(rng));
  const name = pick(names.split("|"), rng);
  return { kind, name, price: rollDice(dice, rng) * mult, quantity: 1, weight: kind === "gem" ? 0 : /idol/i.test(name) ? 10 : 1 };
}

/** "Longsword" -> "+1 Longsword", "Mace, heavy" -> "Heavy Mace". */
export function displayName(base) {
  const m = /^([^,]+), ([a-z ]+)$/i.exec(base);
  const text = m ? `${m[2]} ${m[1]}` : base;
  return text.replace(/(^|[\s-])([a-z])/g, (_x, a, b) => a + b.toUpperCase());
}

function weaponBase(rng) {
  const r = d100(rng);
  return pick(r <= 50 ? WEAPONS.common : r <= 70 ? WEAPONS.uncommon : WEAPONS.ranged, rng);
}

function mundane(rng) {
  const r = d100(rng);
  let row;
  let type = "equipment";
  if (r <= 17) { row = lookup(ALCHEMY, d100(rng)); type = "consumable"; }
  else if (r <= 50) {
    const a = d100(rng);
    row = a <= 80 ? lookup(ARMOR, a) : lookup(a <= 90 ? DARKWOOD : SHIELDS, d100(rng));
    type = "armor";
  } else if (r <= 83) {
    const [base, price] = weaponBase(rng);
    row = [0, base, price + 300, "1", { masterwork: true }];
    type = "weapon";
  } else row = lookup(TOOLS, d100(rng));
  const [, base, price, qty = "1", opts = {}] = row;
  const name = opts.material ? `Darkwood ${displayName(base)}` : opts.masterwork ? `Masterwork ${displayName(base)}` : base;
  return { kind: "mundane", tier: "mundane", type, base, name, price, quantity: rollDice(qty, rng), ...opts };
}

function enhanced(kind, tier, rng) {
  const [base, cost] = kind === "weapon" ? weaponBase(rng) : pick(MAGIC_ARMOR, rng);
  const bonus = pick(ENHANCE[kind][tier], rng);
  const price = cost + (kind === "weapon" ? 300 + 2000 * bonus * bonus : 150 + 1000 * bonus * bonus);
  return { kind, tier, type: kind, base, name: `+${bonus} ${displayName(base)}`, price, quantity: 1, enhancement: bonus, masterwork: true };
}

export function rollMagicItem(tier, rng = Math.random, catalog = null) {
  const kind = lookup(MAGIC_KINDS[tier], d100(rng))[1];
  const [lo, hi] = BANDS[kind][tier];
  const pool = (catalog?.[kind] || []).filter((i) => i.price >= lo && i.price <= hi);
  if ((kind === "weapon" || kind === "armor") && (!pool.length || rng() < 0.8)) return enhanced(kind, tier, rng);
  if (!pool.length) return { kind, tier, type: "equipment", name: `${cap(tier)} magic ${kind === "wondrous" ? "item" : kind}`, price: AVERAGE_VALUES[tier], quantity: 1, generic: true };
  // Favor cheaper entries so the spread resembles the published tables.
  const sorted = [...pool].sort((a, b) => a.price - b.price);
  const bias = kind === "potion" || kind === "scroll" ? 1 : tier === "major" ? 2.2 : 1.4;
  const item = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * rng() ** bias))];
  const consumable = ["potion", "scroll", "wand"].includes(kind);
  return { kind, tier, type: consumable ? "consumable" : "equipment", name: item.name, price: item.price, quantity: 1, id: item.id, spell: item.spell };
}

export const TREASURE_MODES = {
  standard: { label: "Standard", coins: 1, goods: 1, items: 1 },
  double: { label: "Double standard", coins: 2, goods: 2, items: 2 },
  triple: { label: "Triple standard", coins: 3, goods: 3, items: 3 },
  quad: { label: "Quadruple standard", coins: 4, goods: 4, items: 4 },
  half: { label: "50% coins, goods, and items", coins: 0.5, goods: 0.5, items: 0.5 },
  tenth: { label: "1/10 coins; 50% goods; 50% items", coinDiv: 10, coins: 1, goods: 0.5, items: 0.5 },
  noCoins: { label: "No coins; 50% goods; 50% items", coins: 0, goods: 0.5, items: 0.5 },
  doubleGoods: { label: "Standard; double goods", coins: 1, goods: 2, items: 1 },
  doubleItems: { label: "Standard; double items", coins: 1, goods: 1, items: 2 },
  none: { label: "None", coins: 0, goods: 0, items: 0 },
};

/** Read a stat block treasure line into per-column roll counts. */
export function parseTreasureText(text) {
  const raw = String(text || "").trim();
  const t = raw.toLowerCase().replace(/\([^)]*\)/g, " ");
  const out = { label: raw.split(/[,(]/)[0].trim().slice(0, 60) || "Standard", coins: 1, goods: 1, items: 1 };
  if (/^\s*(none|nonstandard)/.test(t)) return { ...out, coins: 0, goods: 0, items: 0 };
  const mult = /quadruple standard/.test(t) ? 4 : /triple standard/.test(t) ? 3 : /double standard/.test(t) ? 2 : /half standard/.test(t) ? 0.5 : 1;
  Object.assign(out, { coins: mult, goods: mult, items: mult });
  for (const m of t.matchAll(/\b(no|double|triple|quadruple|standard|\d+%|\d+\/\d+)(?:th|rd|nd|st)?\s+(coins|goods|items)\b/g)) {
    const [, q, col] = m;
    const frac = /^(\d+)\/(\d+)$/.exec(q);
    const v = { no: 0, standard: 1, double: 2, triple: 3, quadruple: 4 }[q] ?? (frac ? Number(frac[1]) / Number(frac[2]) : parseInt(q, 10) / 100);
    if (col === "coins" && frac) { out.coins = 1; out.coinDiv = 1 / v; } else out[col] = v;
  }
  return out;
}

const rollsFor = (n, rng) => (n < 1 ? (rng() < n ? 1 : 0) : n);
const fmt = (n) => Math.round(n).toLocaleString("en-US");

/**
 * Roll a treasure hoard.
 * @param {number} el
 * @param {Function} [rng]
 * @param {{mode?: string|object, catalog?: object}} [options]
 */
export function generateTreasure(el, rng = Math.random, { mode = "standard", catalog = null } = {}) {
  const level = clampEl(el);
  const row = treasureRow(level);
  const m = (mode && typeof mode === "object" ? mode : TREASURE_MODES[mode]) || TREASURE_MODES.standard;
  const coins = { pp: 0, gp: 0, sp: 0, cp: 0 };
  const goods = [];
  const items = [];
  for (let i = rollsFor(m.coins, rng); i > 0; i--) {
    const c = lookup(row.coins, d100(rng));
    if (c.kind !== "none") coins[c.kind] += Math.floor((rollDice(c.dice, rng) * c.mult) / (m.coinDiv || 1));
  }
  for (let i = rollsFor(m.goods, rng); i > 0; i--) {
    const c = lookup(row.goods, d100(rng));
    if (c.kind !== "none") for (let k = rollDice(c.dice, rng); k > 0; k--) goods.push(good(c.kind, rng));
  }
  for (let i = rollsFor(m.items, rng); i > 0; i--) {
    const c = lookup(row.items, d100(rng));
    if (c.kind !== "none") for (let k = rollDice(c.dice, rng); k > 0; k--) items.push(c.kind === "mundane" ? mundane(rng) : rollMagicItem(c.kind, rng, catalog));
    if (level > 20) for (let k = EPIC_EXTRA[level - 21]; k > 0; k--) items.push(rollMagicItem("major", rng, catalog));
  }
  const coinsGp = Math.round(Object.entries(coins).reduce((t, [k, v]) => t + v * COIN_GP[k], 0) * 100) / 100;
  const goodsGp = goods.reduce((t, g) => t + g.price, 0);
  const itemsGp = items.reduce((t, i) => t + i.price * i.quantity, 0);
  const totalGp = coinsGp + goodsGp + itemsGp;
  const coinText = Object.entries(coins).filter(([, v]) => v).map(([k, v]) => `${fmt(v)} ${k}`).join(", ") || "none";
  const lines = [
    `EL ${level} treasure (${m.label}): ${fmt(totalGp)} gp total. Typical value ${fmt(averageTreasureGp(level))} gp.`,
    `Coins: ${coinText}`,
    `Goods: ${goods.length ? `${fmt(goodsGp)} gp` : "none"}`,
    ...goods.map((g) => `  - ${g.name} (${g.kind}, ${fmt(g.price)} gp)`),
    `Items: ${items.length ? `${fmt(itemsGp)} gp` : "none"}`,
    ...items.map((i) => `  - ${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.name} (${i.tier}, ${fmt(i.price * i.quantity)} gp)`),
  ];
  return {
    el: level, mode, coins, goods, items, coinsGp, goodsGp, itemsGp, totalGp,
    itemCount: items.length, itemValueHint: averageTreasureGp(level), empty: !totalGp, summary: lines.join("\n"),
  };
}

/** Specific SRD arms and armor rebuilt on a base item: [base, enhancement]. */
export const SPECIFIC_GEAR = {
  "Adamantine Breastplate": ["Breastplate", 0, "adamantine"], "Banded Mail of Luck": ["Banded mail", 3], "Breastplate of Command": ["Breastplate", 2],
  "Celestial Armor": ["Chainmail", 3], "Demon Armor": ["Full plate", 4], "Dragonhide Plate": ["Full plate", 0, "dragonhide"], "Dwarven Plate": ["Full plate", 0, "adamantine"],
  "Elven Chain": ["Chainmail", 0, "mithral"], "Mithral Full Plate of Speed": ["Full plate", 1, "mithral"], "Mithral Shirt": ["Chain shirt", 0, "mithral"],
  "Plate Armor of the Deep": ["Full plate", 1], "Rhino Hide": ["Hide", 2], "Absorbing Shield": ["Shield, heavy steel", 1], "Caster's Shield": ["Shield, light wooden", 1],
  "Darkwood Buckler": ["Buckler", 0, "darkwood"], "Darkwood Shield": ["Shield, heavy wooden", 0, "darkwood"], "Lion's Shield": ["Shield, heavy steel", 2],
  "Mithral Heavy Shield": ["Shield, heavy steel", 0, "mithral"], "Spined Shield": ["Shield, heavy steel", 1], "Winged Shield": ["Shield, heavy wooden", 3],
  "Adamantine Battleaxe": ["Battleaxe", 0, "adamantine"], "Adamantine Dagger": ["Dagger", 0, "adamantine"], "Assassin's Dagger": ["Dagger", 2], "Dagger of Venom": ["Dagger", 1],
  "Dwarven Thrower": ["Warhammer", 3], "Flame Tongue": ["Longsword", 1], "Frost Brand": ["Greatsword", 3], "Holy Avenger": ["Longsword", 2],
  "Javelin of Lightning": ["Javelin", 0], "Life-Drinker": ["Greataxe", 1], "Mace of Smiting": ["Mace, heavy", 3, "adamantine"], "Mace of Terror": ["Mace, heavy", 2],
  "Masterwork Cold Iron Longsword": ["Longsword", 0, "coldIron"], "Nine Lives Stealer": ["Longsword", 2], "Oathbow": ["Longbow, composite", 2],
  "Rapier of Puncturing": ["Rapier", 2], "Shatterspike": ["Longsword", 1], "Shifter's Sorrow": ["Sword, two-bladed", 1], "Silver Dagger, Masterwork": ["Dagger", 0, "alchemicalSilver"],
  "Sun Blade": ["Sword, bastard", 2], "Sword of Life Stealing": ["Longsword", 2], "Sword of the Planes": ["Longsword", 1], "Sword of Subtlety": ["Sword, short", 1],
  "Sylvan Scimitar": ["Scimitar", 3], "Trident of Fish Command": ["Trident", 1], "Trident of Warning": ["Trident", 2],
};
export function specificGear(name) {
  return SPECIFIC_GEAR[name] || (/^Luck Blade/i.test(name) ? ["Sword, short", 2] : null);
}
