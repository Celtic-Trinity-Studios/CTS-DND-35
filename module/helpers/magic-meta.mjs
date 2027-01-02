/**
 * Structured spell facts (save text, school, subschool, descriptors, costs).
 * Reads fields stored on the spell first, then the built-in SRD table, then the description.
 */

import { SRD_SPELL_ROWS } from "./magic-srd-data.mjs";

export const SPELL_SCHOOLS = ["abjuration", "conjuration", "divination", "enchantment", "evocation", "illusion", "necromancy", "transmutation"];
const SCHOOL_ABBR = { abj: "abjuration", con: "conjuration", div: "divination", enc: "enchantment", evo: "evocation", ill: "illusion", nec: "necromancy", trs: "transmutation", uni: "universal" };
const CLASS_CODES = { c: "cleric", d: "druid", w: "wizard", s: "sorcerer", b: "bard", p: "paladin", r: "ranger" };
const DESCRIPTORS = ["acid", "air", "chaotic", "cold", "darkness", "death", "earth", "electricity", "evil", "fear", "fire", "force", "good", "language-dependent", "lawful", "light", "mind-affecting", "sonic", "water", "poison"];

const NAME_FIXES = {
  "melf's acid arrow": "acid arrow",
  "improved invisibility": "invisibility, greater",
  "tasha's hideous laughter": "hideous laughter",
  "evard's black tentacles": "black tentacles",
  "otto's irresistible dance": "irresistible dance",
  "tenser's transformation": "transformation",
  "otiluke's freezing sphere": "freezing sphere",
  "otiluke's resilient sphere": "resilient sphere",
  "otiluke's telekinetic sphere": "telekinetic sphere",
  "mordenkainen's sword": "mage's sword",
  "mordenkainen's disjunction": "mage's disjunction",
  "mordenkainen's faithful hound": "mage's faithful hound",
  "mordenkainen's lucubration": "mage's lucubration",
  "rary's mnemonic enhancer": "mnemonic enhancer",
  "rary's telepathic bond": "telepathic bond",
};

let table = null;
function srdTable() {
  if (table) return table;
  table = new Map();
  for (const line of SRD_SPELL_ROWS.split("\n")) {
    const [key, school = "", sub = "", desc = "", save = "", sr = "", duration = "", range = "", gp = "", xp = "", lv = ""] = line.split("|");
    const levels = {};
    for (const m of lv.matchAll(/([a-z])(\d)/g)) levels[CLASS_CODES[m[1]]] = Number(m[2]);
    table.set(key, {
      key, school, save, duration, range, levels,
      subschools: sub ? sub.split(",") : [],
      descriptors: desc ? desc.split(",") : [],
      sr: sr === "y" || sr === "h",
      srHarmless: sr === "h",
      gp: parseInt(gp, 10) || 0,
      gpVariable: gp.includes("v"),
      gpArcaneOnly: gp.includes("a"),
      xp: parseInt(xp, 10) || 0,
      xpVariable: xp.includes("v"),
    });
  }
  return table;
}

/** Canonical lowercase spell key, keeping variants such as "hold monster" distinct. */
export function spellKey(name) {
  let s = String(name ?? "").replace(/[\u2018\u2019\u02BC]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/\s*\([^)]*\)\s*$/, "").trim() || s;
  s = s.replace(/^bigby's /, "");
  const m = /^(mass|greater|lesser|communal)\s+(.+)$/.exec(s);
  if (m && s !== "mass frog") s = `${m[2]}, ${m[1]}`;
  return NAME_FIXES[s] ?? s;
}

export function srdSpell(name) {
  return srdTable().get(spellKey(name)) ?? null;
}

export function srdSpellKeys() {
  return [...srdTable().keys()];
}

export function normalizeSchool(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return "";
  if (SCHOOL_ABBR[s]) return SCHOOL_ABBR[s];
  return SPELL_SCHOOLS.find((k) => s.startsWith(k)) ?? (s.startsWith("universal") ? "universal" : s);
}

export function spellDescription(sys) {
  const d = sys?.description;
  return typeof d === "object" && d ? String(d.value ?? "") : String(d ?? "");
}

/** Name of an SRD spell recovered from its description, for callers that only have `system`. */
export function spellNameFromDescription(desc) {
  const head = String(desc || "").slice(0, 300);
  const m = /topic='([^']+)'/.exec(head) || /<h\d>([^<]+)<\/h\d>/.exec(head);
  return m ? m[1].replace(/&#39;|&apos;/g, "'").trim() : "";
}

function tagList(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/[,;/]| or /);
  return list.map((t) => String(t).trim().toLowerCase().replace(/^language dependent$/, "language-dependent")).filter((t) => t && t !== "none" && !t.startsWith("see text"));
}

function headerValue(desc, label) {
  const re = new RegExp(`${label}:\\s*(?:</[^>]+>|<br\\s*/?>|\\s|<td[^>]*>)*([^<\\n]+)`, "i");
  return (re.exec(desc)?.[1] || "").trim();
}

