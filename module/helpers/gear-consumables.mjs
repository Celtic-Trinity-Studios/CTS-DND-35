/**
 * Spell-bearing items: potions, oils, scrolls, wands, and staves.
 * Reads stored fields and falls back to the item's name, so older copies work too.
 */

import { gearKey, gearEntry } from "./gear-effects.mjs";
import { normalizeCharges } from "./item-charges.mjs";
import { spellKey, srdSpell } from "./magic-meta.mjs";
import { classifyMagicItem } from "./treasure-generate.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const ARCANE = ["wizard", "sorcerer", "bard"];
const DIVINE = ["cleric", "druid", "paladin", "ranger"];
const UNIT = { scroll: [25, 12.5], potion: [50, 25], oil: [50, 25], wand: [750, 375] };
export const SPELL_ITEM_KINDS = ["potion", "oil", "scroll", "wand"];
const FIXES = { geas: "geas/quest", "monster summoning ix": "summon monster ix", "cure light wound": "cure light wounds", "cure wounds": "cure light wounds", healing: "cure light wounds" };

/** Minimum caster level for a spell of this level. */
export function minCasterLevel(level, cls = "") {
  const l = n(level);
  if (l <= 1 && !["paladin", "ranger"].includes(cls)) return 1;
  if (cls === "paladin" || cls === "ranger") return [1, 2, 4, 5, 7][l] ?? 7;
  if (cls === "sorcerer") return l <= 1 ? 1 : l * 2;
  if (cls === "bard") return [1, 1, 4, 7, 10, 13, 16][l] ?? 16;
  return l * 2 - 1;
}

/** Standard save DC for a spell from an item: 10 + level + the minimum ability modifier. */
export const itemSpellDc = (level) => 10 + n(level) + Math.floor(n(level) / 2);

const title = (s) => String(s).replace(/(^|[\s(/-])([a-z])/g, (_m, a, b) => a + b.toUpperCase())
  .replace(/\b(Of|From|With|And|The|To|In|Against|Into|Without|On|Against)\b/g, (w, _x, i) => (i ? w.toLowerCase() : w))
  .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|V)\b/g, (w) => w.toUpperCase());

/** "Dispel Magic, Greater" -> "Greater Dispel Magic". */
export function spokenSpellName(name) {
  const m = /^(.+?), (Greater|Lesser|Mass)$/i.exec(String(name).trim());
  return m ? `${m[2][0].toUpperCase()}${m[2].slice(1)} ${m[1]}` : String(name).trim();
}

/**
 * Split a table entry such as "Barkskin +3" or "Fireball (10th)" into its spell and variants.
 * @returns {{ spell, key, known, cl, level, choices, suffix }}
 */
export function parseSpellEntry(raw) {
  let s = String(raw || "").replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  const out = { spell: s, key: "", known: false, cl: 0, level: null, choices: [], suffix: "" };
  let m = /,?\s*heightened\s*\((\d)(?:st|nd|rd|th)[- ]level(?: spell)?\)/i.exec(s);
  if (m) { out.level = n(m[1]); out.suffix = ` (Heightened to ${m[1]})`; s = s.replace(m[0], ""); }
  m = /\s*\((?:cl\s*)?(\d+)(?:st|nd|rd|th)?(?:[- ]level)?(?: caster)?\)/i.exec(s) || /\s*\(cl\s*(\d+)\)/i.exec(s);
  if (m) { out.cl = n(m[1]); out.suffix += ` (CL ${m[1]})`; s = s.replace(m[0], ""); }
  m = /\s*(\+\d+|\d+\/magic)$/i.exec(s);
  if (m) { out.suffix += ` ${m[1]}`; s = s.slice(0, m.index); }
  m = /\s*\(type\)\s*(\d*)$/i.exec(s);
  if (m) { if (m[1]) out.suffix += ` ${m[1]}`; s = s.slice(0, m.index); }
  s = s.trim();
  const align = /^(.*?)\s*(?:\(alignment\)|chaos\/evil\/good\/law)$/i.exec(s);
  if (align) {
    out.choices = ["Evil", "Good", "Chaos", "Law"].map((a) => `${align[1]} ${a}`);
    out.spell = `${align[1]} (Alignment)`;
    out.key = spellKey(out.choices[0]);
    out.known = Boolean(srdSpell(out.key));
    return out;
  }
  let key = FIXES[s.toLowerCase()] || spellKey(s);
  if (!srdSpell(key)) {
    const alt = key.replace(/^(greater|lesser|mass) (.+)$/, "$2, $1").replace(/^(.+), (greater|lesser|mass)$/, "$2 $1");
    if (srdSpell(alt)) key = alt;
  }
  out.key = key;
  out.known = Boolean(srdSpell(key));
  out.spell = out.known && (s === s.toLowerCase() || key !== s.toLowerCase()) ? title(key) : s;
  return out;
}

