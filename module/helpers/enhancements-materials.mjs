/**
 * SRD weapon/armor special materials, special abilities, and stacking enhancement bonuses.
 */

import { armorCheckPenaltyBaseMagnitude, armorSpellFailurePercent } from "./item-status.mjs";

export const SPECIAL_MATERIALS = Object.freeze({
  adamantine: { label: "Adamantine", hardness: 20, hpPerInch: 40, dr: "—", notes: "Ignores hardness less than 20. Armor grants DR 1/—, 2/—, or 3/— (light, medium, heavy). Always masterwork." },
  mithral: { label: "Mithral", hardness: 15, hpPerInch: 30, notes: "Armor is one category lighter, max Dex +2, ACP reduced by 3, arcane failure −10%, half weight. Weapons count as silver." },
  darkwood: { label: "Darkwood", hardness: 5, hpPerInch: 10, notes: "Wooden items weigh half. Shields have ACP reduced by 2. Always masterwork." },
  alchemicalSilver: { label: "Alchemical silver", notes: "Bypasses DR/silver. −1 damage." },
  coldIron: { label: "Cold iron", notes: "Bypasses DR/cold iron. Enchanting costs 2,000 gp more." },
  dragonhide: { label: "Dragonhide", notes: "Non-metal armor druids can wear. Always masterwork." },
});

const W = (key, label, bonus, extra = {}) => ({ key, label, bonus, ...extra });
const energyW = (key, label, type) => W(key, label, 1, { extraDamage: `1d6 ${type}`, dmg: ["1d6", type] });
const burstW = (key, label, type) => W(key, label, 2, { extraDamage: `1d6 ${type}`, dmg: ["1d6", type], burst: "d10", notes: `+1d6 ${type}, plus 1d10 ${type} per crit multiplier step on a critical hit.` });
const blastW = (key, label, type) => W(key, label, 6, { epic: true, extraDamage: `3d6 ${type}`, dmg: ["3d6", type], burst: "3d6", notes: `+3d6 ${type}, plus 3d6 per crit multiplier step on a critical hit.` });
const alignW = (key, label, align, vs) => W(key, label, 2, { extraDamage: `2d6 vs ${vs}`, dmg: ["2d6", "", vs], align });
const powerW = (key, label, align, vs) => W(key, label, 8, { epic: true, extraDamage: `3d6 vs ${vs}`, dmg: ["3d6", "", vs], burst: "3d6", burstVs: vs, align, rider: { kind: "drain", levels: 1, vs, critLevels: true } });

