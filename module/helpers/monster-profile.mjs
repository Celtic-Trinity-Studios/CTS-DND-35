/**
 * Runtime view of a monster: printed statistics, defenses, special attacks,
 * spell-like abilities, and attack calibration. Pure and cached.
 */

import { buildAttackItem, collectAttacks, joinFormula, parseAttackEntry, splitFormula } from "./monster-attacks.mjs";
import { creatureTypeKey, emptyDefenses, mergeDefenses, parseDefenseAbilities, parseQualities, typeDefenses } from "./monster-defenses.mjs";
import { dragonAge, parseInnateCasting, parseMonsterSlas, slaKey } from "./monster-sla.mjs";
import { parseSpecials, readPoisonTable } from "./monster-specials.mjs";
import { templateRuntime } from "./monster-templates.mjs";
import { actorMonsterText, isBlank, plainText, readMonsterText, textOf } from "./monster-text.mjs";
import { getSizeIndex, getSizeKey, getSizeMods, scaleDamageFormula } from "./size-rules.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
export const modOf = (score) => Math.floor(((Number(score) || 0) - 10) / 2);
export const on = (v) => v === true || v === "true";

export function intIn(text) {
  const m = String(text ?? "").replace(/(\d),(\d{3})/g, "$1$2").match(/[+-]?\d+/);
  return m ? Number(m[0]) : null;
}

export function sizeKeyIn(text) {
  const m = String(text || "").match(/\b(fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)\b(\+)?/i);
  if (!m) return "";
  const i = getSizeIndex(m[1]);
  return i < 0 ? "" : getSizeKey(i + (m[2] && i === 8 ? 1 : 0));
}

export function abilitiesIn(text) {
  const out = {};
  const none = [];
  for (const m of String(text || "").matchAll(/\b(str|dex|con|int|wis|cha)\b\.?\s*:?\s*(\d+|-+|—|n\/a)/gi)) {
    const k = m[1].toLowerCase();
    if (out[k] !== undefined) continue;
    if (/\d/.test(m[2])) out[k] = Number(m[2]);
    else { out[k] = 10; none.push(k); }
  }
  return { scores: out, none };
}

export function hitDiceIn(text) {
  const t = String(text || "");
  let hd = 0;
  let die = 0;
  for (const m of t.matchAll(/(\d+)\s*d\s*(\d+)/gi)) { hd += Number(m[1]); die ||= Number(m[2]); }
  if (!hd && /\d\/\d\s*d\s*(\d+)/i.test(t)) { hd = 1; die = Number(t.match(/\d\/\d\s*d\s*(\d+)/i)[1]); }
  return { hd, die };
}

const AC_TYPED = ["deflection", "insight", "dodge", "luck", "sacred", "profane"];

/** Numbers and typed bonuses from an Armor Class line. */
export function acIn(text) {
  const t = plainText(text);
  const normal = intIn(t);
  if (normal == null) return null;
  const inner = [...t.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).join(", ");
  const bonuses = {};
  for (const k of AC_TYPED) {
    const m = inner.match(new RegExp(`([+-]?\\d+)\\s*${k}`, "i"));
    if (m) bonuses[k] = Number(m[1]);
  }
  const nat = inner.match(/([+-]?\d+)\s*natural/i);
  const dex = inner.match(/([+-]?\d+)\s*dex/i);
  return {
    normal,
    touch: intIn(t.match(/touch\s*:?\s*(\d+)/i)?.[1]),
    flatFooted: intIn(t.match(/flat[- ]?footed\s*:?\s*(\d+)/i)?.[1]),
    natural: nat ? Number(nat[1]) : 0,
    dex: dex ? Number(dex[1]) : null,
    bonuses,
  };
}

/**
 * Offsets that make derived AC match printed AC.
 * Returns { bonuses: {typed..., misc, armor}, flat } where flat corrects flat-footed AC only.
 */
