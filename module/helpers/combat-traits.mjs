/**
 * Shared combat facts: weapon classification, sneak attack dice, uncanny dodge,
 * DR bypass terms, and attacker/defender state. No imports beyond leaf helpers,
 * so every combat helper can use it.
 */

import { normalizeWeaponKey } from "./weapon-mode.mjs";
import { SRD_WEAPON_CATALOG } from "./srd-weapon-catalog.mjs";
import { featureIsOn } from "./feature-toggles.mjs";

export const truthy = (v) => v === true || v === "true";
export const int = (v) => Math.trunc(Number(v) || 0);
const sysOf = (a) => a?.system ?? a ?? {};
const itemsOf = (a) => (a?.items ? [...a.items] : []);

export function plainText(value) {
  const raw = typeof value === "string" ? value : String(value?.value ?? "");
  return raw.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

export function featKey(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function conditionOn(actorOrSystem, key) {
  const c = sysOf(actorOrSystem).details?.status?.conditions;
  return truthy(c?.[key]) || Boolean(actorOrSystem?.statuses?.has?.(key));
}

export function combatState(actorOrSystem) {
  return sysOf(actorOrSystem).rules?.combat || {};
}

/** Stable id used to remember a specific opponent. */
export function actorKey(actor) {
  return String(actor?.uuid || actor?.id || actor?._id || "");
}

/* ---------------- Weapons ---------------- */

const LIGHT = ["gauntlet", "unarmed strike", "dagger", "punching dagger", "spiked gauntlet", "light mace", "sickle", "throwing axe",
  "light hammer", "handaxe", "hand axe", "kukri", "light pick", "sap", "light shield", "spiked armor", "armor spikes",
  "light spiked shield", "spiked light shield", "short sword", "shortsword", "kama", "nunchaku", "sai", "siangham", "wakizashi", "wakazashi"];
const LIGHT_RX = new RegExp(`\\b(?:${LIGHT.join("|")}|unarmed)\\b`);
const FINESSE_RX = /\b(?:rapier|spiked chain|whip|elven thinblade)\b/;
const MONK_RX = /\b(?:kama|nunchaku|quarterstaff|sai|shuriken|siangham|jitte)\b/;
const CATALOG_KEYS = Object.keys(SRD_WEAPON_CATALOG).sort((a, b) => b.length - a.length);

function weaponKey(name) {
  return normalizeWeaponKey(String(name || "").replace(/\([^)]*\)/g, " "));
}

export function nameIsLightWeapon(name) {
  return LIGHT_RX.test(weaponKey(name));
}
export function nameIsFinesseWeapon(name) {
  const key = weaponKey(name);
  return LIGHT_RX.test(key) || FINESSE_RX.test(key);
}
export function isUnarmedWeapon(system = {}, name = "") {
  return system?.weaponType === "unarmed" || /\bunarmed\b/i.test(String(name || ""));
}
export function isMonkWeapon(system = {}, name = "") {
  return isUnarmedWeapon(system, name) || MONK_RX.test(weaponKey(name)) || /\bmonk\b/i.test(propsText(system));
}
/** A melee weapon flagged as throwable (daggers and spears on some monsters). */
export function isThrowableMelee(system = {}) {
  return truthy(system?.thrown) && String(system.weaponSubtype || "").toLowerCase() === "melee" && !truthy(system.breathWeapon);
}
export function propsText(system = {}) {
  const p = system?.properties;
  if (!p) return "";
  if (typeof p === "string") return p;
  if (Array.isArray(p)) return p.join(" ");
  return Object.entries(p).filter(([, v]) => v).map(([k]) => k).join(" ");
}

/** Catalog key for a weapon name, also inside longer names ("+1 flaming longsword"). */
export function catalogKeyFor(name) {
  let key = weaponKey(name).replace(/\bshortsword\b/, "short sword").replace(/\bhand axe\b/, "handaxe");
  if (SRD_WEAPON_CATALOG[key]) return key;
  if (key === "net" || key === "shuriken") return key;
  return CATALOG_KEYS.find((k) => new RegExp(`\\b${k}\\b`).test(key)) || "";
}

/* ---------------- DR bypass ---------------- */

export function normalizeBypassTerm(term) {
  let t = String(term || "").toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/coldiron/g, "cold iron").replace(/alchemical ?silver|silvered/g, "silver").replace(/adamantium/g, "adamantine");
  return t;
}

/* ---------------- Class features ---------------- */

function featureTable(system = {}) {
  const t = system.featuresByLevel || system.classFeaturesByLevel || system.classFeatures || system.features;
  return t && typeof t === "object" ? t : {};
}

