/**
 * Effects of magic items, recognized by name at runtime so items already in
 * inventories benefit. Passive effects become typed Changes; activated powers
 * are listed in `uses` and run by utils/gear-use.mjs.
 */

import { energyIn, findAbilities, itemAbilities } from "./enhancements-materials.mjs";
import { ROD_ARMS, armsKey, specificArms } from "./gear-arms.mjs";

const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const ENERGIES = ["acid", "cold", "electricity", "fire", "sonic"];
const CHA = ["blf", "dip", "dis", "gai", "han", "int", "prf", "umd"];
const HOUR = 600;

const C = (key, v, type = "", o) => (o ? [key, v, type, o] : [key, v, type]);
const sk = (k, v, t = "competence", o) => C(`skill:${k}`, v, t, o);
const vs = (tags) => ({ condition: `vs:${tags}` });
const tog = (name) => ({ condition: `toggle:${name}` });
const dr = (v, by) => C("dr", v, "", { note: by });
const res = (e, v) => C(`resist${cap(e)}`, v);
const allRes = (v) => ENERGIES.map((e) => res(e, v));
const many = (keys, v, t, o) => keys.map((k) => C(k, v, t, o));
const chaSkills = (v, t = "competence", o) => CHA.map((k) => sk(k, v, t, o));
const cast = (spell, cl, o = {}) => ({ spell, cl, ...o });
const day = (perDay, spell, cl, o = {}) => ({ spell, cl, perDay, ...o });
const buff = (label, changes, rounds, o = {}) => ({ label, buff: { changes, rounds }, ...o });
const blast = (label, formula, type, save, dc, o = {}, u = {}) => ({ label, blast: { formula, type, save, dc, half: true, ...o }, ...u });

/** Expand a compact row into a Change. */
export function toChange(r, source) {
  const [key, v, bonusType = "", o = {}] = r;
  const row = { key, formula: String(v), bonusType };
  if (o.condition) row.condition = o.condition;
  if (o.note) row.note = o.note;
  if (source) row.source = source;
  return row;
}

/* ---------------- Names ---------------- */

const RING_NAMES = "animal friendship|blinking|chameleon power|climbing|improved climbing|counterspells|djinni calling|minor energy resistance|major energy resistance|greater energy resistance|evasion|feather falling|force shield|freedom of movement|friend shield|invisibility|jumping|improved jumping|mind shielding|ram|regeneration|shooting stars|minor spell storing|spell storing|major spell storing|spell turning|sustenance|swimming|improved swimming|telekinesis|three wishes|water walking|x-ray vision|adamant law|chaotic fury|energy immunity|ineffable evil|ironskin|rapid healing|sequestering|universal energy immunity|minor universal energy resistance|greater universal energy resistance|virtuous good|weaponbreaking".split("|");
const ROD_NAMES = "absorption|alertness|cancellation|enemy detection|flailing|flame extinguishing|lordly might|metal and mineral detection|negation|python|rulership|security|splendor|thunder and lightning|viper|withering|wonder|besiegement|epic absorption|epic cancellation|epic might|epic negation|epic rulership|epic spellcaster|epic splendor|excellent magic|fortification|invulnerability|nightmares|paradise|the path|restless death".split("|");
export const STAFF_NAMES = "abjuration|charming|conjuration|defense|divination|earth and stone|enchantment|evocation|fire|frost|healing|illusion|illumination|life|necromancy|passage|power|size alteration|swarming insects|transmutation|woodlands|cosmos|domination|fiery power|the hierophants|mighty force|nature's fury|planar might|prism|rapid barrage|spheres|walls|winter".split("|");

const QUAL = "improved|greater|lesser|minor|major|winged|folding|vampiric|monk's|druid's";
const OF_THE = new Set(["ram", "python", "viper", "woodlands"]);

/** "Protection, Ring +1" -> "Ring of Protection +1"; "Climbing, Improved" -> "Ring of Improved Climbing". */
export function titledName(kind, name) {
  const n = String(name || "").trim();
  let m = /^protection, ring (\+\d+)$/i.exec(n);
  if (m) return `Ring of Protection ${m[1]}`;
  m = /^metamagic, (\w+), (\w+)$/i.exec(n);
  if (m) return `Metamagic Rod, ${/^normal$/i.test(m[2]) ? "" : `${m[2]} `}${m[1]}`;
  m = /^wyrm, (\w+)$/i.exec(n);
  if (m) return `Rod of the ${m[1]} Wyrm`;
  if (new RegExp(`\\b${kind}\\b`, "i").test(n)) return n;
  const word = cap(kind);
  let body = n;
  m = new RegExp(`^(.*?), (${QUAL})$`, "i").exec(n);
  if (m) body = `${m[2]} ${m[1]}`;
  body = body.replace(/^The /, "the ");
  return `${word} of ${OF_THE.has(body.toLowerCase()) ? "the " : ""}${body}`;
}

function legacyKind(item, low) {
  const s = item?.system || {};
  const declared = String(s.category || s.equipmentType || "").toLowerCase();
  if (["ring", "rod", "staff"].includes(declared)) return declared;
  const src = String(s.source || "");
  const price = Number(s.price) || 0;
  const bare = low.replace(new RegExp(`^(.*?), (${QUAL})$`), "$2 $1");
  if (/^protection, ring/.test(bare)) return "ring";
  if (/^metamagic, /.test(bare) || /^wyrm, /.test(bare)) return "rod";
  if (/MagicItemsIII$|EpicMagicItems1$/i.test(src)) {
    if (ROD_NAMES.includes(bare)) return "rod";
    if (RING_NAMES.includes(bare) || /^(?:epic )?(?:wizardry|psionics) [ivx]+$|^protection \+\d+$/.test(bare)) return "ring";
  }
  if (/MagicItemsIV$|EpicMagicItems2$/i.test(src) && STAFF_NAMES.includes(bare) && (price >= 16000 || /Epic/i.test(src))) return "staff";
  return "";
}