export const WEAPON_ENHANCEMENTS = Object.freeze([
  energyW("flaming", "Flaming", "fire"),
  energyW("frost", "Frost", "cold"),
  energyW("shock", "Shock", "electricity"),
  energyW("corrosive", "Corrosive", "acid"),
  W("keen", "Keen", 1, { notes: "Doubles threat range." }),
  alignW("holy", "Holy", "good", "evil"),
  alignW("unholy", "Unholy", "evil", "good"),
  alignW("anarchic", "Anarchic", "chaotic", "lawful"),
  alignW("axiomatic", "Axiomatic", "lawful", "chaotic"),
  W("speed", "Speed", 3, { notes: "One extra attack at full BAB on a full attack." }),
  W("vorpal", "Vorpal", 5, { rider: { kind: "vorpal", onCrit: true }, notes: "Natural 20 that confirms severs the head of a creature that has one." }),
  W("bane", "Bane", 1, { choice: "creature", extraDamage: "2d6 vs chosen foe", notes: "+2 enhancement and +2d6 damage against the chosen creature type." }),
  W("defending", "Defending", 1, { notes: "Move some or all of the enhancement bonus to AC." }),
  W("ghostTouch", "Ghost touch", 1, { notes: "Hits incorporeal creatures normally." }),
  W("merciful", "Merciful", 1, { extraDamage: "1d6 nonlethal", dmg: ["1d6", ""], notes: "+1d6 damage; all damage is nonlethal." }),
  W("mightyCleaving", "Mighty cleaving", 1, { notes: "One additional Cleave attempt per round." }),
  W("spellStoring", "Spell storing", 1, { notes: "Holds one spell of up to 3rd level, released on a hit." }),
  W("thundering", "Thundering", 1, { burst: "d8", burstType: "sonic", rider: { kind: "save", onCrit: true, save: "fort", dc: 14, condition: "deafened", tags: ["sonic"] }, notes: "Extra sonic damage on a critical hit; Fort DC 14 or deafened." }),
  W("vicious", "Vicious", 1, { extraDamage: "2d6", dmg: ["2d6", ""], rider: { kind: "recoil", formula: "1d6" }, notes: "+2d6 damage to the target and 1d6 to the wielder." }),
  W("distance", "Distance", 1, { notes: "Doubles the range increment." }),
  W("returning", "Returning", 1, { notes: "Returns to the thrower." }),
  W("seeking", "Seeking", 1, { notes: "Ignores miss chances." }),
  W("throwing", "Throwing", 1, { notes: "Can be thrown with a 10-ft range increment." }),
  W("kiFocus", "Ki focus", 1, { notes: "Channels ki attacks." }),
  W("disruption", "Disruption", 2, { rider: { kind: "slay", vs: "undead", save: "will", dc: 14 }, notes: "Undead hit must make a DC 14 Will save or be destroyed." }),
  burstW("flamingBurst", "Flaming burst", "fire"),
  burstW("icyBurst", "Icy burst", "cold"),
  burstW("shockingBurst", "Shocking burst", "electricity"),
  burstW("corrosiveBurst", "Corrosive burst", "acid"),
  W("wounding", "Wounding", 2, { rider: { kind: "ability", ability: "con", formula: "1", critOnly: true }, notes: "Deals 1 point of Constitution damage on a hit." }),
  W("brilliantEnergy", "Brilliant energy", 4, { notes: "Ignores armor and shield bonuses. Cannot harm undead, constructs, or objects." }),
  W("dancing", "Dancing", 4, { notes: "Can fight on its own for 4 rounds." }),
  blastW("fieryBlast", "Fiery blast", "fire"),
  blastW("icyBlast", "Icy blast", "cold"),
  blastW("lightningBlast", "Lightning blast", "electricity"),
  blastW("acidicBlast", "Acidic blast", "acid"),
  blastW("sonicBlast", "Sonic blast", "sonic"),
  powerW("holyPower", "Holy power", "good", "evil"),
  powerW("unholyPower", "Unholy power", "evil", "good"),
  powerW("anarchicPower", "Anarchic power", "chaotic", "lawful"),
  powerW("axiomaticPower", "Axiomatic power", "lawful", "chaotic"),
  W("mightyDisruption", "Mighty disruption", 6, { epic: true, rider: { kind: "slay", vs: "undead", save: "fort", dc: 21 }, notes: "Undead hit must make a DC 21 Fortitude save or be destroyed." }),
  W("dread", "Dread", 7, { epic: true, choice: "creature", extraDamage: "4d6 vs chosen foe", notes: "+4 enhancement and +4d6 damage against the chosen foe; a critical hit kills (Fort DC 27 negates)." }),
  W("unerringAccuracy", "Unerring accuracy", 6, { epic: true, notes: "Ignores concealment." }),
  W("distantShot", "Distant shot", 6, { epic: true, notes: "No range penalties." }),
  W("collision", "Collision", 2, { extraDamage: "5", dmg: ["5", ""], notes: "+5 damage." }),
  W("psychokinetic", "Psychokinetic", 1, { extraDamage: "1d4", dmg: ["1d4", ""] }),
  W("psychokineticBurst", "Psychokinetic burst", 2, { extraDamage: "1d4", dmg: ["1d4", ""], burst: "d6" }),
  W("psibane", "Psibane", 2, { extraDamage: "2d6 vs psionic", dmg: ["2d6", "", "psionic"] }),
  W("soulbreaker", "Soulbreaker", 3, { rider: { kind: "drain", onCrit: true, levels: 1 }, notes: "One negative level on a critical hit." }),
  W("bodyfeeder", "Bodyfeeder", 3, { rider: { kind: "feed", onCrit: true }, notes: "Temporary hit points equal to critical hit damage." }),
  W("parrying", "Parrying", 0, { price: 8000, changes: [["ac", 1, "insight"], ["saves", 1, "insight"]], notes: "+1 insight to AC and saves." }),
]);

