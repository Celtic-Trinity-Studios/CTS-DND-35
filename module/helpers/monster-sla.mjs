/**
 * Spell-like abilities and innate spellcasting read from monster text.
 */

import { saveAbilityFromText, srdSpell } from "./magic-meta.mjs";
import { blockText, plainText, readMonsterText, splitTop, textOf } from "./monster-text.mjs";

export const DRAGON_AGES = ["wyrmling", "very young", "young", "juvenile", "young adult", "adult", "mature adult", "old", "very old", "ancient", "wyrm", "great wyrm"];
const AGE_RE = "wyrmling|very young|young adult|young|juvenile|mature adult|adult|very old|old|ancient|great wyrm|wyrm";

export function dragonAge(name) {
  const n = String(name || "").toLowerCase();
  const tail = n.split(",").slice(1).join(",").trim();
  const i = DRAGON_AGES.indexOf(tail);
  if (i >= 0) return i;
  if (!/dragon/.test(n)) return -1;
  const m = n.match(new RegExp(`^(${AGE_RE})\\b`));
  return m ? DRAGON_AGES.indexOf(m[1]) : -1;
}

export function appliesToAge(note, ageRank) {
  const text = String(note || "").toLowerCase();
  if (!text || ageRank == null || ageRank < 0) return true;
  if (/great wyrm/.test(text) && !/or older/.test(text)) return ageRank >= 11;
  const older = text.match(new RegExp(`(${AGE_RE})(?: [a-z ]*dragons?)? or older`));
  if (older) return ageRank >= DRAGON_AGES.indexOf(older[1]);
  const exact = text.match(new RegExp(`\\b(${AGE_RE})\\b`));
  if (exact && /only/.test(text)) return ageRank === DRAGON_AGES.indexOf(exact[1]);
  return true;
}