/** Normalized lookup key for an item name. */
export function gearKey(itemOrName) {
  const item = typeof itemOrName === "string" ? { name: itemOrName } : itemOrName;
  let k = String(item?.name || "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  const kind = legacyKind(item, k);
  if (kind) k = titledName(kind, k).toLowerCase();
  let m = /^\+(\d+)\s+(.+)$/.exec(k);
  if (m) k = `${m[2]} +${m[1]}`;
  k = k.replace(/\s*\(\+(\d+)\)/, " +$1").replace(/\s*\(luckstone\)/, "");
  m = new RegExp(`^(.*?), (${QUAL})$`).exec(k) || new RegExp(`^(.*?) \\((${QUAL})\\)$`).exec(k);
  if (m) k = `${m[2]} ${m[1]}`;
  k = k.replace(/^(ring|rod|staff) of (improved|greater|lesser|minor|major) /, "$2 $1 of ").replace(/^(ring|rod|staff) of the (ram|python|viper|woodlands)$/, "$1 of $2");
  k = k.replace(/^(minor|major|greater) ring of elemental resistance/, "$1 ring of energy resistance").replace(/^ring of elemental resistance/, "ring of energy resistance");
  k = k.replace(/^the /, "");
  return k;
}

/* ---------------- Catalog ---------------- */

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };
const monkAc = (l) => Math.min(4, Math.floor(l / 5));
const isDwarf = (c) => c.race === "dwarf" || c.race === "duergar";
const neg = (n) => [...many(["attack", "saves", "allSkills"], -n, "", { note: "negative level" }), C("hp", -5 * n)];
const aura = (type, foe) => ({ changes: [C("deflection", 4, "deflection"), C("saves", 4, "resistance"), C("sr", 25)], immune: ["mind-affecting", "charm", "compulsion", "fear"], when: (c) => (c.tags.includes(foe) ? neg(1) : []) });

export const IOUN_STONES = {
  "clear spindle": { price: 4000, traits: ["sustenance"] },
  "dusty rose prism": { price: 5000, changes: [C("ac", 1, "insight")] },
  "deep red sphere": { price: 8000, changes: [C("dex", 2, "enhancement")] },
  "incandescent blue sphere": { price: 8000, changes: [C("wis", 2, "enhancement")] },
  "pale blue rhomboid": { price: 8000, changes: [C("str", 2, "enhancement")] },
  "pink rhomboid": { price: 8000, changes: [C("con", 2, "enhancement")] },
  "pink and green sphere": { price: 8000, changes: [C("cha", 2, "enhancement")] },
  "scarlet and blue sphere": { price: 8000, changes: [C("int", 2, "enhancement")] },
  "dark blue rhomboid": { price: 10000, changes: [sk("lis", 2, ""), sk("spt", 2, "")] },
  "iridescent spindle": { price: 18000, traits: ["noBreath"] },
  "pearly white spindle": { price: 20000, hourlyHeal: 1 },
  "pale green prism": { price: 30000, changes: many(["attack", "saves", "allSkills"], 1, "competence") },
  "orange prism": { price: 30000, changes: [C("casterLevel", 1)] },
};

const SCALED = [
  [/^ring of protection \+(\d+)$/, (n) => ({ changes: [C("deflection", n, "deflection")] })],
  [/^amulet of (?:epic )?natural armor \+(\d+)$/, (n) => ({ changes: [C("naturalArmor", n, "enhancement")] })],
  [/^bracers of (?:epic )?armor \+(\d+)$/, (n) => ({ changes: [C("armor", n, "armor")] })],
  [/^(?:cloak|vest) of (?:epic )?resistance \+(\d+)$/, (n) => ({ changes: [C("saves", n, "resistance")] })],
  [/^cloak of protection \+(\d+)$/, (n) => ({ changes: [C("deflection", n, "deflection"), C("saves", n, "resistance")] })],
  [/^amulet of mighty fists \+(\d+)$/, (n) => ({ fists: n })],
  [/^(?:belt of (?:giant |epic )?strength|gauntlets of ogre power) \+(\d+)$/, (n) => ({ changes: [C("str", n, "enhancement")] })],
  [/^gloves of (?:epic )?dexterity \+(\d+)$/, (n) => ({ changes: [C("dex", n, "enhancement")] })],
  [/^(?:amulet of health|bracers of epic health) \+(\d+)$/, (n) => ({ changes: [C("con", n, "enhancement")] })],
  [/^headband of (?:epic )?intellect \+(\d+)$/, (n) => ({ changes: [C("int", n, "enhancement")] })],
  [/^periapt of (?:epic )?wisdom \+(\d+)$/, (n) => ({ changes: [C("wis", n, "enhancement")] })],
  [/^cloak of (?:epic )?charisma \+(\d+)$/, (n) => ({ changes: [C("cha", n, "enhancement")] })],
  [/^manual of bodily health \+(\d+)$/, (n) => ({ single: true, uses: [{ label: "Read manual", inherent: ["con", n] }] })],
  [/^manual of gainful exercise \+(\d+)$/, (n) => ({ single: true, uses: [{ label: "Read manual", inherent: ["str", n] }] })],
  [/^manual of quickness of action \+(\d+)$/, (n) => ({ single: true, uses: [{ label: "Read manual", inherent: ["dex", n] }] })],
  [/^tome of clear thought \+(\d+)$/, (n) => ({ single: true, uses: [{ label: "Read tome", inherent: ["int", n] }] })],
  [/^tome of understanding \+(\d+)$/, (n) => ({ single: true, uses: [{ label: "Read tome", inherent: ["wis", n] }] })],
  [/^tome of leadership and influence \+(\d+)$/, (n) => ({ single: true, uses: [{ label: "Read tome", inherent: ["cha", n] }] })],
  [/^ring of (?:epic )?wizardry ([ivx]+|\d)$/, (n) => ({ wizardry: n })],
  [/^pearl of power \(?(\d)(?:st|nd|rd|th)?(?:[- ]level)?\)?$/, (n) => ({ uses: [{ label: `Recall a level ${n} spell`, perDay: 1, recall: n }] })],
];