/** Spell level and caster level implied by an item's price. */
export function levelsFromPrice(kind, price, meta, tradition = "") {
  const [unit, zero] = UNIT[kind] || UNIT.scroll;
  const cost = (l, cl) => (l === 0 ? zero * cl : unit * l * cl);
  const order = tradition === "arcane" ? ARCANE : tradition === "divine" ? DIVINE : ["cleric", "wizard", "druid", "sorcerer", "bard", "paladin", "ranger"];
  let cands = order.filter((c) => meta?.levels?.[c] != null).map((c) => ({ cls: c, level: meta.levels[c], cl: minCasterLevel(meta.levels[c], c) }));
  if (!cands.length) cands = Object.entries(meta?.levels || {}).map(([cls, level]) => ({ cls, level, cl: minCasterLevel(level, cls) }));
  const extra = (meta?.gp || 0) * (kind === "wand" ? 50 : 1);
  const p = Number(price) || 0;
  for (const base of [p, p - extra]) {
    const hit = cands.find((c) => Math.abs(cost(c.level, c.cl) - base) < 0.6);
    if (hit) return hit;
  }
  const first = cands[0];
  if (first && meta?.gpVariable && p > cost(first.level, first.cl)) return first;
  if (first) {
    for (const base of [p, p - extra]) {
      const per = cost(first.level, 1);
      const cl = base / per;
      if (Number.isInteger(cl) && cl >= first.cl && cl <= 20) return { ...first, cl };
    }
    // A price on the standard table for another level (domain or half-caster lists).
    for (let l = 0; l <= 9; l++) if (Math.abs(cost(l, minCasterLevel(l)) - p) < 0.6 && kind === "scroll") return { cls: "", level: l, cl: minCasterLevel(l) };
    return first;
  }
  for (let l = 0; l <= 9; l++) if (Math.abs(cost(l, minCasterLevel(l)) - p) < 0.6) return { cls: "", level: l, cl: minCasterLevel(l) };
  for (let l = 9; l >= 1; l--) {
    const cl = p / cost(l, 1);
    if (Number.isInteger(cl) && cl >= minCasterLevel(l) && cl <= 20) return { cls: "", level: l, cl };
  }
  return { cls: "", level: 1, cl: 1 };
}

const MAGI = [["Detect Magic", 0], ["Enlarge Person", 0, 15], ["Hold Portal", 0], ["Light", 0], ["Mage Armor", 0], ["Mage Hand", 0],
  ["Dispel Magic", 1], ["Fireball", 1, 17], ["Ice Storm", 1], ["Invisibility", 1], ["Knock", 1], ["Lightning Bolt", 1, 17], ["Passwall", 1], ["Pyrotechnics", 1, 16], ["Wall of Fire", 1], ["Web", 1],
  ["Summon Monster IX", 2], ["Plane Shift", 2, 21], ["Telekinesis", 2, 19]].map(([spell, cost, dc]) => ({ spell, cost, ...(dc ? { dc } : {}) }));

