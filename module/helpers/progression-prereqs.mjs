/**
 * Generic prestige class prerequisites: feat categories, spell and power access,
 * proficiency, race exclusions, and narrative requirements.
 * Each check returns null (not recognized) or { status: "ok"|"fail"|"verify", reason }.
 */

import { CTSDND35 } from "./config.mjs";
import { proficiencyProfile } from "./combat-proficiency.mjs";
import { buildCastingPlan, preparationFromName } from "./progression-casting.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const lower = (v) => String(v ?? "").trim().toLowerCase().replace(/’/g, "'");
const ok = () => ({ status: "ok", reason: "" });
const fail = (reason) => ({ status: "fail", reason });
const verify = (reason) => ({ status: "verify", reason });
const pass = (cond, reason) => (cond ? ok() : fail(reason));

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUM = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";
export const countOf = (w) => WORDS[lower(w)] || int(w) || 1;
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const SCHOOLS = ["abjuration", "conjuration", "divination", "enchantment", "evocation", "illusion", "necromancy", "transmutation"];

/* ------------------------------------------------------------ context */

const FEAT_CATEGORIES = {
  metamagic: ["reach spell", "repeat spell", "widen spell", "enhance spell", "disguise spell", "still spell", "extend spell", "subdual substitution", "enlarge spell", "intensify spell", "energy substitution", "sacred spell", "persistent spell", "maximize spell", "quicken spell", "silent spell", "empower spell", "heighten spell"],
  "item creation": ["scribe tattoo", "forge epic ring", "imprint stone", "craft construct", "craft psionic construct", "craft staff", "craft universal item", "scribe scroll", "craft cognizance crystal", "craft epic magic arms and armor", "craft magic arms and armor", "craft wondrous item", "craft epic wondrous item", "craft rod", "craft epic rod", "craft epic staff", "craft wand", "craft psionic arms and armor", "craft dorje", "scribe epic scroll", "craft psicrown", "forge ring", "brew potion"],
  metapsionic: ["widen power", "twin power", "extend power", "split psionic ray", "empower power", "opportunity power", "enlarge power", "quicken power", "burrowing power", "delay power", "chain power", "maximize power", "unconditional power"],
  wild: ["gargantuan wild shape", "magical beast companion", "plant wild shape", "improved elemental wild shape", "magical beast wild shape", "colossal wild shape", "fine wild shape", "dragon wild shape", "vermin wild shape", "diminutive wild shape"],
  divine: ["zone of animation", "divine vengeance", "negative energy burst", "undead mastery", "divine might"],
  psionic: ["greater psionic endowment", "inquisitor", "psionic fist", "psionic meditation", "return shot", "fell shot", "unavoidable strike", "psicrystal power", "focused sunder", "psionic shot", "psionic dodge", "aligned attack", "speed of thought", "boost construct", "mental leap", "wounding attack", "epic psionic focus", "psionic charge", "greater psionic fist", "psionic weapon", "greater power specialization", "power penetration", "epic expanded knowledge", "ghost attack", "improved manifestation", "narrow mind", "psionic endowment", "psionic talent", "overchannel", "improved psicrystal", "metamorphic transfer", "psicrystal containment", "greater power penetration", "body fuel", "up the walls", "power specialization", "psicrystal affinity", "talented", "expanded knowledge", "improved metapsionics", "greater psionic weapon", "psionic body", "deep impact", "greater psionic shot", "power knowledge", "combat manifestation"],
};

function schoolName(raw) {
  const s = lower(raw);
  return lower(CTSDND35.spellSchools?.[s] || s).replace(/^necromantic$/, "necromancy");
}