const elixir = (k) => ({ single: true, uses: [buff("Drink", [sk(k, 10)], HOUR)] });
const beads = (tier) => {
  const u = [day(1, "Bless", 5), day(1, "Cure Serious Wounds", 5, { group: "heal" }), day(1, "Remove Blindness/Deafness", 5, { group: "heal" }), day(1, "Remove Disease", 5, { group: "heal" })];
  if (tier > 1) u.push(buff("Bead of karma", [C("casterLevel", 4)], 100, { perDay: 1 }));
  if (tier > 2) u.push(...["Holy Smite", "Unholy Blight", "Order's Wrath", "Chaos Hammer"].map((s) => day(1, s, 17, { dc: 17, group: "smite" })), day(1, "Wind Walk", 17));
  return { uses: u };
};

const CATALOG = {
  // Rings
  "ring of animal friendship": { uses: [cast("Charm Animal", 3, { dc: 11 })] },
  "ring of blinking": { uses: [cast("Blink", 7)] },
  "ring of chameleon power": { changes: [sk("hid", 10)], uses: [cast("Disguise Self", 3)] },
  "ring of climbing": { changes: [sk("clm", 5)] },
  "improved ring of climbing": { changes: [sk("clm", 10)] },
  "ring of jumping": { changes: [sk("jmp", 5)] },
  "improved ring of jumping": { changes: [sk("jmp", 10)] },
  "ring of swimming": { changes: [sk("swm", 5)] },
  "improved ring of swimming": { changes: [sk("swm", 10)] },
  "minor ring of energy resistance": { choose: "resist", resist: 10 },
  "major ring of energy resistance": { choose: "resist", resist: 20 },
  "greater ring of energy resistance": { choose: "resist", resist: 30 },
  "ring of energy resistance": { choose: "resist", resist: 10 },
  "minor ring of universal energy resistance": { changes: allRes(10) },
  "greater ring of universal energy resistance": { changes: allRes(30) },
  "ring of energy immunity": { choose: "immune" },
  "ring of universal energy immunity": { energyImmune: ENERGIES },
  "ring of evasion": { traits: ["evasion"] },
  "ring of feather falling": { traits: ["featherFall"] },
  "ring of force shield": { changes: [C("shield", 2, "shield")], traits: ["forceShield"] },
  "ring of freedom of movement": { traits: ["freedomOfMovement"], immune: ["paralysis", "slow", "entangle", "grapple"] },
  "ring of invisibility": { uses: [cast("Invisibility", 3, { self: true })] },
  "ring of mind shielding": { traits: ["mindShielding"] },
  "ring of regeneration": { hourlyHeal: "level" },
  "ring of sustenance": { traits: ["sustenance"] },
  "ring of telekinesis": { uses: [cast("Telekinesis", 9, { dc: 17 })] },
  "ring of three wishes": { charges: 3, uses: [cast("Wish", 20, { cost: 1 })] },
  "ring of water walking": { traits: ["waterWalk"] },
  "ring of ram": { charges: 50, uses: [1, 2, 3].map((n) => ({ label: `Ram (${n} charge${n > 1 ? "s" : ""})`, cost: n, attack: { bonus: 7, ranged: true, formula: `${n}d6`, type: "force" } })) },
  "ring of shooting stars": { uses: [day(2, "Light", 12), cast("Dancing Lights", 12), day(3, "Faerie Fire", 12), { label: "Shooting star", attack: { bonus: 12, ranged: true, formula: "12", type: "electricity" } }] },
  "ring of ironskin": { changes: [dr(15, "adamantine")] },
  "ring of weaponbreaking": { changes: [dr(15, "adamantine")] },
  "ring of rapid healing": { changes: [C("fastHealing", 3)] },
  "ring of adamant law": aura("sacred", "chaotic"),
  "ring of chaotic fury": aura("", "lawful"),
  "ring of ineffable evil": aura("profane", "good"),
  "ring of virtuous good": aura("sacred", "evil"),
  "ring of clumsiness": { changes: [C("dex", -4)], traits: ["featherFall"], asf: 20 },
  "ring of elemental command": { uses: [cast("Dominate Monster", 15, { dc: 23 })] },

  // Rods and staves
  "rod of alertness": { changes: [C("init", 1, "insight")], uses: ["Detect Evil", "Detect Good", "Detect Chaos", "Detect Law", "Detect Magic", "Discern Lies", "Light", "See Invisibility"].map((s) => day(1, s, 11)) },
  "rod of flailing": { uses: [buff("Defensive ward", [C("deflection", 4, "deflection"), C("saves", 4, "resistance")], 100, { perDay: 1 })] },
  "rod of lordly might": { uses: [day(1, "Hold Person", 19, { dc: 14 }), day(1, "Fear", 19, { dc: 16 })] },
  "rod of rulership": { uses: [{ label: "Rule", perDay: 1, rider: { kind: "save", save: "will", dc: 20, condition: "charmed", rounds: 5000, tags: ["mind-affecting", "enchantment"] } }] },
  "rod of splendor": { changes: [C("cha", 4, "enhancement")] },
  "rod of epic splendor": { changes: [C("cha", 8, "enhancement")] },
  "rod of epic spellcaster": { changes: [sk("spc", 10, "insight", vs("epic"))] },
  "rod of thunder and lightning": { uses: [day(1, "Lightning Bolt", 9, { dc: 16 }), day(1, "Shout", 9, { dc: 16 })] },
  "rod of invulnerability": { changes: [C("naturalArmor", 5, "enhancement"), C("saves", 5, "resistance"), dr(15, "adamantine"), C("fortification", 100), C("sr", 32)] },
  "rod of restless death": { turnLevels: 4, uses: [cast("Animate Dead", 21)] },
  "staff of power": { changes: [C("ac", 2, "luck"), C("saves", 2, "luck")] },
  "staff of the magi": { changes: [C("sr", 23)] },
  shadowstaff: { changes: [C("ac", 4), C("ref", 4), ...many(["attack", "saves", "allSkills"], -2, "", tog("bright light or darkness"))], uses: [{ label: "Shadow bolt", perDay: 3, attack: { bonus: null, ranged: true, touch: true, formula: "10d6", type: "cold" } }, day(3, "Gaseous Form", 20, { self: true })] },

  // Wondrous
  "gauntlets of ogre power": { changes: [C("str", 2, "enhancement")] },
  "amulet of the planes": { uses: [cast("Plane Shift", 15)] },
  "amulet of proof against detection and location": { traits: ["nondetection"] },
  "bead of force": { single: true, uses: [blast("Throw", "5d6", "force", "", 0, { half: false })] },
  "monk's belt": { monk: 5, when: (c) => {
    if (c.armored) return [];
    const l = c.cls("monk");
    const gain = monkAc(l + 5) - monkAc(l) + (l ? 0 : Math.max(0, c.mod("wis")));
    return gain ? [C("ac", gain)] : [];
  } },
  "belt of dwarvenkind": {
    changes: [...chaSkills(4, "competence", vs("dwarf")), ...chaSkills(2, "competence", vs("gnome,halfling"))],
    when: (c) => (isDwarf(c) ? [] : [C("darkvision", 60), C("con", 2, "enhancement"), C("saves", 2, "resistance", vs("poison,spell"))]),
  },
  "boots of elvenkind": { changes: [sk("mov", 5)] },
  "boots of levitation": { uses: [cast("Levitate", 3, { self: true })] },
  "boots of speed": { uses: [day(1, "Haste", 10, { self: true })] },
  "boots of striding and springing": { changes: [C("landSpeed", 10, "enhancement"), sk("jmp", 5)] },
  "boots of swiftness": { changes: [C("dex", 6, "enhancement"), ...["bal", "clm", "jmp", "tmb"].map((k) => sk(k, 20))], doubleSpeed: true, traits: ["evasion"], uses: [day(3, "Haste", 20, { self: true })] },
  "boots of teleportation": { uses: [day(3, "Teleport", 9)] },
  "boots of the winterlands": { traits: ["endureElements"] },
  "winged boots": { uses: [day(3, "Fly", 5, { self: true })] },
  "lesser bracers of archery": { archery: [1, 0] },
  "greater bracers of archery": { archery: [2, 1] },
  "bracers of archery": { archery: [1, 0] },
  "bracers of relentless might": { changes: [C("str", 12, "enhancement"), C("con", 12, "enhancement"), C("grapple", 8)] },
  "brooch of shielding": { immune: ["magic missile"] },
  "broom of flying": { uses: [buff("Fly", [C("flySpeed", 40)], 9 * HOUR)] },
  "cape of the mountebank": { uses: [day(1, "Dimension Door", 9)] },
  "carpet of flying": { uses: [buff("Fly", [C("flySpeed", 40)], 24 * HOUR)] },
  "minor circlet of blasting": { uses: [day(1, "Searing Light", 6)] },
  "major circlet of blasting": { uses: [{ label: "Searing light", perDay: 1, attack: { bonus: null, ranged: true, touch: true, formula: "40", type: "" } }] },
  "circlet of persuasion": { changes: chaSkills(3) },
  "cloak of arachnida": { changes: [C("climbSpeed", 20), C("fort", 2, "luck", vs("spider"))], immune: ["web"], uses: [day(1, "Web", 6)] },
  "cloak of the bat": { changes: [sk("hid", 5), C("flySpeed", 60, "", tog("darkness"))] },
  "minor cloak of displacement": { changes: [C("concealment", 20)] },
  "cloak of displacement": { changes: [C("concealment", 20)] },
  "major cloak of displacement": { uses: [day(1, "Displacement", 7, { self: true })] },
  "cloak of elvenkind": { changes: [sk("hid", 5)] },
  "cloak of etherealness": { uses: [day(1, "Ethereal Jaunt", 15)] },
  "cloak of the manta ray": { changes: [C("naturalArmor", 3, "", tog("salt water")), C("swimSpeed", 60, "", tog("salt water"))] },
  "cube of frost resistance": { changes: [C("resistCold", 50, "", tog("cube active"))] },
  "drums of panic": { uses: [day(1, "Fear", 7, { dc: 16 })] },
  "dust of appearance": { single: true, uses: [{ label: "Scatter dust", clear: ["invisible"] }] },
  "dust of disappearance": { single: true, uses: [cast("Invisibility, Greater", 7, { self: true })] },
  "dust of illusion": { single: true, uses: [cast("Disguise Self", 6, { self: true })] },
  "elixir of fire breath": { single: true, uses: [blast("Breathe fire", "4d6", "fire", "ref", 13)] },
  "elixir of hiding": elixir("hid"),
  "elixir of sneaking": elixir("mov"),
  "elixir of swimming": elixir("swm"),
  "elixir of vision": elixir("src"),
  "elixir of love": { single: true, uses: [{ label: "Drink", self: true, rider: { kind: "save", save: "will", dc: 14, condition: "charmed", rounds: 1200, tags: ["mind-affecting", "charm"] } }] },
  "elixir of truth": { single: true, uses: [cast("Zone of Truth", 5, { dc: 13, self: true })] },
  "eyes of charming": { uses: [cast("Charm Person", 7, { dc: 16 })] },
  "eyes of doom": { uses: [cast("Doom", 11, { dc: 11 }), cast("Fear", 11, { dc: 16 })] },
  "eyes of the eagle": { changes: [sk("spt", 5)] },
  "eyes of petrification": { uses: [day(10, "Flesh to Stone", 11, { dc: 19 })] },
  "eyes of expanded vision": { changes: [sk("spt", 1, "enhancement"), C("saves", -2, "", vs("gaze"))] },
  "gem of brightness": { charges: 50, uses: [{ label: "Blinding ray", cost: 1, rider: { kind: "save", save: "fort", dc: 14, condition: "blinded", rounds: "1d4" } }] },
  "gem of seeing": { uses: [day(3, "True Seeing", 10)] },
  "gloves of arrow snaring": { traits: ["snatchArrows"] },
  "gloves of swimming and climbing": { changes: [sk("swm", 5), sk("clm", 5)] },
  "gloves of titan's grip": { uses: [buff("Titan's grip", [C("grapple", 8, "enhancement")], 7, { perDay: 3 })] },
  "goggles of minute seeing": { changes: [sk("src", 5)] },
  "goggles of night": { changes: [C("darkvision", 60)] },
  "hand of glory": { extraRing: 1, uses: [day(1, "Daylight", 5), day(1, "See Invisibility", 5)] },
  "hand of the mage": { uses: [cast("Mage Hand", 2)] },
  "harp of charming": { uses: [cast("Suggestion", 5, { dc: 14 })] },
  "hat of disguise": { uses: [cast("Disguise Self", 1)] },
  "helm of brilliance": { changes: [res("fire", 30)], uses: [cast("Prismatic Spray", 13, { dc: 20 }), cast("Wall of Fire", 13), cast("Fireball", 10, { dc: 20 }), cast("Daylight", 13)] },
  "helm of comprehend languages and read magic": { traits: ["comprehendLanguages"] },
  "helm of telepathy": { uses: [cast("Detect Thoughts", 5, { dc: 13 }), day(1, "Suggestion", 5, { dc: 14 })] },
  "helm of teleportation": { uses: [day(3, "Teleport", 9)] },
  "helm of underwater action": { traits: ["waterBreathing"] },
  "horn of blasting": { uses: [blast("Sound horn", "5d6", "sonic", "fort", 16, { condition: "deafened", rounds: "2d6" })] },
  "greater horn of blasting": { uses: [blast("Sound horn", "10d6", "sonic", "fort", 19, { condition: "deafened", rounds: "4d6", also: ["stunned", 1] })] },
  "horn of goodness/evil": { uses: [day(1, "Magic Circle against Evil", 6, { group: "horn" }), day(1, "Magic Circle against Good", 6, { group: "horn" })] },
  "horseshoes of speed": { changes: [C("landSpeed", 30, "enhancement")] },
  "horseshoes of a zephyr": { traits: ["waterWalk"] },
  "horseshoes of the peerless steed": { doubleSpeed: true },
  "lens of detection": { changes: [sk("src", 5), sk("sur", 5, "competence", vs("track"))] },
  "mantle of faith": { changes: [dr(5, "evil")] },
  "mantle of spell resistance": { changes: [C("sr", 21)] },
  "mantle of epic spell resistance": { changes: [C("sr", 40)] },
  "mantle of great stealth": { changes: [sk("hid", 30, ""), sk("mov", 30, ""), C("concealment", 20)], traits: ["nondetection"] },
  "mask of the skull": { uses: [day(1, "Finger of Death", 13, { dc: 20 })] },
  "medallion of thoughts": { uses: [cast("Detect Thoughts", 5, { dc: 13 })] },
  "necklace of adaptation": { traits: ["noBreath"], immune: ["inhaled poison", "gas"] },
  "necklace of fireballs": { single: true, uses: [blast("Hurl bead", "5d6", "fire", "ref", 14)] },
  "orb of storms": { traits: ["endureElements"], uses: [day(1, "Control Weather", 18)] },
  "pearl of power, two spells": { uses: [{ label: "Recall a spell (up to 6th)", perDay: 1, recall: 6, upTo: true }] },
  "pearl of the sirines": { changes: [C("swimSpeed", 60)], traits: ["waterBreathing", "freedomOfMovement"] },
  "periapt of health": { immune: ["disease"] },
  "periapt of proof against poison": { immune: ["poison"] },
  "periapt of wound closure": { traits: ["autoStabilize"] },
  "phylactery of undead turning": { turnLevels: 4 },
  "pipes of haunting": { uses: [{ label: "Play", perDay: 2, rider: { kind: "save", save: "will", dc: 13, condition: "frightened", rounds: 4, tags: ["fear", "mind-affecting", "sonic"], maxHd: 5 } }] },
  "pipes of pain": { uses: [{ label: "Play", rider: { kind: "save", save: "will", dc: 14, condition: "fascinated", rounds: 10, tags: ["mind-affecting", "sonic", "compulsion"] } }] },
  "pipes of sounding": { uses: [cast("Ghost Sound", 2)] },
  "restorative ointment": { charges: 5, uses: [cast("Cure Light Wounds", 5, { cost: 1 }), cast("Neutralize Poison", 5, { cost: 1 }), cast("Remove Disease", 5, { cost: 1 })] },
  "robe of the archmagi": { when: (c) => (c.arcane ? [C("armor", 5, "armor"), C("sr", 18), C("saves", 4, "resistance"), C("spellPenetration", 2, "enhancement")] : []) },
  "robe of blending": { changes: [sk("hid", 10)], uses: [cast("Disguise Self", 10)] },
  "robe of eyes": { changes: [C("darkvision", 120), sk("src", 10), sk("spt", 10)], traits: ["seeInvisible", "uncannyDodge", "improvedUncannyDodge"] },
  "robe of scintillating colors": { uses: [buff("Scintillate", [C("concealment", 25)], 10, { perDay: 1 })] },
  "robe of stars": { changes: [C("saves", 1, "luck")] },
  "salve of slipperiness": { single: true, uses: [buff("Apply salve", [sk("esc", 20)], 8 * HOUR)] },
  "scarab of protection": { changes: [C("sr", 20)], charges: 12, immune: ["death", "energy-drain"] },
  "slippers of spider climbing": { uses: [day(1, "Spider Climb", 4, { self: true })] },
  "stone of good luck": { changes: many(["saves", "allSkills"], 1, "luck") },
  luckstone: { changes: many(["saves", "allSkills"], 1, "luck") },
  "stone salve": { single: true, uses: [cast("Stone to Flesh", 13), cast("Stoneskin", 13)] },
  "lesser strand of prayer beads": beads(1),
  "strand of prayer beads, standard": beads(2),
  "strand of prayer beads": beads(2),
  "greater strand of prayer beads": beads(3),
  "sustaining spoon": { traits: ["sustenance"] },
  "vest of escape": { changes: [sk("opn", 4), sk("esc", 6)] },
  "druid's vestment": { traits: ["extraWildShape"] },
  "wind fan": { uses: [day(1, "Gust of Wind", 5)] },
  "wings of flying": { changes: [C("flySpeed", 60, "", tog("wings"))] },
  "candle of truth": { single: true, uses: [cast("Zone of Truth", 3, { dc: 13 })] },
  "lantern of revealing": { traits: ["seeInvisible"] },
  "ring of spell turning": { uses: [day(3, "Spell Turning", 13, { self: true })] },
  "crystal ball": { uses: [cast("Scrying", 10, { dc: 16 })] },
  "scabbard of keen edges": { uses: [day(3, "Keen Edge", 5, { self: true })] },
  "gauntlet of rust": { uses: [day(1, "Rusting Grasp", 7)] },
  "candle of invocation": { changes: many(["attack", "saves", "allSkills"], 2, "morale", tog("candle burning")) },
  "rope of entanglement": { uses: [{ label: "Entangle", rider: { kind: "save", condition: "entangled", rounds: 0 } }] },
  "rod of withering": { uses: [{ label: "Withering touch", rider: { kind: "ability", ability: "str", also: "con", formula: "1d4", save: "fort", dc: 17, living: true } }] },
  "chime of opening": { charges: 10, uses: [cast("Knock", 11, { cost: 1 })] },

  // Cursed and artifacts
  "amulet of inescapable location": { changes: [C("saves", -10, "", vs("divination"))] },
  "bracers of defenselessness": { changes: [C("ac", -5)] },
  "gauntlets of fumbling": { changes: [C("dex", -2)] },
  "robe of powerlessness": { changes: [C("str", -10), C("int", -10)] },
  "robe of vermin": { changes: [C("init", -5), ...many(["attack", "saves", "allSkills"], -2, "")] },
  "potion of poison": { single: true, uses: [{ label: "Drink", self: true, rider: { kind: "ability", ability: "con", formula: "1d10", save: "fort", dc: 16, tags: ["poison"] } }] },
  "iron gauntlet of war": { changes: [C("str", 8, "enhancement")], uses: [day(1, "Implosion", 20, { dc: 23 })] },
  "eye of the orc": { when: (c) => (c.tags.includes("orc") ? [C("str", 6, "enhancement"), C("cha", 6, "enhancement")] : [C("str", 2, "enhancement"), C("int", -2), C("cha", -2)]) },
  "screaming bolt": { single: true, uses: [{ label: "Fire bolt", rider: { kind: "save", save: "will", dc: 14, condition: "shaken", rounds: 10, tags: ["fear", "mind-affecting"] } }] },
  "sleep arrow": { single: true, uses: [{ label: "Fire arrow", rider: { kind: "save", save: "will", dc: 11, condition: "unconscious", rounds: 100, tags: ["sleep", "mind-affecting"] } }] },
  "slaying arrow": { single: true, uses: [{ label: "Fire arrow", rider: { kind: "slay", save: "fort", dc: 20, tags: ["death"] } }] },
  "greater slaying arrow": { single: true, uses: [{ label: "Fire arrow", rider: { kind: "slay", save: "fort", dc: 23, tags: ["death"] } }] },
};

