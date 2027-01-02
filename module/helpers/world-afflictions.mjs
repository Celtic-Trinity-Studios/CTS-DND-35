/**
 * Poison and disease: SRD tables, effect parsing, and pure state transitions.
 * Runtime handling lives in ../utils/afflictions.mjs.
 */

import { creatureTags, isImmune } from "./rules-shared.mjs";

const P = (name, delivery, dc, initial, secondary, price, extra = {}) => ({ name, kind: "poison", delivery, dc, initial, secondary, price, ...extra });
const D = (name, delivery, dc, incubation, damage, extra = {}) => ({ name, kind: "disease", delivery, dc, incubation, initial: damage, secondary: damage, ...extra });

export const SRD_POISONS = Object.freeze([
  P("Nitharit", "contact", 13, "0", "3d6 Con", 650),
  P("Sassone leaf residue", "contact", 16, "2d12 hp", "1d6 Con", 300),
  P("Malyss root paste", "contact", 16, "1 Dex", "2d4 Dex", 500),
  P("Terinav root", "contact", 16, "1d6 Dex", "2d6 Dex", 750),
  P("Black lotus extract", "contact", 20, "3d6 Con", "3d6 Con", 4500),
  P("Dragon bile", "contact", 26, "3d6 Str", "0", 1500),
  P("Striped toadstool", "ingested", 11, "1 Wis", "2d6 Wis + 1d4 Int", 180),
  P("Arsenic", "ingested", 13, "1 Con", "1d8 Con", 120),
  P("Id moss", "ingested", 14, "1d4 Int", "2d6 Int", 125),
  P("Oil of taggit", "ingested", 15, "0", "Unconsciousness", 90),
  P("Lich dust", "ingested", 17, "2d6 Str", "1d6 Str", 250),
  P("Dark reaver powder", "ingested", 18, "2d6 Con", "1d6 Con + 1d6 Str", 300),
  P("Ungol dust", "inhaled", 15, "1 Cha", "1d6 Cha + 1 Cha drain", 1000),
  P("Insanity mist", "inhaled", 15, "1d4 Wis", "2d6 Wis", 1500),
  P("Burnt othur fumes", "inhaled", 18, "1 Con drain", "3d6 Con", 2100),
  P("Black adder venom", "injury", 11, "1d6 Con", "1d6 Con", 120),
  P("Small centipede poison", "injury", 11, "1d2 Dex", "1d2 Dex", 90),
  P("Bloodroot", "injury", 12, "0", "1d4 Con + 1d3 Wis", 100),
  P("Drow poison", "injury", 13, "Unconsciousness for 1 minute", "Unconsciousness for 2d4 hours", 75),
  P("Greenblood oil", "injury", 13, "1 Con", "1d2 Con", 100),
  P("Blue whinnis", "injury", 14, "1 Con", "Unconsciousness", 120),
  P("Medium spider venom", "injury", 14, "1d4 Str", "1d4 Str", 150),
  P("Shadow essence", "injury", 17, "1 Str drain", "2d6 Str", 250),
  P("Wyvern poison", "injury", 17, "2d6 Con", "2d6 Con", 3000),
  P("Large scorpion venom", "injury", 18, "1d6 Str", "1d6 Str", 200),
  P("Giant wasp poison", "injury", 18, "1d6 Dex", "1d6 Dex", 210),
  P("Deathblade", "injury", 20, "1d6 Con", "2d6 Con", 1800),
  P("Purple worm poison", "injury", 24, "1d6 Str", "2d6 Str", 700),
]);

export const SRD_DISEASES = Object.freeze([
  D("Blinding sickness", "ingested", 16, "1d3", "1d4 Str", { special: "blinding" }),
  D("Cackle fever", "inhaled", 16, "1", "1d6 Wis"),
  D("Demon fever", "injury", 18, "1", "1d6 Con", { special: "drain", supernatural: true }),
  D("Devil chills", "injury", 14, "1d4", "1d4 Str", { savesToCure: 3, supernatural: true }),
  D("Filth fever", "injury", 12, "1d3", "1d3 Dex, 1d3 Con"),
  D("Mindfire", "inhaled", 12, "1", "1d4 Int"),
  D("Mummy rot", "contact", 20, "1", "1d6 Con", { savesToCure: 0, supernatural: true }),
  D("Red ache", "injury", 15, "1d3", "1d6 Str"),
  D("The shakes", "contact", 13, "1", "1d8 Dex"),
  D("Slimy doom", "contact", 14, "1", "1d4 Con", { special: "drain" }),
]);

