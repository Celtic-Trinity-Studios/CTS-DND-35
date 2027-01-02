/**
 * Creature type immunities and defenses read from special qualities.
 */

import { plainText, splitTop } from "./monster-text.mjs";

export const ENERGY_TYPES = ["fire", "cold", "acid", "electricity", "sonic"];

const LIFELESS = ["mind-affecting", "poison", "sleep", "paralysis", "stun", "disease", "death", "critical", "sneak", "energy-drain", "ability-drain", "fatigue", "exhaustion", "nonlethal", "charm", "compulsion"];
const BASIC = ["poison", "sleep", "paralysis", "stun", "critical", "sneak"];

export const TYPE_IMMUNITIES = {
  // Undead still take damage to mental ability scores; "ability-drain" covers drain of any score.
  undead: LIFELESS,
  construct: [...LIFELESS, "ability-damage", "necromancy"],
  "living construct": ["poison", "sleep", "paralysis", "disease", "energy-drain", "ability-drain", "fatigue", "exhaustion"],
  deathless: [...LIFELESS.filter((t) => t !== "mind-affecting" && t !== "charm" && t !== "compulsion")],
  elemental: [...BASIC, "flanking"],
  ooze: [...BASIC, "polymorph", "flanking", "gaze"],
  plant: [...BASIC, "polymorph", "mind-affecting", "charm", "compulsion"],
  vermin: ["mind-affecting", "charm", "compulsion"],
};

export const SUBTYPE_IMMUNITIES = {
  swarm: ["critical", "sneak", "flanking", "trip", "grapple"],
  incorporeal: ["critical", "sneak", "grapple"],
  angel: ["petrification"],
  archon: ["petrification"],
  eladrin: ["petrification"],
  guardinal: ["petrification"],
  baatezu: ["poison"],
  tanarri: ["poison"],
  "tanar'ri": ["poison"],
  yugoloth: ["poison"],
  elf: ["sleep"],
  elven: ["sleep"],
  "half-elf": ["sleep"],
};

export const CREATURE_TYPES = ["aberration", "animal", "construct", "dragon", "elemental", "fey", "giant", "magical beast", "monstrous humanoid", "humanoid", "ooze", "outsider", "plant", "undead", "vermin", "deathless"];

/** Canonical creature type from free text such as "Elemental (Fire)". */
export function creatureTypeKey(text) {
  const t = String(text || "").toLowerCase();
  if (!t) return "";
  let best = "";
  let at = Infinity;
  for (const type of CREATURE_TYPES) {
    const i = t.search(new RegExp(`\\b${type}s?\\b`));
    if (i >= 0 && i < at) { at = i; best = type; }
  }
  return best;
}

const TAGS = [
  [/mind[- ]?(?:affecting|influencing|affect)|mental (?:influence|effects)|enchantment/, "mind-affecting"],
  [/\bpoison/, "poison"],
  [/\bsleep/, "sleep"],
  [/paraly/, "paralysis"],
  [/\bstun/, "stun"],
  [/\bdisease/, "disease"],
  [/\bdeath (?:effects?|attacks?|magic|spells?)|^death$/, "death"],
  [/\bfear\b/, "fear"],
  [/polymorph|transformation|form-altering/, "polymorph"],
  [/ability damage/, "ability-damage"],
  [/ability drain/, "ability-drain"],
  [/energy drain|level drain/, "energy-drain"],
  [/critical/, "critical"],
  [/sneak attack|precision/, "sneak"],
  [/flank/, "flanking"],
  [/fatigue/, "fatigue"],
  [/exhaustion/, "fatigue"],
  [/\bcharm/, "charm"],
  [/compulsion/, "compulsion"],
  [/petrif/, "petrification"],
  [/\bgaze/, "gaze"],
  [/blind/, "blindness"],
  [/nonlethal|subdual/, "nonlethal"],
  [/necroman/, "necromancy"],
  [/^force\b|force effects?/, "force"],
  [/weapon damage/, "weapon"],
  [/^(?:all )?magic(?:al)?(?: and supernatural effects)?$|^spells$/, "magic"],
  [/illusion/, "illusion"],
  [/\bgas(?:es)?\b/, "gas"],
  [/negative energy/, "negative-energy"],
];