/** Catalog rows and objects whose text describes something other than the wearer. */
export const NO_EFFECT = /^(?:figurines? of wondrous power|ioun stones|crystal masks?|psychoactive skins?|third eyes?|ring of nine facets|rope of entanglement|unguent of timelessness|bag of devouring|ectoplasmic|iron bands of binding|apparatus of the crab|golem manual|stone horse|animated|.*\bgolem\b)/i;

function lookup(key) {
  if (CATALOG[key]) return CATALOG[key];
  for (const [rx, make] of SCALED) {
    const m = rx.exec(key);
    if (m) return make(ROMAN[m[1]] || Number(m[1]));
  }
  if (/ioun/.test(key)) {
    const names = Object.keys(IOUN_STONES).sort((a, b) => b.length - a.length);
    const hit = names.find((n) => key.includes(n)) || names.find((n) => key.includes(n.replace(/ \w+$/, "")));
    return hit ? IOUN_STONES[hit] : null;
  }
  const bare = key.replace(/\s*\([^)]*\)/g, "").replace(/\s*[-:]\s*(?:acid|cold|fire|electricity|sonic)$/, "").trim();
  if (bare !== key) return lookup(bare);
  return null;
}

const keyCache = new Map();
/** Catalog entry for an item, or null. */
export function gearEntry(item) {
  if (!item?.name) return null;
  const s = item.system || {};
  const id = `${item.name}|${s.source || ""}|${s.category || s.equipmentType || ""}|${s.price || ""}`;
  if (keyCache.has(id)) return keyCache.get(id);
  const entry = lookup(gearKey(item));
  if (keyCache.size > 3000) keyCache.clear();
  keyCache.set(id, entry);
  return entry;
}