const staffCache = new Map();
/** Spells listed in a staff's description: "Fireball (1 charge)". */
export function parseStaffSpells(desc) {
  const src = typeof desc === "object" && desc ? String(desc.value || "") : String(desc || "");
  if (!/charge/i.test(src)) return [];
  if (staffCache.has(src)) return staffCache.get(src);
  const out = [];
  const items = [...src.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => m[1]);
  const lines = items.length ? items : src.replace(/<[^>]+>/g, "\n").split(/\n|•|;/);
  for (const line of lines) {
    const t = line.replace(/<[^>]+>/g, " ").replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
    const m = /^[-*\s]*([a-z][a-z'/, -]*?)\s*\((.*)\)\s*\.?$/i.exec(t) || /^[-*\s]*([a-z][a-z'/, -]*?)\s*\(([^)]*)\)/i.exec(t);
    if (!m) continue;
    const cost = /(\d+|no)\s+charges?/i.exec(m[2]);
    if (!cost) continue;
    const e = parseSpellEntry(m[1].toLowerCase());
    if (!e.known && !items.length) continue;
    const row = { spell: e.known ? e.spell : title(m[1]), cost: /no/i.test(cost[1]) ? 0 : n(cost[1]) };
    const dc = /\bDC\s*(\d+)/i.exec(m[2]);
    if (dc) row.dc = n(dc[1]);
    const h = /heightened to (\d+)/i.exec(m[2]);
    if (h) row.level = n(h[1]);
    out.push(row);
  }
  if (staffCache.size > 300) staffCache.clear();
  staffCache.set(src, out);
  return out;
}

const listOf = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
const descOf = (s) => (typeof s.description === "object" && s.description ? String(s.description.value || "") : String(s.description || ""));

function kindOf(item) {
  const s = item.system || {};
  const declared = String(s.consumableType || s.category || s.equipmentType || "").toLowerCase();
  if (SPELL_ITEM_KINDS.includes(declared) || declared === "staff") return { kind: declared, body: "" };
  const name = String(item.name || "").trim();
  const m = /^(?:(arcane|divine)\s+)?(potion|oil|scroll|wand|staff)\s+of\s+(.+)$/i.exec(name);
  if (m) return { kind: m[2].toLowerCase(), body: m[3], tradition: (m[1] || "").toLowerCase() };
  const alt = /^(.+?)\s*\((potion|oil|scroll|wand)\)$/i.exec(name) || /^(.+?),\s*(potion|oil|scroll|wand)$/i.exec(name);
  if (alt) return { kind: alt[2].toLowerCase(), body: alt[1] };
  if (/MagicItems(?:III|IV)$|EpicMagicItems2$/i.test(String(s.source || ""))) {
    if (gearKey(item).startsWith("staff of ")) return { kind: "staff", body: "" };
    const c = classifyMagicItem({ name, type: "equipment", system: { price: s.price, source: s.source } });
    if (c && SPELL_ITEM_KINDS.includes(c.kind)) return { kind: /^Oil of/.test(c.name) ? "oil" : c.kind, body: name };
  }
  return null;
}

const cache = new Map();
/**
 * What a spell-bearing item casts.
 * @returns {{ kind, casterLevel, spells: [{ spell, level, dc, cost, choices, fixedDc }], charges } | null}
 */
export function spellItem(item) {
  if (!item || !["consumable", "equipment"].includes(item.type)) return null;
  const s = item.system || {};
  const stored = listOf(s.spells).filter((r) => r?.spell);
  const id = [item.name, item.type, s.consumableType, s.category, s.equipmentType, s.source, s.price, s.spellName, s.spellLevel, s.casterLevel, s.saveDc, s.tradition, stored.length ? JSON.stringify(stored) : "", descOf(s).length].join("|");
  let info = cache.get(id);
  if (info === undefined) {
    info = build(item, stored);
    if (cache.size > 2000) cache.clear();
    cache.set(id, info);
  }
  if (!info) return null;
  let charges = normalizeCharges(s);
  if (!charges.max && (info.kind === "wand" || info.kind === "staff")) charges = { value: 50, max: 50 };
  return { ...info, charges };
}