/** Facts about an actor used by every check. */
export function prereqContext(actor, knownFeatNames = new Set()) {
  const items = actor?.items ? Array.from(actor.items) : [];
  const system = actor?.system || {};
  const classes = items.filter((i) => i?.type === "class");
  const feats = items.filter((i) => i?.type === "feat").map((i) => {
    const name = lower(i.name);
    const m = name.match(/^(.+?)\s*\((.+)\)\s*$/);
    return { base: m ? m[1] : name, choice: lower(i.system?.selection) || (m ? m[2] : ""), type: lower(i.system?.featType) };
  });
  for (const raw of knownFeatNames || []) {
    const name = lower(raw);
    const m = name.match(/^(.+?)\s*\((.+)\)\s*$/);
    const base = m ? m[1] : name;
    if (!feats.some((f) => f.base === base)) feats.push({ base, choice: m ? m[2] : "", type: "" });
  }
  const spells = items.filter((i) => i?.type === "spell").map((i) => ({
    name: lower(i.name), level: int(i.system?.spellLevel), school: schoolName(i.system?.school),
    caster: lower(i.system?.casterClass),
  }));
  const features = items.filter((i) => i?.type === "feature" || i?.type === "feat" || i?.type === "attack").map((i) => lower(i.name));
  for (const f of Array.isArray(system.attributes?.classFeatures) ? system.attributes.classFeatures : []) {
    const n = lower(typeof f === "string" ? f : f?.name);
    if (n) features.push(n);
  }

  const plan = buildCastingPlan(classes, system);
  const summary = Array.isArray(system.spellcasting?.summary) ? system.spellcasting.summary : [];
  const casters = plan.casters.filter((c) => c.classLevel > 0 || c.standalone).map((c) => {
    const row = summary.find((r) => r.key === c.key);
    const slots = { ...c.spellsPerDay };
    for (const s of row?.perDay || []) if (int(s.total) > 0) slots[s.level] = Math.max(int(slots[s.level]), int(s.total));
    const hasTable = Object.keys(c.spellsPerDay).length > 0;
    const lv = Object.entries(slots).filter(([, n]) => int(n) > 0).map(([k]) => int(k));
    const kind = c.kind || (/arcane/.test(c.type) ? "arcane" : /divine/.test(c.type) ? "divine" : /psion/.test(c.type) ? "psionic" : "any");
    return {
      key: c.key, name: lower(c.name), type: c.type, kind, special: c.profile.special,
      casterLevel: c.standalone ? int(c.stored.casterLevel ?? c.stored.classLevel) + c.advanced + c.clOnly : c.casterLevel,
      preparation: c.preparation || row?.preparation || preparationFromName(c.name),
      maxLevel: c.psionic ? c.psionic.maxLevel : lv.length ? Math.max(...lv) : -1,
      unknownTable: !c.psionic && !hasTable && !lv.length,
      powerPoints: c.psionic?.base || 0,
    };
  });
  return { actor, system, items, classes, feats, spells, features, casters };
}

/** Caster rows in the shape the older checks read. */
export function casterRows(ctx) {
  return ctx.casters.map((c) => ({
    type: c.type || c.kind, className: c.name, casterLevel: c.casterLevel,
    spellsPerDay: c.maxLevel >= 0 ? { [c.maxLevel]: 1 } : {},
  }));
}

/* ------------------------------------------------------------ feats */

function categoryOf(text) {
  const t = lower(text).replace(/meta-magic/, "metamagic").replace(/item[- ]creation/, "item creation");
  return t;
}

function featInCategory(f, cat) {
  if (f.type && f.type.split(/[,/;]\s*/).some((t) => t.trim() === cat || t.trim() === `${cat} feat`)) return true;
  if (FEAT_CATEGORIES[cat]?.includes(f.base)) return true;
  if (cat === "item creation" && /^(?:craft|forge|scribe|brew) /.test(f.base) && !f.type) return true;
  return false;
}

const KNOWN_CATEGORY = /^(?:metamagic|item creation|metapsionic|wild|psionic|divine|epic|exalted|vile|tactical|draconic|heritage|racial|regional|reserve|luck|aberrant|ancestor|ambush|bardic music|dragonmark|metabreath|ceremony|host|initiate|incarnum|spelltouched|fighter bonus|combat|general|monster|monstrous|sudden metamagic)$/;