const C = (key, value, type = "", extra = {}) => [key, value, type, extra];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const ENERGIES = ["acid", "cold", "electricity", "fire", "sonic"];

const armorRows = [
  W("shadow", "Shadow", 0, { price: 3750, changes: [C("skill:hid", 5, "competence")], notes: "+5 competence Hide." }),
  W("silentMoves", "Silent moves", 0, { price: 3750, changes: [C("skill:mov", 5, "competence")], notes: "+5 competence Move Silently." }),
  W("slick", "Slick", 0, { price: 3750, changes: [C("skill:esc", 5, "competence")], notes: "+5 competence Escape Artist." }),
  W("energyResistance", "Energy resistance", 0, { price: 18000, choice: "energy", resist: 10, notes: "Resist 10 against one energy type." }),
  W("fortificationLight", "Light fortification", 1, { changes: [C("fortification", 25)], notes: "25% chance to negate a critical or sneak attack." }),
  W("invulnerability", "Invulnerability", 3, { changes: [C("dr", 5, "", { note: "magic" })], notes: "DR 5/magic." }),
  W("fortificationModerate", "Moderate fortification", 3, { changes: [C("fortification", 75)], notes: "75% chance to negate a critical or sneak attack." }),
  W("fortificationHeavy", "Heavy fortification", 5, { changes: [C("fortification", 100)], notes: "Immune to critical hits and sneak attacks." }),
  W("ghostTouchArmor", "Ghost touch", 3, { traits: ["ghostTouch"], notes: "Armor bonus applies against incorporeal attacks." }),
  W("wild", "Wild", 3, { traits: ["wild"], notes: "Keeps its armor bonus in wild shape." }),
  W("glamered", "Glamered", 0, { price: 2700, notes: "Can look like normal clothing." }),
  W("arrowCatching", "Arrow catching", 1, { shield: true, vsRanged: 1, notes: "+1 deflection AC against ranged attacks." }),
  W("arrowDeflection", "Arrow deflection", 2, { shield: true, traits: ["arrowDeflection"], notes: "Deflect one ranged attack per round." }),
  W("bashing", "Bashing", 1, { shield: true, notes: "Shield bash damage as a weapon two sizes larger." }),
  W("fortification", "Fortification", 1, { choice: "fortification", notes: "Chance to negate a critical hit or sneak attack: light 25% (+1), moderate 75% (+3), heavy 100% (+5)." }),
  W("blinding", "Blinding", 1, { shield: true, uses: [{ label: "Blinding flash", perDay: 2, rider: { kind: "save", save: "ref", dc: 14, condition: "blinded", rounds: "1d4" } }], notes: "Twice per day, creatures within 20 ft. make a DC 14 Reflex save or are blinded for 1d4 rounds." }),
  W("etherealness", "Etherealness", 0, { price: 49000, uses: [{ spell: "Ethereal Jaunt", cl: 13, perDay: 1, self: true }], notes: "Ethereal jaunt once per day." }),
  W("reflecting", "Reflecting", 5, { shield: true, uses: [{ spell: "Spell Turning", cl: 14, perDay: 1, self: true }], notes: "Spell turning once per day." }),
  W("undeadControlling", "Undead controlling", 0, { price: 49000, uses: [{ spell: "Control Undead", cl: 13, dc: 20, perDay: 1 }], notes: "Control up to 26 HD of undead per day." }),
  W("heartening", "Heartening", 0, { price: 720, shield: true, uses: [{ label: "Hearten", perDay: 1, tempHp: 5 }], notes: "5 temporary hit points once per day." }),
  W("animated", "Animated", 2, { shield: true, traits: ["animatedShield"], notes: "Shield floats and protects on its own." }),
];
for (const [skill, key, label] of [["hid", "shadow", "shadow"], ["mov", "silentMoves", "silent moves"], ["esc", "slick", "slick"]]) {
  armorRows.push(W(`${key}Improved`, `Improved ${label}`, 0, { price: 15000, changes: [C(`skill:${skill}`, 10, "competence")], notes: "+10 competence." }));
  armorRows.push(W(`${key}Greater`, `Greater ${label}`, 0, { price: 33750, changes: [C(`skill:${skill}`, 15, "competence")], notes: "+15 competence." }));
}
for (const e of ENERGIES) {
  armorRows.push(W(`${e}Resistance`, `${cap(e)} resistance`, 0, { price: 18000, changes: [C(`resist${cap(e)}`, 10)], notes: `${cap(e)} resistance 10.` }));
  armorRows.push(W(`${e}ResistanceImproved`, `Improved ${e} resistance`, 0, { price: 42000, changes: [C(`resist${cap(e)}`, 20)], notes: `${cap(e)} resistance 20.` }));
  armorRows.push(W(`${e}ResistanceGreater`, `Greater ${e} resistance`, 0, { price: 66000, changes: [C(`resist${cap(e)}`, 30)], notes: `${cap(e)} resistance 30.` }));
  armorRows.push(W(`${e}Warding`, `${e === "electricity" ? "Lightning" : cap(e)} warding`, 6, { epic: true, changes: [C(`resist${cap(e)}`, 50)], notes: `${cap(e)} resistance 50.` }));
}
for (const [sr, bonus] of [[13, 2], [15, 3], [17, 4], [19, 5], [21, 6], [23, 7], [25, 8], [27, 9]]) {
  armorRows.push(W(`sr${sr}`, `${sr > 19 ? "Great spell" : "Spell"} resistance (${sr})`, bonus, { epic: sr > 19, changes: [C("sr", sr)], notes: `Spell resistance ${sr}.` }));
}
for (const [n, by, bonus] of [[10, "magic", 4], [15, "magic", 5], [5, "epic", 6], [10, "epic", 7]]) {
  armorRows.push(W(`greatInvuln${n}${by}`, `Great invulnerability (${n}/${by})`, bonus, { epic: true, changes: [C("dr", n, "", { note: by })], notes: `DR ${n}/${by}.` }));
}
armorRows.push(
  W("mindarmor", "Mindarmor", 0, { price: 24000, changes: [C("will", 3, "insight", { condition: "vs:mind-affecting,compulsion" })], notes: "+3 insight on Will saves against mind-affecting effects." }),
  W("quickness", "Quickness", 1, { changes: [C("landSpeed", 5)], notes: "+5 ft speed." }),
  W("gleaming", "Gleaming", 3, { changes: [C("concealment", 20)], notes: "Concealment (20%)." }),
  W("radiant", "Radiant", 4, { changes: ENERGIES.map((e) => C(`resist${cap(e)}`, 10)), notes: "Resistance 10 to all energy." }),
  W("floating", "Floating", 0, { price: 4000, changes: [C("skill:swm", 4, "circumstance")], notes: "+4 circumstance Swim." }),
);