export function acOffsets(ac, { dex = 0, size = "med", natural = 0, armor = 0, shield = 0 } = {}) {
  const sizeMod = getSizeMods(size).attack || 0;
  const bonuses = {};
  let typed = 0;
  for (const k of AC_TYPED) if (n(ac.bonuses?.[k])) { bonuses[k] = n(ac.bonuses[k]); typed += bonuses[k]; }
  const base = 10 + dex + sizeMod + typed;
  let misc = 0;
  let extra = 0;
  if (ac.touch != null) {
    misc = ac.touch - base;
    extra = ac.normal - (base + misc + natural + armor + shield);
  } else extra = ac.normal - (base + natural + armor + shield);
  if (misc) bonuses.misc = misc;
  if (extra) bonuses.armor = extra;
  let flat = 0;
  if (ac.flatFooted != null) flat = ac.flatFooted - (ac.normal - Math.max(0, dex) - n(bonuses.dodge));
  return { bonuses, flat };
}

/** Stat block numbers from parsed fields. */
export function printedStats(f = {}) {
  const [babT, grpT] = String(f.babGrapple || "").split("/");
  const { scores, none } = abilitiesIn(f.abilities);
  const { hd, die } = hitDiceIn(f.hd);
  const save = (re) => intIn(String(f.saves || "").match(re)?.[1]);
  const reach = String(f.spaceReach || "").split("/")[1] || f.reach || "";
  return {
    name: f.name || "",
    size: sizeKeyIn(f.sizeType),
    type: creatureTypeKey(f.sizeType),
    subtype: String(f.sizeType || "").match(/\(([^)]*)\)/)?.[1] || "",
    hd, die,
    hp: intIn(String(f.hd || "").match(/\(([\d,]+)\s*hp/i)?.[1] ?? f.hp),
    formula: (String(f.hd || "").match(/^\s*[\d/]*d\d+(?:\s*(?:[+-]|plus)\s*\d+(?:d\d+)?)*/i)?.[0] || "").replace(/\s*plus\s*/gi, "+").replace(/\s+/g, ""),
    init: intIn(f.init),
    ac: f.ac ? acIn(f.ac) : null,
    bab: intIn(babT ?? "") ?? intIn(f.bab),
    grapple: intIn(grpT ?? "") ?? intIn(f.grapple),
    saves: { fort: save(/fort\w*\s*:?\s*([+-]?\d+)/i), ref: save(/ref\w*\s*:?\s*([+-]?\d+)/i), will: save(/will\s*:?\s*([+-]?\d+)/i) },
    scores, none,
    reach: intIn(reach),
    cr: String(f.cr || "").match(/\d+(?:\/\d+)?/)?.[0] || "",
    feats: [f.feats, f.bonusFeats, f.epicFeats].filter((x) => x && !isBlank(x)).join(", "),
  };
}

/** Defenses from a qualities line and ability paragraphs. */
export function textDefenses(qualities, abilities, { strict = false } = {}) {
  const q = isBlank(qualities) ? "" : plainText(qualities);
  const out = parseQualities(q);
  let list = abilities;
  if (strict && q) {
    const low = q.toLowerCase();
    list = abilities.filter((a) => {
      const name = a.name.toLowerCase();
      if (/^immun|^resist|^vulnerab|immunity$|traits$|^all-around/.test(name)) return true;
      return low.includes(name.replace(/\s*\d.*$/, ""));
    });
  }
  return parseDefenseAbilities(list, out);
}

/** DR bypass terms natural weapons gain from the creature's own DR. */
export function naturalBypass(dr = []) {
  const out = new Set();
  for (const r of dr) {
    if (!n(r?.amount) || r.derived) continue;
    const b = String(r.bypass || "").toLowerCase();
    if (/\bmagic\b/.test(b)) out.add("magic");
    if (/\bepic\b/.test(b)) { out.add("epic"); out.add("magic"); }
    for (const a of ["good", "evil", "lawful", "chaotic"]) if (new RegExp(`\\b${a}\\b`).test(b)) out.add(a);
  }
  return [...out];
}

const cache = new Map();
function memo(key, fn) {
  let v = cache.get(key);
  if (v) return v;
  v = fn();
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(key, v);
  return v;
}

const featureNamed = (items, re) => items.find((i) => i?.type === "feature" && re.test(String(i.name || "").trim()));