/** "Any three metamagic or item creation feats", "Spell Focus in two schools". */
export function checkFeatGroup(clause, ctx) {
  const t = lower(clause).replace(/^(?:must have|have|possess)\s+/, "").replace(/[.;]$/, "");
  let m = t.match(new RegExp(`^([^,;()]+?)\\s+(?:in|with|for)\\s+(${NUM})\\s+(?:different\\s+)?(?:schools|weapons|skills)`));
  if (m) {
    const base = m[1].trim();
    const need = countOf(m[2]);
    return pass(ctx.feats.filter((f) => f.base === base).length >= need, `Requires feat: ${clause}`);
  }
  m = t.match(new RegExp(`^(?:any|at least)\\s+(?:(${NUM})\\s+)?(?:other\\s+|different\\s+)?([a-z ,/-]+?)(?:\\s+feats?)?$`))
    || t.match(new RegExp(`^(${NUM})\\s+(?:other\\s+|different\\s+)?([a-z ,/-]+?)\\s+feats?$`))
    || t.match(/^()([a-z -]+?)\s+feat$/);
  if (!m) return null;
  const need = countOf(m[1] || "one");
  const cats = categoryOf(m[2]).split(/\s*(?:,|\/|\bor\b|\band\/or\b)\s*/).map((c) => c.replace(/^any\s+|\s+feats?$/g, "").trim()).filter(Boolean);
  if (!cats.length || !cats.every((c) => KNOWN_CATEGORY.test(c))) return /\bfeats?$/.test(t) ? verify(`Verify manually: ${clause}`) : null;
  const have = ctx.feats.filter((f) => cats.some((c) => featInCategory(f, c))).length;
  if (have >= need) return ok();
  const covered = cats.every((c) => FEAT_CATEGORIES[c] && c !== "psionic");
  if (covered || (ctx.feats.length && ctx.feats.every((f) => f.type))) return fail(`Requires feat: ${clause} (have ${have})`);
  return verify(`Verify manually: ${clause}`);
}

/** Split "A, B and any C feat" style groups that the plain splitter would mangle. */
export function splitFeatRequirement(text) {
  return String(text || "")
    .replace(/,?\s+plus\s+/gi, "; ")
    .replace(/\s+and\s+(?=(?:any|at least)\b)/gi, "; ")
    .replace(/(feats?),?\s+and\s+/gi, "$1; ");
}