function energyOf(term) {
  const t = term.trim();
  const m = t.match(/^(?:all |any |magical |normal )?(fire|cold|acid|electricity|electrical|lightning|sonic)(?: damage| effects?| attacks?| and heat)?$/);
  if (!m) return "";
  return /electr|lightning/.test(m[1]) ? "electricity" : m[1];
}

function tagOf(term) {
  const t = term.trim().replace(/^(?:all|any|to|other|the)\s+/, "").replace(/^(?:all|any|to)\s+/, "");
  if (!t || t.length > 60) return "";
  for (const [re, tag] of TAGS) if (re.test(t)) return tag;
  return "";
}

export function emptyDefenses() {
  return { immunities: {}, resist: {}, immune: {}, vulnerable: {}, fastHealing: 0, regeneration: 0, regenerationBypass: "", dr: [], sr: 0, traits: {}, senses: {} };
}

function grant(out, term) {
  const e = energyOf(term);
  if (e) { out.immune[e] = true; return true; }
  const tag = tagOf(term);
  if (!tag) return false;
  out.immunities[tag] = true;
  if (tag === "critical") out.immunities.sneak = true;
  if (tag === "mind-affecting") { out.immunities.charm = true; out.immunities.compulsion = true; }
  return true;
}

const terms = (s) => s.split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or|nor)\s+|\s*\/\s*/).map((t) => t.trim()).filter(Boolean);