const MODS = "greater|lesser|mass|improved|psionic|communal|group";
/** Canonical key so "greater teleport" and "Teleport, Greater" match. */
export function slaKey(name) {
  let n = String(name || "").toLowerCase().replace(/[’']/g, "").replace(/\([^)]*\)/g, " ").trim();
  const m = n.match(new RegExp(`^(.+?),\\s*(${MODS})$`));
  if (m) n = `${m[2]} ${m[1]}`;
  return n.replace(/[^a-z0-9]+/g, " ").trim();
}
/** Alternate spellings for compendium lookup. */
export function slaNameVariants(name) {
  const n = String(name || "").trim();
  const out = [n];
  const m = n.match(new RegExp(`^(${MODS})\\s+(.+)$`, "i"));
  if (m) out.push(`${m[2]}, ${m[1]}`);
  const r = n.match(new RegExp(`^(.+?),\\s*(${MODS})$`, "i"));
  if (r) out.push(`${r[2]} ${r[1]}`);
  return out;
}

/** Spell level for a spell-like ability: sorcerer/wizard first, then cleric, druid, others. */
export function preferredSpellLevel(levels) {
  const t = String(levels || "");
  for (const re of [/sorcerer\/wizard\s*(\d)/i, /sor\/wiz\s*(\d)/i, /cleric\s*(\d)/i, /clr\s*(\d)/i, /druid\s*(\d)/i, /psion\/wilder\s*(\d)/i, /(?:telepath|seer|shaper|kineticist|egoist|nomad)\s*(\d)/i, /\d/]) {
    const m = t.match(re);
    if (m) return Number(m[1] ?? m[0]);
  }
  return 0;
}

/** Level and save of a known SRD spell, or null. */
export function knownSpell(name) {
  const r = srdSpell(name);
  if (!r) return null;
  const l = r.levels || {};
  const level = l.sorcerer ?? l.wizard ?? l.cleric ?? l.druid ?? Object.values(l)[0] ?? 0;
  return { level, save: { ability: saveAbilityFromText(r.save), half: /\bhalf\b/i.test(r.save || "") }, school: r.school || "", sr: Boolean(r.sr) };
}

const WORDS = { once: 1, twice: 2, thrice: 3, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const FREQ = /(at[- ]will|constant(?:ly)?|always active|\d+\s*(?:\/|times?\s*(?:per|a|\/)|per)\s*(?:day|week|month|year|hour|round|minute|tenday)|(?:once|twice|three times)\s*(?:per|a|\/)\s*(?:day|week|month|year|hour))\s*(?:-|:|=)\s*/gi;

function readFreq(s) {
  const t = s.toLowerCase();
  if (/will|constant|always/.test(t)) return { max: 0, per: "will" };
  const per = t.match(/day|week|month|year|hour|round|minute/)[0];
  const n = Number(t.match(/^\d+/)?.[0]) || WORDS[t.match(/^[a-z]+/)[0]] || 1;
  if (per === "round" || per === "minute") return { max: 0, per: "will" };
  return { max: n, per };
}
export const usesFor = (max, per = "day") => (max > 0 ? { value: max, max, per: per === "day" ? "day" : per || "day" } : { value: 0, max: 0, per: "will" });

function casterLevelIn(t) {
  const m = t.match(/(?:caster|manifester) level\s*(?:of\s*)?(\d+)/i) || t.match(/\b(?:CL|ML)\s*(\d+)/i)
    || t.match(/(\d+)(?:st|nd|rd|th)[- ]level (?:caster|manifester|sorcerer|wizard|cleric|druid|psion)/i)
    || t.match(/(?:as|by) an? (\d+)(?:st|nd|rd|th)[- ]level/i);
  return m ? Number(m[1]) : 0;
}
const dcBaseIn = (t) => {
  const m = t.match(/DC\s*(?:is\s*)?(\d+)\s*\+\s*(?:the\s*)?(?:spell|power) level/i);
  return m ? Number(m[1]) : 0;
};

function cleanName(raw) {
  return String(raw || "").replace(/\*/g, "").replace(/^\s*(?:and|or)\s+/i, "").replace(/\s+/g, " ").replace(/^[\s.;:,-]+|[\s.;:,-]+$/g, "").trim();
}
function plausible(name) {
  if (!name || name.length > 45 || name.length < 3) return false;
  if (/[+\d]/.test(name)) return false;
  if (/\b(?:ft|hp|dc|melee|ranged|hit dice|armor class|caster|manifester|level|the creature|can|is|are|has|have|this|these|it|its|they|which|when|if)\b/i.test(name)) return false;
  if (name.split(" ").length > 6) return false;
  return /^[a-z][a-z'/ -]*$/i.test(name);
}

/** End of a list: the first sentence break outside parentheses. */
function cutSentence(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === "." && depth === 0 && (i === s.length - 1 || /\s/.test(s[i + 1])) && !/\b(?:ft|min|lb|rd)$/i.test(s.slice(Math.max(0, i - 4), i))) return s.slice(0, i);
  }
  return s;
}

function splitNames(list) {
  const out = [];
  for (const part of splitTop(list, ",;")) {
    // "enlarge person and invisibility" but keep "create food and water".
    if (/\sand\s/i.test(part) && !/food and water|earth and stone|and steel|and stone|and mud/i.test(part) && !/\([^)]*\sand\s[^)]*\)/i.test(part)) out.push(...part.split(/\s+and\s+/i));
    else out.push(part);
  }
  return out;
}