const key = (s) => String(s || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\b(the|poison|venom|disease|extract|of)\b/g, " ").replace(/\s+/g, " ").trim();

/** Look up an SRD poison or disease by name. */
export function findAffliction(name, kind = "") {
  const k = key(name);
  if (!k) return null;
  const list = kind === "poison" ? SRD_POISONS : kind === "disease" ? SRD_DISEASES : [...SRD_POISONS, ...SRD_DISEASES];
  return list.find((row) => key(row.name) === k) || null;
}

/** Find an SRD affliction mentioned inside longer text. */
export function afflictionInText(text, kind = "") {
  const t = ` ${key(text)} `;
  const list = kind === "poison" ? SRD_POISONS : kind === "disease" ? SRD_DISEASES : [...SRD_POISONS, ...SRD_DISEASES];
  return list.find((row) => t.includes(` ${key(row.name)} `)) || null;
}

const ABILITY = "(strength|str|dexterity|dex|constitution|con|intelligence|int|wisdom|wis|charisma|cha)";
const DICE = "(\\d*d\\d+(?:\\s*[+-]\\s*\\d+(?!\\s*\\d*d)(?!\\d))?|\\d+)";
const ABILITY_RE = new RegExp(`${DICE}\\s*(?:points?\\s+of\\s+)?(?:(temporary|permanent)\\s+)?${ABILITY}\\b\\.?\\s*(\\*|drain|damage)?`, "gi");
const ABILITY_FIRST_RE = new RegExp(`\\b${ABILITY}\\s*(?:(drain|damage)\\s*)?${DICE}`, "gi");
const CONDITIONS = [
  [/unconscious|knocked out|asleep|\bsleep\b|coma/i, "unconscious", "1d3", "hours"],
  [/paraly/i, "paralyzed", "2d6", "minutes"],
  [/nause/i, "nauseated", "1d4", "rounds"],
  [/sicken/i, "sickened", "1d6", "rounds"],
  [/stun/i, "stunned", "1d4", "rounds"],
  [/dazed/i, "dazed", "1d4", "rounds"],
  [/confus/i, "confused", "1d4", "rounds"],
  [/blind/i, "blinded", "", ""],
  [/exhaust/i, "exhausted", "", ""],
  [/fatigu/i, "fatigued", "", ""],
  [/shaken/i, "shaken", "1d4", "rounds"],
];
const UNIT_SECONDS = { round: 6, minute: 60, min: 60, hour: 3600, day: 86400 };
const norm = (f) => String(f).replace(/\s+/g, "").replace(/^d/i, "1d");

export function isNoEffect(text) {
  return /^(0|-|—|–|none|no effect|n\/a)?$/i.test(String(text ?? "").trim().replace(/\.$/, ""));
}

/**
 * Parse an effect string such as "2d6 Wis + 1d4 Int", "1 Con*", "2d12 hp", or "Paralysis for 2d4 minutes".
 * Returns [{ type: "ability"|"hp"|"condition"|"death"|"note", ... }].
 */