export const ARMOR_ENHANCEMENTS = Object.freeze(armorRows);

export const BANE_TYPES = Object.freeze([
  "aberration", "animal", "construct", "dragon", "elemental", "fey", "giant", "humanoid", "magical beast",
  "monstrous humanoid", "ooze", "outsider", "plant", "undead", "vermin",
  "orc", "goblinoid", "dwarf", "elf", "human", "reptilian", "gnoll", "gnome", "halfling",
  "evil", "good", "chaotic", "lawful", "air", "earth", "fire", "water", "shapechanger", "aquatic",
]);

const BANE_ALIASES = { goblinoid: "goblinoid,goblin,hobgoblin,bugbear", reptilian: "reptilian,kobold,lizardfolk,troglodyte", elf: "elf,drow", dwarf: "dwarf,duergar" };
export const baneTags = (t) => BANE_ALIASES[t] || t;

export function enhancementPriceGp(bonus, { armor = false } = {}) {
  const n = Math.max(0, Math.floor(Number(bonus) || 0));
  if (n <= 0) return 0;
  return armor ? n * n * 1000 : n * n * 2000;
}

export function stackedEnhancementBonus(base, extras = []) {
  const numeric = Math.max(0, Math.floor(Number(base) || 0));
  const extra = extras.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row?.bonus ?? row) || 0)), 0);
  return Math.min(10, numeric + extra);
}