/** Everything read from a monster's text. */
export function monsterProfile(actor, system = actor?.system || {}) {
  const items = [...(actor?.items ?? [])];
  const st = system.rules?.monsters || {};
  const comp = system.rules?.classes?.companion?.base;
  const html = actorMonsterText(system);
  const parsed = readMonsterText(html);
  const f = { ...parsed.fields };
  for (const [k, v] of Object.entries(st.fields || {})) if (v) f[k] = v;
  const qItem = featureNamed(items, /^special qualities$/i);
  if (qItem && !st.fields?.specialQualities) f.specialQualities = plainText(qItem.system?.description) || f.specialQualities;
  const aItem = featureNamed(items, /^special attacks$/i);
  if (aItem && !st.fields?.specialAttacks) f.specialAttacks = plainText(aItem.system?.description) || f.specialAttacks;
  const extraAbilities = Array.isArray(st.abilities) ? st.abilities : [];
  const tpl = templateRuntime(items);
  const d = system.details || {};
  const type = String(d.creatureType || system.traits?.type || "");
  const subtype = String(d.creatureSubtype || system.traits?.subtype || "");
  const src = actor?._source?.system || system;
  const scores = {};
  for (const k of ABILITIES) scores[k] = n(comp?.[k] ?? src.abilities?.[k]?.value ?? 10);
  const size = system.traits?.size || "med";
  const name = comp?.species || st.name || parsed.fields.name || actor?.name || "";
  const hd = n(comp?.hd) || n(system.attributes?.hitDice);
  const key = [name, type, subtype, size, hd, ...Object.values(scores), JSON.stringify(st.fields || {}), JSON.stringify(extraAbilities), f.specialQualities, f.specialAttacks, tpl.keys.join(), html].join("\u0001");

  return memo(key, () => {
    const printed = printedStats(f);
    const abilities = [...extraAbilities, ...parsed.abilities];
    const ageRank = dragonAge(name) >= 0 ? dragonAge(name) : dragonAge(actor?.name);
    const ctype = creatureTypeKey(type) || printed.type;
    const mindless = printed.none.includes("int") || (scores.int <= 1) || (ctype === "ooze" && !printed.scores.int);
    const defenses = typeDefenses(type || printed.type, subtype || printed.subtype, { mindless });
    mergeDefenses(defenses, textDefenses(f.specialQualities, abilities, { strict: Boolean(parsed.hasTable || st.fields) }));
    const { attacks, routines } = collectAttacks(f.fullAttack || [f.melee, f.ranged].filter(Boolean).join("; or "), f.attack);
    const base = {};
    for (const k of ABILITIES) base[k] = modOf(printed.scores[k] ?? scores[k]);
    const baseHd = printed.hd || hd;
    const baseSize = printed.size || size;
    const ctx = { name, hd: baseHd, size: baseSize, mods: base, type: ctype, ageRank, attacks, poisonTable: readPoisonTable(html) };
    const listed = f.specialAttacks ?? "";
    const specials = parseSpecials({ listed, abilities, ctx });
    if (tpl.specials.length) {
      for (const s of parseSpecials({ abilities: tpl.specials, ctx })) if (!specials.some((o) => o.id === s.id)) specials.push(s);
    }
    const slas = parseMonsterSlas(html, { ageRank, listed: `${listed} ${f.specialQualities || ""}`, hd: baseHd, name });
    return {
      name, fields: f, printed, abilities, ageRank, type: ctype, defenses, attacks, routines, specials, slas,
      slaByKey: new Map(slas.map((s) => [slaKey(s.name), s])),
      casting: parseInnateCasting(html, listed, name),
      base: { hd: baseHd, size: baseSize, mods: base },
      hasTable: parsed.hasTable,
      finesse: /weapon finesse/i.test(printed.feats),
      multiattack: /multiattack/i.test(printed.feats),
      advancement: f.advancement || "",
    };
  });
}

export const isNatural = (s) => Boolean(s && (on(s.natural) || s.weaponType === "natural"));

const legacyCache = new Map();
/**
 * Calibration data for an attack item. Uses stored data, or rebuilds it from the
 * description of items made by older builders.
 */