export function parseAfflictionEffect(text) {
  if (text && typeof text === "object") {
    if (Array.isArray(text)) return text.flatMap(parseAfflictionEffect);
    const f = text.formula ?? text.damage ?? text.amount ?? "";
    const ab = text.ability ?? text.stat ?? "";
    text = text.condition || `${f} ${ab}${text.drain ? " drain" : ""}`.trim();
  }
  const raw = String(text ?? "").trim();
  if (isNoEffect(raw)) return [];
  const out = [];
  let rest = raw.replace(ABILITY_RE, (_m, f, mode, ab, suffix) => {
    const drain = /permanent/i.test(mode || "") || /\*|drain/i.test(suffix || "");
    out.push({ type: "ability", ability: ab.slice(0, 3).toLowerCase(), formula: norm(f), drain });
    return " ";
  });
  if (!out.length) {
    rest = rest.replace(ABILITY_FIRST_RE, (_m, ab, mode, f) => {
      out.push({ type: "ability", ability: ab.slice(0, 3).toLowerCase(), formula: norm(f), drain: /drain/i.test(mode || "") });
      return " ";
    });
  }
  const hp = new RegExp(`${DICE}\\s*(?:points?\\s+of\\s+)?(?:(nonlethal)\\s+)?(hp|hit points?|damage)\\b`, "i").exec(rest);
  if (hp) {
    out.push({ type: "hp", formula: norm(hp[1]), nonlethal: Boolean(hp[2]) });
    rest = rest.replace(hp[0], " ");
  }
  for (const [re, condition, defDur, defUnit] of CONDITIONS) {
    if (!re.test(rest)) continue;
    const d = new RegExp(`${DICE}\\s*(round|minute|min|hour|day)`, "i").exec(rest);
    const formula = d ? norm(d[1]) : defDur;
    const unit = d ? d[2].toLowerCase() : defUnit.replace(/s$/, "");
    out.push({ type: "condition", condition, formula, unit, seconds: UNIT_SECONDS[unit] || 0 });
    if (d) rest = rest.replace(d[0], " ");
  }
  if (/\bdeath\b|\bdies?\b|\bslain\b/i.test(rest)) out.push({ type: "death" });
  if (!out.length) {
    const bare = /^\s*(\d*d\d+(?:\s*[+-]\s*\d+)?)\s*$/i.exec(raw);
    if (bare) out.push({ type: "hp", formula: norm(bare[1]), nonlethal: false });
    else out.push({ type: "note", text: raw });
  }
  return out;
}

const effectText = (v) => {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(effectText).filter(Boolean).join(" + ");
  if (typeof v === "object") return String(v.condition || `${v.formula ?? v.damage ?? v.amount ?? ""} ${v.ability ?? v.stat ?? ""}${v.drain ? " drain" : ""}`).trim();
  return String(v).trim();
};

/** Fill gaps in an exposure from the SRD tables. */
export function resolveAffliction({ name = "", kind = "", dc, initial, secondary, tags = [], incubation, ...rest } = {}) {
  let k = String(kind || "").toLowerCase();
  if (k !== "poison" && k !== "disease") k = /disease|fever|rot/i.test(`${k} ${name}`) ? "disease" : (findAffliction(name)?.kind || "poison");
  const row = findAffliction(name, k) || (isNoEffect(effectText(initial)) && isNoEffect(effectText(secondary)) ? afflictionInText(name, k) : null);
  let first = initial == null || initial === "" ? row?.initial ?? "" : effectText(initial);
  let second = secondary == null || secondary === "" ? "" : effectText(secondary);
  if (secondary == null || (secondary === "" && (initial == null || initial === ""))) second = row && (initial == null || initial === "") ? row.secondary : first;
  if (k === "disease") {
    first = isNoEffect(first) ? second : first;
    second = isNoEffect(second) ? first : second;
  }
  const tagList = (Array.isArray(tags) ? tags : String(tags || "").split(",")).map((t) => String(t).toLowerCase().trim()).filter(Boolean);
  return {
    name: String(name || row?.name || (k === "disease" ? "Disease" : "Poison")),
    kind: k,
    dc: Math.trunc(Number(dc) || row?.dc || 13),
    initial: first,
    secondary: second,
    tags: [...new Set([k, ...tagList])],
    delivery: rest.delivery || row?.delivery || "",
    incubation: String(incubation ?? row?.incubation ?? "1").replace(/\s*days?$/i, "").trim() || "1",
    savesToCure: rest.savesToCure ?? row?.savesToCure ?? 2,
    special: rest.special ?? row?.special ?? "",
    supernatural: Boolean(rest.supernatural ?? row?.supernatural),
  };
}

