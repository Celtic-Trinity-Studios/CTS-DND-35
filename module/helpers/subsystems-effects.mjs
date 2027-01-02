/**
 * Shared effect model and text parser for subsystems (powers, invocations,
 * infusions, maneuvers, soulmelds, vestige abilities, mysteries, utterances).
 * Pure functions only, so preparation code and tests can use them.
 *
 * An effect plan:
 * {
 *   hostile, self, touch ("melee"|"ranged"|""), rounds, save { ability, kind },
 *   damage { formula, type, nonlethal, onSave }, heal, tempHp,
 *   changes [], savedChanges [], conditions [{ key, rounds, save }],
 *   ability [{ ability, formula, drain }], negativeLevels,
 *   extra { immunities, traits, senses, extraDamage, bypass, onHit, weapon, ... },
 *   notes [], choices []
 * }
 */

import { CTSDND35 } from "./config.mjs";
import { extractSpellHeaderFields, parseSpellDuration } from "./spell-area.mjs";

export const int = (v) => Math.trunc(Number(v) || 0);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const slug = (v) => String(v || "").toLowerCase().replace(/\{[^}]*\}/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const ENERGY_TYPES = ["acid", "cold", "electricity", "fire", "sonic"];
export const ABILITY_KEYS = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha", str: "str", dex: "dex", con: "con", int: "int", wis: "wis", cha: "cha" };
export const ABILITY_LABELS = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
export const resistKey = (type) => `resist${type[0].toUpperCase()}${type.slice(1)}`;

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
export const NUM = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)";
export function num(word) {
  const w = String(word ?? "").toLowerCase().trim();
  return WORDS[w] ?? (parseInt(w, 10) || 0);
}

export function itemsOf(actor) {
  const items = actor?.items;
  if (!items) return [];
  return Array.isArray(items) ? items : Array.from(items);
}
export function classLevel(actor, rx) {
  let total = 0;
  for (const item of itemsOf(actor)) if (item?.type === "class" && rx.test(String(item.name || ""))) total += Math.max(0, int(item.system?.level));
  return total;
}
export function findItem(actor, rx, types = ["feat", "feature"]) {
  return itemsOf(actor).find((i) => types.includes(i?.type) && rx.test(String(i.name || "").trim())) || null;
}
export const hasItem = (actor, rx, types) => Boolean(findItem(actor, rx, types));
export const abilityMod = (system, key) => int(system?.abilities?.[key]?.mod);
export const subState = (actorOrSystem) => (actorOrSystem?.system ?? actorOrSystem)?.rules?.subsystems || {};
export const SUB = "system.rules.subsystems";

export function rawText(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  return String(value.value ?? value.content ?? value.html ?? "");
}
export const descOf = (item) => rawText(item?.system?.description ?? item?.description);

function decode(s) {
  return s
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&(?:minus|ndash|mdash);/gi, "-").replace(/&(?:rsquo|lsquo|#39);/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/[−–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/×/g, "x")
    .replace(/\{\/?[bi][}\]]/g, "");
}

/** Plain text with paragraph breaks kept as newlines. */
export function linesOf(html) {
  return decode(rawText(html)
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n").replace(/<\/t[dh]>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t\r]+/g, " ").replace(/ +([,.;:)])/g, "$1").replace(/\( +/g, "(")
    .split("\n").map((l) => l.trim()).filter(Boolean);
}
export function plain(html) {
  return linesOf(html).join(" ")
    .replace(/\bRef lex\b/g, "Reflex").replace(/\bfi re ?damage\b/g, "fire damage").replace(/\bfi (re|ght|endish|eld|rst)\b/g, "fi$1")
    .replace(/\b(re)?fl (ect|ash|ows)\b/g, "$1fl$2").replace(/\bmindaffecting\b/g, "mind-affecting");
}

const HEADER_LABELS = "level\\/school|levels?|discipline|descriptors?|chakra|lexicon|display|components|casting time|manifesting time|initiation action|range|targets?|target or area|area|effect|duration|saving throws?|save|spell resistance|power resistance|power points";
const HEADER_RX = new RegExp(`^(${HEADER_LABELS})\\s*:\\s*(.*)$`, "i");
const INLINE_RX = new RegExp(`\\b(${HEADER_LABELS})\\s*:`, "gi");

function headerKey(k) {
  k = k.toLowerCase().trim();
  if (k === "save" || k === "saving throws") return "saving throw";
  if (k === "levels") return "level";
  if (k === "targets") return "target";
  if (k === "descriptor") return "descriptors";
  return k;
}

/** Split a description into stat-block headers and body text. */
export function readDescription(item) {
  const html = descOf(item);
  const headers = {};
  const rawTable = /<table[\s\S]*?<\/table>/i.exec(html)?.[0] || "";
  const table = rawTable.replace(/<td[^>]*\/>/gi, "");
  const isHeaderTable = /<t[dh][^>]*>\s*(?:<[^>]+>\s*)*(?:Level|Range|Duration|Saving Throw|Casting Time|Manifesting Time)/i.test(table);
  if (isHeaderTable) {
    for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => linesOf(c[1]).join(" "));
      if (cells.length >= 2 && cells[0]) headers[headerKey(cells[0].replace(/:$/, ""))] = cells.slice(1).join(" ").trim();
      else if (cells.length && !headers.preamble) headers.preamble = cells.join(" ");
    }
  } else {
    for (const [k, v] of Object.entries(extractSpellHeaderFields(html))) headers[headerKey(k)] = decode(String(v));
  }
  const rest = (isHeaderTable ? html.replace(rawTable, "\n") : html).replace(/<h5>[\s\S]*?<\/h5>/i, "");
  const body = [];
  let seen = 0;
  for (const line of linesOf(rest)) {
    if (seen < 14) {
      seen++;
      if (/^Private chassis entry/i.test(line)) continue;
      const marks = [...line.matchAll(INLINE_RX)];
      const m = HEADER_RX.exec(line);
      if (m && marks.length <= 1) {
        const k = headerKey(m[1]);
        if (!isHeaderTable || !headers[k]) headers[k] = m[2].trim();
        continue;
      }
      if (marks.length > 1 && marks[0].index < 60) {
        if (marks[0].index > 0) headers.preamble = line.slice(0, marks[0].index).trim();
        marks.forEach((mk, i) => {
          let val = line.slice(mk.index + mk[0].length, i + 1 < marks.length ? marks[i + 1].index : undefined).trim();
          if (i === marks.length - 1 && val.length > 90) {
            const cut = val.search(/\s[A-Z][a-z]+ [a-z]+ [a-z]+ /);
            if (cut > 0) { body.push(val.slice(cut).trim()); val = val.slice(0, cut).trim(); }
          }
          headers[headerKey(mk[1])] = val;
        });
        continue;
      }
      if (!marks.length && seen === 1 && line.length < 60) headers.preamble = line;
    }
    if (/^(Arcane |Divine )?Material Components?:/i.test(line)) continue;
    body.push(line);
  }
  return { headers, body: plain(body.join(" ")), paragraphs: body, html };
}

