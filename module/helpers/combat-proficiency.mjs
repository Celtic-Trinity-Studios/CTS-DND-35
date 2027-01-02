/**
 * Weapon and armor proficiency derived from classes, feats, and race.
 * Penalties apply only when every class on the sheet has known proficiencies.
 */

import { SRD_WEAPON_CATALOG } from "./srd-weapon-catalog.mjs";
import { normalizeWeaponKey } from "./weapon-mode.mjs";
import { armorCheckPenaltyMagnitude } from "./item-status.mjs";
import { BASE_WEAPONS, specificArms } from "./gear-arms.mjs";
import { applyMaterialToArmor, itemMaterial } from "./enhancements-materials.mjs";
import { catalogKeyFor, combatState, int, isUnarmedWeapon, plainText, truthy } from "./combat-traits.mjs";

const EXTRA = { net: "exotic", shuriken: "exotic" };
const ALL_KEYS = [...Object.keys(SRD_WEAPON_CATALOG), ...Object.keys(EXTRA)];
const categoryOf = (key) => SRD_WEAPON_CATALOG[key]?.weaponType || EXTRA[key] || "";

const P = (weapons, armor = [], list = []) => ({ weapons, armor, list });
const FULL = ["light", "medium", "heavy", "shield"];
const MARTIAL = ["simple", "martial"];
const BOWS = ["shortbow", "composite shortbow"];
const XBOWS = ["light crossbow", "heavy crossbow"];
const ASSASSIN = [...XBOWS, "hand crossbow", "dagger", "punching dagger", "dart", "rapier", "sap", ...BOWS, "short sword"];

const CLASSES = {
  barbarian: P(MARTIAL, ["light", "medium", "shield"]),
  bard: P(["simple"], ["light", "shield"], ["longsword", "rapier", "sap", "short sword", ...BOWS, "whip"]),
  cleric: P(["simple"], FULL),
  druid: P([], ["light", "medium", "shield"], ["club", "dagger", "dart", "quarterstaff", "scimitar", "sickle", "shortspear", "sling", "spear"]),
  fighter: P(MARTIAL, [...FULL, "tower"]),
  monk: P([], [], ["club", ...XBOWS, "dagger", "handaxe", "javelin", "kama", "nunchaku", "quarterstaff", "sai", "shuriken", "siangham"]),
  paladin: P(MARTIAL, FULL),
  ranger: P(MARTIAL, ["light", "shield"]),
  rogue: P(["simple"], ["light"], ["hand crossbow", "rapier", "sap", ...BOWS, "short sword"]),
  sorcerer: P(["simple"]),
  wizard: P([], [], ["club", "dagger", ...XBOWS, "quarterstaff"]),
  adept: P(["simple"]),
  aristocrat: P(MARTIAL, FULL),
  commoner: P(["simple"]),
  expert: P(["simple"], ["light"]),
  warrior: P(MARTIAL, FULL),
  "psychic warrior": P(MARTIAL, FULL),
  wilder: P(["simple"], ["light", "shield"]),
  soulknife: P(["simple"], ["light", "shield"]),
  assassin: P([], ["light"], ASSASSIN),
  shadowdancer: P([], ["light"], [...ASSASSIN, "club", "light mace", "heavy mace", "morningstar", "quarterstaff"]),
  blackguard: P(MARTIAL, FULL),
  "dwarven defender": P(MARTIAL, FULL),
  "arcane archer": P(MARTIAL, ["light", "medium", "shield"]),
  duelist: P(MARTIAL),
};
for (const k of ["arcane trickster", "archmage", "dragon disciple", "eldritch knight", "hierophant", "horizon walker", "loremaster", "mystic theurge", "thaumaturgist"]) CLASSES[k] = P([]);