export const NEUTRAL_CTX = { tags: [], race: "", cls: () => 0, mod: () => 0, arcane: true, armored: false };

/** Specific arms entry adjusted for the wielder. */
export function armsFor(item, ctx = NEUTRAL_CTX) {
  const base = specificArms(item?.name);
  if (!base) return null;
  return base.alt ? { ...base, ...base.alt(ctx) } : base;
}

export const isIounCatalog = (item) => /^ioun stones?$/i.test(String(item?.name || "").trim());

export function gearAbilities(item, ctx = NEUTRAL_CTX) {
  if (item?.type !== "weapon" && item?.type !== "armor") return [];
  const arms = armsFor(item, ctx);
  if (arms?.kind !== item.type) return itemAbilities(item);
  return itemAbilities({ type: item.type, name: "", system: item.system }, arms.abilities || "");
}

/** Energy chosen for an item that comes in several flavors. */
export function chosenEnergy(item) {
  const s = item?.system || {};
  return energyIn(s.gearChoice) || energyIn(String(item?.name || "").replace(/energy|elemental/gi, ""));
}

const GEAR = new Set(["weapon", "armor", "equipment", "consumable"]);

/**
 * Resolved effects for one item.
 * @returns {{ changes, traits, immune, energyImmune, uses, known, needsChoice, ... }}
 */