/** Prose such as "Once per day it can use gust of wind (DC 14, caster level 6th)." */
function proseSlas(t, globalCl, psi) {
  const out = [];
  const add = (name, freq, ctx) => {
    name = cleanName(name.replace(/^(?:an?|the)\s+/i, "").replace(/\s+spell$/i, ""));
    if (!plausible(name) || /^(?:this|that|other|any|one|its)\b|abilit/i.test(name)) return;
    out.push({ name, uses: usesFor(freq.max, freq.per), note: "", dc: Number(ctx.match(/DC\s*(\d+)/)?.[1] || 0), dcBase: 0, dcBonus: 0, ability: "cha", casterLevel: casterLevelIn(ctx) || globalCl, scales: false, psi });
  };
  const freqOf = (w, per) => ({ max: WORDS[String(w).split(" ")[0].toLowerCase()] || 1, per: per.toLowerCase() });
  for (const sentence of t.split(/(?<=[a-z)\d])\.\s+/i)) {
    const F = "(once|twice|three times) per (day|hour|week)";
    const lead = sentence.match(new RegExp(`^${F}`, "i"));
    if (lead) {
      const m = sentence.match(/(?:can use|effect of|functions like)\s+([a-z' ]+?)\s*(?=\(|$| to | as | by | with )/i);
      if (m) add(m[1], freqOf(lead[1], lead[2]), sentence);
      continue;
    }
    for (const m of sentence.matchAll(new RegExp(`(?:can use|and)\\s+([a-z' ]+?)\\s+(?:${F}|(at will))`, "gi"))) {
      add(m[1], m[4] ? { max: 0, per: "will" } : freqOf(m[2], m[3]), sentence);
    }
  }
  return out;
}

/** Parse one "At will-...; 3/day-... Caster level 9th." paragraph. */
export function parseSlaParagraph(text, { ageRank = -1, psi = false } = {}) {
  let t = plainText(text);
  t = t.replace(/(?:following (?:spell|psi)-like abilities|abilities)\s+(once|twice|three times) per day\s*:/i, (m, w) => `abilities: ${WORDS[w.split(" ")[0].toLowerCase()]}/day-`);
  t = t.replace(/(once per round[^.:]{0,60}following abilities)\s*:/i, "$1: at will-").replace(/\)\s+(?=[a-z]{3})(?!as\b|and\b|only\b|at\b|once\b|twice\b|three\b|by\b|to\b|with\b|per\b)/g, "), ");
  const marks = [...t.matchAll(FREQ)];
  const out = [];
  const globalCl = casterLevelIn(t);
  if (!marks.length) return proseSlas(t, globalCl, psi);
  const globalDc = dcBaseIn(t);
  const flatDc = Number(t.match(/DCs are all (\d+)/i)?.[1] || 0);
  const dcBonus = Number(t.match(/\+(\d+) racial (?:modifier|bonus)/i)?.[1] || 0);
  const ability = t.match(/\b(charisma|wisdom|intelligence)[- ]based/i)?.[1].slice(0, 3).toLowerCase().replace("int", "int") || "cha";
  const scales = /(?:caster|manifester) level (?:equals|is equal|equal)/i.test(t);
  marks.forEach((m, i) => {
    const freq = readFreq(m[1]);
    const rest = t.slice(m.index + m[0].length, marks[i + 1]?.index ?? t.length);
    const list = cutSentence(rest).replace(/\s+as (?:a|an|the|if)\b.*$/i, "");
    const tail = t.slice(m.index + m[0].length);
    const cl = casterLevelIn(rest) || casterLevelIn(tail) || globalCl;
    const dcBase = dcBaseIn(rest) || dcBaseIn(tail) || globalDc;
    for (const raw of splitNames(list)) {
      const piece = cleanName(raw);
      if (!piece) continue;
      const note = [...piece.matchAll(/\(([^)]*)\)/g)].map((x) => x[1]).join(", ");
      let name = cleanName(piece.replace(/\([^)]*\)?/g, " ").replace(/\s+(?:at will|only)$/i, ""));
      name = name.replace(/\s+DC\s*\d+.*$/i, "");
      if (!plausible(name) || !appliesToAge(note, ageRank)) continue;
      const dc = Number((note || piece).match(/DC\s*(\d+)/i)?.[1] || 0) || flatDc;
      out.push({ name, uses: usesFor(freq.max, freq.per), note, dc, dcBase, dcBonus, ability, casterLevel: casterLevelIn(note) || cl, scales, psi });
    }
  });
  return out;
}