const DEITY_WEAPONS = {
  boccob: "quarterstaff", "corellon larethian": "longbow", ehlonna: "longbow", erythnul: "morningstar", fharlanghn: "quarterstaff",
  "garl glittergold": "battleaxe", gruumsh: "spear", heironeous: "longsword", hextor: "heavy flail", kord: "greatsword",
  kurtulmak: "spear", lolth: "whip", moradin: "warhammer", nerull: "scythe", "obad-hai": "quarterstaff", olidammara: "rapier",
  pelor: "heavy mace", "st. cuthbert": "heavy mace", vecna: "dagger", "wee jas": "dagger", yondalla: "short sword",
};

function sectionText(system) {
  const raw = typeof system?.description === "string" ? system.description : String(system?.description?.value || "");
  const m = /weapon and armou?r proficienc(?:y|ies)\s*(?:<\/[^>]+>)?\s*:?\s*(?:<\/[^>]+>)?/i.exec(raw.replace(/topic='[^']*'/gi, ""));
  if (!m) return "";
  const rest = raw.replace(/topic='[^']*'/gi, "").slice(m.index + m[0].length, m.index + m[0].length + 1500);
  const cut = rest.search(/<div|<h\d|<b>[^<]{2,50}:<\/b>|<strong>[^<]{2,50}:<\/strong>/i);
  return plainText(cut > 0 ? rest.slice(0, cut) : rest).slice(0, 900);
}

function weaponsNamedIn(text) {
  const t = ` ${text.toLowerCase().replace(/shortsword/g, "short sword").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ")} `;
  const out = new Set();
  for (const key of ALL_KEYS) if (new RegExp(` ${key}s? `).test(t)) out.add(key);
  if (/ crossbows? /.test(t)) {
    if (/ hand /.test(t)) out.add("hand crossbow");
    if (/ light /.test(t) || !/ heavy | hand /.test(t)) out.add("light crossbow");
    if (/ heavy /.test(t) || !/ light | hand /.test(t)) out.add("heavy crossbow");
  }
  if (/ maces? /.test(t)) { out.add("light mace"); out.add("heavy mace"); }
  if (out.has("shortbow")) out.add("composite shortbow");
  if (out.has("longbow")) out.add("composite longbow");
  return [...out];
}

const cache = new Map();

/** Parse a "Weapon and Armor Proficiency" paragraph. Returns null when unclear. */
export function parseProficiencyText(text) {
  const t = String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (/(?:gain|gains|receive|receives) no (?:additional |new )?proficienc/.test(t) || /(?:do|does) not gain (?:any )?(?:additional |new )?(?:weapon or armor )?proficienc/.test(t)) return P([]);
  const sentences = t.split(/(?<=\.)\s+/).filter((s) => /proficien|skilled|trained/.test(s));
  if (!sentences.length) return null;
  const weapons = new Set();
  const armor = new Set();
  const list = new Set();
  let anyWeapon = false;
  for (const s of sentences) {
    const positive = s.replace(/\b(?:but |and )?(?:(?:is|are|do|does) )?not (?:proficient )?(?:with|in|gain)\b.*$/, "")
      .replace(/\b(?:but|nor) (?:with )?(?:no|not|any)\b.*$/, "").replace(/\bnor\b.*$/, "")
      .replace(/\bgains? no\b.*$/, "");
    if (!positive.trim()) continue;
    if (/\bone (?:simple|martial|exotic)? ?weapon\b|\bany (?:one|two|three)\b|\bof (?:his|her|their|your) choice\b|favou?red weapon/.test(positive)) return null;
    if (/simple/.test(positive) && /weapon/.test(positive)) { weapons.add("simple"); anyWeapon = true; }
    if (/martial/.test(positive) && /weapon/.test(positive)) { weapons.add("martial"); anyWeapon = true; }
    if (/all (?:types of )?armou?r|armou?r of all types|all armou?r types/.test(positive)) ["light", "medium", "heavy"].forEach((a) => armor.add(a));
    const armorPart = positive.match(/(?:light|medium|heavy)[^.;]{0,40}?armou?r|armou?r \([^)]*\)/g)?.join(" ") || "";
    for (const a of ["light", "medium", "heavy"]) if (armorPart.includes(a)) armor.add(a);
    if (/shields?/.test(positive)) {
      armor.add("shield");
      if (/including tower|all shields/.test(positive)) armor.add("tower");
    }
    for (const w of weaponsNamedIn(positive.replace(/(?:light|medium|heavy)(?:,? (?:and |or )?(?:light|medium|heavy))* armou?r/g, ""))) { list.add(w); anyWeapon = true; }
  }
  if (!anyWeapon) return null;
  return P([...weapons], [...armor], [...list]);
}