/** Name of the spell a variant is based on ("This spell functions like fireball, except..."). */
export function parentSpellName(desc) {
  const text = String(desc || "").replace(/<table[\s\S]*?<\/table>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const m = /\b(?:functions?|works?|acts?)\s+(?:just\s+)?(?:like|as)\s+(?:the\s+spell\s+|the\s+)?([a-z][a-z'’\-/ ]{1,40}?)\s*(?:,|\.|\s+spell\b|\s+except\b|\s+but\b|\s+with the\b)/i.exec(text);
  return m ? m[1].trim() : "";
}

function parseCost(text, unit) {
  const m = new RegExp(`(\\d[\\d,]*)\\s*${unit}`, "i").exec(String(text || ""));
  return m ? Number(m[1].replace(/,/g, "")) : 0;
}

/**
 * Facts about a spell. `name` may be omitted when only `system` is available.
 */
export function spellMeta(spellOrSystem, name = "") {
  const sys = (spellOrSystem?.system && typeof spellOrSystem.system === "object" ? spellOrSystem.system : spellOrSystem) || {};
  const desc = spellDescription(sys);
  const spellName = name || (spellOrSystem?.system ? spellOrSystem.name : "") || sys.srdName || spellNameFromDescription(desc);
  const isPower = (/psionic|powers/i.test(String(sys.source || "")) && !/psionicspells/i.test(String(sys.source || "")))
    || /^(clairsentience|metacreativity|psychokinesis|psychometabolism|psychoportation|telepathy)/i.test(String(sys.school || ""));
  const srd = isPower ? null : srdSpell(spellName);
  const key = spellKey(spellName);

  let school = normalizeSchool(sys.school) || srd?.school || "";
  let subschools = tagList(sys.subschool);
  let descriptors = tagList(sys.descriptors);
  if (!subschools.length && srd) subschools = srd.subschools;
  if (!descriptors.length) {
    if (srd) descriptors = srd.descriptors;
    else {
      const legacy = tagList(sys.domain);
      if (legacy.length && legacy.every((t) => DESCRIPTORS.includes(t))) descriptors = legacy;
    }
  }
  if (!srd && (!subschools.length || !descriptors.length)) {
    const head = desc.slice(0, 600).replace(/<[^>]+>/g, " ");
    const m = /\b(abjuration|conjuration|divination|enchantment|evocation|illusion|necromancy|transmutation)\s*(?:\(([^)]+)\))?\s*(?:\[([^\]]+)\])?/i.exec(`${sys.school || ""} ${head}`);
    if (m) {
      if (!school) school = m[1].toLowerCase();
      if (!subschools.length && m[2]) subschools = tagList(m[2]);
      if (!descriptors.length && m[3]) descriptors = tagList(m[3]);
    }
  }

  let save = String(sys.saveText || sys.save?.text || "").trim();
  if (!save) save = headerValue(desc, "Saving Throw");
  if (!save && srd) save = srd.save;
  if (!save && !srd && desc) {
    const parent = parentSpellName(desc);
    save = (parent && srdSpell(parent)?.save) || "";
  }

  let gp = Number(sys.materialCost) || 0;
  let xp = Number(sys.xpCost) || 0;
  let gpVariable = false;
  let xpVariable = false;
  if (srd) {
    gp ||= srd.gp;
    xp ||= srd.xp;
    gpVariable = srd.gpVariable;
    xpVariable = srd.xpVariable;
  } else {
    if (!gp) gp = parseCost(sys.materialComponent, "gp");
    if (!xp && /xp cost/i.test(desc)) xp = parseCost(/xp cost:?\s*(?:<[^>]+>|\s)*([^<]{0,80})/i.exec(desc)?.[1], "(?:xp|experience)");
  }

  let sr = sys.spellResistance === true || sys.spellResistance === "true";
  if (sys.spellResistance == null && srd) sr = srd.sr;
  if (!srd && sys.spellResistance == null) sr = /^yes/i.test(headerValue(desc, "Spell Resistance"));

  const text = (v) => String((v && typeof v === "object" ? v.value : v) ?? "").trim();
  return {
    key, name: spellName, known: Boolean(srd), isPower,
    school, subschools, descriptors, save, sr,
    srHarmless: Boolean(srd?.srHarmless) || /harmless/i.test(save),
    duration: text(sys.duration) || srd?.duration || "",
    range: text(sys.range) || srd?.range || "",
    levels: srd?.levels || {},
    gp, gpVariable, gpArcaneOnly: Boolean(srd?.gpArcaneOnly), xp, xpVariable,
  };
}

/** Save ability named in save text. "None or Reflex half" yields ref; object-only saves are skipped when another exists. */
export function saveAbilityFromText(text) {
  const lower = String(text || "").toLowerCase();
  if (!lower) return "";
  const parts = lower.split(/;|,|\bor\b|\band\b|\bthen\b/);
  const find = (s) => (/\bfort(?:itude)?\b/.test(s) ? "fort" : /\bref(?:lex)?\b/.test(s) ? "ref" : /\bwill\b/.test(s) ? "will" : "");
  for (const p of parts) {
    if (/\(object/.test(p)) continue;
    const a = find(p);
    if (a) return a;
  }
  return find(lower);
}