export function gearEffects(item, ctx = NEUTRAL_CTX) {
  const out = { changes: [], traits: [], immune: [], energyImmune: [], uses: [], known: false, needsChoice: false };
  if (!GEAR.has(item?.type)) return out;
  const src = item.name;
  const take = (fx) => {
    if (!fx) return;
    out.known = true;
    for (const r of [...(fx.changes || []), ...(fx.when ? fx.when(ctx) : [])]) out.changes.push(toChange(r, src));
    out.traits.push(...(fx.traits || []));
    out.immune.push(...(fx.immune || []));
    out.energyImmune.push(...(fx.energyImmune || []));
    out.uses.push(...(fx.uses || []));
    if (fx.choose) {
      const e = chosenEnergy(item);
      if (!e) out.needsChoice = true;
      else if (fx.choose === "immune") out.energyImmune.push(e);
      else out.changes.push(toChange(res(e, fx.resist || 10), src));
    }
    for (const k of ["hourlyHeal", "wizardry", "fists", "archery", "monk", "turnLevels", "doubleSpeed", "asf", "vsRanged", "swimUnarmored", "chargeDamage", "extraRing", "charges", "single"]) {
      if (fx[k]) out[k] = fx[k];
    }
  };
  if (!item.system?.gearFormOf) take(gearEntry(item));
  if (isIounCatalog(item)) {
    const stone = IOUN_STONES[String(item.system?.gearChoice || "").toLowerCase()];
    if (stone) take(stone); else out.needsStone = true;
  }
  const arms = armsFor(item, ctx);
  if (arms) {
    take(arms.fx);
    if (arms.uses) take({ uses: arms.uses });
    if (item.type === "equipment" && ROD_ARMS[armsKey(item.name)]) out.weaponForm = arms;
    if (item.type === "equipment" && !ROD_ARMS[armsKey(item.name)]) out.legacyArms = arms;
  }
  for (const ab of gearAbilities(item, ctx)) {
    const d = ab.def;
    if (d.changes || d.traits) take({ changes: (d.changes || []).map((r) => [r[0], r[1], r[2], r[3] || {}]), traits: d.traits });
    if (d.vsRanged) take({ vsRanged: d.vsRanged });
    if (d.uses) take({ uses: d.uses });
    if (d.resist) {
      const e = energyIn(ab.choice);
      if (e) take({ changes: [res(e, d.resist)] });
    }
  }
  return out;
}