/** Read immunities out of a prose paragraph. */
function proseImmunities(out, text) {
  const t = text.toLowerCase().replace(/\([^)]*\)/g, "");
  const re = /(?:immun(?:e|ity|ities)\s+to|not subject to|cannot be harmed by|not affected by|takes? no damage from)\s+([^.;:]+)/g;
  for (const m of t.matchAll(re)) {
    if (/(?:not|n't|never|no longer)\s+$/.test(t.slice(Math.max(0, m.index - 12), m.index))) continue;
    const clause = m[1].split(/\b(?:except|unless|while|when|if|because|but|of (?:that|the same)|from (?:that|other))\b/)[0];
    for (const term of terms(clause)) {
      if (/massive damage|fortitude/.test(term)) continue;
      grant(out, term.replace(/\s+(?:spells?|effects?|attacks?|spells and effects)(?: and effects| or effects)?$/, (x) => (/death/.test(term) ? x : "")));
    }
  }
}

/** Parse a comma-separated special qualities line. */
export function parseQualities(text, out = emptyDefenses()) {
  const q = plainText(text).toLowerCase().replace(/[—–]/g, "-");
  if (!q) return out;

  for (const m of q.matchAll(/fast healing\s*:?\s*(\d+)/g)) out.fastHealing = Math.max(out.fastHealing, Number(m[1]));
  for (const m of q.matchAll(/regeneration\s*:?\s*(\d+)\s*(?:\(([^)]*)\)|\/([a-z ,]+?))?(?=[,;.]|$|\s)/g)) {
    out.regeneration = Math.max(out.regeneration, Number(m[1]));
    const by = m[2] || m[3];
    if (by && !out.regenerationBypass) out.regenerationBypass = regenerationBypass(by) || by.trim();
  }
  for (const m of q.matchAll(/(?:spell resistance|power resistance|\bsr|\bpr)\s*:?\s*(\d+)/g)) out.sr = Math.max(out.sr, Number(m[1]));
  for (const m of q.matchAll(/(?:damage reduction|\bdr)\s*:?\s*(\d+)\s*\/\s*([^,;.)]+)((?:,\s*(?:and\s+)?\d+\s*\/\s*[^,;.)]+)*)/g)) {
    const add = (a, b) => {
      const bypass = b.trim();
      if (!out.dr.some((r) => r.amount === Number(a) && r.bypass === bypass)) out.dr.push({ amount: Number(a), bypass });
    };
    add(m[1], m[2]);
    for (const x of (m[3] || "").matchAll(/(\d+)\s*\/\s*([^,]+)/g)) add(x[1], x[2]);
  }

  const E = "(fire|cold|acid|electricity|sonic)";
  const resist = (e, n) => { out.resist[e] = Math.max(out.resist[e] || 0, Number(n)); };
  for (const m of q.matchAll(new RegExp(`${E}\\s+resistance\\s+(\\d+)`, "g"))) resist(m[1], m[2]);
  for (const m of q.matchAll(new RegExp(`resist(?:ance)?(?:\\s+to)?\\s+((?:${E}\\s+\\d+(?:\\s*(?:,|and|,\\s*and)\\s*)?)+)`, "g"))) {
    for (const x of m[1].matchAll(new RegExp(`${E}\\s+(\\d+)`, "g"))) resist(x[1], x[2]);
  }
  for (const m of q.matchAll(new RegExp(`${E}\\s+(?:and\\s+${E}\\s+)?resistance\\s+(\\d+)`, "g"))) if (m[2]) { resist(m[1], m[3]); resist(m[2], m[3]); }
  for (const m of q.matchAll(new RegExp(`vulnerab(?:le|ility)\\s+to\\s+${E}(?:\\s+and\\s+${E})?`, "g"))) { out.vulnerable[m[1]] = true; if (m[2]) out.vulnerable[m[2]] = true; }
  for (const m of q.matchAll(new RegExp(`${E}\\s+vulnerability`, "g"))) out.vulnerable[m[1]] = true;

  // Immunity lists run across commas: "immunity to fire, sleep, and paralysis".
  const parts = splitTop(q, ",;");
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].replace(/\.$/, "");
    const lead = p.match(/(?:^|\s)immun(?:e|ity|ities)\s*(?:to|:)\s*(.+)$/);
    if (lead) {
      for (const term of terms(lead[1])) grant(out, term);
      let j = i + 1;
      const pending = [];
      while (j < parts.length) {
        const next = parts[j];
        const ts = terms(next.replace(/^(?:and|or)\s+/, ""));
        if (!ts.length || !ts.every((t) => energyOf(t) || (tagOf(t) && t.split(" ").length <= 3))) break;
        pending.push(...ts);
        j++;
        if (/^(?:and|or)\s|\s(?:and|or)\s/.test(next)) { pending.forEach((t) => grant(out, t)); i = j - 1; break; }
      }
      continue;
    }
    const tail = p.match(/^(.+?)\s+immunit(?:y|ies)$/);
    if (tail && !/learned|oozelike/.test(tail[1])) {
      if (tail[1] === "magic" || tail[1] === "spell") out.immunities.magic = true;
      else for (const term of terms(tail[1])) grant(out, term);
    }
    const tr = p.match(/^(undead|construct|elemental|ooze|plant|vermin|swarm|incorporeal|abomination|living construct)\s+(?:traits|subtype|immunities)$/);
    if (tr) applyTraitName(out, tr[1]);
    if (/^(fire|cold) subtype$/.test(p)) applySubtype(out, p.split(" ")[0]);
    if (p === "evasion") out.traits.evasion = true;
    if (p === "improved evasion") { out.traits.evasion = true; out.traits.improvedEvasion = true; }
    if (p === "uncanny dodge") out.traits.uncannyDodge = true;
    if (p === "improved uncanny dodge") { out.traits.uncannyDodge = true; out.traits.improvedUncannyDodge = true; }
    if (p === "all-around vision" || p === "all around vision") out.immunities.flanking = true;
  }

  for (const [key, re] of [["darkvision", /darkvision\s*(?:out to\s*)?(\d+)/], ["blindsense", /blindsense\s*(\d+)/], ["blindsight", /blindsight\s*(\d+)/], ["tremorsense", /tremorsense\s*(\d+)/]]) {
    const m = q.match(re);
    if (m) out.senses[key] = Math.max(out.senses[key] || 0, Number(m[1]));
  }
  if (/low-light vision/.test(q)) out.senses.lowLightVision = true;
  if (/\bscent\b/.test(q)) out.senses.scent = true;
  return out;
}