/** Market price of a set of abilities on top of a base enhancement, including flat-priced ones. */
export function abilitiesPriceGp(base, abilities = [], { armor = false } = {}) {
  const flat = abilities.reduce((s, a) => s + (Number((a.def || a).price) || 0), 0);
  return enhancementPriceGp(stackedEnhancementBonus(base, abilities.map((a) => a.def || a)), { armor }) + flat;
}

export function materialKeyFromName(name) {
  const text = String(name || "").toLowerCase();
  if (!text) return "";
  if (text.includes("adamantine") || text.includes("adamantium")) return "adamantine";
  if (text.includes("mithral") || text.includes("mithril")) return "mithral";
  if (text.includes("darkwood")) return "darkwood";
  if (text.includes("alchemical silver") || text.includes("alchemicalsilver") || text.includes("silvered")) return "alchemicalSilver";
  if (text.includes("cold iron") || text.includes("coldiron") || text.includes("cold-iron")) return "coldIron";
  if (text.includes("dragonhide") || text.includes("dragon hide")) return "dragonhide";
  return "";
}

/** Material of an item: the stored field first, then the name. */
export function itemMaterial(item) {
  const stored = String(item?.system?.material || "").trim();
  if (stored) {
    if (/^(none|steel|iron|wood|leather)$/i.test(stored)) return "";
    if (/^silver$/i.test(stored)) return "alchemicalSilver";
    return materialKeyFromName(stored);
  }
  const name = String(item?.name || "");
  return materialKeyFromName(name) || (item?.type === "weapon" && /^(?:\+\d+\s+)?(?:masterwork\s+)?silver\s+(?!flame)/i.test(name) ? "alchemicalSilver" : "");
}

export function lighterArmorType(type) {
  const t = String(type || "").toLowerCase();
  return t === "heavy" ? "medium" : t === "medium" ? "light" : t;
}

/**
 * Copy of armor data with the material's adjustments applied once.
 * Mithral keeps its stored armorType by default, because proficiency and class rules
 * lighten mithral themselves; pass `lightenType` to get the effective category.
 */