const HEAD = /^(?:other |additional )?(?:(spell|psi)[- ]like abilities|psionics)$/i;

/** All spell-like abilities described in a monster's text. */
export function parseMonsterSlas(html, { ageRank = -1, listed = "", hd = 0, name = "" } = {}) {
  const src = textOf(html);
  if (!/(?:spell|psi)[- ]like abilit|psionics/i.test(src)) return [];
  const parsed = readMonsterText(src);
  let paras = parsed.abilities.filter((a) => HEAD.test(a.name.trim())).map((a) => ({ psi: /psi/i.test(a.name), text: a.text }));
  if (!paras.length) {
    const all = blockText(src);
    for (const m of all.matchAll(/(?:^|\n|\s)(Spell|Psi)[- ]Like Abilities(?: \(Sp\))?\s*:\s*([^\n]+)/gi)) paras.push({ psi: /psi/i.test(m[1]), text: m[2] });
    if (paras.length > 1) paras = [paras.at(-1)];
  }
  // A sample stat block later in the text repeats the list with exact numbers.
  if (paras.length > 1 && ageRank >= 0) {
    const withCl = paras.filter((p) => casterLevelIn(p.text));
    if (withCl.length && withCl.length < paras.length) paras = withCl.slice(0, 1);
  }
  if (ageRank < 0 && paras.length > 1) {
    const who = String(name || parsed.fields.name || "").toLowerCase();
    if (/[-a-z]/i.test(listed) && !/like|psionic/i.test(listed)) paras = [];
    paras = paras.filter((p) => {
      const v = p.text.match(/^In addition[^.]*?,? an? ([a-z ]+?) gains/i)?.[1]?.toLowerCase();
      return !v || !who || who.includes(v);
    });
    const distinct = paras.filter((p, i) => paras.findIndex((o) => o.text.slice(0, 40) === p.text.slice(0, 40)) === i);
    if (hd && distinct.length > 1 && !distinct.some((p) => /^in addition/i.test(p.text))) {
      const gap = (p) => Math.abs((casterLevelIn(p.text) || hd) - hd);
      paras = [distinct.reduce((a, b) => (gap(b) < gap(a) ? b : a))];
    }
  }
  const out = [];
  const seen = new Set();
  for (const p of paras) {
    for (const s of parseSlaParagraph(p.text, { ageRank, psi: p.psi })) {
      const k = slaKey(s.name);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
  }
  if (ageRank >= 0) {
    const own = `${listed || ""} ${parsed.fields.specialAttacks || ""} ${parsed.fields.specialQualities || ""}`.toLowerCase();
    for (const a of parsed.abilities) {
      if (!/^sp$/i.test(a.kind) || !own.includes(a.name.toLowerCase()) || seen.has(slaKey(a.name))) continue;
      const lead = a.text.slice(0, 300);
      if (!appliesToAge(lead.match(new RegExp(`(${AGE_RE})[a-z ]*? or older|great wyrm`, "i"))?.[0] || "", ageRank)) continue;
      let max = 0;
      const f = lead.match(/\b(once|twice|three times|one time|\d+ times?)\s*(?:per|a)\s*day( per age category)?/i);
      if (f) max = (Number(f[1].match(/\d+/)?.[0]) || WORDS[f[1].split(" ")[0].toLowerCase()] || 1) * (f[2] ? ageRank + 1 : 1);
      else if (!/at will/i.test(lead)) continue;
      seen.add(slaKey(a.name));
      out.push({ name: a.name.toLowerCase(), uses: usesFor(max), note: "", dc: 0, dcBase: 0, dcBonus: 0, ability: "cha", casterLevel: 0, scales: false, psi: false });
    }
  }
  return out;
}

/** Real spellcasting ("casts spells as a 9th-level sorcerer"), or null. */
export function parseInnateCasting(html, listed = "", name = "") {
  const src = textOf(html);
  const parsed = readMonsterText(src);
  const line = `${listed} ${parsed.fields.specialAttacks || ""} ${parsed.fields.specialQualities || ""}`;
  const m = line.match(/\bspells\s*\((?:caster level|CL)\s*(\d+)/i);
  if (m) return { casterLevel: Number(m[1]), cls: "sorcerer", ability: "cha", perDay: null, spells: [] };
  const hasLine = /[a-z]/i.test(line);
  if (hasLine && (!/\bspells\b|spellcasting/i.test(line) || dragonAge(parsed.fields.name) >= 0)) return null;
  let para = parsed.abilities.find((a) => /^spells$|^spellcasting$/i.test(a.name));
  let classLevel = 0;
  if (!para && hasLine) {
    const all = plainText(src);
    const at = [...all.matchAll(/(?:typical )?(sorcerer|wizard|cleric|druid|bard|adept|paladin|ranger) spells (?:known|prepared|per day)\s*\(/gi)].at(-1);
    if (at) {
      para = { text: all.slice(at.index, at.index + 1500) };
      const who = `${name} ${parsed.fields.name || ""}`;
      classLevel = Number(who.match(new RegExp(`(\\d+)(?:st|nd|rd|th)[- ]level ${at[1]}`, "i"))?.[1] || 0);
      if (/paladin|ranger/i.test(at[1])) classLevel = Math.floor(classLevel / 2);
      if (!classLevel) classLevel = casterLevelIn(all.slice(Math.max(0, at.index - 600))) || 0;
    }
  }
  if (!para) return null;
  const c = para.text.match(/(\d+)(?:st|nd|rd|th)[- ]level (sorcerer|wizard|cleric|druid|bard|adept|paladin|ranger)/i);
  const cl = c ? Number(c[1]) : classLevel || casterLevelIn(para.text);
  if (!cl) return null;
  const cls = (para.text.match(/(sorcerer|wizard|cleric|druid|bard|adept|paladin|ranger) Spells (?:known|prepared|per day)/i)?.[1] || c?.[2] || "sorcerer").toLowerCase();
  const ability = /cleric|druid|adept|paladin|ranger/.test(cls) ? "wis" : cls === "wizard" ? "int" : "cha";
  const list = para.text.match(/spells (?:known|prepared|per day)\s*[(:]\s*([\d/]+)[^)]*\)?\s*:?\s*(.*)/i);
  let perDay = null;
  const spells = [];
  const start = /paladin|ranger/.test(cls) ? 1 : 0;
  if (list && (list[1].includes("/") || start)) {
    perDay = {};
    list[1].split("/").slice(0, 10).forEach((n, i) => { perDay[i + start] = Number(n) || 0; });
    const body = cutSentence(list[2] || "");
    for (const chunk of splitTop(body, ";")) {
      const g = chunk.match(/^\s*(\d)(?:st|nd|rd|th)?\s*[-:]\s*(.+)$/i);
      if (!g) continue;
      for (const raw of splitTop(g[2], ",")) {
        const name = cleanName(raw.replace(/\([^)]*\)/g, ""));
        if (plausible(name)) spells.push({ name, level: Number(g[1]) });
      }
    }
  }
  return { casterLevel: cl, cls, ability, perDay, spells, dcBase: dcBaseIn(list?.[0] || "") };
}

/** Uses described in a template entry or its description. */
export function usesFromText(text) {
  const t = plainText(text);
  const m = t.match(/(\d+)\s*(?:\/|times?\s*(?:per|a))\s*(day|week|month|hour)/i);
  if (m) return usesFor(Number(m[1]), m[2].toLowerCase());
  const w = t.match(/\b(once|twice|three times)\s*(?:per|a|each)\s*(day|week|month|hour)/i);
  if (w) return usesFor(WORDS[w[1].split(" ")[0].toLowerCase()], w[2].toLowerCase());
  if (/at[- ]will|constant/i.test(t)) return usesFor(0);
  return null;
}

/** Fields that mark a spell item as a spell-like ability. */
export function slaFields(sla, { level = 0, save = {} } = {}) {
  const dc = sla.dc || (sla.dcBase ? sla.dcBase + level : 0);
  const meta = { sla: true };
  if (sla.dcBonus) meta.dcBonus = sla.dcBonus;
  if (sla.ability && sla.ability !== "cha") meta.ability = sla.ability;
  if (sla.note) meta.note = sla.note;
  if (sla.psi) meta.psi = true;
  if (sla.clFromHd) meta.clFromHd = true;
  return {
    casterClass: "Spell-like",
    casterLevel: sla.casterLevel || 0,
    uses: { ...(sla.uses || usesFor(0)) },
    prepared: sla.uses?.max || 0,
    components: { verbal: false, somatic: false, material: false, focus: false, divineFocus: false },
    save: { ability: "", half: false, ...save, dc: dc || null },
    rules: { monsters: meta },
  };
}

export function slaNote(sla) {
  const u = sla.uses || {};
  const bits = [`${sla.psi ? "Psi" : "Spell"}-like ability`, u.max ? `${u.max}/${u.per || "day"}` : "at will"];
  if (sla.casterLevel) bits.push(`caster level ${sla.casterLevel}`);
  if (sla.dc) bits.push(`DC ${sla.dc}`);
  return `<p>${bits.join(", ")}.${sla.note ? ` (${sla.note})` : ""}</p>`;
}

/** Save fields from text like "Reflex half". */
export function saveFromText(text) {
  const t = String(text || "").toLowerCase();
  const ability = /^none/.test(t) ? "" : /fort/.test(t) ? "fort" : /ref/.test(t) ? "ref" : /will/.test(t) ? "will" : "";
  return { ability, half: /half/.test(t) };
}

/** Is this spell item a spell-like ability? */
export function isSlaItem(item) {
  if (item?.type !== "spell") return false;
  const s = item.system || {};
  if (s.rules?.monsters?.sla) return true;
  const cls = String(s.casterClass || "").trim().toLowerCase();
  if (cls === "spell-like" || cls === "psi-like") return true;
  const flags = item.flags?.["cts-dnd-35"];
  if (flags?.spellLike === true && flags.templateSource !== undefined) return true;
  if (cls === "innate") {
    if (s.uses?.per || Number(s.uses?.max) > 0) return true;
    return /^<p>Spell-like ability/i.test(textOf(s.description));
  }
  return false;
}

const headerIn = (html, label) => plainText(String(html || "").match(new RegExp(`${label}:\\s*</b>[\\s\\S]*?<td[^>]*>([\\s\\S]*?)</td>`, "i"))?.[1] || "");

/** Spell item data for a spell-like ability, optionally built on a compendium spell. */
export function slaItemData(sla, found = null) {
  const system = found?.system ? structuredClone(found.system) : { description: "", school: "" };
  delete system.derived;
  const desc = textOf(system.description);
  const levels = system.classLevels || headerIn(desc, "Level");
  const known = sla.psi ? null : knownSpell(sla.name);
  const level = sla.level || (levels ? preferredSpellLevel(levels) : known?.level ?? Math.max(0, Math.floor(Number(system.spellLevel) || 0)));
  const save = system.save?.ability ? { ability: system.save.ability, half: Boolean(system.save.half) } : known?.save || saveFromText(headerIn(desc, "Saving Throw"));
  if (!found && known) Object.assign(system, { school: known.school, spellResistance: known.sr });
  const rules = system.rules || {};
  Object.assign(system, slaFields(sla, { level, save }), { spellLevel: level });
  system.rules = { ...rules, ...system.rules };
  if (levels) system.classLevels = levels;
  system.description = `${slaNote(sla)}${desc}`;
  const name = found?.name || String(sla.name).replace(/(^|[\s/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/ (Of|The|And|With|From) /g, (m) => m.toLowerCase());
  return { name, type: "spell", img: found?.img || "icons/svg/book.svg", system };
}
