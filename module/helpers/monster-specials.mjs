/**
 * Turn monster special attack text into mechanics.
 * Each special: { id, kind, name, text, dc, save, damage, damageType, extra, triggers, ... }
 */

import { ABILITY_RE, abilityKey, parseDamageText, titleCase } from "./monster-attacks.mjs";
import { isBlank, plainText, splitTop } from "./monster-text.mjs";
import { BASE_SIZE_ORDER, getSizeIndex, getSizeLabel } from "./size-rules.mjs";

const DICE = "\\d+d\\d+(?:\\s*[+-]\\s*\\d+(?!d|\\d))?";
const AMT = `(?:${DICE}|\\d+)`;
const NUM = { one: 1, a: 1, single: 1, two: 2, both: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const numWord = (w) => NUM[String(w).toLowerCase()] ?? (Number(w) || 0);
const f = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
const ABBR = { str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" };

const SIZE_WORDS = { fine: "fine", diminutive: "dim", tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg", colossal: "col" };
const SIZE_RE = Object.keys(SIZE_WORDS).join("|");

/* SRD poison tables that the source text leaves out. */
const VIPER = { tiny: [11, "1d6 Con"], sm: [11, "1d6 Con"], med: [11, "1d6 Con"], lg: [11, "1d6 Con"], huge: [14, "1d6 Con"] };

export function findDc(text) {
  const t = String(text || "");
  const m = t.match(/\bDC\s*(?:of\s*|is\s*)?(\d+)(?!\s*\+|\d)/i) || t.match(/\bDC\b[^.\d]{0,40}?\bis\s+(\d+)/i) || t.match(/save DC[^.]{0,40}?is (\d+)/i);
  return m ? Number(m[1]) : 0;
}
export function findSave(text, fallback = "") {
  const m = String(text || "").match(/\b(fortitude|fort|reflex|ref|will)\b(?=[^.]{0,25}(?:sav|DC|half|negat|partial))|\b(?:sav\w*|DC\s*\d+)[^.]{0,12}\b(fortitude|reflex|will)\b/i)
    || String(text || "").match(/\b(fortitude|reflex)\b/i);
  if (!m) return fallback;
  const w = (m[1] || m[2]).toLowerCase();
  return w.startsWith("f") ? "fort" : w.startsWith("r") ? "ref" : "will";
}
function dcAbility(text, fallback) {
  const m = String(text).match(new RegExp(`\\b(${ABILITY_RE})[- ]*(?:based|modifier|mod)\\b`, "i"));
  return m ? abilityKey(m[1]) : fallback;
}
function findDice(text) {
  return f(String(text).match(new RegExp(DICE, "i"))?.[0]);
}
function energyType(text) {
  const m = String(text).match(/\b(fire|cold|acid|electricity|lightning|sonic|force|bludgeoning|piercing|slashing|crushing|negative energy|positive energy)\b/i);
  if (!m) return "";
  const t = m[1].toLowerCase();
  return t === "lightning" ? "electricity" : t === "crushing" ? "bludgeoning" : t;
}
function range(text) {
  const m = String(text).match(/(\d+)[- ]*(?:feet|foot|ft)\b/i);
  return m ? Number(m[1]) : 0;
}
/** Duration in rounds as a formula. */
export function findDuration(full) {
  const text = String(full).split(/(?<=[.;])\s+/).filter((x) => !/(?:24|twenty-four) hours|one day|1 day|cannot be affected|is immune/i.test(x)).join(" ");
  const m = String(text).match(new RegExp(`(?:for|lasts?|lasting|duration(?: of)?)\\s+(?:another\\s+|an additional\\s+|up to\\s+)?(${AMT}|one|a)\\s*(round|minute|hour|day)s?`, "i"))
    || String(text).match(new RegExp(`(${AMT})\\s*(round|minute|hour)s?`, "i"));
  if (!m) return "";
  const n = /^\d/.test(m[1]) ? f(m[1]) : "1";
  const mult = { round: 1, minute: 10, hour: 600, day: 14400 }[m[2].toLowerCase()];
  if (mult === 1) return n;
  return /^\d+$/.test(n) ? String(Number(n) * mult) : `(${n})*${mult}`;
}

const ATTACK_WORDS = ["tail slap", "tail slam", "tail", "claw", "bite", "slam", "tentacle", "talon", "pincer", "sting", "gore", "arm", "tendril", "tongue", "touch", "wing", "hoof", "horn", "pseudopod", "antenna", "forelimb", "head spike", "spinning blade", "rake", "swarm", "tusk", "beak", "mandible", "strand", "spiked chain", "ray", "butt", "kick", "vine", "root", "branch", "appendage", "limb", "leg", "fist", "unarmed", "proboscis", "snakes", "quill", "coil whip", "whip", "coil", "tentacle rake"];
/** Attack names mentioned in a phrase. */
export function attacksMentioned(text) {
  let t = String(text).toLowerCase().replace(/hooves/g, "hoof").replace(/antennae/g, "antenna").replace(/\bbitten\b/g, "bite").replace(/\bbites\b/g, "bite").replace(/\bstinger\b/g, "sting").replace(/\btouches\b/g, "touch");
  const out = [];
  for (const w of ATTACK_WORDS) {
    const re = new RegExp(`\\b${w}(?:e?s)?\\b`);
    if (re.test(t)) { out.push(w); t = t.replace(new RegExp(`\\b${w}(?:e?s)?\\b`, "g"), " "); }
  }
  return out;
}
export function triggerMatches(triggers, attackName) {
  if (!triggers?.length) return true;
  const n = String(attackName || "").toLowerCase().replace(/hoove?s?/, "hoof").replace(/antennae/, "antenna");
  return triggers.some((t) => n.includes(t) || (t === "touch" && /touch/.test(n)));
}

const CONDITIONS = [
  [/turn(?:s|ed)? (?:in)?to stone|petrif/i, "petrified", "petrification"],
  [/paraly/i, "paralyzed", "paralysis"],
  [/\bcharm/i, "charmed", "charm"],
  [/\bconfus/i, "confused", "mind-affecting"],
  [/\bpanic/i, "panicked", "fear"],
  [/\bcower/i, "cowering", "fear"],
  [/\bstun/i, "stunned", "stun"],
  [/\bshaken\b/i, "shaken", "fear"],
  [/\bfear\b|frighten/i, "frightened", "fear"],
  [/\bnause/i, "nauseated", ""],
  [/\bsicken/i, "sickened", ""],
  [/\bdazed?\b/i, "dazed", ""],
  [/\bdazzl/i, "dazzled", ""],
  [/\bblind(?:ed|ness)?\b/i, "blinded", "blindness"],
  [/\bdeafen/i, "deafened", ""],
  [/\bslow(?:ed)?\b/i, "slowed", ""],
  [/\bfascinat/i, "fascinated", "mind-affecting"],
  [/\bentangl/i, "entangled", ""],
  [/\bexhaust/i, "exhausted", "fatigue"],
  [/\bfatigu/i, "fatigued", "fatigue"],
  [/\bdominat/i, "charmed", "compulsion"],
  [/\bsleep\b|unconscious/i, "unconscious", "sleep"],
  [/\bdeath\b|\bslay|\bslain\b|instantly kill|\bdies?\b|\bkilled\b/i, "dead", "death"],
];
function findCondition(text) {
  let best = null;
  let at = Infinity;
  for (const [re, condition, tag] of CONDITIONS) {
    const i = String(text).search(re);
    if (i >= 0 && i < at) { at = i; best = { condition, tag }; }
  }
  return best;
}

/** Ability damage or drain mentioned in prose. */
export function findAbilityDamage(text, fallbackAbility = "", drainDefault = false) {
  const t = String(text).replace(/\bDC\s*\d+/gi, "DC");
  const out = [];
  const add = (ability, formula, drain) => {
    if (ability && formula && !out.some((o) => o.ability === ability)) out.push({ ability, formula: f(formula), drain });
  };
  const re1 = new RegExp(`(${AMT})\\s*(?:points?\\s*)?(?:of\\s*)?(?:(temporary|permanent)\\s+)?(${ABILITY_RE})\\b\\.?\\s*(drain|damage)?`, "gi");
  for (const m of t.matchAll(re1)) {
    const ctx = t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 12);
    if (!m[4] && !m[3] && !/drain|damage|point/i.test(ctx) && !/points?/i.test(m[0])) continue;
    add(abilityKey(m[3]), m[1], /drain/i.test(m[4] || "") || /permanent/i.test(m[2] || "") || (!m[4] && !m[2] && (drainDefault || /drain/i.test(ctx))));
  }
  const re2 = new RegExp(`(${ABILITY_RE})\\s+(?:score\\s+)?(?:(?:drain|damage)\\s*(?:of\\s*)?|by\\s+)(${AMT})`, "gi");
  for (const m of t.matchAll(re2)) add(abilityKey(m[1]), m[2], drainDefault || /drain|reduces/i.test(t.slice(Math.max(0, m.index - 60), m.index + m[0].length)));
  if (!out.length && fallbackAbility) {
    const m = t.match(new RegExp(`(${AMT})\\s*points?`, "i"));
    if (m) add(fallbackAbility, m[1], drainDefault);
  }
  return out;
}

function poisonEffect(s) {
  let e = String(s || "").trim().replace(/^(?:is|are)\s+(?:the same\s*)?/i, "").replace(/^\(|\)$/g, "").replace(/[.,;]+$/, "").trim();
  const list = findAbilityDamage(e);
  if (list.length) return list.map((a) => `${a.formula} ${ABBR[a.ability]}${a.drain ? " drain" : ""}`).join(" + ");
  return e.replace(/\s+temporary\s+/i, " ").slice(0, 120);
}

function parsePoison(text, ctx) {
  const t = text.replace(/\(?(?:The )?(?:save )?DCs? (?:is|are) [^.]*\.?/gi, " ");
  let initial = "";
  let secondary = "";
  let dc = findDc(text);
  let m;
  if ((m = t.match(/initial and secondary damage\s*(?:is\s*)?(?:the same\s*)?[:(]?\s*([^.;)]+)/i))) initial = secondary = poisonEffect(m[1]);
  else if ((m = t.match(/initial damage\s*(?:is\s*)?:?\s*([^,;.]+?)\s*[,;]\s*(?:and\s*)?secondary damage\s*(?:is\s*)?:?\s*([^;.]+?)(?=[,;]?\s*(?:the save|fort|$)|\.|;)/i))
    || (m = t.match(/initial damage\s*(?:is\s*)?:?\s*([^,;.]+?)\s*[,;]\s*(?:and\s*)?secondary damage\s*(?:is\s*)?:?\s*([^;.]+)/i))) {
    initial = poisonEffect(m[1]);
    secondary = poisonEffect(m[2]);
  } else if ((m = t.match(/initial(?: damage)?\s*:?\s*([^,;/]+)[,;/]\s*secondary(?: damage)?\s*:?\s*([^,;.]+)/i))) {
    initial = poisonEffect(m[1]);
    secondary = poisonEffect(m[2]);
  }
  if (!initial) {
    const row = ctx.poisonTable?.[ctx.size];
    if (row) { dc = row[0]; initial = secondary = row[1]; }
  }
  if (!initial) {
    const list = findAbilityDamage(t);
    if (list.length) {
      initial = `${list[0].formula} ${ABBR[list[0].ability]}`;
      const all = [...t.matchAll(new RegExp(`(${AMT})\\s*(?:points?\\s*)?(?:of\\s*)?(?:temporary\\s+)?(${ABILITY_RE})\\b`, "gi"))];
      secondary = all[1] ? `${f(all[1][1])} ${ABBR[abilityKey(all[1][2])]}` : initial;
    } else if ((m = t.match(/\bor\s+(?:be\s+|lapse\s+)?([^.]+)/i)) && dc) {
      initial = poisonEffect(m[1]);
    }
  }
  return { dc, initial, secondary };
}

/** Size-indexed poison table in the full text. */
export function readPoisonTable(html) {
  const src = String(html || "");
  if (!/Fort DC/i.test(src)) return null;
  const t = plainText(src);
  const i = t.search(/Fort DC\s+Damage/i);
  if (i < 0) return null;
  const table = {};
  for (const m of t.slice(i, i + 400).matchAll(new RegExp(`(${SIZE_RE})\\s+(\\d+)\\s+(${AMT}\\s+(?:${ABILITY_RE}))`, "gi"))) table[SIZE_WORDS[m[1].toLowerCase()]] = [Number(m[2]), m[3]];
  return Object.keys(table).length ? table : null;
}

/** Largest size index a special can affect, or null for any. */
function maxSize(text, sizeIdx, fallback) {
  const t = text.toLowerCase();
  if (/any size/.test(t)) return null;
  let m = t.match(new RegExp(`\\b(${SIZE_RE})(?:-size)?\\s+(?:or|and)\\s+(?:smaller|less)`));
  if (m) return getSizeIndex(SIZE_WORDS[m[1]]);
  m = t.match(/(one|two|three|\d)\s+(?:or more\s+)?size(?:s| categor(?:y|ies))?\s+(?:or more\s+)?smaller/);
  if (m) return sizeIdx - numWord(m[1]);
  m = t.match(/(one|two|\d)\s+size(?:s| categor(?:y|ies))?\s+larger/);
  if (m) return sizeIdx + numWord(m[1]);
  if (/(?:its|same|own) size or smaller|size or smaller|equal to or smaller/.test(t)) return sizeIdx;
  if (/smaller (?:size )?than|smaller opponent|opponent smaller|of a smaller size/.test(t)) return sizeIdx - 1;
  return fallback;
}

function classify(name) {
  const n = name.toLowerCase().trim();
  if (/^improved grab|^grab$/.test(n)) return "grab";
  if (/^rend(?:ing)?$|^rend\b(?! armor)/.test(n) && !/armor/.test(n)) return "rend";
  if (/^trample/.test(n)) return "trample";
  if (/\bgaze\b/.test(n) && !/immun|avert/.test(n)) return "gaze";
  if (/^swallow whole|^swallow$/.test(n)) return "swallow";
  if (/^constrict/.test(n)) return "constrict";
  if (/constrict/.test(n)) return "ability";
  if (/^rake\b/.test(n)) return "rake";
  if (/^pounce/.test(n)) return "pounce";
  if (/^frightful presence|^frightful/.test(n)) return "frightful";
  if (/^trip$|^trip\b|^improved trip$/.test(n) && !/^improved/.test(n)) return "trip";
  if (/\bpoison\b|^venom/.test(n) && !/use|immun|resist|neutralize|delay/.test(n)) return "poison";
  if (/^energy drain|^level drain/.test(n)) return "energyDrain";
  if (new RegExp(`^(?:${ABILITY_RE}|ability)\\s+(?:drain|damage|burn)|^blood drain|^drain blood`, "i").test(n)) return "ability";
  if (/^breath weapon/.test(n)) return "breath";
  if (/^crush$/.test(n)) return "crush";
  if (/^tail sweep/.test(n)) return "tailSweep";
  if (/^disease|mummy rot|ghoul fever|filth fever|demon fever|devil chills|red ache/.test(n) && !/immun|remove|cure/.test(n)) return "disease";
  if (/^paralyi?s|^paraly|^petrif|^fear$|^fear aura|^aura of fear|^stench|^distraction|^stun$|^stunning|^sleep$|^despair|^horrific appearance|^aura of (?:despair|menace|doom)/.test(n)) return "effect";
  return "";
}

const firstSentence = (t) => String(t).split(/(?<=[a-z0-9)])\.\s+(?=[A-Z])/)[0] || "";

function build(kind, name, listed, text, ctx) {
  const all = `${listed}. ${text}`;
  const hd = ctx.hd || 1;
  const sizeIdx = Math.max(0, getSizeIndex(ctx.size || "med"));
  const std = (ab) => 10 + Math.floor(hd / 2) + (ctx.mods?.[dcAbility(text, ab)] || 0);
  const dcOr = (ab) => findDc(listed) || findDc(text) || std(ab);
  const s = { kind, name: titleCase(name.toLowerCase()), text: (text || listed).slice(0, 600), triggers: [] };
  const listedDmg = listed.match(new RegExp(`(${DICE}(?:\\s*(?:plus|and)\\s*${DICE}\\s*\\w+)?)`, "i"));
  const setDamage = (fallbackType = "") => {
    if (listedDmg) {
      const d = parseDamageText(listedDmg[1]);
      s.damage = d.dice ? `${d.dice}${d.bonus ? (d.bonus > 0 ? "+" : "") + d.bonus : ""}` : String(d.bonus);
      s.damageType = d.damageType || fallbackType;
      if (d.extra.length) s.extra = d.extra;
    } else {
      const m = text.match(new RegExp(`(${DICE})\\s*(?:points?\\s*)?(?:of\\s*)?(\\w+)?`, "i"));
      s.damage = m ? f(m[1]) : "";
      s.damageType = (m && energyType(m[2] || "")) || fallbackType;
    }
  };
  const riderTriggers = (k) => (ctx.attacks || []).filter((a) => a.riders?.some((r) => r.kind === k)).map((a) => a.name.toLowerCase().replace(/ \d+$/, ""));
  const named = (k) => (ctx.attacks || []).filter((a) => a.riders?.some((r) => r.text && (name.toLowerCase().includes(r.text.toLowerCase()) || r.text.toLowerCase().includes(name.toLowerCase())))).map((a) => a.name.toLowerCase());

  switch (kind) {
    case "grab": {
      const lead = firstSentence(text);
      const clause = lead.match(/(?:with|using)\s+(?:an?\s+|its\s+|one of its\s+|either\s+)?([^.]*?)(?:attack|,|\.|$| and (?:deals|attempts)| during)/i)?.[1] || lead;
      s.triggers = attacksMentioned(clause);
      if (!text && /tiger|lion|leopard|cheetah|crocodile/i.test(ctx.name || "")) s.triggers = ["bite"];
      if (!s.triggers.length) s.triggers = attacksMentioned(lead);
      s.maxSize = maxSize(text.slice(0, 400), sizeIdx, sizeIdx - 1);
      s.bonus = Number(text.match(/\+(\d+) (?:racial )?bonus on grapple/i)?.[1] || 0);
      break;
    }
    case "rend": {
      setDamage("slashing");
      const lead = firstSentence(text);
      s.triggers = attacksMentioned(lead);
      if (!s.triggers.length) s.triggers = ["claw"];
      s.hits = numWord(lead.match(/\b(two|three|four|\d)\s+(?:or more\s+)?\w*\s*attacks?/i)?.[1] || "two") || 2;
      if (/grapple/i.test(lead)) s.onGrapple = true;
      break;
    }
    case "trample":
      setDamage("bludgeoning");
      s.save = "ref";
      s.dc = dcOr("str");
      s.maxSize = maxSize(text, sizeIdx, sizeIdx - 1);
      if (!s.damage) s.fromAttack = "slam";
      break;
    case "constrict": {
      setDamage("bludgeoning");
      if (!s.damage) s.fromAttack = attacksMentioned(text.match(/automatic(?:ally)?\s+(?:deals\s+)?([a-z ]+?)\s+damage/i)?.[1] || "")[0] || "any";
      const dc = findDc(text);
      if (dc && /conscious/i.test(text)) Object.assign(s, { dc, save: findSave(text, "fort"), condition: "unconscious", duration: findDuration(text) || "2d4" });
      break;
    }
    case "swallow": {
      const parts = [];
      const body = text.split(/cut (?:its|their) way|cut its way|climb out/i)[0];
      for (const m of body.matchAll(new RegExp(`(${AMT})\\s*points?\\s*(?:of\\s*)?(\\w+)`, "gi"))) {
        if (/^deal/i.test(m[2])) continue;
        const type = energyType(m[2]) || "bludgeoning";
        parts.push({ formula: f(m[1]), type });
      }
      if (!parts.length && listedDmg) parts.push({ formula: f(listedDmg[1]), type: "bludgeoning" });
      s.damage = parts[0]?.formula || "";
      s.damageType = parts[0]?.type || "bludgeoning";
      s.extra = parts.slice(1).map((p) => ({ formula: p.formula, type: p.type, label: titleCase(p.type) }));
      if (!parts.length) s.fromAttack = "bite";
      s.maxSize = maxSize(firstSentence(text) + " " + text.slice(0, 200), sizeIdx, sizeIdx - 1);
      s.escape = Number(text.match(/deal(?:ing)?\s+(\d+)\s*points?/i)?.[1] || 0);
      s.innerAc = Number(text.match(/AC\s*(\d+)/)?.[1] || 0);
      if (/energy drain/i.test(body)) s.drains = true;
      const dc = findDc(body);
      if (dc && /paraly/i.test(body)) Object.assign(s, { dc, save: "fort", condition: "paralyzed", duration: findDuration(body) || "1d6" });
      break;
    }
    case "rake": {
      setDamage("slashing");
      const b = all.match(/(?:attack bonus\s*)?\(?([+-]\d+)\)?\s*melee/i) || all.match(/attack bonus\s*(?:of\s*)?([+-]\d+)/i);
      s.attack = b ? Number(b[1]) : null;
      const c = text.match(/\b(two|three|four|six|eight|\d)\s+(?:additional\s+|extra\s+)?(?:rake|claw|attacks)/i);
      s.count = c ? numWord(c[1]) : 2;
      break;
    }
    case "pounce":
      s.rake = /rake/i.test(text);
      break;
    case "frightful": {
      s.save = "will";
      s.dc = dcOr("cha");
      s.range = range(text) || (ctx.ageRank >= 0 ? 30 * (ctx.ageRank + 1) : 30);
      s.dragon = ctx.ageRank >= 0 || /dragon/i.test(ctx.type || "") && !/shaken/i.test(firstSentence(text) + text.slice(0, 300));
      s.condition = findCondition(text)?.condition || "shaken";
      if (!["shaken", "frightened", "panicked", "cowering"].includes(s.condition)) s.condition = "shaken";
      s.duration = findDuration(text) || "4d6";
      if (/^\d+$/.test(s.duration) && Number(s.duration) > 100) s.duration = "4d6";
      s.anyHd = /tarrasque/i.test(text);
      break;
    }
    case "trip": {
      const b = all.match(/([+-]\d+)\s*(?:check|trip)?\s*(?:modifier|bonus)/i) || all.match(/(?:modifier|bonus)\s*(?:of\s*)?([+-]\d+)/i);
      s.check = b ? Number(b[1]) : null;
      s.triggers = attacksMentioned(firstSentence(text).replace(/touch attack/gi, ""));
      if (!s.triggers.length) s.triggers = riderTriggers("trip");
      break;
    }
    case "poison": {
      const p = parsePoison(text || listed, ctx);
      if (!p.initial && listed) Object.assign(p, parsePoison(listed, ctx), p.dc ? { dc: p.dc } : {});
      s.save = "fort";
      s.dc = findDc(listed) || p.dc || std("con");
      s.initial = p.initial;
      s.secondary = p.secondary;
      s.triggers = riderTriggers("poison");
      if (!s.triggers.length) s.triggers = attacksMentioned(text.slice(0, 120));
      if (!s.triggers.length && /weapon/i.test(text)) {
        s.triggers = (ctx.attacks || []).filter((a) => /ranged/i.test(a.mode || "")).map((a) => a.name.toLowerCase());
        if (!s.triggers.length) s.manual = true;
        if (/fall unconscious/i.test(s.initial)) { s.initial = "unconsciousness for 1 minute"; s.secondary = "unconsciousness for 2d4 hours"; }
      } else if (!s.triggers.length) s.triggers = (ctx.attacks || []).some((a) => /sting/i.test(a.name)) ? ["sting"] : ["bite"];
      break;
    }
    case "disease": {
      s.save = "fort";
      s.dc = dcOr("con");
      const known = all.match(/mummy rot|ghoul fever|filth fever|demon fever|devil chills|red ache|blinding sickness|cackle fever|mindfire|shakes|slimy doom/i)?.[0];
      s.affliction = known ? titleCase(known.toLowerCase()) : s.name;
      const inc = text.match(/incubation(?: period)?\s*(?:of\s*)?(\d+(?:d\d+)?)\s*(day|minute)/i);
      if (inc) s.incubation = /min/i.test(inc[2]) ? "0" : inc[1];
      const list = findAbilityDamage(text.match(/damage\s+([^.;]+)/i)?.[1] || "");
      if (list.length) s.initial = list.map((a) => `${a.formula} ${ABBR[a.ability]}`).join(" + ");
      s.triggers = riderTriggers("disease");
      if (!s.triggers.length) s.triggers = attacksMentioned(text.slice(0, 100));
      break;
    }
    case "energyDrain": {
      const m = text.match(/\b(one|two|three|four|five|six|\d+d\d+|\d+)\s+negative levels?/i) || listed.match(/\b(one|two|three|four|\d+d\d+|\d+)\s+negative levels?/i);
      s.levels = m ? (/d/.test(m[1]) ? m[1] : String(numWord(m[1]) || 1)) : "1";
      s.save = "fort";
      s.dc = findDc(listed) || Number(text.match(/DC is (\d+)/i)?.[1] || text.match(/fortitude sav\w*(?: throw)?\s*\(?DC\s*(\d+)/i)?.[1] || 0) || findDc(text) || std("cha");
      s.tempHp = Number(text.match(/(?:gains?|heals?)\s+(\d+)\s*(?:temporary hit points|points)/i)?.[1] || 0) || (/gains 5 temporary/i.test(text) || !text ? 5 : 0);
      s.triggers = riderTriggers("energyDrain");
      if (!s.triggers.length) s.triggers = attacksMentioned(firstSentence(text));
      s.manual = !s.triggers.length && /kiss|gizzard|inside|willing|grapple/i.test(firstSentence(text));
      break;
    }
    case "ability": {
      const drain = /drain|constrict/i.test(name) && !/blood/i.test(name);
      const ab = abilityKey(name.match(new RegExp(`^(${ABILITY_RE})`, "i"))?.[1]);
      const rider = (ctx.attacks || []).flatMap((a) => a.riders || []).find((r) => r.kind === "ability" && r.formula && (!ab || r.ability === ab));
      let list = findAbilityDamage(text.split(/on a critical|On a successful save|on a successful save/i)[0] || text, ab, drain);
      if (!list.length) list = findAbilityDamage(listed, ab, drain);
      if (!list.length && rider) list = [{ ability: rider.ability, formula: rider.formula, drain: rider.drain || drain }];
      if (!list.length) return null;
      if (drain) list = list.map((x) => ({ ...x, drain: true }));
      s.abilities = list;
      const dc = findDc(listed) || findDc(text);
      if (dc && findSave(all)) { s.dc = dc; s.save = findSave(all, "fort"); }
      s.tempHp = Number(text.match(/(?:gains?|heals?|regains?)\s+(\d+)\s*(?:temporary|points|lost)/i)?.[1] || 0);
      s.triggers = (ctx.attacks || []).filter((a) => a.riders?.some((r) => (r.kind === "ability" && (!ab || r.ability === ab)) || r.kind === "drain")).map((a) => a.name.toLowerCase());
      if (!s.triggers.length) s.triggers = attacksMentioned(firstSentence(text));
      s.manual = /blood|constrict/i.test(name) || /grapple|attached|hold of/i.test(firstSentence(text));
      s.onGrapple = s.manual;
      break;
    }
    case "gaze": {
      const c = findCondition(`${name} ${text}`);
      s.save = findSave(all, c && ["petrified", "dead", "paralyzed"].includes(c.condition) ? "fort" : "will");
      s.dc = dcOr("cha");
      s.range = range(all) || 30;
      if (c) { s.condition = c.condition; s.tag = c.tag; s.duration = ["petrified", "dead"].includes(c.condition) ? "" : findDuration(text); }
      const pen = text.match(/-(\d+) penalty on attack rolls/i);
      if (pen) { s.attackPenalty = Number(pen[1]); s.duration = findDuration(text) || "1d4"; delete s.condition; }
      const list = findAbilityDamage(text);
      if (list.length) s.abilities = list;
      if (!c && !pen && !list.length) setDamage(energyType(text));
      break;
    }
    case "effect": {
      const dc = findDc(listed) || findDc(text);
      const c = findCondition(name) || findCondition(text);
      if (!dc || !c) return null;
      s.dc = dc;
      s.condition = c.condition;
      s.tag = c.tag || (/stench/i.test(name) ? "poison" : "");
      if (/stench/i.test(name)) s.condition = /nauseat/i.test(text) ? "nauseated" : "sickened";
      if (/fear/i.test(name) && /fear spell/i.test(text)) s.condition = "panicked";
      s.save = findSave(all, ["fear", "mind-affecting", "charm", "compulsion"].includes(c.tag) ? "will" : "fort");
      s.duration = c.condition === "petrified" ? "" : findDuration(text) || (c.tag === "fear" ? "2d6" : "");
      s.range = range(text);
      const aura = /aura|stench|distraction|despair|appearance|roar|screech|glance|howl/i.test(name);
      s.area = aura;
      if (!aura) {
        s.triggers = named();
        if (!s.triggers.length && c.condition === "paralyzed") s.triggers = riderTriggers("paralysis");
        if (!s.triggers.length) s.triggers = attacksMentioned(firstSentence(text));
        if (!s.triggers.length && !/\bhit\b|struck|touch/i.test(firstSentence(text))) s.manual = true;
      } else s.manual = true;
      if (/distraction/i.test(name)) { s.manual = false; s.triggers = ["swarm"]; s.area = false; }
      break;
    }
    case "breath": {
      const src = listedDmg ? listed : text;
      setDamage(energyType(src));
      if (!listedDmg) {
        const body = text.replace(/(?:every|until|wait|for|within)\s+\d+d\d+(?:\s*\+\s*\d+)?\s*(?:rounds?|minutes?|hours?|days?)/gi, " ").replace(/roll\s+\d+d\d+/gi, " ");
        const m = body.match(new RegExp(`(${DICE})\\s*(?:points?\\s*)?(?:of\\s*)?(\\w+)?`, "i"));
        s.damage = m ? f(m[1]) : "";
        s.damageType = (m && energyType(m[2] || "")) || energyType(body);
      }
      if (!s.damage) {
        const c = findCondition(text);
        if (!c || !findDc(all)) return null;
        Object.assign(s, { condition: c.condition, tag: c.tag, save: findSave(all, "fort"), dc: dcOr("con"), range: range(all), duration: c.condition === "petrified" ? "" : findDuration(text), damageType: "", recharge: f(text.match(/(?:every|until|wait)\s+(\d+d\d+(?:\+\d+)?)\s*rounds?/i)?.[1] || "1d4") });
        break;
      }
      if (/initial damage/i.test(text) && !listedDmg) {
        const p = parsePoison(text, ctx);
        return { ...s, kind: "poison", dc: dcOr("con"), save: "fort", initial: p.initial, secondary: p.secondary, manual: true, area: true, damage: "" };
      }
      s.save = findSave(all, "ref");
      s.dc = dcOr("con");
      s.half = !/negates/i.test(text) || /half/i.test(text);
      s.range = range(all);
      s.recharge = f(text.match(/(?:every|until|wait)\s+(\d+d\d+(?:\+\d+)?)\s*rounds?/i)?.[1] || "1d4");
      break;
    }
    case "crush":
      setDamage("bludgeoning");
      if (!s.damage) return null;
      if (/grapple check/i.test(text) && !findDc(listed)) { s.kind = "constrict"; break; }
      s.save = "ref";
      s.dc = dcOr("con");
      s.half = false;
      s.maxSize = sizeIdx - 3;
      break;
    case "tailSweep":
      setDamage("bludgeoning");
      if (!s.damage) return null;
      s.save = "ref";
      s.dc = dcOr("con");
      s.half = true;
      s.maxSize = sizeIdx - 4;
      break;
    default:
      return null;
  }
  return s;
}

function splitListed(entry) {
  const e = entry.replace(/\.$/, "").trim();
  const m = e.match(/^([a-z' /-]+?)\s*(?=[+(\d]|$)/i);
  return m ? m[1].trim() : e;
}

/** Shared source pages carry one paragraph per variant; choose the one that fits this creature. */
function pickParagraph(list, kind, raw, ctx) {
  const words = String(ctx.name || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !["form", "level"].includes(w));
  const ab = { poison: "con", breath: "con", trample: "str", rend: "str" }[kind] || "cha";
  const std = 10 + Math.floor((ctx.hd || 1) / 2) + (ctx.mods?.[ab] || 0);
  const listedDc = findDc(raw);
  const best = Math.max(...(ctx.attacks || []).map((a) => a.bonus ?? -99), -99);
  let pick = list[0];
  let top = -Infinity;
  for (const a of list) {
    const t = a.text.toLowerCase();
    let score = words.filter((w) => t.includes(w)).length * 10;
    const dc = findDc(a.text);
    if (dc) score -= Math.abs(dc - (listedDc || std));
    else if (listedDc) score -= 5;
    const bonus = t.match(/([+-]\d+)\s*(?:melee|check)/);
    if (bonus && best > -99) score -= Math.abs(Number(bonus[1]) - best);
    if (score > top) { top = score; pick = a; }
  }
  return pick;
}

/**
 * @param {{ listed?: string, abilities?: object[], ctx?: object }} input
 * listed: the Special Attacks line. ctx: { name, hd, size, mods, type, ageRank, attacks, poisonTable }
 */
export function parseSpecials({ listed = "", abilities = [], ctx = {} }) {
  const line = isBlank(listed) ? "" : plainText(listed);
  const hasLine = Boolean(line) || /^(-|none)$/i.test(String(listed).trim());
  const entries = [];
  const used = new Set();
  const key = (n) => n.toLowerCase().replace(/[^a-z ]/g, "").trim();
  const findPara = (name, kind, raw) => {
    const k = key(name);
    const same = abilities.filter((a) => key(a.name) === k);
    return (same.length > 1 ? pickParagraph(same, kind, raw, ctx) : same[0])
      || abilities.find((a) => classify(a.name) === kind && (key(a.name).includes(k) || k.includes(key(a.name))))
      || (["effect", "ability"].includes(kind) ? null : abilities.find((a) => classify(a.name) === kind));
  };
  for (const raw of splitTop(line, ",;")) {
    const name = splitListed(raw);
    const kind = classify(name);
    if (!kind) continue;
    const para = findPara(name, kind, raw);
    if (para) used.add(para);
    entries.push({ kind, name, listed: raw, text: para?.text || "" });
  }
  if (!hasLine) {
    for (const a of abilities) {
      if (used.has(a) || /^(sp|ps)$/i.test(a.kind || "")) continue;
      const kind = classify(a.name);
      if (!kind) continue;
      const para = findPara(a.name, kind, "");
      used.add(para);
      entries.push({ kind, name: a.name, listed: "", text: para?.text || a.text });
    }
  } else {
    // Some blocks name an effect only on the attack itself ("plus poison").
    for (const r of (ctx.attacks || []).flatMap((a) => a.riders || [])) {
      const kind = { poison: "poison", disease: "disease", energyDrain: "energyDrain", paralysis: "effect", grab: "grab", trip: "trip" }[r.kind];
      if (!kind || entries.some((e) => e.kind === kind && (kind !== "effect" || /paraly/i.test(e.name)))) continue;
      const same = abilities.filter((a) => classify(a.name) === kind && (kind !== "effect" || /paraly/i.test(a.name)));
      if (!same.length) continue;
      const para = same.length > 1 ? pickParagraph(same, kind, "", ctx) : same[0];
      entries.push({ kind, name: para.name, listed: "", text: para.text });
    }
  }
  if (/viper/i.test(ctx.name || "") && !ctx.poisonTable) ctx = { ...ctx, poisonTable: VIPER };
  const out = [];
  for (const e of entries) {
    if (e.kind === "frightful" && ctx.ageRank >= 0 && ctx.ageRank < 4 && !findDc(e.listed)) continue;
    const s = build(e.kind, e.name, e.listed, e.text, ctx);
    if (!s) continue;
    const id = `${s.kind}-${key(s.name).replace(/\s+/g, "-")}`;
    if (out.some((o) => o.id === id)) continue;
    s.id = id;
    out.push(s);
  }
  // Riders printed on attacks that have no paragraph of their own.
  for (const a of ctx.attacks || []) {
    for (const r of a.riders || []) {
      if (r.kind === "ability" && r.formula && !out.some((o) => o.kind === "ability" && o.abilities.some((x) => x.ability === r.ability))) {
        out.push({ id: `ability-${r.ability}`, kind: "ability", name: `${ABBR[r.ability]} ${r.drain ? "Drain" : "Damage"}`, text: r.text, abilities: [{ ability: r.ability, formula: r.formula, drain: r.drain }], triggers: [a.name.toLowerCase()], tempHp: 0 });
      }
      if (r.kind === "energyDrain" && !out.some((o) => o.kind === "energyDrain")) {
        const n = r.text.match(/(\d+d\d+|\d+)\s*negative/i)?.[1] || "1";
        out.push({ id: "energyDrain-energy-drain", kind: "energyDrain", name: "Energy Drain", text: r.text, levels: n, save: "fort", dc: findDc(r.text) || 10 + Math.floor((ctx.hd || 1) / 2) + (ctx.mods?.cha || 0), tempHp: 5, triggers: [a.name.toLowerCase()] });
      }
      if ((r.kind === "grab" || r.kind === "trip") && !out.some((o) => o.kind === r.kind)) {
        const s = build(r.kind, r.kind === "grab" ? "Improved Grab" : "Trip", "", "", ctx);
        s.triggers = [a.name.toLowerCase()];
        s.id = `${s.kind}-rider`;
        out.push(s);
      }
      if (r.kind === "poison" && findDc(r.text) && !out.some((o) => o.kind === "poison")) {
        const s = build("poison", "Poison", "", r.text, ctx);
        s.id = "poison-rider";
        out.push(s);
      }
    }
  }
  return out;
}

const ON_HIT = new Set(["grab", "trip", "poison", "disease", "energyDrain", "ability", "effect", "rend"]);
/** Specials triggered by hitting with this attack. */
export function specialsForAttack(specials, attackName, { melee = true } = {}) {
  return specials.filter((s) => ON_HIT.has(s.kind) && !s.manual && !s.onGrapple && (s.triggers?.length ? triggerMatches(s.triggers, attackName) : melee));
}

export function describeSpecial(s) {
  const bits = [];
  if (s.attack != null) bits.push(`${s.count || 1}× ${s.attack >= 0 ? "+" : ""}${s.attack}`);
  if (s.check != null) bits.push(`${s.check >= 0 ? "+" : ""}${s.check}`);
  if (s.damage) bits.push(`${s.damage}${s.damageType ? ` ${s.damageType}` : ""}`);
  for (const x of s.extra || []) bits.push(`+${x.formula} ${x.type}`);
  if (s.levels) bits.push(`${s.levels} negative level${s.levels === "1" ? "" : "s"}`);
  for (const a of s.abilities || []) bits.push(`${a.formula} ${ABBR[a.ability]} ${a.drain ? "drain" : "damage"}`);
  if (s.initial) bits.push(s.secondary && s.secondary !== s.initial ? `${s.initial} / ${s.secondary}` : s.initial);
  if (s.condition && s.kind !== "frightful") bits.push(s.condition);
  if (s.dc) bits.push(`${{ fort: "Fort", ref: "Ref", will: "Will" }[s.save] || ""} DC ${s.dc}`.trim());
  if (s.range) bits.push(`${s.range} ft.`);
  if (s.maxSize != null && ["grab", "swallow", "trample"].includes(s.kind) && BASE_SIZE_ORDER[s.maxSize]) bits.push(`up to ${getSizeLabel(BASE_SIZE_ORDER[s.maxSize])}`);
  return bits.join(", ");
}