export function applyMaterialToArmor(system = {}, materialKey, { lightenType = false } = {}) {
  const next = { ...system };
  if (!materialKey) return next;
  if (next.materialApplied === materialKey) {
    if (lightenType && materialKey === "mithral") next.armorType = lighterArmorType(next.armorType) || next.armorType;
    return next;
  }
  let acp = armorCheckPenaltyBaseMagnitude(next);
  let asf = armorSpellFailurePercent(next);
  const shield = String(next.armorType || "").toLowerCase() === "shield";
  const weight = Math.max(0, Number(next.weight) || 0);
  if (materialKey === "mithral") {
    if (lightenType) next.armorType = lighterArmorType(next.armorType) || next.armorType;
    if (next.maxDex != null && next.maxDex !== "") next.maxDex = Math.floor(Number(next.maxDex) || 0) + 2;
    acp = Math.max(0, acp - 3);
    asf = Math.max(0, asf - 10);
    next.weight = weight / 2;
    next.masterwork = true;
  } else if (materialKey === "darkwood") {
    next.weight = weight / 2;
    acp = Math.max(0, acp - (shield ? 2 : 1));
    next.masterwork = true;
  } else if (materialKey === "adamantine" || materialKey === "dragonhide") {
    acp = Math.max(0, acp - 1);
    next.masterwork = true;
  } else {
    next.material = materialKey;
    return next;
  }
  next.checkPenalty = acp;
  next.acp = acp;
  next.arcaneSpellFailure = asf;
  next.spellFailure = asf;
  if ("armorCheckPenalty" in next) next.armorCheckPenalty = acp ? -acp : 0;
  next.material = materialKey;
  next.materialApplied = materialKey;
  return next;
}

/** DR granted by adamantine armor. */
export function adamantineDr(armorType) {
  return { light: 1, medium: 2, heavy: 3 }[String(armorType || "").toLowerCase()] || 0;
}

/* ---------------- Recognizing abilities ---------------- */

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function patternsFor(def) {
  const label = def.label.toLowerCase();
  const out = [label];
  const pre = /^(improved|greater|light|moderate|heavy) (.+)$/.exec(label);
  if (pre) out.push(`${pre[2]}, ${pre[1]}`, `${pre[2]} (${pre[1]})`, `${pre[2]} ${pre[1]}`);
  const sr = /^(?:great )?spell resistance \((\d+)\)$/.exec(label);
  if (sr) out.push(`power resistance (${sr[1]})`, `spell resistance ${sr[1]}`, `sr ${sr[1]}`, `sr (${sr[1]})`);
  const gi = /^great invulnerability \((.+)\)$/.exec(label);
  if (gi) out.push(`great invulnerability ${gi[1]}`);
  if (def.key === "shock") out.push("shocking");
  if (def.key === "dancing") out.push("everdancing");
  if (def.key === "icyBurst") out.push("frost burst");
  if (def.key === "shockingBurst") out.push("shock burst");
  if (def.key === "ghostTouch" || def.key === "ghostTouchArmor") out.push("ghost-touch");
  return out;
}

function compile(list) {
  const rows = [];
  for (const def of list) for (const p of patternsFor(def)) rows.push({ def, p });
  rows.sort((a, b) => b.p.length - a.p.length);
  return rows.map(({ def, p }) => ({ def, p, rx: new RegExp(`(^|[^a-z])${esc(p)}(?![a-z])`, "i") }));
}
const WEAPON_RX = compile(WEAPON_ENHANCEMENTS);
const ARMOR_RX = compile(ARMOR_ENHANCEMENTS);
// Words too common to read out of an arbitrary name unless it looks like magic gear.
const LOOSE = new Set(["speed", "distance", "wild", "shadow", "slick", "floating", "dread", "radiant", "gleaming", "collision", "animated", "seeking", "throwing", "returning", "bashing", "holy", "frost", "shock", "dancing", "quickness", "parrying", "corrosive", "flaming", "fortification", "blinding", "reflecting", "etherealness", "heartening"]);

export function abilityList(kind) {
  return kind === "armor" ? ARMOR_ENHANCEMENTS : WEAPON_ENHANCEMENTS;
}

export function abilityByKey(kind, key) {
  return abilityList(kind).find((d) => d.key === key) || null;
}

function normCreature(raw) {
  let t = String(raw || "").toLowerCase().replace(/dwarves/g, "dwarf").replace(/elves/g, "elf").replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/s$/, (m) => (/(?:ss|us)$/.test(t) ? m : ""));
  if (t === "goblin") return "goblinoid";
  if (t === "kobold") return "reptilian";
  const parts = t.split(" ");
  if (BANE_TYPES.includes(t)) return t;
  if (["humanoid", "outsider"].includes(parts[0]) && BANE_TYPES.includes(parts[1])) return parts[1];
  if (["humanoid", "outsider"].includes(parts[1]) && BANE_TYPES.includes(parts[0])) return parts[0];
  return "";
}