function applyTraitName(out, name) {
  const list = name === "abomination"
    ? ["polymorph", "petrification", "energy-drain", "ability-drain", "ability-damage", "mind-affecting", "charm", "compulsion"]
    : TYPE_IMMUNITIES[name] || SUBTYPE_IMMUNITIES[name] || [];
  for (const t of list) out.immunities[t] = true;
  if (name === "incorporeal") out.traits.incorporeal = true;
  if (name === "swarm") out.traits.swarm = true;
}

function applySubtype(out, sub) {
  for (const t of SUBTYPE_IMMUNITIES[sub] || []) out.immunities[t] = true;
  if (sub === "fire") { out.immune.fire = true; out.vulnerable.cold = true; }
  if (sub === "cold") { out.immune.cold = true; out.vulnerable.fire = true; }
  if (sub === "incorporeal") out.traits.incorporeal = true;
  if (sub === "swarm") out.traits.swarm = true;
}

/** Immunities from creature type and subtypes. */
export function typeDefenses(type, subtype = "", { mindless = false } = {}) {
  const out = emptyDefenses();
  const all = `${type || ""} ${subtype || ""}`.toLowerCase();
  const key = creatureTypeKey(type);
  if (key === "construct" && /living construct/.test(all)) applyTraitName(out, "living construct");
  else if (key) applyTraitName(out, key);
  if (key === "ooze" && mindless !== false) applyTraitName(out, "vermin");
  const inner = String(type || "").match(/\(([^)]*)\)/)?.[1] || "";
  for (const sub of `${inner},${subtype || ""}`.toLowerCase().split(/[,;/()]|\band\b/).map((s) => s.trim()).filter(Boolean)) {
    applySubtype(out, sub.replace(/\s*subtype$/, ""));
  }
  return out;
}

const BYPASS_WORDS = ["cold iron", "fire", "acid", "cold", "electricity", "sonic", "force", "good", "evil", "lawful", "chaotic", "silver", "adamantine", "epic", "magic", "bludgeoning", "piercing", "slashing", "holy", "unholy", "positive energy", "vile", "jade", "byeshk", "crystal"];

/** Damage types that bypass regeneration, as a comma list. */
export function regenerationBypass(text) {
  const t = plainText(text).toLowerCase().replace(/silvered/g, "silver").replace(/-aligned/g, "").replace(/\bholy\b/g, "good").replace(/\bunholy\b/g, "evil");
  if (/no form of attack|nothing deals|no (?:known )?(?:type|form) of (?:attack|damage)/.test(t)) return "";
  let clause = "";
  let m = t.match(/([a-z ,]+?)\s+(?:damage\s+)?(?:both\s+)?(?:deals?|inflicts?|causes?|does|do)\s+(?:normal|lethal|real)\s+damage/);
  if (m) clause = m[1];
  else if ((m = t.match(/takes?\s+(?:normal\s+|lethal\s+|real\s+)?damage\s+(?:only\s+)?from\s+([^.]+)/))) clause = m[1];
  else if ((m = t.match(/(?:except|bypassed by|overcome by|suppressed by)\s+(?:for\s+)?(?:that\s+)?(?:dealt\s+by\s+|from\s+)?([^.]+)/))) clause = m[1];
  else if (t.length < 50) clause = t;
  if (!clause) return "";
  clause = clause.split(/,?\s*and double damage/)[0];
  const found = [];
  for (const piece of clause.split(/,|\bor\b|\band\b/)) {
    let rest = piece;
    const hits = [];
    for (const w of BYPASS_WORDS) {
      const re = new RegExp(`\\b${w}\\b`);
      if (re.test(rest)) { hits.push(w); rest = rest.replace(re, " "); }
    }
    if (!hits.length) continue;
    const term = hits.join(" ");
    if (!found.includes(term)) found.push(term);
  }
  return found.join(", ");
}