/** Feature names a class has granted up to its level. */
export function classFeaturesUpTo(item) {
  const level = int(item?.system?.level);
  const out = [];
  for (const [lvl, list] of Object.entries(featureTable(item?.system))) {
    if (int(lvl) > level) continue;
    for (const f of Array.isArray(list) ? list : String(list || "").split(",")) out.push(String(f?.name ?? f ?? "").trim());
  }
  return out.filter(Boolean);
}

const classKey = (item) => String(item?.name || "").trim().toLowerCase();
const isClass = (item, key) => classKey(item) === key || classKey(item).startsWith(`${key} `) || classKey(item).startsWith(`${key}(`);

export function classLevelOf(actor, key) {
  return itemsOf(actor).reduce((s, i) => s + (i?.type === "class" && isClass(i, key) ? Math.max(0, int(i.system?.level)) : 0), 0);
}

/* ---------------- Sneak attack dice ---------------- */

const SNEAK_RX = /(?:^|[^a-z])sneak attack\s*[(:+]?\s*\+?\s*(\d+)\s*d\s*6/i;
const KNOWN_SNEAK = [
  ["rogue", (l) => Math.ceil(l / 2)],
  ["assassin", (l) => Math.ceil(l / 2)],
  ["arcane trickster", (l) => Math.floor(l / 2)],
  ["blackguard", (l) => Math.floor((l - 1) / 3)],
];

export function sneakDiceInText(text) {
  let best = 0;
  for (const m of String(text || "").matchAll(new RegExp(SNEAK_RX.source, "gi"))) {
    const before = String(text).slice(Math.max(0, m.index - 12), m.index + 1);
    if (/(?:impromptu|ranged)\s*$/i.test(before)) continue;
    best = Math.max(best, int(m[1]));
  }
  return best;
}

function sneakFromTable(item) {
  const level = int(item?.system?.level);
  const rows = Object.entries(featureTable(item?.system)).map(([l, v]) => [int(l), v]).filter(([l]) => l <= level).sort((a, b) => a[0] - b[0]);
  const values = [];
  for (const [, list] of rows) {
    for (const f of Array.isArray(list) ? list : String(list || "").split(",")) {
      const name = String(f?.name ?? f ?? "");
      const d = sneakDiceInText(name);
      if (d) values.push(d);
      else if (/^\s*sneak attack\s*(?:\((?:ex|su)\))?\s*$/i.test(name)) values.push(1);
    }
  }
  if (!values.length) return 0;
  // Tables that repeat "+1d6" at each step are incremental; rising values are totals.
  if (values.length > 1 && values.every((v) => v === values[0])) return values.reduce((a, b) => a + b, 0);
  return Math.max(...values);
}

const hasSneakChange = (item) => Object.values(item?.system?.changes || {}).some((c) => (c?.key || c?.target) === "sneakDice");

export function sneakDiceFromItems(items = []) {
  const list = [...(items || [])];
  const byClass = new Map();
  let total = 0;
  for (const item of list) {
    if (item?.type !== "class") continue;
    const level = Math.max(0, int(item.system?.level));
    if (!level) continue;
    const known = KNOWN_SNEAK.find(([k]) => isClass(item, k));
    const dice = known ? Math.max(0, known[1](level)) : sneakFromTable(item);
    byClass.set(classKey(item), dice);
    total += dice;
  }
  const loose = new Map();
  let extra = 0;
  for (const item of list) {
    if (item?.type !== "feature" && item?.type !== "feat") continue;
    if (hasSneakChange(item) || !featureIsOn(item)) continue;
    const name = String(item.name || "");
    if (item.type === "feat") {
      if (/^improved sneak attack$/i.test(name.trim())) extra += 1;
      continue;
    }
    let dice = sneakDiceInText(name);
    if (!dice && /^special (?:attacks|qualities|abilities)$/i.test(name.trim())) dice = sneakDiceInText(plainText(item.system?.description));
    if (!dice) continue;
    const src = String(item.system?.classSource || item.system?.source || "").trim().toLowerCase();
    loose.set(src, Math.max(loose.get(src) || 0, dice));
  }
  const classTotal = total;
  for (const [src, dice] of loose) {
    if (byClass.has(src)) total += Math.max(0, dice - byClass.get(src));
    else total += Math.max(0, dice - classTotal);
  }
  return total + extra;
}

/** Monster stat blocks list "Sneak attack +1d6" only in the biography. */
export function sneakDiceFromBiography(system) {
  const bio = String(system?.details?.biography || "");
  if (!/sneak attack/i.test(bio)) return 0;
  const m = /sneak attack\s*\+\s*(\d+)\s*d\s*6/i.exec(bio.replace(/<[^>]+>/g, " "));
  return m ? int(m[1]) : 0;
}

/* ---------------- Uncanny dodge ---------------- */

const KNOWN_UNCANNY = { barbarian: [2, 5], rogue: [4, 8], assassin: [2, 5], shadowdancer: [2, 5], "dwarven defender": [2, 6] };
const UNCANNY_RX = /(?:^|[^a-z])(improved\s+)?uncanny dodge(?!\s*enabler)/i;

function monsterQualityText(items) {
  return items.filter((i) => i?.type === "feature" && /^special (?:qualities|abilities|attacks)$/i.test(String(i.name).trim()))
    .map((i) => plainText(i.system?.description)).join(", ");
}

/** Fallback lookup when no other area filled attributes.traits. */
export function findUncannyDodge(actor) {
  const items = itemsOf(actor);
  let sources = 0;
  let improved = false;
  let level = 0;
  for (const item of items) {
    if (item?.type !== "class") continue;
    const l = Math.max(0, int(item.system?.level));
    if (!l) continue;
    const feats = classFeaturesUpTo(item).filter((f) => UNCANNY_RX.test(f));
    let has = feats.length > 0;
    let imp = feats.some((f) => /improved/i.test(f));
    const known = Object.keys(KNOWN_UNCANNY).find((k) => isClass(item, k));
    if (known && !has) {
      has = l >= KNOWN_UNCANNY[known][0];
      imp = l >= KNOWN_UNCANNY[known][1];
    }
    if (known || has) level += l;
    if (has) sources += 1;
    if (imp) improved = true;
  }
  let loose = false;
  for (const item of items) {
    if (!["feature", "feat", "buff"].includes(item?.type)) continue;
    if (item.type === "buff" && !truthy(item.system?.active)) continue;
    if (!featureIsOn(item)) continue;
    const m = UNCANNY_RX.exec(String(item.name || ""));
    if (!m) continue;
    loose = true;
    if (m[1]) improved = true;
  }
  const q = monsterQualityText(items);
  if (q && UNCANNY_RX.test(q)) {
    loose = true;
    if (/improved\s+uncanny dodge/i.test(q)) improved = true;
  }
  const uncanny = sources > 0 || loose;
  if (sources >= 2) improved = true;
  if (uncanny && !level) level = int(sysOf(actor).attributes?.hitDice);
  return { uncannyDodge: uncanny, improvedUncannyDodge: improved, uncannyDodgeLevel: uncanny ? level : 0 };
}

/** Uncanny dodge traits from attributes.traits, falling back to a lookup. */
export function uncannyTraits(actorOrSystem) {
  const t = sysOf(actorOrSystem).attributes?.traits || {};
  if (t.uncannyDodge || t.improvedUncannyDodge) {
    return { uncannyDodge: true, improvedUncannyDodge: Boolean(t.improvedUncannyDodge), uncannyDodgeLevel: int(t.uncannyDodgeLevel) || int(sysOf(actorOrSystem).attributes?.hitDice) };
  }
  if (t.uncannyChecked || !actorOrSystem?.items) return { uncannyDodge: false, improvedUncannyDodge: false, uncannyDodgeLevel: 0 };
  return findUncannyDodge(actorOrSystem);
}

/** Levels that count toward flanking a creature with improved uncanny dodge. */
export function flankerLevel(actor) {
  const t = uncannyTraits(actor);
  if (t.uncannyDodgeLevel) return t.uncannyDodgeLevel;
  return Object.keys(KNOWN_UNCANNY).reduce((s, k) => s + classLevelOf(actor, k), 0);
}

export function canBeFlanked(target, attacker) {
  if (sysOf(target).attributes?.immunities?.flanking) return false;
  const t = uncannyTraits(target);
  if (!t.improvedUncannyDodge) return true;
  return Boolean(attacker) && t.uncannyDodgeLevel > 0 && flankerLevel(attacker) >= t.uncannyDodgeLevel + 4;
}

/* ---------------- Defender state ---------------- */

export function isIncorporeal(actorOrSystem) {
  const s = sysOf(actorOrSystem);
  if (conditionOn(actorOrSystem, "incorporeal") || s.attributes?.traits?.incorporeal) return true;
  return /\bincorporeal\b/i.test(`${s.details?.creatureType || ""} ${s.details?.creatureSubtype || ""} ${s.traits?.type || ""} ${s.traits?.subtype || ""}`);
}

export function isInvisible(a) {
  return conditionOn(a, "invisible");
}

export function isHelpless(a) {
  if (sysOf(a).attributes?.ac?.dexMode === "helpless") return true;
  return ["helpless", "unconscious", "paralyzed", "petrified", "dying"].some((k) => conditionOn(a, k));
}

/** AC penalty against melee attacks from pinned or helpless. */
export function meleeAcPenalty(a) {
  if (["helpless", "unconscious", "paralyzed", "petrified"].some((k) => conditionOn(a, k))) return { value: 4, label: "helpless" };
  if (conditionOn(a, "pinned")) return { value: 4, label: "pinned" };
  return { value: 0, label: "" };
}

export function blindsightFt(a) {
  return int(sysOf(a).traits?.senses?.blindsight);
}

function seesInvisible(viewer, distanceFt) {
  const b = blindsightFt(viewer);
  if (b > 0 && (distanceFt == null || distanceFt <= b)) return true;
  if (sysOf(viewer).attributes?.traits?.seeInvisible) return true;
  return itemsOf(viewer).some((i) => i?.type === "buff" && truthy(i.system?.active) && /see invisibility|true seeing/i.test(i.name || ""));
}

/** True when `attacker` is invisible to `target`. */
export function unseenBy(attacker, target, distanceFt = null) {
  if (sysOf(attacker).attributes?.traits?.outlined) return false;
  return Boolean(attacker) && isInvisible(attacker) && !(target && seesInvisible(target, distanceFt));
}

export function isFeintedBy(target, attacker) {
  const by = combatState(target).feintedBy;
  return Boolean(by && attacker && by === actorKey(attacker));
}

/** Concealment of a defender against this attacker. */
export function concealmentAgainst(target, attacker = null, distanceFt = null) {
  const stored = Math.max(0, Math.min(100, int(sysOf(target).attributes?.combat?.concealment)));
  return unseenBy(target, attacker, distanceFt) ? Math.max(stored, 50) : stored;
}

/** Whether the target loses its Dex bonus against this attacker. */
export function deniedDexAgainst(target, attacker = null, { isRanged = false, distanceFt = null } = {}) {
  const attrs = sysOf(target).attributes || {};
  const mode = attrs.ac?.dexMode;
  if (mode === "loseBonus" || mode === "helpless") return true;
  const uncanny = uncannyTraits(target).uncannyDodge;
  if (!uncanny && truthy(attrs.combat?.flatFooted)) return true;
  if (!uncanny && attacker && unseenBy(attacker, target, distanceFt)) return true;
  return !isRanged && isFeintedBy(target, attacker);
}

/** Critical immunity granted through attributes.immunities. */
export function immuneToCrits(a, { crittingUndeadConstructs = false } = {}) {
  const s = sysOf(a);
  if (!s.attributes?.immunities?.critical) return false;
  return !(crittingUndeadConstructs && /\b(undead|construct)\b/i.test(String(s.details?.creatureType || s.traits?.type || "")));
}

/* ---------------- Damage formulas ---------------- */

/**
 * Split "1d8 + 1d6 + 3" into the weapon dice and the extra dice that are not
 * multiplied on a critical hit. Anything unusual is left whole.
 */
export function splitExtraDice(formula) {
  const src = String(formula || "").trim();
  const whole = { core: src, extra: "" };
  if (!src || /[()/*{}\[\]@]/.test(src)) return whole;
  const terms = src.match(/[+-]?\s*[^+-]+/g)?.map((t) => t.replace(/\s+/g, "")) || [];
  if (!terms.length || !terms.every((t) => /^[+-]?(?:\d*d\d+|\d+)$/i.test(t))) return whole;
  const dice = terms.filter((t) => /d/i.test(t));
  if (dice.length < 2 || terms[0].startsWith("-") || !/d/i.test(terms[0])) return whole;
  const core = [];
  const extra = [];
  terms.forEach((t, i) => (i > 0 && /d/i.test(t) && !t.startsWith("-") ? extra : core).push(t));
  if (!extra.length) return whole;
  const join = (list) => list.map((t, i) => (i === 0 ? t.replace(/^\+/, "") : `${t[0]} ${t.slice(1)}`)).join(" ");
  return { core: join(core), extra: join(extra) };
}

/** 3.5e: combined multipliers add (x2 and x2 make x3). */
export function combineMultipliers(a, b) {
  return Math.max(1, int(a)) + Math.max(1, int(b)) - 1;
}

/** A hit that rolls damage deals at least 1 before DR. */
export function minimumHitDamage(total, formula) {
  const n = Math.floor(Number(total) || 0);
  const f = String(formula || "").trim();
  if (!f || f === "0") return Math.max(0, n);
  return Math.max(1, n);
}
