/**
 * Character advancement rules: ability increases, feat slots, repeatable feats,
 * epic attack and save bonuses, and racial Hit Dice.
 *
 * Persistent choices live in system.rules.progression:
 *   epic: { off, order: [classKey, ...] }
 *   racial: { saves: "auto"|"on"|"off", good: "fort,ref", hitDie, hpApplied }
 *   abilityIncreases: { str, dex, ... }   increases granted by the character wizard
 */

import { CTSDND35 } from "./config.mjs";
import { resolveClassCombatProgression } from "./combat-rules.mjs";
import { isRepeatableChoiceFeat } from "./feat-choices.mjs";
import { findRegisteredRace, racialProfile } from "./racial-traits.mjs";
import { castingKey, classText, isPrestigeClass, plainText } from "./progression-casting.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const lower = (v) => String(v ?? "").trim().toLowerCase();
const SAVES = ["fort", "ref", "will"];
export const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

/* ------------------------------------------------------------ ability increases */

export function isAbilityIncreaseLevel(level) {
  const l = int(level);
  return l > 0 && l % 4 === 0;
}

/** Ability increases earned by reaching `level`. */
export function abilityIncreasesByLevel(level) {
  return Math.max(0, Math.floor(int(level) / 4));
}

/** Clean a { ability: points } map so it spends no more than `budget`. */
export function clampAbilityIncreases(map, budget) {
  const out = {};
  let left = Math.max(0, int(budget));
  for (const key of ABILITY_KEYS) {
    const n = Math.min(left, Math.max(0, int(map?.[key])));
    if (n) out[key] = n;
    left -= n;
  }
  return out;
}

export function sumAbilityIncreases(map) {
  return ABILITY_KEYS.reduce((s, k) => s + Math.max(0, int(map?.[k])), 0);
}

/* ------------------------------------------------------------ feats */

const SRD_REPEATABLE = new Set(["ability focus", "additional magic item space", "armor skin", "automatic quicken spell", "automatic silent spell", "automatic still spell", "blinding speed", "bonus domain", "chain power", "damage reduction", "devastating critical", "efficient item creation", "empower spell-like ability", "energy resistance", "energy substitution", "enhance spell", "epic expanded knowledge", "epic inspiration", "epic prowess", "epic psionic focus", "epic skill focus", "epic spell focus", "epic toughness", "epic weapon focus", "epic weapon specialization", "exotic weapon proficiency", "expanded knowledge", "extended life span", "extra music", "extra turning", "familiar spell", "fast healing", "great charisma", "great constitution", "great dexterity", "great intelligence", "great smiting", "great strength", "great wisdom", "greater spell focus", "greater weapon focus", "greater weapon specialization", "group inspiration", "improved alignment-based casting", "improved arrow of death", "improved critical", "improved darkvision", "improved death attack", "improved favored enemy", "improved low-light vision", "improved manifestation", "improved metamagic", "improved metapsionics", "improved natural armor", "improved psicrystal", "improved sneak attack", "improved spell capacity", "improved spell resistance", "improved stunning fist", "instant reload", "martial weapon proficiency", "metamorphic transfer", "multispell", "open minded", "overwhelming critical", "penetrate damage reduction", "permanent emanation", "power critical", "power knowledge", "psicrystal power", "psionic talent", "quicken spell-like ability", "ranged inspiration", "rapid reload", "self-concealment", "skill focus", "spell focus", "spell knowledge", "spell stowaway", "spontaneous domain access", "spontaneous spell", "tenacious magic", "toughness", "weapon focus", "weapon specialization"]);