export function sentences(text) {
  return String(text || "").replace(/\b(ft|min|rd|hr|lb|vs|e\.g|i\.e|cu|sq)\./gi, "$1\u0001")
    .split(/(?<=[.!?])\s+(?=[A-Z("'•\d])/).map((s) => s.replace(/\u0001/g, ".").trim()).filter(Boolean);
}

/* ---------- formulas ---------- */

export function addToFormula(formula, extra) {
  const f = String(formula ?? "").trim();
  if (!extra || extra === "0") return f;
  if (!f || f === "0") return String(extra);
  if (typeof extra === "number") {
    if (/^-?\d+$/.test(f)) return String(int(f) + extra);
    return `${f} ${extra < 0 ? "-" : "+"} ${Math.abs(extra)}`;
  }
  return addDice(f, String(extra));
}
export function addDice(formula, extra) {
  const a = /^(\d+)d(\d+)(.*)$/.exec(String(formula).trim());
  const b = /^(\d+)d(\d+)$/.exec(String(extra).trim());
  if (a && b && a[2] === b[2]) return `${int(a[1]) + int(b[1])}d${a[2]}${a[3]}`;
  if (/^\d+$/.test(String(extra).trim())) return addToFormula(formula, int(extra));
  return `${formula} + ${extra}`;
}
export function diceCount(formula) {
  let n = 0;
  for (const m of String(formula).matchAll(/(\d*)d(\d+)/g)) n += int(m[1] || 1);
  return n;
}
export function maxFormula(formula) {
  return String(formula).replace(/(\d*)d(\d+)/g, (_m, c, s) => String(int(c || 1) * int(s)));
}
export function scaleDice(formula, factor) {
  return String(formula).replace(/(\d*)d(\d+)/g, (_m, c, s) => `${Math.max(1, Math.floor(int(c || 1) * factor))}d${s}`);
}
/** Apply empower/maximize to a formula. */
export function metaFormula(formula, { empower = false, maximize = false } = {}) {
  const f = String(formula ?? "");
  if (!f || !/\d*d\d+/.test(f)) return f;
  if (maximize && empower) return `${maxFormula(f)} + floor((${f}) / 2)`;
  if (maximize) return maxFormula(f);
  if (empower) return `floor((${f}) * 1.5)`;
  return f;
}

/* ---------- plan builders ---------- */

export function change(key, value, bonusType = "", opts = {}) {
  const row = { key, formula: String(value), bonusType };
  if (opts.vs) row.condition = `vs:${opts.vs}`;
  if (opts.toggle) row.condition = `toggle:${opts.toggle}`;
  if (opts.note != null && opts.note !== "") row.note = opts.note;
  if (opts.source) row.source = opts.source;
  return row;
}

export function emptyPlan(over = {}) {
  return {
    hostile: false, self: false, touch: "", rounds: 0, save: { ability: "", kind: "" },
    damage: null, heal: "", tempHp: "", changes: [], savedChanges: [], conditions: [], ability: [],
    negativeLevels: "", extra: {}, notes: [], choices: [], ...over,
  };
}

export function hasExtra(extra = {}) {
  return Object.values(extra || {}).some((v) => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : Boolean(v)));
}
export function hasEffect(plan) {
  if (!plan) return false;
  return Boolean(plan.damage || plan.heal || plan.tempHp || plan.changes.length || plan.conditions.length || plan.ability.length
    || plan.negativeLevels || hasExtra(plan.extra) || plan.sizeSteps || plan.special || plan.kill || plan.cure || plan.track);
}

export function parseSave(text) {
  const t = String(text || "").toLowerCase();
  if (!t || /^none\b/.test(t) && !/none or/.test(t)) return { ability: "", kind: "", harmless: /harmless/.test(t) };
  const m = /\b(fortitude|fort|reflex|ref|will)\b/.exec(t);
  const ability = !m ? "" : m[1].startsWith("fort") ? "fort" : m[1].startsWith("ref") ? "ref" : "will";
  const kind = /\bhalf\b|halves/.test(t) ? "half" : /partial/.test(t) ? "partial" : /disbelief/.test(t) ? "disbelief" : ability ? "negates" : "";
  return { ability, kind, harmless: /harmless/.test(t) && !/potentially/.test(t), object: /\(object\)/.test(t) };
}

const UNIT = { round: 1, rd: 1, minute: 10, min: 10, hour: 600, hr: 600, day: 14400 };
/** Duration in rounds. */
export function durationRounds(text, level = 1) {
  const t = String(text || "").toLowerCase().replace(/round\./g, "round");
  if (!t) return 0;
  if (/end of (your )?(next )?turn|until (the (start|end|beginning) of )?your next|rest of your turn/.test(t)) return 1;
  const m = new RegExp(`(${NUM})[ -](round|rd|minute|min|hour|hr|day)s?\\.?\\s*(?:(\\/|per)\\s*(?:(${NUM})\\s*)?(?:[a-z]+\\s){0,2}?levels?)?`, "i").exec(t);
  if (m) {
    const base = num(m[1]) * UNIT[m[2]];
    return m[3] ? base * Math.max(1, Math.floor(level / (num(m[4]) || 1))) : base;
  }
  if (/number of rounds equal to (your|the)/.test(t)) return Math.max(1, level);
  const parsed = parseSpellDuration(text, level);
  return Math.max(0, int(parsed?.rounds));
}

/* ---------- skills ---------- */

const SKILL_NAMES = Object.entries(CTSDND35.skills || {}).map(([key, def]) => ({ key, label: String(def.label), lower: String(def.label).toLowerCase() }))
  .sort((a, b) => b.lower.length - a.lower.length);
export const SKILL_OPTIONS = Object.entries(CTSDND35.skills || {}).filter(([k]) => k !== "spl").map(([value, def]) => ({ value, label: def.label }));

export function skillKeysIn(text) {
  let t = String(text || "").toLowerCase().replace(/knowledge \(architecture and engineering\)/g, "knowledge (engineering)").replace(/knowledge \(nobility and royalty\)/g, "knowledge (nobility)");
  const out = [];
  for (const s of SKILL_NAMES) {
    const i = t.indexOf(s.lower);
    if (i < 0) continue;
    if (/[a-z]/.test(t[i - 1] || "") || /[a-z]/.test(t[i + s.lower.length] || "")) continue;
    out.push(s.key);
    t = t.replace(s.lower, " ");
  }
  t = t.replace(/knowledge \([^)]*\)/g, " ");
  if (/\bknowledge\b/.test(t) && !out.some((k) => k.startsWith("k"))) out.push(...SKILL_NAMES.filter((s) => s.lower.startsWith("knowledge")).map((s) => s.key));
  return out;
}
export function skillLabel(key) {
  return CTSDND35.skills?.[key]?.label || key;
}

/* ---------- bonus parsing ---------- */

const BONUS_TYPES = "alchemical|armor|circumstance|competence|deflection|dodge|enhancement|insight|luck|morale|natural armor|profane|racial|resistance|sacred|shield|size|inherent|divine|untyped";
const VS_TAGS = [
  [/mind-?affecting/, "mind-affecting"], [/poison/, "poison"], [/disease/, "disease"], [/\bfear\b/, "fear"], [/enchantment/, "enchantment"],
  [/illusion/, "illusion"], [/\btraps?\b/, "trap"], [/death effects?/, "death"], [/\bcharms?\b/, "charm"], [/compulsion/, "compulsion"],
  [/necromancy/, "necromancy"], [/paraly/, "paralysis"], [/\bundead\b/, "undead"], [/\bevil\b/, "evil"], [/\bgood\b/, "good"],
  [/\bchaotic\b/, "chaotic"], [/\blawful\b/, "lawful"], [/\bgaze\b/, "gaze"], [/\b(cold|fire) subtype/, "cold"], [/\bextraplanar\b/, "extraplanar"], [/\bconstructs?\b/, "construct"], [/\bspells?\b|spell-like/, "spell"],
];
function vsTag(text) {
  const m = /\b(?:against|to resist|to avoid|versus|made against)\s+(.*)/i.exec(text);
  if (!m) return { tag: "", conditional: false };
  const tail = m[1].toLowerCase();
  if (/^(a single|one|that|the|this|an?) (single )?attack/.test(tail)) return { tag: "", conditional: false };
  const tags = VS_TAGS.filter(([rx]) => rx.test(tail)).map(([, tag]) => tag);
  if (/\bfire subtype/.test(tail)) tags.splice(tags.indexOf("cold"), 1, "fire");
  const specific = tags.filter((t) => t !== "spell");
  return { tag: (specific.length ? specific : tags).slice(0, 3).join(","), conditional: true };
}

function acKey(type) {
  return { armor: "armor", shield: "shield", deflection: "deflection", dodge: "dodge", "natural armor": "naturalArmor" }[type] || "ac";
}

/** Map a phrase like "attack rolls and damage rolls" to change keys. */
export function targetKeys(phrase, type = "") {
  const t = String(phrase || "").toLowerCase();
  const keys = [];
  const add = (k) => { if (!keys.includes(k)) keys.push(k); };
  if (/natural armor/.test(t)) add("naturalArmor");
  else if (/\barmor class\b|\bac\b/.test(t)) add(acKey(type));
  const saves = [["fort", /fortitude/], ["ref", /reflex/], ["will", /\bwill\b/]].filter(([, rx]) => rx.test(t));
  if (saves.length) saves.forEach(([k]) => add(k));
  else if (/saving throws?|\bsaves?\b/.test(t)) add("saves");
  if (/initiative/.test(t)) add("init");
  if (/grapple/.test(t)) add("grapple");
  if (/attack (rolls?|and damage)|attacks?\b(?! of opportunity)/.test(t) && !/caster level|confirm|opportunit/.test(t)) {
    add(/ranged/.test(t) && !/melee/.test(t) ? "rangedAttack" : /melee/.test(t) && !/ranged/.test(t) ? "meleeAttack" : "attack");
  }
  if (/damage rolls?|\bdamage\b/.test(t) && !/damage reduction/.test(t)) {
    add(/ranged/.test(t) && !/melee/.test(t) ? "rangedDamage" : /melee/.test(t) && !/ranged/.test(t) ? "meleeDamage" : "damage");
  }
  if (/caster level checks?|overcome (spell|power) resistance|penetrate/.test(t)) add("spellPenetration");
  for (const [name, key] of Object.entries(ABILITY_KEYS)) {
    if (name.length > 3 && new RegExp(`\\b${name}\\b(?! checks?)`).test(t)) add(key);
  }
  if (/(all|any) skill checks|^skill checks|skill checks/.test(t) && !skillKeysIn(t).length) add("allSkills");
  else for (const k of skillKeysIn(t)) add(`skill:${k}`);
  return keys;
}

const SITUATIONAL = /\b(if|when|whenever|while (?:you are )?(?:flank|charg|grappl|fighting|mounted|underwater|in )|unless|each time|any time|the next|your next|next (?:attack|saving|check|melee)|for instance|for example|such as when|instead|normally|would)\b/i;

function scaleBonus(value, text, level) {
  let v = value;
  const t = text.toLowerCase();
  const m = new RegExp(`(?:increases?|improves?|increased) by \\+?(\\d+) (?:for )?(?:every|each|per) (${NUM})? ?(?:additional )?(?:[a-z]+ )?levels?(?: (?:you (?:have|possess) )?(?:above|beyond) (\\d+))?`).exec(t)
    || new RegExp(`(?:with )?an additional \\+?(\\d+)(?: to the bonus)? (?:for )?(?:every|each|per) (${NUM})? ?(?:[a-z]+ )?levels?(?: (?:you (?:have|possess) )?(?:above|beyond) (\\d+))?`).exec(t);
  if (m) {
    const step = int(m[1]);
    const per = num(m[2]) || 1;
    const above = int(m[3]);
    v += step * Math.floor(Math.max(0, level - above) / per);
    const cap = /(?:maximum (?:of )?\+?|to a maximum of \+?|\(maximum \+?)(\d+)/.exec(t);
    if (cap) v = Math.min(v, int(cap[1]));
  }
  return v;
}

/**
 * Parse passive bonuses and penalties from text.
 * opts: { level, mods, landSpeed, situational: "skip"|"toggle"|"keep", toggle, penalties, onlyPenalties }
 */
export function parseBonuses(text, opts = {}) {
  const level = Math.max(1, int(opts.level) || 1);
  const out = [];
  const all = sentences(text);
  const seen = new Set();
  const push = (row) => {
    const id = `${row.key}|${row.condition || ""}|${row.note || ""}|${int(row.formula) < 0}`;
    if (seen.has(id) || !int(row.formula)) return;
    seen.add(id);
    out.push(row);
  };
  all.forEach((s, i) => {
    if (/^(for example|for instance|example)/i.test(s) || /\(for example/i.test(s.slice(0, 20))) return;
    if (/does not stack with|doesn't stack with|do not stack with/.test(s) && !/[+-]\d+ [a-z ]*bonus (on|to)/i.test(s)) return;
    const follow = `${s} ${all[i + 1] || ""} ${all[i + 2] || ""}`;
    const situational = SITUATIONAL.test(s) && !/\(if any\)/i.test(s);
    const mode = opts.situational || "skip";
    const gate = () => (situational && mode === "toggle" && opts.toggle ? { toggle: opts.toggle } : {});
    const blocked = situational && mode === "skip";

    const rx = new RegExp(`([+-])\\s?(\\d+)((?:-foot|-ft\\.?| foot| feet)?)\\s+((?:${BONUS_TYPES})\\s+)?(bonus|penalty)(?:es)?\\s+(?:on|to|in|for|with)\\s+`, "gi");
    const hits = [...s.matchAll(rx)];
    hits.forEach((m, idx) => {
      const penalty = /penalty/i.test(m[5]);
      if (penalty && !opts.penalties) return;
      if (!penalty && opts.onlyPenalties) return;
      if (blocked) return;
      let value = int(m[2]);
      const type = String(m[4] || "").trim().toLowerCase().replace("untyped", "");
      let phrase = s.slice(m.index + m[0].length, idx + 1 < hits.length ? hits[idx + 1].index : undefined);
      phrase = phrase.split(/\s(?:for (?:\d|a period|the duration|one)|until|while|when|if|because|due to|as long|during|instead|but|though|although|which|that you|you make|made (?:to|when|in|with)|involving)\b|;|(?<!knowledge )\(/i)[0];
      const vs = vsTag(phrase);
      if (vs.conditional && !vs.tag && mode !== "keep") {
        if (mode !== "toggle") return;
      }
      const target = phrase.split(/\s(?:against|to resist|to avoid|versus)\s/i)[0];
      if (!penalty) value = scaleBonus(value, follow, level);
      const signed = penalty ? -value : value;
      const o = vs.tag ? { vs: vs.tag } : (vs.conditional && opts.toggle ? { toggle: opts.toggle } : gate());
      if (/speed|movement/i.test(target) && (m[3] || value >= 5)) {
        const k = /fly/i.test(target) ? "flySpeed" : /swim/i.test(target) ? "swimSpeed" : /climb/i.test(target) ? "climbSpeed" : "landSpeed";
        push(change(k, signed, type, o));
        return;
      }
      let keys = targetKeys(target, type);
      if (!keys.length && /armor|shield|deflection|dodge/.test(type)) keys = [acKey(type)];
      if (/\bor\b/i.test(target) && keys.length > 1 && !/skill:/.test(keys[0]) && !opts.allowOr) keys = keys.slice(0, 1);
      for (const k of keys) push(change(k, signed, type === "natural armor" ? "" : type, o));
    });

    // "+2 to AC", "+10 feet to your land speed"
    for (const m of s.matchAll(/(?:gain|gains|receive|receives|get|gets|grants?)\s+(?:an? )?\+(\d+)(?:[- ](?:foot|feet|ft\.?))?\s+(?:to|on)\s+([^.;]{3,60})/gi)) {
      if (blocked || opts.onlyPenalties) continue;
      if (/speed/i.test(m[2])) push(change("landSpeed", int(m[1]), "", gate()));
      else for (const k of targetKeys(m[2])) push(change(k, int(m[1]), "", gate()));
    }
    // "bonus equal to your Charisma modifier on ..."
    const eq = new RegExp(`((?:${BONUS_TYPES})\\s+)?bonus\\s+(?:on|to)\\s+([^.;]{3,60}?)\\s+equal to your\\s+(strength|dexterity|constitution|intelligence|wisdom|charisma)`, "i").exec(s);
    const eq2 = new RegExp(`((?:${BONUS_TYPES})\\s+)?bonus equal to your\\s+(strength|dexterity|constitution|intelligence|wisdom|charisma)\\s+(?:bonus|modifier)(?:\\s*\\(if any\\))?\\s+(?:on|to)\\s+([^.;]{3,70})`, "i").exec(s);
    if ((eq || eq2) && !blocked && !opts.onlyPenalties && opts.mods) {
      const type = String((eq || eq2)[1] || "").trim().toLowerCase();
      const ab = ABILITY_KEYS[(eq ? eq[3] : eq2[2]).toLowerCase()];
      const target = eq ? eq[2] : eq2[3];
      let keys = targetKeys(target.split(/\s(?:against|while|when|for)\s/i)[0], type);
      if (/\bor\b/i.test(target)) keys = opts.choice && keys.includes(opts.choice) ? [opts.choice] : keys.slice(0, 1);
      for (const k of keys) push(change(k, Math.max(0, int(opts.mods[ab])), type, gate()));
    }
    if (opts.onlyPenalties || blocked) return;

    // Damage reduction
    const dr = /damage reduction (?:of )?(\d+)\s*\/\s*(-|[a-z]+(?: (?:and|or) [a-z]+| iron)?)/i.exec(s);
    if (dr && !/bypass|overcome|ignore|penetrat/i.test(s.slice(0, dr.index))) {
      let bypass = dr[2].toLowerCase();
      if (/^(for|against|while|when|until|and|that|as|to)$/.test(bypass)) bypass = "-";
      push(change("dr", scaleBonus(int(dr[1]), follow, level), "", { ...gate(), note: bypass }));
    }
    // Energy resistance
    const E = "(acid|cold|electricity|fire|sonic)";
    for (const m of s.matchAll(new RegExp(`resistance (?:to )?${E} (\\d+)`, "gi"))) push(change(resistKey(m[1].toLowerCase()), scaleBonus(int(m[2]), follow, level), "", gate()));
    const orList = /resistance \d+ (?:to|against) (?:any attack that deals )?(?:(?:acid|cold|electricity|fire|sonic),? )+or\b/i.test(s);
    if (!orList) for (const m of s.matchAll(new RegExp(`resistance (\\d+) (?:to|against) ${E}`, "gi"))) push(change(resistKey(m[2].toLowerCase()), scaleBonus(int(m[1]), follow, level), "", gate()));
    for (const m of s.matchAll(new RegExp(`${E} resistance (?:of )?(\\d+)`, "gi"))) push(change(resistKey(m[1].toLowerCase()), scaleBonus(int(m[2]), follow, level), "", gate()));
    const multi = /resistance (\d+) (?:to|against) (?:any attack that deals )?((?:(?:acid|cold|electricity|fire|sonic)(?:,? (?:and |or )?)?){2,})/i.exec(s);
    const pickE = (n) => {
      if (opts.onChoice) opts.onChoice("energy");
      push(change(resistKey(ENERGY_TYPES.includes(opts.choice) ? opts.choice : "fire"), scaleBonus(n, follow, level), "", gate()));
    };
    if (multi && /\bor\b/i.test(multi[2])) pickE(int(multi[1]));
    else if (multi) for (const e of ENERGY_TYPES) if (multi[2].toLowerCase().includes(e)) push(change(resistKey(e), int(multi[1]), "", gate()));
    if (/resistance equal to (?:your|the) [a-z ]*level (?:against|to) (?:the |an? |one |any )?(?:chosen )?energy/i.test(s)) pickE(level);
    const anyE = /(?:energy resistance|resistance to (?:one|any|a single|an?) (?:type of )?energy(?: type)?(?: of your choice)?|resistance (?:to|against) (?:acid, cold, electricity, fire,? or sonic)(?: damage)?) (?:of )?(\d+)|resistance (\d+) (?:to|against) (?:one|any one|a single|the chosen|your choice of)/i.exec(s);
    if (anyE && !multi) {
      if (opts.onChoice) opts.onChoice("energy");
      push(change(resistKey(ENERGY_TYPES.includes(opts.choice) ? opts.choice : "fire"), scaleBonus(int(anyE[1] || anyE[2]), follow, level), "", gate()));
    }
    // Spell resistance
    const sr = /(?:spell|power) resistance (?:of |equal to )?(\d+)(?:\s*\+\s*(?:your |the )?([a-z ]*level))?/i.exec(s);
    if (sr && !/overcome|penetrat|bypass/i.test(s.slice(0, sr.index))) push(change("sr", int(sr[1]) + (sr[2] ? level : 0), "", gate()));
    const sr2 = /(?:spell|power) resistance equal to (?:your )?([a-z ]*level)\s*\+\s*(\d+)/i.exec(s);
    if (sr2) push(change("sr", int(sr2[2]) + level, "", gate()));
    // Healing over time
    const fh = /fast healing (\d+)/i.exec(s);
    if (fh) push(change("fastHealing", int(fh[1]), "", gate()));
    const rg = /regeneration (\d+)/i.exec(s);
    if (rg) push(change("regeneration", int(rg[1]), "", gate()));
    // Concealment
    const miss = /(\d+)% miss chance/i.exec(s);
    if (miss && !/(opponent|target|foe|creature|enemy)[^.]*suffer|suffer[^.]*miss chance|miss chance on (all|its|his|her|their)/i.test(s)) push(change("concealment", int(miss[1]), "", gate()));
    else if (/(gain|grants?|have|has|provides?|granting)( you)? total concealment/i.test(s)) push(change("concealment", 50, "", gate()));
    else if (/(gain|grants?|have|provides?|granting)( you)? concealment/i.test(s) && !/creatures in/i.test(s)) push(change("concealment", 20, "", gate()));
    // Fortification
    const fort = /\b(light|moderate|heavy) fortification/i.exec(s);
    const fortPct = /(\d+)% chance that (?:the |a |any )?(?:critical hit|sneak attack)/i.exec(s);
    if (fortPct) push(change("fortification", int(fortPct[1]), "", gate()));
    else if (fort && !/such as/i.test(s)) push(change("fortification", { light: 25, moderate: 75, heavy: 100 }[fort[1].toLowerCase()], "", gate()));
    // Senses and movement
    const dv = /darkvision (?:out to |of |with a range of )?(\d+)/i.exec(s) || /see (?:normally |perfectly )?in (?:magical )?darkness[^.]*?out to (\d+)/i.exec(s);
    if (dv) push(change("darkvision", int(dv[1]), "", gate()));
    const sp = /(?:(fly|swim|climb|burrow) speed (?:of )?(\d+))|(?:(fly|swim|climb|burrow) at (?:a speed of )?(\d+))/i.exec(s);
    if (sp) push(change(`${(sp[1] || sp[3]).toLowerCase()}Speed`, int(sp[2] || sp[4]), "", gate()));
    const spEq = /(?:(fly|swim|climb|burrow) (?:speed|at a speed) equal to (?:(twice|double|half) )?(?:your|its|his|her|the [a-z']+) (?:base )?(?:land )?speed)/i.exec(s);
    if (spEq) {
      const base = int(opts.landSpeed) || 30;
      const f = /twice|double/i.test(spEq[2] || "") ? 2 : /half/i.test(spEq[2] || "") ? 0.5 : 1;
      push(change(`${spEq[1].toLowerCase()}Speed`, Math.floor((base * f) / 5) * 5, "", gate()));
    }
    const inc = /(?:increases? (?:your|its|the [a-z']+) (?:base )?(?:land )?speed by|(?:land )?speed increases by) (\d+)/i.exec(s);
    if (inc) push(change("landSpeed", int(inc[1]), /enhancement/i.test(follow) ? "enhancement" : "", gate()));
    const sneak = /sneak attack[^.]{0,80}?(\d+)d6|(\d+)d6 points of sneak attack/i.exec(s);
    if (sneak && /gain|deals? an extra|increases/i.test(s)) push(change("sneakDice", int(sneak[1] || sneak[2]), "", gate()));
  });
  return out;
}

const IMMUNITY_TAGS = [
  [/mind-?affecting|mind-influencing/, "mind-affecting"], [/poison/, "poison"], [/disease/, "disease"], [/\bfear\b/, "fear"],
  [/\bsleep\b/, "sleep"], [/paraly/, "paralysis"], [/stun/, "stun"], [/death effects?/, "death"], [/critical hits?/, "critical"],
  [/sneak attack/, "sneak"], [/ability damage/, "ability-damage"], [/energy drain|negative levels/, "energy-drain"],
  [/fatigue/, "fatigue"], [/\bcharms?\b/, "charm"], [/compulsion/, "compulsion"], [/petrif/, "petrification"],
];

/** Immunities, traits, and senses granted by text. */
export function parseTraits(text, choice = "") {
  const extra = {};
  for (const s of sentences(text)) {
    const l = s.toLowerCase();
    if (/^(for example|for instance)/.test(l) || /creatures? (?:with immunity|that (?:are|is) immune|immune to)|(?:is|are) immune to (?:this|the effects of this|your)|immune to (?:this|further|your own|the same)|if (?:the|a|your) (?:target|creature|subject)/.test(l)) continue;
    const imm = /(?:gain|gains|have|has|are|is|become|becomes|grants?(?: you)?|granting(?: you)?|provides?|giving you)\s+(?:also\s+)?(?:complete\s+)?immun(?:e|ity)\s+(?:to|from|against)\s+([^.;]+)/.exec(l);
    if (imm && !/\b(unless|except)\b/.test(l.slice(0, imm.index))) {
      const what = imm[1].split(/\b(?:for|while|until|as long|because)\b/)[0];
      const tags = IMMUNITY_TAGS.filter(([rx]) => rx.test(what)).map(([, t]) => t);
      for (const e of ENERGY_TYPES) if (new RegExp(`\\b${e}\\b`).test(what)) tags.push(e);
      if (tags.length > 1 && /\bor\b/.test(what) && tags.every((t) => ENERGY_TYPES.includes(t))) {
        extra.immunities = [...new Set([...(extra.immunities || []), ENERGY_TYPES.includes(choice) ? choice : "fire"])];
        extra.energyChoice = true;
        continue;
      }
      if (tags.length) extra.immunities = [...new Set([...(extra.immunities || []), ...tags])];
    }
    if (/(?:gain|gains|have|grants?(?: you)?|gives? you)(?: the)? improved evasion/.test(l)) (extra.traits ??= {}).improvedEvasion = true;
    else if (/(?:gain|gains|have|grants?(?: you)?|gives? you)(?: the)? evasion/.test(l)) (extra.traits ??= {}).evasion = true;
    if (/(?:gain|gains|have|grants?(?: you)?|gives? you)(?: the)? improved uncanny dodge/.test(l)) (extra.traits ??= {}).improvedUncannyDodge = true;
    else if (/(?:gain|gains|have|grants?(?: you)?|gives? you)(?: the)? uncanny dodge/.test(l)) (extra.traits ??= {}).uncannyDodge = true;
    for (const m of l.matchAll(/(blindsense|blindsight|tremorsense) (?:out to |of |with a range of |to )?(\d+)/g)) (extra.senses ??= {})[m[1]] = int(m[2]);
    if (/(?:gain|gains|have|grants?(?: you)?)(?: the)? (?:superior )?low-light vision/.test(l)) (extra.senses ??= {}).lowLightVision = true;
    if (/(?:gain|gains|have|grants?(?: you)?)(?: the)? scent\b/.test(l)) (extra.senses ??= {}).scent = true;
    const half = /takes? (?:only )?half damage from ((?:(?:acid|cold|electricity|fire|sonic)(?:,? (?:and |or )?)?)+)/.exec(l);
    if (half) extra.halfFrom = ENERGY_TYPES.filter((e) => half[1].includes(e));
  }
  return extra;
}

/* ---------- active effects ---------- */

const COND_WORDS = {
  blinded: "blinded", charmed: "charmed", confused: "confused", cowering: "cowering", dazed: "dazed", dazzled: "dazzled", deafened: "deafened",
  entangled: "entangled", exhausted: "exhausted", fascinated: "fascinated", fatigued: "fatigued", frightened: "frightened", helpless: "helpless",
  nauseated: "nauseated", panicked: "panicked", paralyzed: "paralyzed", petrified: "petrified", prone: "prone", shaken: "shaken",
  sickened: "sickened", slowed: "slowed", staggered: "staggered", stunned: "stunned", unconscious: "unconscious", asleep: "unconscious",
  immobilize: "restrained", immobilized: "restrained", dominated: "charmed",
};
const COND_VERBS = { stuns: "stunned", dazes: "dazed", blinds: "blinded", deafens: "deafened", dazzles: "dazzled", sickens: "sickened", nauseates: "nauseated", paralyzes: "paralyzed", entangles: "entangled", frightens: "frightened", fatigues: "fatigued", exhausts: "exhausted" };
const COND_RX = Object.keys(COND_WORDS).join("|");
const ABIL = "(strength|dexterity|constitution|intelligence|wisdom|charisma)";
const DTYPE = "(acid|cold|electricity|fire|sonic|force|nonlethal|bludgeoning|piercing|slashing|negative energy|positive energy|divine|untyped|profane|sacred)";
const DICE = "(\\d+d\\d+(?:\\s*\\+\\s*\\d+(?!d))?|\\d+)";

function cleanType(t) {
  t = String(t || "").toLowerCase();
  if (t === "negative energy") return "negative";
  if (t === "positive energy") return "positive";
  return t === "untyped" || t === "nonlethal" ? "" : t;
}

function capAfter(text) {
  const m = /max(?:imum)?(?: of)?\s*\+?(\d+)(d\d+)?/i.exec(text.slice(0, 90));
  return m ? int(m[1]) : 0;
}

/** Read a scaled amount starting at a dice/number match. */
function scaledAmount(amount, after, level) {
  let f = amount.replace(/\s+/g, "");
  const per = new RegExp(`^\\s*(?:points?\\s*)?(?:of\\s+)?(?:[a-z]+\\s+){0,2}?(?:damage\\s*)?(?:per|for (?:every|each)|/)\\s*(?:(${NUM})\\s+)?(?:[a-z]+\\s+){0,2}?levels?\\b(?:\\s*(?:you (?:have|possess)\\s*)?(?:above|beyond)\\s*(\\d+))?`, "i").exec(after);
  if (per) {
    const steps = Math.floor(Math.max(0, level - int(per[2])) / (num(per[1]) || 1));
    const cap = capAfter(after.slice(per[0].length));
    const d = /^(\d+)d(\d+)$/.exec(f);
    if (d) {
      let n = int(d[1]) * steps;
      if (cap) n = Math.min(n, cap);
      return n > 0 ? `${n}d${d[2]}` : "0";
    }
    let n = int(f) * steps;
    if (cap) n = Math.min(n, cap);
    return String(n);
  }
  const plus = new RegExp(`^[^+.;]{0,30}?(?:\\+|plus)\\s*(\\d+)(?:\\s*points?)?\\s*(?:per|/)\\s*(?:[a-z]+\\s+)?level`, "i").exec(after);
  if (plus) {
    let n = int(plus[1]) * level;
    const cap = capAfter(after.slice(plus[0].length));
    if (cap) n = Math.min(n, cap);
    f = addToFormula(f, n);
  }
  return f;
}

function saveIn(s) {
  const m = /\b(Fortitude|Reflex|Will) sav/i.exec(s) || /\b(Fortitude|Reflex|Will) (?:half|negates|partial)/i.exec(s);
  if (!m) return null;
  const ability = parseSave(m[1]).ability;
  const half = /half|halve/i.test(s);
  return { ability, kind: half ? "half" : /partial/i.test(s) ? "partial" : "negates" };
}

function findDamage(s, level) {
  const rx = new RegExp(`${DICE}\\s*(?:points?\\s*)?(?:of\\s+)?(?:(?:extra|additional|bonus)\\s+)?(?:${DTYPE}\\s+)?damage`, "i");
  const m = rx.exec(s);
  if (!m) return null;
  const before = s.slice(Math.max(0, m.index - 60), m.index);
  const after = s.slice(m.index + m[0].length);
  const extra = /(?:extra|additional|bonus)\s*$/i.test(before) || /extra|additional|bonus/i.test(m[0]);
  return {
    formula: scaledAmount(m[1], after, level), type: cleanType(m[2]), nonlethal: /nonlethal/i.test(m[2] || ""),
    extra, before, after, index: m.index,
  };
}

/**
 * Parse an activated effect from free text.
 * ctx: { level, mods, landSpeed, save, rounds, choice, hostile }
 */
export function parseEffect(text, ctx = {}) {
  const level = Math.max(1, int(ctx.level) || 1);
  const plan = emptyPlan({ rounds: int(ctx.rounds) });
  if (ctx.save?.ability) plan.save = { ability: ctx.save.ability, kind: ctx.save.kind || "negates" };
  const list = sentences(text).filter((s) => !/^(for example|for instance|\(for example|example)/i.test(s));
  const buffSentences = [];
  let hostile = false;
  let extraDmg = null;
  let retaliate = null;

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const l = s.toLowerCase();
    const next = list[i + 1] || "";
    const sv = saveIn(s);
    const dur = durationRounds((/(?:for|lasts?(?: for)?) (?:a period of |up to )?((?:\d|one|two|three|four|five|six|ten|a number).*)/i.exec(s) || [])[1] || "", level)
      || (/until the (?:end|start|beginning) of (?:your|its|his|her|the)/i.test(s) ? 1 : 0);

    // Healing
    const heal = new RegExp(`(?:heal(?:s|ing)?|cur(?:e|es|ing)|repair(?:s|ing)?|restor(?:e|es|ing))(?: [a-z']+){0,5}? (?:of |up to |as much as )?${DICE}\\s*(?:hit points|points? of (?:[a-z]+ )?damage|damage)`, "i").exec(s);
    if (heal && !plan.heal) {
      plan.heal = scaledAmount(heal[1], s.slice(heal.index + heal[0].length), level);
      continue;
    }
    if (!plan.tempHp && /temporary hit points equal to (?:your|the) (?:[a-z]+ ){0,2}level/i.test(s)) { plan.tempHp = String(level); continue; }
    const temp = new RegExp(`(\\d+d\\d+|\\d+) temporary hit points|temporary hit points equal to ${DICE}`, "i").exec(s);
    if (temp && !plan.tempHp) {
      plan.tempHp = scaledAmount(temp[1] || temp[2], s.slice(temp.index + temp[0].length), level);
      continue;
    }
    // Ability damage
    const ab = new RegExp(`${DICE}\\s*(?:points?\\s*)?(?:of\\s+)?(?:temporary\\s+)?${ABIL}\\s+(damage|drain)`, "i").exec(s);
    if (ab && !/(heal|cure|restor|remov)[a-z]*\s/i.test(s.slice(0, ab.index))) {
      const key = ABILITY_KEYS[ab[2].toLowerCase()];
      if (!plan.ability.some((a) => a.ability === key)) {
        plan.ability.push({ ability: key, formula: scaledAmount(ab[1], s.slice(ab.index + ab[0].length), level), drain: /drain/i.test(ab[3]) });
      }
      hostile = true;
      if (sv && !plan.save.ability) plan.save = sv;
    }
    const neg = new RegExp(`(?:bestow|gain|gains|inflict|inflicts|impart|imparts|receives?|takes?|bestows|bestowing)[a-z]*\\s+(?:[a-z]+\\s+){0,2}?(${NUM}|\\d+d\\d+) negative levels?`, "i").exec(s);
    if (neg && !plan.negativeLevels) {
      plan.negativeLevels = /d\d/.test(neg[1]) ? neg[1] : String(num(neg[1]));
      hostile = true;
      if (sv && !plan.save.ability) plan.save = sv;
    }
    // Retaliation against attackers
    if (/(?:striking|strikes|hitting|hits|attacks?) you (?:with|in melee|unarmed)/i.test(s) && !ctx.rider) {
      const rd = findDamage(s, level);
      const eq = new RegExp(`(?:number of )?points of ${DTYPE} damage equal to (?:your|the) (?:[a-z]+ ){0,2}level`, "i").exec(s);
      if (rd || eq) { retaliate = rd ? { formula: rd.formula, type: rd.type } : { formula: String(level), type: cleanType(eq[1]) }; continue; }
    }
    const vuln = /vulnerability to (?:a particular|one|any one|a chosen|an?) (?:type of )?energy/i.test(s);
    if (vuln) {
      plan.extra.vulnerable = [ENERGY_TYPES.includes(ctx.choice) ? ctx.choice : "fire"];
      plan.choices.push({ name: "choice", label: "Energy type", options: ENERGY_TYPES });
      hostile = true;
      continue;
    }
    // Damage
    const d = findDamage(s, level);
    if (d && d.formula !== "0" && !/(prevent|absorb|reduc|ignor|resist|negat|instead of|subtract)[a-z]*\s+(?:up to |the first |a total of )?$/i.test(d.before) && !/you take\s*$/i.test(d.before)) {
      const row = { formula: d.formula, type: d.type, nonlethal: d.nonlethal };
      if (d.extra) {
        extraDmg ??= row;
      } else if (!plan.damage) {
        const more = new RegExp(`(?:plus|and) an (?:additional|extra) (\\d+d\\d+)[^.]*?(?:for (?:every|each)|per) (${NUM})?\\s*(?:[a-z]+\\s+){0,2}?levels?(?: (?:you (?:have|possess) )?(?:above|beyond) (\\d+))?`, "i").exec(d.after);
        if (more) {
          const steps = Math.floor(Math.max(0, level - int(more[3])) / (num(more[2]) || 1));
          const [c, side] = more[1].split("d");
          if (steps > 0) row.formula = addDice(row.formula, `${int(c) * steps}d${side}`);
        }
        plan.damage = row;
        hostile = true;
        if (sv && !plan.save.ability) plan.save = sv;
        if (/regardless of whether|whether or not/i.test(s)) plan.damage.always = true;
      }
    }
    // Conditions
    if (!/(?:remov|end|cur|negat|immun|cannot be|can't be|not be|is not|are not|already|free)[a-z]*\s+(?:[a-z]+\s+){0,3}?(?:blinded|dazed|stunned|fatigued|shaken|the following)/i.test(s)
      && !/following (?:adverse )?conditions/i.test(s)) {
      const crx = new RegExp(`(?:\\b(?:be|become|becomes|becoming|is|are|falls?|knocked|rendered|left|leaves? (?:it|them|the [a-z]+)|also|and|or)\\s+(?:also\\s+|immediately\\s+|knocked\\s+|rendered\\s+)?)(${COND_RX})\\b`, "gi");
      let found = false;
      for (const m of s.matchAll(crx)) {
        const pre = s.slice(0, m.index).toLowerCase();
        if (/(?:if|when|whenever|while|unless|against)\s+(?:you|it|the [a-z]+|a [a-z]+|an? [a-z]+|your [a-z]+|target|that [a-z]+)?\s*(?:is|are)?\s*$/.test(pre + m[0].replace(new RegExp(`${m[1]}$`, "i"), "").trimEnd()) ) continue;
        if (/(?:^|\b(?:if|when|whenever|while|unless)\s+)(?:you|an? [a-z]+|the [a-z]+|it|your [a-z]+)\s*$/.test(pre) && /^(is|are)/i.test(m[0])) continue;
        if (/\byou\s*$/.test(pre) || /(?:creature|target|opponent|foe|anyone|enemy)s? (?:that|who|which)\s*$/.test(pre)) continue;
        if (/^(and|or)\s/i.test(m[0]) && !found) continue;
        if (/^(is|are)\s/i.test(m[0]) && !/(target|subject|creature|victim|foe|opponent|enemy|it|they|he|she|foes|creatures|enemies|opponents|one)\s*$/.test(pre)) continue;
        if (/^(is|are)\s/i.test(m[0]) && /\b(if|when|whenever|while|unless)\b[^,]*$/.test(pre) && !/fail/.test(pre)) continue;
        const key = COND_WORDS[m[1].toLowerCase()];
        found = true;
        if (!plan.conditions.some((c) => c.key === key)) {
          const own = /^\s*for ((?:\d+|one|two|three|ten)[ -](?:round|minute|hour|day)s?(?:\s*per\s*(?:[a-z]+ )?level)?)/i.exec(s.slice(m.index + m[0].length));
          plan.conditions.push({ key, rounds: key === "prone" ? 0 : (own && durationRounds(own[1], level)) || dur || plan.rounds });
        }
        hostile = true;
        if (sv && !plan.save.ability) plan.save = sv;
      }
      const verb = new RegExp(`\\b(${Object.keys(COND_VERBS).join("|")})\\b[^.]*?(?:for (\\d+d?\\d* \\w+))?`, "i").exec(s);
      if (verb && !found && !/^(if|when)/i.test(s)) {
        const key = COND_VERBS[verb[1].toLowerCase()];
        if (!plan.conditions.some((c) => c.key === key)) plan.conditions.push({ key, rounds: dur || plan.rounds });
        hostile = true;
      }
      if (/falls? asleep|into a (?:deep |comatose )?slumber/i.test(s) && !plan.conditions.some((c) => c.key === "unconscious")) {
        plan.conditions.push({ key: "unconscious", rounds: dur || plan.rounds });
        hostile = true;
      }
    }
    // Penalties on the target
    if (/-\s?\d+(?:-foot|-ft\.?)?\s+(?:[a-z]+\s+)?penalty/i.test(s) && ctx.hostile !== false && !/\byou (?:also )?take\b|\byou suffer\b/i.test(s)) {
      const pens = parseBonuses(s, { level, penalties: true, onlyPenalties: true, situational: "keep" });
      for (const p of pens) if (!plan.changes.some((c) => c.key === p.key)) plan.changes.push(p);
      if (pens.length) {
        hostile = true;
        if (dur && !plan.rounds) plan.rounds = dur;
        if (sv && !plan.save.ability) plan.save = sv;
      }
      continue;
    }
    const missFoe = /(?:suffer|takes?|has|have|incurs?) an? (\d+)% miss chance/i.exec(s);
    if (missFoe && /(opponent|target|foe|creature|enemy|subject)/i.test(s)) {
      plan.extra.missChance = int(missFoe[1]);
      if (dur && !plan.rounds) plan.rounds = dur;
      hostile = true;
      if (sv && !plan.save.ability) plan.save = sv;
      continue;
    }
    if (sv && !plan.save.ability && !/(you|your) (?:gain|get|receive)/i.test(s)) {
      if (/negat|half|halve|partial|or (?:be|become|take|suffer|fall)/i.test(s) || (i > 0 && hostile)) plan.save = sv;
      else plan._pendingSave = sv;
    }
    if (/(?:or|failed sav\w*|fails? (?:its|the|a|this) sav\w*)[^.]{0,40}\b(?:die|dies|slain|killed)\b|\b(?:instantly|immediately) (?:slain|killed|dies)\b/i.test(s) && !/you die|unless/i.test(s)) {
      plan.kill = true;
      hostile = true;
    }
    buffSentences.push(s);
    void next; void l;
  }
  if (extraDmg) {
    if (ctx.rider || !plan.damage) {
      if (ctx.rider) plan.extraDamage = extraDmg;
      else { plan.damage = extraDmg; hostile = true; }
    }
  }
  if (!plan.save.ability && plan._pendingSave && hostile) plan.save = plan._pendingSave;
  delete plan._pendingSave;

  const t = String(text || "");
  if (/ranged touch attack/i.test(t)) plan.touch = "ranged";
  else if (/(?:melee )?touch attack/i.test(t)) plan.touch = "melee";

  const buffText = buffSentences.join(" ");
  const choices = [];
  const buffs = parseBonuses(buffText, {
    level, mods: ctx.mods, landSpeed: ctx.landSpeed, situational: ctx.situational || "keep", penalties: true,
    choice: ctx.choice, onChoice: (c) => choices.push(c),
  });
  const traits = parseTraits(buffText, ctx.choice);
  if (traits.energyChoice) { choices.push("energy"); delete traits.energyChoice; }
  if (retaliate) traits.retaliate = retaliate;
  if (choices.includes("energy")) plan.choices.push({ name: "choice", label: "Energy type", options: ENERGY_TYPES });
  const orSaves = /bonus equal to your [a-z]+ (?:bonus|modifier)[^.]*on fortitude saves?, reflex saves?, or will saves?/i.test(buffText);
  if (orSaves) plan.choices.push({ name: "choice", label: "Saving throw", options: [{ value: "fort", label: "Fortitude" }, { value: "ref", label: "Reflex" }, { value: "will", label: "Will" }] });
  const anySkill = /\+(\d+)\s+([a-z]+\s+)?bonus on (?:a specific|any one|one|a single|any|a chosen|the chosen) skill/i.exec(buffText);
  if (anySkill) {
    plan.choices.push({ name: "choice", label: "Skill", options: SKILL_OPTIONS });
    const key = CTSDND35.skills?.[ctx.choice] ? ctx.choice : "spt";
    buffs.push(change(`skill:${key}`, scaleBonus(int(anySkill[1]), buffText.slice(anySkill.index), level), String(anySkill[2] || "").trim().toLowerCase()));
  }
  const anyAb = /\+(\d+)\s+([a-z]+\s+)?bonus to (?:one|any one|a single|the|an?) (?:[a-z]+ )?ability score/i.exec(buffText);
  if (anyAb) {
    plan.choices.push({ name: "choice", label: "Ability", options: Object.entries(ABILITY_LABELS).map(([value, label]) => ({ value, label })) });
    buffs.push(change(ABILITY_LABELS[ctx.choice] ? ctx.choice : "str", scaleBonus(int(anyAb[1]), buffText.slice(anyAb.index), level), String(anyAb[2] || "").trim().toLowerCase()));
  }
  const cure = /(?:immediately ends?|removes?|cures?|ends any) (?:and all of |any and all of |all of |any of |all )?(?:the following (?:adverse )?conditions[^:]*:)?([^.]+)/i.exec(t);
  if (cure) {
    const keys = [...new Set([...cure[1].toLowerCase().matchAll(new RegExp(`\\b(${COND_RX})\\b`, "g"))].map((m) => COND_WORDS[m[1]]))];
    if (keys.length || /ability damage/i.test(cure[1])) plan.cure = { conditions: keys, ability: /ability damage/i.test(cure[1]) };
  }

  if (hostile && ctx.hostile !== false) {
    plan.hostile = true;
    if (buffs.length || hasExtra(traits)) plan.selfBuff = { changes: buffs, extra: traits };
    if (plan.heal) { plan.selfHeal = plan.heal; plan.heal = ""; }
    if (plan.tempHp) { plan.selfTempHp = plan.tempHp; plan.tempHp = ""; }
    if (plan.damage && plan.save.ability && !plan.save.kind) plan.save.kind = "negates";
  } else {
    plan.changes = buffs;
    plan.extra = traits;
    plan.conditions = [];
    plan.ability = [];
    plan.damage = null;
    plan.negativeLevels = "";
    delete plan.kill;
    plan.touch = "";
    plan.save = { ability: "", kind: "" };
    if (/(?:turn|become|are rendered|makes? you) invisible/i.test(t)) plan.conditions.push({ key: "invisible", rounds: plan.rounds || 1 });
  }
  if (!plan.rounds && (plan.changes.length || hasExtra(plan.extra))) {
    const m = /(?:for (?:a period of )?|lasts?(?: for)? |duration of |duration is )((?:\d+|one|two|three|ten)[ -](?:round|minute|min|hour|day)s?(?:\.?\s*(?:\/|per)\s*(?:[a-z]+ )?level)?)/i.exec(t);
    plan.rounds = m ? durationRounds(m[1], level) : durationRounds(t, level);
  }
  for (const c of plan.conditions) if (!c.rounds && c.key !== "prone") c.rounds = plan.rounds;
  return plan;
}

/** Name of a spell this text duplicates, e.g. "You can use darkness as the spell." */
export function spellAlias(text) {
  const t = String(text || "").replace(/[‘’]/g, "'");
  const N = "([a-z][a-z'\\/ -]{2,40}?)";
  const pats = [
    new RegExp(`\\b(?:use|using|create|conjure|cast|invoke|produce|gain the benefits? of|benefit from)\\s+(?:an? |the )?${N}(?:\\s*\\([^)]*\\))?,?\\s*\\(?(?:as|like)\\s+(?:the|a)\\s+spell`, "i"),
    new RegExp(`\\b(?:as|like|to|duplicates?|mimics?|identically to)\\s+(?:though (?:using|under) |if (?:affected by |under )?)?(?:the (?:effects? of (?:the |an? )?)?|an? )${N}\\s+spell\\b`, "i"),
    new RegExp(`\\b(?:as|like|functions? (?:as|like)|similar to|duplicates?|identical to)\\s+(?:the\\s+)?spell\\s+${N}\\s*(?:[,.;(]|except|but|with|$)`, "i"),
    new RegExp(`^As (?:the )?${N}\\s*(?:,|\\(|with|except|but)`, "i"),
    new RegExp(`\\b(?:the ability to|you can use)\\s+${N}\\s*\\((?:as the spell|self only)\\)`, "i"),
    new RegExp(`\\bfunctions? (?:as|like) ${N}\\s*(?:,|except)`, "i"),
    new RegExp(`\\b(?:use|cast|duplicate)\\s+${N}\\s+as an? (?:spell|psi)-like ability`, "i"),
    new RegExp(`\\(as (?:the )?${N}\\s*\\)`, "i"),
    new RegExp(`\\b(?:deliver|cast|use) an? (?:targeted )?((?:greater )?dispel magic)\\b`, "i"),
  ];
  for (const p of pats) {
    const m = p.exec(t);
    if (!m) continue;
    const name = m[1].trim().replace(/^(?:the|a|an|effects? of(?: the| a| an)?) /i, "").replace(/ (?:invocation|power|mystery|effect)$/i, "");
    if (/^(spell|this|that|same|normal|original|any|another|one|each|such|following|above|named|chosen|stored|arcane|divine|single|target|an area|result|part|long|well|soon|though|if|described|noted|appropriate|usual|per|needed|desired|modified|determined|shown|indicated|listed|applicable|required|defined|explained|mentioned|given|written|before|always|normal|a|an|with|for|in|by|on|at|many|much|often|far|close|new|base|same|your|its|his|her|their|you|it)\b/i.test(name)) continue;
    if (name.split(" ").length > 5 || /\b(?:action|ability|bind|chakra|feat|effect|maneuver|attack)$/.test(name)) continue;
    return name.toLowerCase();
  }
  return "";
}

/* ---------- summaries ---------- */

const KEY_LABELS = { ac: "AC", armor: "armor AC", dodge: "dodge AC", deflection: "deflection AC", naturalArmor: "natural armor", shield: "shield AC", saves: "saves", fort: "Fortitude", ref: "Reflex", will: "Will", init: "initiative", attack: "attack", meleeAttack: "melee attack", rangedAttack: "ranged attack", damage: "damage", meleeDamage: "melee damage", rangedDamage: "ranged damage", landSpeed: "speed", flySpeed: "fly", swimSpeed: "swim", climbSpeed: "climb", burrowSpeed: "burrow", hp: "HP", spellPenetration: "SR penetration", spellDc: "save DC", casterLevel: "caster level", allSkills: "all skills" };
export function describeChange(c) {
  const v = int(c.formula ?? c.value);
  const sign = /\d+d\d+/.test(String(c.formula)) ? String(c.formula) : v < 0 ? `${v}` : `+${v}`;
  let out;
  if (c.key === "dr") out = `DR ${v}/${c.note || "-"}`;
  else if (c.key === "sr") out = `SR ${v}`;
  else if (c.key.startsWith("resist")) out = `resist ${c.key.slice(6).toLowerCase()} ${v}`;
  else if (c.key === "concealment") out = `${v}% concealment`;
  else if (c.key === "fortification") out = `${v}% fortification`;
  else if (c.key === "fastHealing") out = `fast healing ${v}`;
  else if (c.key === "regeneration") out = `regeneration ${v}`;
  else if (c.key === "darkvision") out = `darkvision ${v} ft`;
  else if (c.key === "sneakDice") out = `+${v}d6 sneak attack`;
  else if (/^(fly|swim|climb|burrow)Speed$/.test(c.key)) out = `${KEY_LABELS[c.key]} ${v} ft`;
  else {
    const label = c.key.startsWith("skill:") ? skillLabel(c.key.slice(6)) : KEY_LABELS[c.key] || ABILITY_LABELS[c.key] || c.key;
    const type = c.bonusType && !["armor", "shield", "deflection", "dodge"].includes(c.key) ? ` ${c.bonusType}` : "";
    out = `${sign}${type} ${label}`;
  }
  if (c.condition?.startsWith("vs:")) out += ` vs ${c.condition.slice(3)}`;
  if (c.condition?.startsWith("toggle:")) out += " (toggle)";
  return out;
}

export function describeExtra(x = {}) {
  const out = [];
  if (x.immunities?.length) out.push(`immune to ${x.immunities.join(", ")}`);
  for (const k of Object.keys(x.traits || {})) out.push(k.replace(/([A-Z])/g, " $1").toLowerCase());
  for (const [k, v] of Object.entries(x.senses || {})) out.push(v === true ? k.replace(/([A-Z])/g, " $1").toLowerCase() : `${k} ${v} ft`);
  for (const d of x.extraDamage || []) out.push(`+${d.formula}${d.type ? ` ${d.type}` : ""} damage${d.onCrit ? " on crit" : ""}${d.vs ? ` vs ${d.vs}` : ""}`);
  if (x.bypass?.includes("ghost")) out.push("ghost touch");
  if (x.bypass?.some((b) => b !== "ghost")) out.push(`bypasses ${x.bypass.filter((b) => b !== "ghost").join("/")} DR`);
  if (x.weapon?.enhancement) out.push(`+${x.weapon.enhancement} weapon enhancement`);
  if (x.weapon?.keen) out.push("keen");
  if (x.weapon?.attack) out.push(`+${x.weapon.attack} weapon attack`);
  if (x.weapon?.damage) out.push(`${x.weapon.damage > 0 ? "+" : ""}${x.weapon.damage} weapon damage`);
  if (x.ignoreConcealment) out.push("ignores concealment");
  if (x.oneAttack) out.push("until the next attack");
  if (x.damageType) out.push(`attacks deal ${x.damageType} damage`);
  if (x.grounded) out.push("cannot fly");
  if (x.weapon?.speed) out.push("extra attack");
  if (x.halfSpeed) out.push("half speed");
  if (x.immobile) out.push("speed 0");
  if (x.flatFooted) out.push("flat-footed");
  if (x.incorporeal) out.push("incorporeal");
  if (x.weapon?.sizeSteps) out.push("weapon damage one size larger");
  if (x.reach) out.push(`+${x.reach} ft reach`);
  if (x.fixedSpeed) out.push(`speed ${x.fixedSpeed} ft`);
  if (x.acOnMiss) out.push(`+${x.acOnMiss} dodge AC each time you are missed`);
  if (x.onCritStack) out.push(`+${x.onCritStack} attack and damage per critical hit`);
  if (x.rend) out.push("rend on multiple hits");
  if (x.missChance) out.push(`${x.missChance}% miss chance`);
  if (x.drPenalty) out.push(`DR -${x.drPenalty}`);
  if (x.srPenalty) out.push(`SR -${x.srPenalty}`);
  if (x.mindSr) out.push(`SR ${x.mindSr} vs mind-affecting`);
  if (x.retaliate) out.push(`melee attackers take ${x.retaliate.formula || `up to ${x.retaliate.max}`}${x.retaliate.type ? ` ${x.retaliate.type}` : ""}`);
  if (x.healOnHit) out.push(`heal ${x.healOnHit === "half" ? "half damage dealt" : x.healOnHit} on hit`);
  if (x.dot) out.push(`${x.dot.formula} ${x.dot.type || ""} damage per round`.replace("  ", " "));
  for (const h of x.onHit || []) out.push(`on hit: ${h.label || "effect"}`);
  if (x.vulnerable?.length) out.push(`vulnerable to ${x.vulnerable.join(", ")}`);
  if (x.halfFrom?.length) out.push(`half damage from ${x.halfFrom.join(", ")}`);
  if (x.invulnerable) out.push("ignores all damage");
  if (x.vestigeDc) out.push(`+${x.vestigeDc} vestige save DC`);
  if (x.absorb) out.push(`absorbs ${x.absorb} damage`);
  return out;
}

export function describePlan(plan) {
  if (!plan) return "";
  const out = [];
  if (plan.touch) out.push(`${plan.touch} touch`);
  if (plan.kill) out.push("slays");
  if (plan.damage) out.push(`${plan.damage.formula} ${plan.damage.type ? `${plan.damage.type} ` : ""}${plan.damage.nonlethal ? "nonlethal " : ""}damage`);
  if (plan.extraDamage) out.push(`+${plan.extraDamage.formula} ${plan.extraDamage.type ? `${plan.extraDamage.type} ` : ""}damage`);
  if (plan.heal) out.push(`heals ${plan.heal}`);
  if (plan.tempHp) out.push(`${plan.tempHp} temp HP`);
  for (const a of plan.ability) out.push(`${a.formula} ${ABILITY_LABELS[a.ability]} ${a.drain ? "drain" : "damage"}`);
  if (plan.negativeLevels) out.push(`${plan.negativeLevels} negative level(s)`);
  for (const c of plan.conditions) out.push(`${c.key}${c.rounds ? ` (${formatRounds(c.rounds)})` : ""}`);
  const know = plan.changes.filter((c) => /^skill:k/.test(c.key));
  if (know.length > 5) out.push(...plan.changes.filter((c) => !know.includes(c)).map(describeChange), `${int(know[0].formula) > 0 ? "+" : ""}${know[0].formula} all Knowledge`, ...describeExtra(plan.extra));
  else out.push(...plan.changes.map(describeChange), ...describeExtra(plan.extra));
  if (plan.sizeSteps) out.push(`${plan.sizeSteps > 0 ? "+" : ""}${plan.sizeSteps} size`);
  if (plan.cure) out.push("removes afflictions");
  if (plan.selfHeal) out.push(`heals you ${plan.selfHeal}`);
  if (plan.selfBuff) out.push(`you: ${[...plan.selfBuff.changes.map(describeChange), ...describeExtra(plan.selfBuff.extra)].join(", ")}`);
  if (plan.summary) out.push(plan.summary);
  return out.join(", ");
}

export function formatRounds(r) {
  r = int(r);
  if (!r) return "";
  if (r >= 14400 && r % 14400 === 0) return `${r / 14400} day${r === 14400 ? "" : "s"}`;
  if (r >= 600 && r % 600 === 0) return `${r / 600} hr`;
  if (r >= 10 && r % 10 === 0) return `${r / 10} min`;
  return `${r} rd`;
}

/** Small memo for parsers used during preparation. */
export function memo(limit = 400) {
  const cache = new Map();
  return (key, fn) => {
    if (cache.has(key)) return cache.get(key);
    const v = fn();
    if (cache.size > limit) cache.clear();
    cache.set(key, v);
    return v;
  };
}

export function actorCtx(system, level, more = {}) {
  const mods = {};
  for (const k of Object.keys(ABILITY_LABELS)) mods[k] = abilityMod(system, k);
  return { level: Math.max(1, int(level) || 1), mods, landSpeed: int(system?.attributes?.speed?.land?.base) || 30, ...more };
}