export function classProficiency(item) {
  const key = String(item?.name || "").trim().toLowerCase();
  if (CLASSES[key]) return CLASSES[key];
  const desc = item?.system?.description;
  const len = typeof desc === "string" ? desc.length : String(desc?.value || "").length;
  const id = `${key}|${len}`;
  if (!cache.has(id)) cache.set(id, parseProficiencyText(sectionText(item?.system)));
  return cache.get(id);
}

function choiceOf(item) {
  return String(item.system?.selection || /\(([^)]+)\)\s*$/.exec(String(item.name || ""))?.[1] || "").trim();
}

/** Everything this actor is proficient with. */
export function proficiencyProfile(actor, system = actor?.system || {}) {
  const items = [...(actor?.items ?? [])];
  const state = combatState(system);
  const weapons = new Set();
  const armor = new Set();
  const list = new Set();
  const unknown = [];
  let granted = false;
  const add = (p) => {
    p.weapons.forEach((w) => weapons.add(w));
    p.armor.forEach((a) => armor.add(a));
    p.list.forEach((w) => list.add(w));
  };
  const addNamed = (name, fallback) => {
    const key = catalogKeyFor(name);
    if (key) list.add(key);
    else if (fallback) weapons.add(fallback);
  };

  for (const item of items) {
    if (item?.type !== "class" || int(item.system?.level) <= 0) continue;
    const p = classProficiency(item);
    if (!p) { unknown.push(item.name); continue; }
    if (p.weapons.length || p.list.length) granted = true;
    add(p);
  }
  for (const item of items) {
    const name = String(item?.name || "").trim().toLowerCase();
    if (item?.type === "feature" && String(item.system?.featureType || "").toLowerCase() === "domain" && /^war\b/.test(name)) {
      const w = DEITY_WEAPONS[String(system.details?.deity || "").trim().toLowerCase()];
      if (w) list.add(w); else weapons.add("martial");
      continue;
    }
    if (item?.type !== "feat" && item?.type !== "feature") continue;
    if (/^simple weapon proficiency/.test(name)) weapons.add("simple");
    else if (/^martial weapon proficiency/.test(name)) addNamed(choiceOf(item), "martial");
    else if (/^exotic weapon proficiency/.test(name)) addNamed(choiceOf(item), "exotic");
    else if (/^armou?r proficiency/.test(name)) {
      const tier = /heavy|medium|light/.exec(name)?.[0];
      if (!tier || tier === "heavy") ["light", "medium", "heavy"].forEach((a) => armor.add(a));
      else if (tier === "medium") ["light", "medium"].forEach((a) => armor.add(a));
      else armor.add("light");
    } else if (/^tower shield proficiency/.test(name)) { armor.add("shield"); armor.add("tower"); }
    else if (/^shield proficiency/.test(name)) armor.add("shield");
    else if (/^(?:greater |epic )?(?:weapon focus|weapon specialization|improved critical)/.test(name)) addNamed(choiceOf(item));
  }

  const race = String(system.details?.race || "").toLowerCase();
  if (/\belf\b|\belven\b/.test(race) && !/half/.test(race)) ["longsword", "rapier", "longbow", "composite longbow", ...BOWS].forEach((w) => list.add(w));
  if (weapons.has("martial")) {
    if (/dwarf|duergar/.test(race)) ["dwarven waraxe", "dwarven urgrosh"].forEach((w) => list.add(w));
    if (/gnome|svirfneblin/.test(race)) list.add("gnome hooked hammer");
    if (/\borc\b/.test(race)) list.add("orc double axe");
  }
  for (const extra of String(state.extraProficiencies || "").split(/[;\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    if (["simple", "martial", "exotic"].includes(extra)) weapons.add(extra);
    else if ([...FULL, "tower"].includes(extra)) armor.add(extra);
    else addNamed(extra);
  }

  const known = granted && !unknown.length;
  const eligible = actor?.type === "character" || (actor?.type === "npc" && truthy(state.proficiencyForNpc));
  const off = truthy(state.noProficiency);
  const profile = { known, unknown, off, eligible, active: known && eligible && !off, weapons: [...weapons], armor: [...armor], list: [...list], armorPenalty: 0, missing: [], gearArchery: false };
  if (profile.active) {
    for (const item of items) {
      if (item?.type === "armor" && truthy(item.system?.equipped) && !armorProficient(profile, item)) {
        profile.armorPenalty += Math.floor(armorCheckPenaltyMagnitude(wornArmor(item)));
        profile.missing.push(item.name);
      } else if (item?.type === "weapon" && !weaponProficient(profile, item)) profile.missing.push(item.name);
    }
  }
  return profile;
}

export function weaponProficient(profile, item) {
  if (!profile?.active || item?.type !== "weapon") return true;
  const s = item.system || {};
  if (s.weaponType === "natural" || truthy(s.natural) || truthy(s.spellLike) || isUnarmedWeapon(s, item.name)) return true;
  if (/touch/i.test(String(s.weaponSubtype || ""))) return true;
  if (/mind ?blade|soul ?blade/i.test(item.name || "")) return true;
  const arms = s.baseWeapon ? null : specificArms(item.name);
  const named = arms?.kind === "weapon" ? arms : null;
  const key = catalogKeyFor(s.baseWeapon || named?.base || "") || catalogKeyFor(item.name);
  if (!key || key === "gauntlet" || key === "unarmed strike") return true;
  if (profile.gearArchery && /bow$/.test(key) && !/crossbow/.test(key)) return true;
  const cat = s.baseWeapon && ["simple", "martial", "exotic"].includes(s.weaponType) ? s.weaponType
    : (named && (named.over?.cat || BASE_WEAPONS[named.base]?.cat)) || categoryOf(key);
  if (!cat) return true;
  return profile.weapons.includes(cat) || profile.list.includes(key);
}

/** Armor statistics after material and specific-item adjustments. */
function wornArmor(item) {
  let s = item.system || {};
  if (s.autoEffects === false || s.autoEffects === "false") return s;
  const arms = specificArms(item.name);
  const over = arms?.kind === "armor" && !s.category ? arms.over : null;
  if (over) {
    s = { ...s };
    if (over.type) s.armorType = over.type;
    if (over.acp != null) s.checkPenalty = s.acp = over.acp;
  }
  const mat = String(s.material || "").trim() ? itemMaterial(item) : arms?.material || itemMaterial(item);
  return mat ? applyMaterialToArmor(s, mat, { lightenType: true }) : s;
}

export function armorProficient(profile, item) {
  if (!profile?.active || item?.type !== "armor") return true;
  const s = wornArmor(item);
  const type = String(s.armorType || "").toLowerCase();
  const name = normalizeWeaponKey(item.name);
  if (/spikes|gauntlet|bracers/.test(name)) return true;
  if (type === "shield") return profile.armor.includes(/tower/.test(name) ? "tower" : "shield");
  if (!["light", "medium", "heavy"].includes(type)) return true;
  let tier = type;
  if (s === item.system && /mithr[ai]l/i.test(`${s.material || ""} ${name}`)) tier = tier === "heavy" ? "medium" : "light";
  return profile.armor.includes(tier);
}

export function describeProficiency(p) {
  const w = [...p.weapons.map((x) => `all ${x} weapons`), ...p.list.filter((k) => !p.weapons.includes(categoryOf(k)))];
  const a = p.armor.filter((x) => FULL.includes(x) && x !== "shield");
  const parts = [w.length ? w.join(", ") : "no weapons", a.length ? `${a.join(", ")} armor` : "no armor"];
  if (p.armor.includes("shield")) parts.push(p.armor.includes("tower") ? "all shields" : "shields");
  return parts.join("; ");
}