const normChoice = (s) => lower(CTSDND35.spellSchools?.[lower(s)] || s).replace(/[[\]()]/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Feats with a choice stored in system.selection, or a loosely worded choice. */
export function checkChoiceFeat(clause, ctx) {
  const t = lower(clause);
  let m = t.match(/^(.+?)\s*\((.+)\)$/) || t.match(/^(.+?)\s+(?:with|in)\s+(.+)$/);
  if (!m) return null;
  const base = m[1].trim();
  const inner = m[2].trim();
  const owned = ctx.feats.filter((f) => f.base === base);
  const loose = /\bany\b|deity|patron|favou?red|chosen|selected|choice|your |of the |associated/.test(inner);
  if (!owned.length) return loose || /\(/.test(t) ? fail(`Requires feat: ${clause}`) : null;
  if (/\bany\b|chosen|selected|choice/.test(inner)) {
    const family = inner.match(/^(knowledge|craft|perform|profession)\b/)?.[1];
    if (!family) return ok();
    if (owned.some((f) => normChoice(f.choice).startsWith(family))) return ok();
    return owned.some((f) => !f.choice) ? verify(`Verify manually: ${clause}`) : fail(`Requires feat: ${clause}`);
  }
  if (loose) return verify(`Verify manually: ${clause}`);
  const opts = inner.split(/\s+or\s+|,|\//).map((o) => normChoice(o.replace(/^\s*or\s+/, ""))).filter(Boolean);
  if (owned.some((f) => f.choice && opts.some((o) => normChoice(f.choice) === o || normChoice(f.choice).includes(o)))) return ok();
  return owned.some((f) => !f.choice) ? verify(`Verify manually: ${clause}`) : fail(`Requires feat: ${clause}`);
}

/* ------------------------------------------------------------ skills */

/** Skill requirements with "any two", "either ... or", and family names. */
export function checkSkillGroup(text, { ranksOf, familyRanks, allRanks }) {
  const out = [];
  let rest = String(text || "").replace(/\bknowlege\b/gi, "Knowledge");
  rest = rest.replace(/(?:,?\s*and\s+)?either\s+(.+?)\s+(\d+)\s*ranks?\s+or\s+(.+?)\s+(\d+)\s*ranks?/gi, (all, a, ra, b, rb) => {
    out.push(pass(ranksOf(a) >= int(ra) || ranksOf(b) >= int(rb), `Skill requirement: ${a} ${ra} ranks or ${b} ${rb} ranks`));
    return ";";
  });
  const group = new RegExp(`\\b(knowledge|craft|perform|profession)\\s*\\(\\s*any(?:\\s+(${NUM}))?(?:[^)]*)\\)\\s*(\\d+)\\s*ranks?(?:\\s+(?:in\\s+)?each)?`, "gi");
  rest = rest.replace(group, (all, fam, n, r) => {
    const need = countOf(n || "one");
    const have = familyRanks(lower(fam)).filter((v) => v >= int(r)).length;
    out.push(pass(have >= need, `Skill requirement: ${fam} (${need > 1 ? `any ${need}` : "any"}) ${r} ranks`));
    return ";";
  });
  const anySkills = new RegExp(`(\\d+)\\s*ranks?\\s+(?:each\\s+)?in\\s+(?:each\\s+of\\s+)?any\\s+(${NUM})\\s+(knowledge\\s+)?skills?`, "gi");
  rest = rest.replace(anySkills, (all, r, n, k) => {
    const list = k ? familyRanks("knowledge") : allRanks();
    out.push(pass(list.filter((v) => v >= int(r)).length >= countOf(n), `Skill requirement: ${all}`));
    return ";";
  });
  rest = rest.replace(/\s*\((?:any one region|see special|see below)\)/gi, "");
  return { results: out, rest };
}

/* ------------------------------------------------------------ spells */

function castersOf(ctx, kindText) {
  const t = lower(kindText);
  const kinds = ["arcane", "divine"].filter((k) => t.includes(k));
  return ctx.casters.filter((c) => c.kind !== "psionic" && !c.special && (!kinds.length || kinds.includes(c.kind) || c.kind === "any"));
}

function spellAccess(ctx, kind, level, label) {
  const list = castersOf(ctx, kind);
  if (list.some((c) => c.maxLevel >= level)) return ok();
  if (list.some((c) => c.unknownTable && c.casterLevel > 0)) return verify(`Verify spell requirement manually: ${label}`);
  return fail(label);
}

function spellCount(ctx, test, need, label) {
  if (!castersOf(ctx, "").length) return fail(`Spell requirement: ${label}`);
  const names = new Set(ctx.spells.filter(test).map((s) => s.name));
  if (names.size >= need) return ok();
  return verify(`Verify spell requirement manually: ${label}`);
}

function namedSpell(ctx, name, label, kind = "") {
  const want = lower(name).replace(/^(?:the\s+)?(?:spell\s+)?/, "").replace(/\s+spell$/, "").replace(/["*]/g, "").trim();
  if (!castersOf(ctx, kind).length && !ctx.spells.length) return fail(`Spell requirement: ${label}`);
  const loose = want.match(/^any\s+(.+?)(?:\s+spell)?$/);
  if (loose) {
    const opts = loose[1].split(/\s+or\s+|,\s*/).map((o) => o.trim()).filter(Boolean);
    return spellCount(ctx, (s) => opts.some((o) => s.name.includes(o)), 1, label);
  }
  const flip = (n) => n.replace(/^(.+),\s*(greater|lesser|mass)$/, "$2 $1");
  if (ctx.spells.some((s) => flip(s.name) === flip(want))) return ok();
  return verify(`Verify spell requirement manually: ${label}`);
}

function spellPart(part, ctx) {
  const label = part.trim().replace(/\.$/, "");
  const t = lower(label).replace(/^(?:spells?|spellcasting)\s*:\s*/, "").replace(/^(?:must be |be )?(?:able|ability|capable) (?:to|of) (?:cast|casting)\s+/, "cast ").replace(/^must know\s+/, "cast ");
  let m;
  if (/myster|invocation|maneuver|vestige|utterance|infusion/.test(t)) return verify(`Verify spell requirement manually: ${label}`);
  if (/without prepar|spontaneous/.test(t) && !/\d/.test(t)) {
    return pass(castersOf(ctx, t).some((c) => c.preparation === "spontaneous" && (c.maxLevel >= 0 || c.unknownTable)), `Spell requirement: ${label}`);
  }
  if ((m = t.match(new RegExp(`(${NUM})\\s+(?:different\\s+)?(${SCHOOLS.join("|")})\\s+spells?(?:.*?(\\d)(?:st|nd|rd|th)[- ]level)?`)))) {
    const need = countOf(m[1]);
    const min = int(m[3]);
    const res = spellCount(ctx, (s) => s.school.includes(m[2]), need, label);
    if (res.status === "ok" && min && !ctx.spells.some((s) => s.school.includes(m[2]) && s.level >= min)) return verify(`Verify spell requirement manually: ${label}`);
    return res;
  }
  if ((m = t.match(new RegExp(`(\\d)(?:st|nd|rd|th)[- ]level or higher spells from (?:at least )?(${NUM}) schools`)))) {
    if (!castersOf(ctx, "").length) return fail(`Spell requirement: ${label}`);
    const schools = new Set(ctx.spells.filter((s) => s.level >= int(m[1]) && s.school).map((s) => s.school));
    return schools.size >= countOf(m[2]) ? ok() : verify(`Verify spell requirement manually: ${label}`);
  }
  if ((m = t.match(/(?:(arcane|divine)\s+)?caster level (?:of )?(?:at least )?(\d+)/))) {
    const best = Math.max(0, ...castersOf(ctx, m[1] || "").map((c) => c.casterLevel));
    return pass(best >= int(m[2]), `Caster level ${m[2]}+ required`);
  }
  m = t.match(/(\d)(?:st|nd|rd|th)?[- ]level(?: or (?:higher|greater))?\s+((?:arcane|divine)(?:\s*(?:or|\/)\s*(?:arcane|divine))?)?\s*spells?/)
    || t.match(/((?:arcane|divine)(?:\s*(?:or|\/)\s*(?:arcane|divine))?)?\s*spells? of (?:at least )?(\d)(?:st|nd|rd|th)[- ]level/);
  if (m) {
    const [lvl, kind] = /\d/.test(m[1] || "") ? [int(m[1]), m[2] || ""] : [int(m[2]), m[1] || ""];
    const reason = `Able to cast ${ordinal(lvl)}-level${kind ? ` ${kind}` : ""} spells required`;
    const res = spellAccess(ctx, kind, lvl, reason);
    if (res.status !== "ok") return res;
    const extra = t.slice(m.index + m[0].length).trim();
    return extra && !/^(?:or (?:higher|greater|above))$/.test(extra) ? verify(`Verify spell requirement manually: ${label}`) : res;
  }
  if ((m = t.match(/^cast (?:(arcane|divine)(?:\s*(or|and|\/)\s*(arcane|divine))?\s+)?spells?$/))) {
    if (m[2] === "and") {
      const a = spellAccess(ctx, m[1], 0, `Spell requirement: ${label}`);
      return a.status === "ok" ? spellAccess(ctx, m[3], 0, `Spell requirement: ${label}`) : a;
    }
    return spellAccess(ctx, t, 0, `Spell requirement: ${label}`);
  }
  if ((m = t.match(new RegExp(`(?:at least )?(${NUM})\\s+(necromantic|${SCHOOLS.join("|")})\\s+spells?`)))) {
    return spellCount(ctx, (s) => s.school.includes(schoolName(m[2])), countOf(m[1]), label);
  }
  if ((m = t.match(/^cast (.+?)(?: as (?:an? )?(arcane|divine) spells?)?$/))) {
    const body = m[1];
    if (/^(?:at least|spells?|one|two|three|four|five|\d)\b/.test(body) || /\b(?:descriptor|school|subschool|domain|from)\b/.test(body)) {
      return castersOf(ctx, "").length ? verify(`Verify spell requirement manually: ${label}`) : fail(`Spell requirement: ${label}`);
    }
    const names = /^any\b/.test(body) ? [body] : body.split(/\s+and\s+|,\s*/);
    const results = names.map((n) => namedSpell(ctx, n, label, m[2] || ""));
    return results.find((r) => r.status === "fail") || results.find((r) => r.status === "verify") || ok();
  }
  return null;
}

/** Evaluate a whole spell requirement. Returns null when nothing in it is recognized. */
export function checkSpells(text, ctx) {
  const clean = String(text || "").trim().replace(/\.$/, "");
  const parts = clean
    .split(/;\s*|\.\s+(?=[A-Z])|,\s*(?=(?:knowledge of|able|ability|must|and (?:able|ability))\b)|\s+plus\s+|\s+and\s+(?=(?:at least\s+)?(?:one\s+)?(?:(?:arcane|divine)\s+spell|\d(?:st|nd|rd|th))|(?:able|ability|must)\b)/i)
    .map((p) => p.trim().replace(/^and\s+/i, "")).filter(Boolean);
  const results = parts.map((p, i) => spellPart(i > 0 && !/cast|knowledge|level|spells?\b/i.test(p) ? `able to cast ${p}` : p, ctx));
  if (results.every((r) => !r)) return null;
  return results.map((r, i) => r || (castersOf(ctx, "").length ? verify(`Verify spell requirement manually: ${parts[i]}`) : fail(`Spell requirement: ${parts[i]}`)));
}

/* ------------------------------------------------------------ psionics */

export function checkPsionics(text, ctx) {
  const t = lower(text).replace(/^(?:psionics?|manifesting)\s*:\s*/, "");
  const label = `Psionics requirement: ${String(text).trim()}`;
  const group = checkFeatGroup(t, ctx);
  if (group) return [group];
  const psi = ctx.casters.filter((c) => c.kind === "psionic");
  const out = [];
  let m;
  if ((m = t.match(/manifester level (?:of )?(?:at least )?(\d+)/))) out.push(pass(psi.some((c) => c.casterLevel >= int(m[1])), label));
  if ((m = t.match(/manifest (?:an? |at least )?(\d)(?:st|nd|rd|th)[- ]level/))) out.push(pass(psi.some((c) => c.maxLevel >= int(m[1])), label));
  if ((m = t.match(/power point reserve(?: of)?(?: at least)? (\d+)|at least (\d+) power points?/))) {
    const need = int(m[1] || m[2]);
    const pool = Math.max(int(ctx.system.spellcasting?.powerPoints), ...psi.map((c) => c.powerPoints), ctx.feats.some((f) => f.base === "wild talent") ? 2 : 0);
    out.push(pool >= need || psi.length ? ok() : ctx.features.some((f) => /naturally psionic/.test(f)) ? verify(`Verify manually: ${text}`) : fail(label));
  }
  if ((m = t.match(/manifest ([a-z' /]+?)(?:\.|$)/)) && !/\d|powers?\b/.test(m[1])) {
    const want = m[1].trim();
    out.push(!psi.length ? fail(label) : ctx.spells.some((s) => s.name.includes(want)) ? ok() : verify(`Verify manually: ${text}`));
  }
  return out.length ? out : null;
}

/* ------------------------------------------------------------ proficiency */

export function checkProficiency(clause, ctx) {
  const t = lower(clause);
  if (!/proficien/.test(t)) return null;
  const label = `Proficiency requirement: ${clause}`;
  if (/\bor\b/.test(t.replace(/\([^)]*\)/g, ""))) {
    const opts = t.split(/\s+or\s+/).map((o) => checkProficiency(o, ctx) || checkChoiceFeat(o, ctx) || pass(ctx.feats.some((f) => f.base === o.trim()), label));
    if (opts.some((r) => r.status === "ok")) return ok();
    return opts.some((r) => r.status === "verify") ? verify(`Verify manually: ${clause}`) : fail(label);
  }
  let prof;
  try { prof = proficiencyProfile({ type: "character", items: ctx.items, system: ctx.system }, ctx.system); } catch { return null; }
  const unsure = prof.unknown.length > 0 || !ctx.classes.length;
  const decide = (cond) => (cond ? ok() : unsure ? verify(`Verify manually: ${clause}`) : fail(label));
  let m;
  if (/shield/.test(t)) return decide(prof.armor.includes(/tower/.test(t) ? "tower" : "shield"));
  if (/armou?r/.test(t) && (m = t.match(/light|medium|heavy/))) return decide(prof.armor.includes(m[0]));
  const cat = t.match(/\b(simple|martial|exotic)\b/)?.[1];
  const named = t.match(/\(([^)]+)\)/)?.[1] || t.match(/proficien(?:t|cy) (?:with|in) (?:the |an? )?(.+)$/)?.[1] || "";
  const specific = named && !/\b(?:any|all|one|simple|martial|exotic|weapons?)\b/.test(named) ? named : "";
  if (specific) {
    const opts = specific.split(/\s+or\s+|,\s*/).map((o) => o.trim()).filter(Boolean);
    if (opts.some((o) => prof.list.some((w) => w === o || w.includes(o)))) return ok();
    if (ctx.feats.some((f) => /proficiency/.test(f.base) && opts.some((o) => f.choice.includes(o)))) return ok();
    if (cat === "exotic") return fail(label);
    if (cat) return decide(prof.weapons.includes(cat));
    return prof.weapons.includes("martial") || unsure ? verify(`Verify manually: ${clause}`) : fail(label);
  }
  if (!cat) return null;
  if (prof.weapons.includes(cat)) return ok();
  const anyOne = /\bany\b|\bone\b/.test(t) && !/\ball\b/.test(t);
  if (anyOne && ctx.feats.some((f) => f.base === `${cat} weapon proficiency`)) return ok();
  if (anyOne && cat === "martial" && prof.list.length) return verify(`Verify manually: ${clause}`);
  if (cat === "exotic") return fail(label);
  return decide(false);
}

/* ------------------------------------------------------------ race */

const TYPES = ["monstrous humanoid", "magical beast", "aberration", "animal", "construct", "dragon", "elemental", "fey", "giant", "humanoid", "ooze", "outsider", "plant", "undead", "vermin"];

/** Exclusions ("any nondragon") and creature types. */
export function checkRace(req, { race = "", type = "", subtype = "" } = {}) {
  const t = lower(req);
  const r = lower(race);
  const ty = lower(type);
  const label = `Race requirement: ${req}`;
  let m = t.match(/^(?:any(?:\s+race)?\s+)?(?:non-?\s?|except\s+|other than\s+|but\s+)([a-z-]+)/);
  if (m) {
    const ex = m[1].replace(/s$/, "");
    const hit = ty === ex || new RegExp(`(?:^|[\\s(-])${ex}\\b`).test(r) || (ex === "dragon" && /half[- ]?dragon|draconian/.test(r));
    return pass(!hit, label);
  }
  if (/^any(?: race)?$/.test(t)) return ok();
  const body = t.replace(/^any\s+/, "");
  if (TYPES.includes(body)) {
    if (ty) return pass(ty === body, label);
    return body === "humanoid" ? ok() : verify(`Verify manually: ${label}`);
  }
  if (/subtype|template|\bwith\b|\bmust\b|\bcreated\b|special:/.test(t) || t.split(/\s+/).length > 6) {
    const sub = t.match(/(?:the\s+)?([a-z]+)\s+subtype/)?.[1];
    if (sub && lower(subtype).includes(sub) && !/\bor\b/.test(t)) return ok();
    return verify(`Verify manually: ${label}`);
  }
  return null;
}

/* ------------------------------------------------------------ special */

const HEADINGS = "feats?|epic feats?|spells?|spellcasting|spells per day|special|special requirements?|special abilities|special ability|domains?|race|skills?|psionics?|manifesting|base attack bonus|base save bonus(?:es)?|languages?|alignment|patron(?: deity)?|deity|region|weapon proficiency|proficiency|gender|maneuvers|invocations";

/** Split imported "Feats : X. Spells : Y. Special : Z." blobs into headed sections. */
export function splitSpecialSections(text) {
  const src = String(text || "").trim();
  const re = new RegExp(`(?:^|(?<=[.;]\\s*))(${HEADINGS})\\s*:\\s*`, "gi");
  const marks = [...src.matchAll(re)];
  if (!marks.length) return [{ kind: "", text: src }];
  const out = [];
  const lead = src.slice(0, marks[0].index).trim().replace(/[.;]+$/, "");
  if (lead) out.push({ kind: "", text: lead });
  marks.forEach((m, i) => {
    const body = src.slice(m.index + m[0].length, marks[i + 1]?.index ?? src.length).trim().replace(/[.;\s]+$/, "");
    if (body) out.push({ kind: lower(m[1]), heading: m[1], text: body });
  });
  return out;
}

const SRD_FEATURES = {
  "still mind": [["monk", 3]], evasion: [["rogue", 2], ["monk", 2], ["ranger", 9]], "improved evasion": [["monk", 9]],
  "uncanny dodge": [["barbarian", 2], ["rogue", 4]], "improved uncanny dodge": [["barbarian", 5], ["rogue", 8]],
  "trap sense": [["barbarian", 3], ["rogue", 3]], trapfinding: [["rogue", 1]], "bardic knowledge": [["bard", 1]],
  "bardic music": [["bard", 1]], "wild shape": [["druid", 5]], "wild empathy": [["druid", 1], ["ranger", 1]],
  "animal companion": [["druid", 1], ["ranger", 4]], "favored enemy": [["ranger", 1]], rage: [["barbarian", 1]],
  "turn or rebuke undead": [["cleric", 1], ["paladin", 4]], "turn undead": [["cleric", 1], ["paladin", 4]],
  "rebuke undead": [["cleric", 1]], "lay on hands": [["paladin", 2]], "smite evil": [["paladin", 1]],
  "flurry of blows": [["monk", 1]], "ki strike": [["monk", 4]], "fast movement": [["barbarian", 1], ["monk", 3]],
  "slow fall": [["monk", 4]], "woodland stride": [["druid", 2], ["ranger", 7]],
  "trackless step": [["druid", 3]], "nature sense": [["druid", 1]], "aura of courage": [["paladin", 3]],
  "divine grace": [["paladin", 2]], "special mount": [["paladin", 5]], "detect evil": [["paladin", 1]],
  "inspire courage": [["bard", 1]], countersong: [["bard", 1]], "summon familiar": [["wizard", 1], ["sorcerer", 1]],
  familiar: [["wizard", 1], ["sorcerer", 1]],
};

function classLevel(ctx, name) {
  return ctx.classes.reduce((s, c) => s + (lower(c.name) === name || lower(c.system?.variantOf) === name ? int(c.system?.level) : 0), 0);
}

function sneakDice(ctx) {
  const stored = int(ctx.system.attributes?.sneakDice);
  const byClass = Math.ceil(classLevel(ctx, "rogue") / 2) + Math.ceil(classLevel(ctx, "assassin") / 2)
    + Math.floor(classLevel(ctx, "arcane trickster") / 2) + Math.ceil(Math.max(0, classLevel(ctx, "blackguard") - 3) / 3);
  let named = 0;
  for (const f of ctx.features) {
    const m = f.match(/sneak attack\s*\+?(\d+)d6/);
    if (m) named = Math.max(named, int(m[1]));
  }
  return Math.max(stored, byClass, named);
}

/** Class feature requirements. */
export function checkFeature(clause, ctx) {
  const t = lower(clause).replace(/[.;]$/, "").replace(/^(?:must (?:have|possess)|have|possess|the ability to|ability to)\s+(?:the\s+)?/, "");
  let m = t.match(/^sneak attack(?: ability)?(?: of)?\s*\+?(\d+)d6/);
  if (m) return pass(sneakDice(ctx) >= int(m[1]), `Requires ${clause}`);
  if (/^sneak attack(?: class (?:feature|ability)| ability)?$/.test(t)) return pass(sneakDice(ctx) > 0 || ctx.features.some((f) => f.includes("sneak attack")), `Requires ${clause}`);
  const marked = /\s+(?:class (?:feature|ability)|ability|class feature ability)$/.test(t);
  const body = t.replace(/\s*\(.*$/, "").replace(/\s+(?:class (?:feature|ability)|ability)$/, "").replace(/\s+\d.*$/, "").trim();
  const names = body.split(/\s+or\s+/).map((n) => n.trim());
  const known = SRD_FEATURES[body] ? [body] : names.every((n) => SRD_FEATURES[n]) ? names : null;
  if (known) {
    const has = known.some((n) => SRD_FEATURES[n].some(([c, l]) => classLevel(ctx, c) >= l) || ctx.features.some((f) => f.includes(n)));
    if (has) return /\d|\(/.test(t) ? verify(`Verify manually: ${clause}`) : ok();
    return fail(`Requires ${clause}`);
  }
  if (marked && body.split(" ").length <= 4) {
    return ctx.features.some((f) => f.includes(body)) ? ok() : verify(`Verify manually: ${clause}`);
  }
  return null;
}

/** Prose that describes story events, membership, or choices the sheet cannot check. */
export function isNarrative(clause) {
  const t = lower(clause);
  if (/^alignment:? any\b/.test(t)) return true;
  if (/\b(?:must|cannot|can't|may not|should|has to|have to|chooses?|chosen|membership|member|sponsor|worship|deity|god|goddess|organization|organisation|invitation|invited|accepted|initiated|initiation|approval|permission|quest|oath|sworn|served|trained|training|visited|traveled|travelled|contact|reside|native|born|slain|killed|defeated|survived|completed|performed|at (?:the )?(?:dm|gm)'?s discretion|see (?:below|above|text))\b/.test(t)) return true;
  return t.split(/\s+/).length >= 5;
}

export const isNoise = (clause) => /^(?:alignment:?\s*any(?:\s+hit die.*)?|none|n\/a|-+)$/i.test(String(clause).trim());