function build(item, stored) {
  const s = item.system || {};
  const k = kindOf(item) || (s.spellName || stored.length ? { kind: item.type === "consumable" ? "potion" : "wondrous", body: "" } : null);
  if (!k) return null;
  const kind = k.kind;
  const cl = n(s.casterLevel) || n(/\bCL\s*(\d+)|Caster Level:\s*(?:<\/i>)?\s*(\d+)/i.exec(descOf(s))?.slice(1).find(Boolean));
  if (kind === "staff" || stored.length) {
    const rows = stored.length ? stored : gearKey(item) === "staff of the magi" ? MAGI : parseStaffSpells(descOf(s));
    if (!rows.length) return null;
    const casterLevel = cl || 8;
    return {
      kind, casterLevel, staff: kind === "staff",
      spells: rows.map((r) => {
        const e = parseSpellEntry(r.spell);
        const meta = srdSpell(e.key);
        const level = r.level != null && r.level !== "" ? n(r.level) : levelsFromPrice("scroll", 0, meta).level;
        const dc = n(r.dc) || itemSpellDc(level);
        return { spell: e.known && !e.choices.length ? e.spell : String(r.spell), level, dc, fixedDc: Boolean(n(r.dc)), cost: r.cost == null ? 1 : n(r.cost), choices: e.choices };
      }),
    };
  }
  if (!s.spellName && gearEntry(item)) return null;
  const body = s.spellName || k.body || String(item.name).replace(/^(?:(?:arcane|divine)\s+)?(?:potion|oil|scroll|wand)\s+of\s+/i, "");
  const e = parseSpellEntry(body);
  if (!e.known && !s.spellName) return null;
  const meta = srdSpell(e.key);
  const guess = levelsFromPrice(kind, s.price, meta, String(s.tradition || k.tradition || "").toLowerCase());
  const level = s.spellLevel != null && s.spellLevel !== "" && (n(s.spellLevel) > 0 || s.category) ? n(s.spellLevel) : e.level ?? guess.level;
  let casterLevel = n(s.casterLevel) || e.cl || (level === guess.level ? guess.cl : minCasterLevel(level));
  if (!n(s.casterLevel) && e.key === "magic weapon, greater" && e.suffix === " +2") casterLevel = 8;
  return {
    kind, casterLevel, staff: false,
    spells: [{ spell: e.known || e.choices.length ? e.spell : String(body), level, dc: n(s.saveDc) || itemSpellDc(level), fixedDc: Boolean(n(s.saveDc)), cost: 1, choices: e.choices, uuid: s.spellUuid || "" }],
  };
}

/** Caster level and DC when this actor uses the item. Staves use the wielder's own if better. */
export function effectiveCast(info, row, actor) {
  let casterLevel = info.casterLevel;
  let dc = row.dc;
  if (info.staff) {
    const best = [...(actor?.system?.spellcasting?.summary || [])].sort((a, b) => n(b.casterLevel) - n(a.casterLevel))[0];
    if (best) {
      casterLevel = Math.max(casterLevel, n(best.casterLevel));
      if (!row.fixedDc) dc = Math.max(dc, 10 + row.level + n(best.abilityMod));
    }
  }
  return { casterLevel, dc };
}

/** Patch that spends one use, or null when nothing is left. */
export function spendPatch(item, cost = 1, charges = normalizeCharges(item.system || {})) {
  if (cost <= 0) return {};
  const q = Math.max(0, n(item.system?.quantity ?? 1));
  // Single-use items stack by quantity when bought or looted, so quantity is what counts.
  if (charges.max === 1 && ["potion", "oil", "scroll"].includes(String(item.system?.consumableType || ""))) {
    return q >= 1 ? { "system.quantity": q - 1, "system.charges": { value: q > 1 ? 1 : 0, max: 1 } } : null;
  }
  if (charges.max > 0) return charges.value >= cost ? { "system.charges": { value: charges.value - cost, max: charges.max } } : null;
  return q >= 1 ? { "system.quantity": q - 1 } : null;
}