const TYPE_IMMUNE = {
  poison: ["undead", "construct", "elemental", "ooze", "plant"],
  disease: ["undead", "construct"],
};

/** Why the actor ignores this affliction, or "". */
export function afflictionImmunity(actor, { kind = "poison", supernatural = false, tags = [] } = {}) {
  if (isImmune(actor, kind)) return `immune to ${kind}`;
  const type = String(actor?.system?.details?.creatureType || actor?.system?.traits?.type || "").toLowerCase();
  const hit = (TYPE_IMMUNE[kind] || []).find((t) => type.includes(t));
  if (hit) return `${hit} traits`;
  const magical = supernatural || tags.includes("supernatural") || tags.includes("magical");
  for (const item of actor?.items ?? []) {
    const name = String(item?.name || "").toLowerCase();
    const level = Number(item?.system?.level) || 0;
    if (kind === "disease" && !magical) {
      if (/divine health|purity of body/.test(name)) return item.name;
      if (item.type === "class" && ((/^paladin\b/.test(name) && level >= 3) || (/^monk\b/.test(name) && level >= 5))) return item.name;
    }
    if (kind === "poison") {
      if (/^venom immunity|^diamond body/.test(name)) return item.name;
      if (item.type === "class" && ((/^druid\b/.test(name) && level >= 9) || (/^monk\b/.test(name) && level >= 11))) return item.name;
      if (item.type === "buff" && /neutralize poison/.test(name) && (item.system?.active === true || item.system?.active === "true")) return item.name;
    }
  }
  return "";
}

export function hasDelayPoison(actor) {
  for (const item of actor?.items ?? []) {
    if (item?.type === "buff" && /delay poison/i.test(item.name || "") && (item.system?.active === true || item.system?.active === "true")) return true;
  }
  return false;
}

/** Condition that follows when an ability score reaches 0. */
export function zeroAbilityCondition(ability) {
  if (ability === "con") return "dead";
  if (ability === "str") return "helpless";
  if (ability === "dex") return "paralyzed";
  return "unconscious";
}

export function abilityIsProtected(actor, ability) {
  if (isImmune(actor, "ability-damage")) return true;
  const tags = creatureTags(actor);
  if (tags.includes("construct")) return true;
  return tags.includes("undead") && ["str", "dex", "con"].includes(ability);
}

/** Advance a disease by one daily save. */
export function nextDiseaseState(state, saved) {
  const streak = saved ? (Number(state.streak) || 0) + 1 : 0;
  const need = state.savesToCure ?? 2;
  return { ...state, stage: "active", streak, cured: need > 0 && streak >= need };
}

export function afflictionList(actor) {
  const list = actor?.system?.rules?.world?.afflictions;
  return Array.isArray(list) ? list.filter(Boolean).map((a) => ({ ...a })) : [];
}

export function describeAffliction(a, now = 0) {
  if (a.kind === "effect") return `${a.condition} (${formatSeconds(a.due - now)} left)`;
  if (a.kind === "poison") return a.delayed ? `delayed by magic: ${a.initial} / ${a.secondary}` : `secondary ${a.secondary} in ${formatSeconds(a.due - now)} (DC ${a.dc})`;
  const days = Math.max(0, Math.ceil((a.due - now) / 86400 - 0.01));
  if (a.stage === "incubating") return `incubating, ${days} day${days === 1 ? "" : "s"} left (DC ${a.dc})`;
  const cure = a.savesToCure ? `${a.streak || 0}/${a.savesToCure} saves` : "only magic cures it";
  return `${a.secondary} daily (DC ${a.dc}), ${cure}`;
}

export function formatSeconds(s) {
  const n = Math.max(0, Math.round(Number(s) || 0));
  if (n < 120) return `${Math.ceil(n / 6)} round${Math.ceil(n / 6) === 1 ? "" : "s"}`;
  if (n < 7200) return `${Math.ceil(n / 60)} min`;
  if (n < 172800) return `${Math.ceil(n / 3600)} hr`;
  return `${Math.ceil(n / 86400)} days`;
}