export function energyIn(text) {
  const t = String(text || "").toLowerCase();
  const m = /\b(acid|cold|frost|ice|electricity|electric|lightning|shock|fire|flame|sonic)\b/.exec(t)?.[1];
  if (!m) return "";
  return { frost: "cold", ice: "cold", electric: "electricity", lightning: "electricity", shock: "electricity", flame: "fire" }[m] || m;
}

/**
 * Find abilities named in free text.
 * @returns {Array<{ key, def, choice }>}
 */
export function findAbilities(text, kind = "weapon", { strict = false } = {}) {
  let rest = String(text || "").toLowerCase().replace(/[’]/g, "'");
  if (!rest.trim()) return [];
  const out = [];
  const add = (def, choice = "") => {
    if (!out.some((o) => o.key === def.key && o.choice === choice)) out.push({ key: def.key, def, choice });
  };
  if (kind === "weapon") {
    const multi = "(?:magical beasts?|monstrous humanoids?|(?:humanoids?|outsiders?)\\s*\\([a-z]+\\)|(?:evil|good|lawful|chaotic|air|earth|fire|water)\\s+outsiders?|[a-z]+)";
    rest = rest.replace(new RegExp(`\\b(bane|dread)\\s*[(:]\\s*([^),]+(?:\\))?\\)?)\\)?`, "g"), (all, w, c) => {
      const choice = normCreature(c) || c.replace(/[()]/g, "").trim();
      add(abilityByKey("weapon", w), choice);
      return " ";
    });
    rest = rest.replace(new RegExp(`\\b${multi}[- ](bane|dread)\\b`, "g"), (all, w) => {
      const choice = normCreature(all.slice(0, all.length - w.length - 1));
      if (!choice) return all;
      add(abilityByKey("weapon", w), choice);
      return " ";
    });
  } else {
    rest = rest.replace(/\b(improved |greater )?(?:energy|elemental) resistance(?:,? (improved|greater))?\s*[(:]\s*([a-z]+)\s*\)?|\b(improved |greater )?(?:energy|elemental) resistance (acid|cold|fire|electricity|sonic)\b/g, (all, a, b, c, d, e) => {
      const energy = energyIn(c || e);
      if (!energy) return all;
      const tier = String(a || b || d || "").trim();
      add(abilityByKey("armor", `${energy}Resistance${tier ? cap(tier) : ""}`));
      return " ";
    });
  }
  for (const { def, rx } of kind === "armor" ? ARMOR_RX : WEAPON_RX) {
    if (!rx.test(rest)) continue;
    if (strict && LOOSE.has(def.key) && !(kind === "armor" && new RegExp(`\\bof ${esc(def.label.toLowerCase())}\\b`).test(rest))) continue;
    rest = rest.replace(rx, "$1 ");
    add(def);
  }
  return out;
}

/** One ability from an enhancement item's name. */
export function abilityFromName(name, kind = "weapon") {
  const clean = String(name || "").replace(/\s*\((?:weapon|armor|shield)(?: ability)?\)\s*$/i, "").replace(/^(?:weapon|armor|shield)(?: ability)?:\s*/i, "");
  return findAbilities(clean, kind)[0] || null;
}

export function propertiesText(p) {
  if (!p) return "";
  if (typeof p === "string") return p;
  if (Array.isArray(p)) return p.join(", ");
  return Object.entries(p).filter(([, v]) => v).map(([k]) => k).join(", ");
}

const truthy = (v) => v === true || v === "true";

/**
 * Every special ability on a weapon or armor item.
 * Sources: attached list (system.gearAbilities), properties text, infusion statuses, flags, and the name.
 */