export function hasGearEffect(fx) {
  return Boolean(fx && (fx.known || fx.weaponForm || fx.legacyArms));
}

/** Effects of a standalone enhancement item, for display. */
export function enhancementEffects(name, kind) {
  const ab = findAbilities(name, kind)[0];
  return (ab?.def.changes || []).map((r) => toChange([r[0], r[1], r[2], r[3] || {}], name));
}

/* ---------------- Body slots ---------------- */

export const BODY_SLOTS = ["head", "eyes", "neck", "shoulders", "body", "torso", "waist", "arms", "hands", "ring", "feet", "armor", "shield", "slotless"];
const SLOT_ALIAS = { wrists: "arms", wrist: "arms", arm: "arms", bracers: "arms", belt: "waist", cloak: "shoulders", shoulder: "shoulders", back: "shoulders", face: "eyes", eye: "eyes", throat: "neck", amulet: "neck", chest: "torso", robe: "body", hand: "hands", gloves: "hands", foot: "feet", boots: "feet", rings: "ring", finger: "ring", none: "slotless" };
const SLOT_RX = [
  ["slotless", /necklace of fireballs|ioun|ring gates|third eyes|crystal masks|psychoactive|figurine|hand crossbow|gauntlet, locked/],
  ["ring", /\bring\b/],
  ["body", /\brobes?\b/],
  ["eyes", /\b(?:eyes|goggles|lenses|spectacles|third eye|monocle)\b/],
  ["head", /\b(?:headband|hat|helm|helmet|crown|circlet|phylactery|mask|psicrown|diadem|cap)\b/],
  ["neck", /\b(?:amulet|brooch|medallion|necklace|periapt|scarab|torc|hand of (?:glory|the mage)|strand of prayer beads|collar|pendant)\b/],
  ["shoulders", /\b(?:cloak|cape|mantle|wings of flying|shawl)\b/],
  ["body", /\b(?:robe|robes|gown|raiment)\b/],
  ["torso", /\b(?:vest|vestment|shirt|tunic|tabard)\b/],
  ["arms", /\b(?:bracers?|bracelets?|armbands?)\b/],
  ["hands", /\b(?:gloves?|gauntlets?)\b/],
  ["waist", /\b(?:belt|girdle|sash)\b/],
  ["feet", /\b(?:boots?|shoes|slippers|sandals)\b/],
];