export function attackMeta(item, profile, fallback) {
  const s = item?.system || {};
  const stored = s.rules?.monsters;
  if (stored && (stored.base || stored.best)) return stored;
  if (item?.type !== "weapon" || !isNatural(s) || item.flags?.["cts-dnd-35"]?.wildShape) return null;
  const desc = plainText(s.description);
  if (!desc || desc.length > 160 || !/\s[+-]\d/.test(desc)) return null;
  const p = profile?.printed;
  const base = {
    bab: p?.bab ?? fallback.bab,
    str: p?.scores?.str != null ? modOf(p.scores.str) : fallback.str,
    dex: p?.scores?.dex != null ? modOf(p.scores.dex) : fallback.dex,
    size: p?.size || fallback.size,
    finesse: Boolean(profile?.finesse || fallback.finesse),
    multiattack: Boolean(profile?.multiattack || fallback.multiattack),
    noStr: Boolean(p?.none?.includes("str")),
    type: profile?.type || "",
  };
  const key = `${desc}|${JSON.stringify(base)}|${profile?.fields?.fullAttack || ""}`;
  if (legacyCache.has(key)) return legacyCache.get(key);
  let meta = null;
  const a = parseAttackEntry(desc);
  if (a && a.bonus != null) {
    const match = profile?.attacks?.find((x) => x.name.toLowerCase() === a.name.toLowerCase() && x.bonus === a.bonus)
      || profile?.attacks?.find((x) => x.name.toLowerCase() === a.name.toLowerCase());
    const peers = match ? profile.attacks.filter((o) => o.routines[0] === match.routines[0]) : [];
    const built = buildAttackItem({ ...a, natural: true, routines: match?.routines || [0] }, {
      ...base, index: Math.max(0, peers.indexOf(match)), solo: peers.length === 1 && a.quantity === 1,
    });
    meta = { ...built.system.rules.monsters, legacy: true, mode: a.mode, damageType: a.damageType, critRange: a.critRange, critMult: a.critMult, nonlethal: a.nonlethal };
  }
  if (legacyCache.size > 2000) legacyCache.clear();
  legacyCache.set(key, meta);
  return meta;
}

/** Special attacks adjusted for growth since the stat block was printed. */
export function scaledSpecials(profile, { hd, size, mods, dcBonus = 0, babDelta = 0 }) {
  const b = profile.base;
  const hdDelta = b.hd && hd ? Math.floor(hd / 2) - Math.floor(b.hd / 2) : 0;
  const sizeDelta = getSizeIndex(size) >= 0 && getSizeIndex(b.size) >= 0 ? getSizeIndex(size) - getSizeIndex(b.size) : 0;
  return profile.specials.map((s) => {
    const out = { ...s };
    if (s.dc) {
      const named = String(s.text || "").match(/\b(str|dex|con|int|wis|cha)[a-z]*[- ]based/i)?.[1]?.toLowerCase();
      const ab = named || (["trample"].includes(s.kind) ? "str" : ["frightful", "gaze", "energyDrain"].includes(s.kind) ? "cha" : "con");
      out.dc = s.dc + hdDelta + (n(mods[ab]) - n(b.mods[ab])) + dcBonus;
    }
    if (s.maxSize != null) out.maxSize = s.maxSize + sizeDelta;
    const strDelta = n(mods.str) - n(b.mods.str);
    if (s.damage && (sizeDelta || strDelta) && ["rend", "constrict", "trample", "rake", "swallow", "crush", "tailSweep"].includes(s.kind) && ["slashing", "bludgeoning", "piercing"].includes(s.damageType)) {
      const f = splitFormula(scaleDamageFormula(s.damage, b.size, size));
      if (f) {
        const mult = ["rend", "trample", "crush", "tailSweep"].includes(s.kind) ? 1.5 : s.kind === "rake" ? 0.5 : 1;
        const part = (v) => (v > 0 ? Math.floor(v * mult) : v);
        out.damage = joinFormula(f.dice, f.bonus + part(n(mods.str)) - part(n(b.mods.str)));
      }
    }
    const grow = babDelta + n(mods.str) - n(b.mods.str);
    if (s.attack != null) out.attack = s.attack + grow + (getSizeMods(size).attack - getSizeMods(b.size).attack);
    if (s.check != null) out.check = s.check + n(mods.str) - n(b.mods.str) + (getSizeMods(size).grapple - getSizeMods(b.size).grapple);
    return out;
  });
}

export { emptyDefenses, textOf };