export function itemAbilities(item, extraText = "") {
  const kind = item?.type === "armor" ? "armor" : item?.type === "weapon" ? "weapon" : "";
  if (!kind) return [];
  const s = item.system || {};
  if (kind === "weapon" && (s.weaponType === "natural" || truthy(s.natural))) return [];
  const out = [];
  const add = (row, from) => {
    if (!row?.def) return;
    if (row.key === "fortification" && row.choice) {
      const tier = abilityByKey("armor", `fortification${cap(row.choice)}`);
      if (tier) row = { key: tier.key, def: tier, choice: "" };
    }
    const same = out.find((o) => o.key === row.key && (o.choice === row.choice || !o.choice || !row.choice));
    if (same) {
      if (!same.choice && row.choice) same.choice = row.choice;
      return;
    }
    out.push({ key: row.key, def: row.def, choice: row.choice || "", from, extraDamage: row.extraDamage || "" });
  };
  const stored = Array.isArray(s.gearAbilities) ? s.gearAbilities : Object.values(s.gearAbilities || {});
  for (const row of stored) {
    if (!row) continue;
    const def = abilityByKey(kind, row.key) || abilityFromName(row.label || row.key, kind)?.def;
    if (def) add({ key: def.key, def, choice: String(row.choice || "").toLowerCase() }, "attached");
    else if (row.label || row.key) {
      const custom = { key: row.key || row.label, label: row.label || row.key, bonus: Number(row.bonus) || 0, extraDamage: row.extraDamage || "", custom: true };
      add({ key: custom.key, def: custom, extraDamage: custom.extraDamage }, "attached");
    }
  }
  const ignored = new Set(Array.isArray(s.gearIgnored) ? s.gearIgnored : []);
  const auto = (row, from) => { if (!ignored.has(row.key)) add(row, from); };
  for (const row of findAbilities(propertiesText(s.properties), kind)) auto(row, "properties");
  if (extraText) for (const row of findAbilities(extraText, kind)) auto(row, "specific");
  for (const st of Array.isArray(s.statuses) ? s.statuses : []) {
    if (st?.choice) for (const row of findAbilities(st.choice, kind)) add(row, "infusion");
  }
  if (kind === "weapon") {
    if (truthy(s.keen)) auto({ key: "keen", def: abilityByKey("weapon", "keen") }, "flag");
    if (truthy(s.returning)) auto({ key: "returning", def: abilityByKey("weapon", "returning") }, "flag");
  }
  const name = extraText === null ? "" : String(item.name || "");
  const magic = Number(s.effectiveEnhancement ?? s.enhancement) > 0 || truthy(s.magic) || /\+\d/.test(name);
  for (const row of findAbilities(name, kind, { strict: !magic })) auto(row, "name");
  return out;
}

export function abilityLabel(row) {
  const label = row.def?.label || row.label || row.key;
  return row.choice ? `${label} (${row.choice})` : label;
}

/** Parse "+1d6 fire" or "2d6 vs evil" into an extra damage row. */
export function parseExtraDamage(text, label = "Extra") {
  const m = /\+?\s*(\d*d\d+(?:\s*\+\s*\d+)?|\d+)\s*(?:points? of\s*)?([a-z]*)\s*(?:damage)?\s*(?:(?:vs\.?|versus|against)\s+([a-z ]+))?/i.exec(String(text || ""));
  if (!m) return null;
  const word = (m[2] || "").toLowerCase();
  const row = { formula: m[1].replace(/\s+/g, ""), type: ["vs", "versus", "against", "damage", "extra"].includes(word) ? "" : word, label };
  const vs = m[3] || /(?:vs\.?|versus|against)\s+([a-z ]+)/i.exec(String(text))?.[1];
  if (vs) row.vs = baneTags(normCreature(vs) || vs.trim().toLowerCase());
  return row;
}