export function slotForName(name, kind = "") {
  const k = String(name || "").toLowerCase();
  if (kind === "ring") return "ring";
  if (["rod", "staff", "wand", "potion", "oil", "scroll"].includes(kind) || /^(?:rod|staff|wand|potion|oil|scroll) of\b/.test(k)) return "slotless";
  return SLOT_RX.find(([, rx]) => rx.test(k))?.[0] || "slotless";
}

/** Body slot an item occupies. Legacy magic items stored as "slotless" are inferred from the name. */
export function effectiveSlot(item) {
  const s = item?.system || {};
  let slot = String(s.slot || "").trim().toLowerCase();
  slot = SLOT_ALIAS[slot] || slot;
  if (item?.type === "armor") return slot && slot !== "slotless" ? slot : /spikes|locked gauntlet/i.test(item.name || "") ? "" : s.armorType === "shield" ? "shield" : "armor";
  if (item?.type !== "equipment") return slot === "slotless" ? "" : slot;
  if (slot && slot !== "slotless") return slot;
  if (s.slotFixed || s.category) return slot;
  const type = String(s.equipmentType || "").toLowerCase();
  if (!["wondrous", "ring", "rod", "staff"].includes(type) && !gearEntry(item)) return slot;
  return slotForName(gearKey(item), type);
}

const CAPS = { ring: 2, slotless: 99 };
/** Same shape as slotLoad, using inferred slots and naming the items involved. */
export function gearSlotLoad(items) {
  const used = {};
  const names = {};
  let extraRings = 0;
  for (const item of items ?? []) {
    const on = item?.system?.equipped === true || item?.system?.equipped === "true";
    if (!on) continue;
    const slot = effectiveSlot(item);
    if (!slot) continue;
    used[slot] = (used[slot] || 0) + 1;
    (names[slot] ??= []).push(item.name);
    if (item.type === "equipment" && gearEntry(item)?.extraRing) extraRings += 1;
  }
  const overflow = [];
  for (const [slot, count] of Object.entries(used)) {
    const limit = (CAPS[slot] ?? 1) + (slot === "ring" ? extraRings : 0);
    if (count > limit) overflow.push({ slot, count, cap: limit, items: names[slot].join(", ") });
  }
  return { used, overflow };
}