/** Add defenses described in ability paragraphs. */
export function parseDefenseAbilities(abilities = [], out = emptyDefenses()) {
  for (const a of abilities) {
    const name = String(a.name || "").toLowerCase().trim();
    const text = String(a.text || "");
    if (/^fast healing/.test(name)) {
      const m = name.match(/(\d+)/) || text.match(/(?:rate of|heals?|regains?|fast healing(?: of)?)\s+(\d+)\s*(?:hit\s*)?(?:points?|hp)?[^.]{0,30}?(?:per|each|every|a)\s+round/i)
        || text.match(/(\d+)\s*(?:hit points?|points? of damage|hp)\s*(?:per|each|every|a)\s+round/i) || text.match(/fast healing\s+(\d+)/i);
      if (m && !out.fastHealing) out.fastHealing = Number(m[1]);
    } else if (/^regeneration/.test(name)) {
      const m = name.match(/(\d+)/) || text.match(/regeneration\s+(\d+)/i) || text.match(/(?:rate of|heals?|regains?|regenerates?)\s+(\d+)/i)
        || text.match(/(\d+)\s*(?:points?|hit points?|hp)[^.]{0,30}?(?:per|each|every)\s+round/i);
      if (m && !out.regeneration) out.regeneration = Number(m[1]);
      if (!out.regenerationBypass) out.regenerationBypass = regenerationBypass(text);
    } else if (/^(?:oozelike |racial )?immunities$|^abomination traits$/.test(name)) {
      if (name === "abomination traits") applyTraitName(out, "abomination");
      proseImmunities(out, text.split(/spells known/i)[0].slice(0, 700));
      if (!/immun|subject/i.test(text) && text.length < 200) for (const term of terms(text.toLowerCase().replace(/\.$/, ""))) grant(out, term);
      if (name === "abomination traits") parseQualities(text, out);
    } else if (/^(?:magic|spell) immunity$|^immun(?:e|ity) to (?:magic|spells)$/.test(name)) {
      out.immunities.magic = true;
    } else if (/^immun(?:e|ity) to /.test(name)) {
      for (const term of terms(name.replace(/^immun(?:e|ity) to /, ""))) grant(out, term);
    } else if (/^(.+?) immunity$/.test(name) && !/learned/.test(name)) {
      grant(out, name.replace(/ immunity$/, ""));
    } else if (/^resistances?(?: to energy)?$|^energy resistance$/.test(name)) {
      parseQualities(text.replace(/resistance\s+(\d+)\s+to\s+([a-z ,]+?)(?=[.;]|$)/gi, (x, n, list) => terms(list.toLowerCase()).map((e) => `${e} resistance ${n}`).join(", ")), out);
    } else if (/^vulnerab/.test(name) || /vulnerability$/.test(name)) {
      parseQualities(name, out);
    } else if (/^(evasion|improved evasion|uncanny dodge|improved uncanny dodge|all-around vision|incorporeal traits|swarm traits)$/.test(name)) {
      parseQualities(name, out);
    } else if (/^(darkvision|blindsense|blindsight|tremorsense)$/.test(name) && !out.senses[name]) {
      const m = text.match(/(\d+)[- ]*(?:feet|foot|ft)/i);
      if (m) out.senses[name] = Number(m[1]);
    } else if (name === "scent") out.senses.scent = true;
    else if (name === "low-light vision") out.senses.lowLightVision = true;
    else if (/^damage reduction/.test(name) && !out.dr.length) {
      const m = `${name} ${text}`.match(/(\d+)\s*\/\s*([a-z -]+?)(?=[.,;(]|$| and (?:its|their|a|the)\b)/i);
      if (m) out.dr.push({ amount: Number(m[1]), bypass: m[2].trim().toLowerCase() });
    }
  }
  return out;
}

export function mergeDefenses(into, from) {
  Object.assign(into.immunities, from.immunities);
  Object.assign(into.immune, from.immune);
  Object.assign(into.vulnerable, from.vulnerable);
  Object.assign(into.traits, from.traits);
  for (const [k, v] of Object.entries(from.resist || {})) into.resist[k] = Math.max(into.resist[k] || 0, v);
  for (const [k, v] of Object.entries(from.senses || {})) into.senses[k] = typeof v === "number" ? Math.max(into.senses[k] || 0, v) : v;
  into.fastHealing = Math.max(into.fastHealing, from.fastHealing || 0);
  into.regeneration = Math.max(into.regeneration, from.regeneration || 0);
  into.regenerationBypass ||= from.regenerationBypass || "";
  into.sr = Math.max(into.sr, from.sr || 0);
  if (!into.dr.length && from.dr?.length) into.dr = [...from.dr];
  return into;
}