const REPEAT_RE = /(?:gain|take|select|acquire|choose|get|learn) (?:this feat|it|[a-z' -]{2,40}?) (?:multiple times|more than once)|(?:feat|it) (?:can|may) be (?:taken|gained|selected|acquired|chosen) (?:multiple times|more than once)|multiple times[.;,]? (?:its|the) effects (?:stack|are cumulative)/i;
const NO_REPEAT_RE = /(?:cannot|can't|can not|may not|never|unable to) (?:be )?(?:gain|take|select|acquire|choose|get|taken|gained|selected|acquired|chosen)[a-z' -]{0,30}(?:multiple times|more than once)/i;

/** True when a feat may be taken more than once. Accepts a name or a feat-like object. */
export function isRepeatableFeat(feat) {
  const name = typeof feat === "string" ? feat : feat?.name;
  if (isRepeatableChoiceFeat(name)) return true;
  const n = lower(name);
  if (SRD_REPEATABLE.has(n)) return true;
  if (!feat || typeof feat !== "object") return false;
  if (feat.repeatable === true || feat.system?.repeatable === true) return true;
  const raw = classText(feat.system || feat);
  if (!raw || !/multiple times|more than once/i.test(raw)) return false;
  const text = plainText(raw);
  return REPEAT_RE.test(text) && !NO_REPEAT_RE.test(text);
}

/** True for a class feature that grants a feat pick. */
export function isBonusFeatFeature(name) {
  const n = lower(name);
  return /\bbonus (?:[a-z-]+ ){0,2}feats?\b/.test(n) && !/\b(?:lose|lost|instead of)\b/.test(n);
}

/** Imported classes often list the same bonus feat twice at one level, so count each level once. */
export function countBonusFeats(features) {
  const seen = new Set();
  let count = 0;
  for (const f of features || []) {
    if (!isBonusFeatFeature(typeof f === "string" ? f : f?.name)) continue;
    if (f?.level !== undefined) {
      if (seen.has(f.level)) continue;
      seen.add(f.level);
    }
    count++;
  }
  return count;
}

/** Feat picks owed at one level-up. */
export function levelUpFeatSlots({ general = false, features = [] } = {}) {
  return (general ? 1 : 0) + countBonusFeats(features);
}

/* ------------------------------------------------------------ epic */

export function epicBonuses(totalLevel) {
  const over = Math.max(0, int(totalLevel) - 20);
  return { levels: over, attack: Math.ceil(over / 2), save: Math.floor(over / 2) };
}

function classRow(doc) {
  const prog = resolveClassCombatProgression(doc?.name, doc?.system || {});
  return { key: castingKey(doc?.name), name: doc?.name || "", level: Math.max(0, int(doc?.system?.level)), prog, prestige: isPrestigeClass(doc) };
}

/**
 * Split class levels into the 20 that build base attack and saves and the epic remainder.
 * Levels past 20 come off the last classes: the recorded order first, then prestige classes, then item order.
 */
export function preEpicLevels(classes, { gestalt = false, order = [] } = {}) {
  const rows = (classes || []).map(classRow).filter((r) => r.level > 0);
  const total = gestalt ? Math.max(0, ...rows.map((r) => r.level)) : rows.reduce((s, r) => s + r.level, 0);
  if (gestalt || total <= 20) return { total, rows: rows.map((r) => ({ ...r, base: Math.min(20, r.level) })) };
  const rank = (r, i) => {
    const at = Array.isArray(order) ? order.indexOf(r.key) : -1;
    return at >= 0 ? 1000 + at : (r.prestige ? 500 : 0) + i;
  };
  const sorted = rows.map((r, i) => ({ r, k: rank(r, i) })).sort((a, b) => a.k - b.k).map((x) => x.r);
  let left = 20;
  for (const r of sorted) {
    r.base = Math.min(left, r.level);
    left -= r.base;
  }
  return { total, rows };
}

function sumBase(rows, pick, fractional) {
  let bab = 0;
  const saves = { fort: 0, ref: 0, will: 0 };
  const good = {};
  for (const r of rows) {
    const l = pick(r);
    if (l <= 0) continue;
    const b = r.prog.bab;
    bab += fractional ? (b === "high" ? l : b === "low" ? l / 2 : (l * 3) / 4) : (CTSDND35.babProgression[b] || CTSDND35.babProgression.med)[Math.min(l, 20) - 1] || 0;
    for (const k of SAVES) {
      const high = r.prog.saves?.[k] === "high";
      if (high) good[k] = true;
      saves[k] += fractional ? (high ? l / 2 : l / 3) : CTSDND35.saveProgression[high ? "high" : "low"][Math.min(l, 20) - 1] || 0;
    }
  }
  if (fractional) {
    bab = Math.floor(bab);
    for (const k of SAVES) saves[k] = Math.floor(saves[k]) + (good[k] ? 2 : 0);
  }
  return { bab, saves };
}

/** Epic bonuses plus the correction that removes base progression earned past 20th level. */
export function epicAdjustment(classes, { gestalt = false, fractional = false, order = [] } = {}) {
  const { total, rows } = preEpicLevels(classes, { gestalt, order });
  const bonus = epicBonuses(total);
  const out = { ...bonus, total, babDelta: 0, saveDelta: { fort: 0, ref: 0, will: 0 } };
  if (!bonus.levels || gestalt) return out;
  const raw = sumBase(rows, (r) => r.level, fractional);
  const capped = sumBase(rows, (r) => r.base, fractional);
  out.babDelta = capped.bab - raw.bab;
  for (const k of SAVES) out.saveDelta[k] = capped.saves[k] - raw.saves[k];
  return out;
}

/* ------------------------------------------------------------ racial Hit Dice */

/** [hit die, BAB, good saves] by creature type. Types with a choice use the usual default. */
export const CREATURE_TYPE_HD = {
  aberration: [8, "med", "will"],
  animal: [8, "med", "fort,ref"],
  construct: [10, "med", ""],
  dragon: [12, "high", "fort,ref,will"],
  elemental: [8, "med", "fort"],
  fey: [6, "low", "ref,will"],
  giant: [8, "med", "fort"],
  humanoid: [8, "med", "ref"],
  "magical beast": [10, "high", "fort,ref"],
  "monstrous humanoid": [8, "high", "ref,will"],
  ooze: [10, "med", ""],
  outsider: [8, "high", "fort,ref,will"],
  plant: [8, "med", "fort"],
  undead: [12, "low", "will"],
  vermin: [8, "med", "fort"],
};
const TYPE_NAMES = Object.keys(CREATURE_TYPE_HD).sort((a, b) => b.length - a.length);

export function creatureTypeKey(text) {
  const t = lower(text);
  if (!t) return "";
  return TYPE_NAMES.find((k) => new RegExp(`\\b${k}s?\\b`).test(t)) || "";
}

const goodSave = (hd) => 2 + Math.floor(hd / 2);
const poorSave = (hd) => Math.floor(hd / 3);

/** Parse "begins with two levels of humanoid, which provide 2d8 Hit Dice ... Fort +3, Ref +0, and Will +0". */
export function parseRacialHitDice(raw) {
  const text = plainText(raw);
  const m = text.match(/levels? of ([a-z ]{3,30}?),? which (?:provides?|grants?)[^.]*?(\d+)\s*d\s*(\d+)[^.]*\.?/i)
    || text.match(/racial hit dice[^.]*?(\d+)\s*d\s*(\d+)[^.]*/i);
  if (!m) return null;
  const full = m.length === 4;
  const hd = int(full ? m[2] : m[1]);
  const die = int(full ? m[3] : m[2]);
  const type = creatureTypeKey(full ? m[1] : m[0]);
  const babM = m[0].match(/base attack bonus of \+?(\d+)/i);
  const saves = {};
  for (const [k, re] of [["fort", /fort(?:itude)?\s*\+?(\d+)/i], ["ref", /ref(?:lex)?\s*\+?(\d+)/i], ["will", /will\s*\+?(\d+)/i]]) {
    const s = m[0].match(re);
    if (s) saves[k] = int(s[1]);
  }
  const good = Object.keys(saves).length === 3 ? SAVES.filter((k) => saves[k] >= goodSave(hd)).join(",") : null;
  let bab = "";
  if (babM && hd > 0) {
    const v = int(babM[1]);
    bab = ["med", "high", "low"].find((p) => CTSDND35.babProgression[p][Math.min(hd, 20) - 1] === v) || "";
  }
  return { hd, die, type, bab, good, saves: good === null ? null : saves };
}

/** Racial Hit Dice facts for a race. */
export function racialHitDiceProfile({ hd = 0, race = "", raceDef = null, creatureType = "", items = [], choice = {} } = {}) {
  const n = Math.max(0, int(hd));
  if (!n) return null;
  const def = raceDef || findRegisteredRace(race);
  const profile = racialProfile(race, def);
  let parsed = null;
  for (const t of profile.traits || []) {
    if (/hit dice/i.test(`${t.name} ${t.description}`)) parsed = parseRacialHitDice(`${t.name}: ${t.description}`);
    if (parsed) break;
  }
  if (!parsed && def?.description) parsed = parseRacialHitDice(def.description);
  if (!parsed) {
    for (const item of items || []) {
      if (item?.type === "feature" && /racial hit dice/i.test(item.name || "")) parsed = parseRacialHitDice(`Racial Hit Dice: ${classText(item.system)}`);
      if (parsed) break;
    }
  }
  const type = parsed?.type || creatureTypeKey(creatureType) || creatureTypeKey(profile.identity?.creatureType) || "humanoid";
  const [die, bab, typeGood] = CREATURE_TYPE_HD[type];
  const chosen = typeof choice?.good === "string" && choice.good !== "" ? choice.good : null;
  const good = (chosen ?? parsed?.good ?? typeGood).split(",").map(lower).filter((k) => SAVES.includes(k));
  const saves = {};
  for (const k of SAVES) {
    saves[k] = chosen === null && parsed?.saves && parsed.hd === n ? parsed.saves[k] : good.includes(k) ? goodSave(n) : poorSave(n);
  }
  const hitDie = int(choice?.hitDie) || parsed?.die || die;
  return { hd: n, type, hitDie, bab: parsed?.bab || bab, good, saves };
}

/** HP from racial Hit Dice. Dice are averaged because the first class level is already maximized. */
export function racialHitDiceHp(profile, conMod = 0, { maximizeFirst = false } = {}) {
  if (!profile) return 0;
  const mod = profile.type === "undead" || profile.type === "construct" ? 0 : int(conMod);
  let total = 0;
  for (let i = 0; i < profile.hd; i++) {
    const base = i === 0 && maximizeFirst ? profile.hitDie : Math.floor(profile.hitDie / 2) + 1;
    total += Math.max(1, base + mod);
  }
  return total;
}

/**
 * Whether racial saves should be added. In auto mode a misc save bonus that already
 * covers the racial amount is read as a manual entry.
 */
export function racialSavesApply(profile, savingThrows = {}, mode = "auto") {
  if (!profile || mode === "off") return { apply: false, manual: false };
  if (mode === "on") return { apply: true, manual: false };
  const keys = SAVES.filter((k) => profile.saves[k] > 0);
  const manual = keys.length > 0 && keys.every((k) => int(savingThrows[k]?.bonus) >= profile.saves[k]);
  return { apply: !manual, manual };
}

/** Classes that count toward the multiclass XP penalty. */
export function xpPenaltyClasses(classItems) {
  return (classItems || []).filter((c) => !isPrestigeClass(c)).map((c) => ({ name: c.name, level: c.system?.level || 0 }));
}
