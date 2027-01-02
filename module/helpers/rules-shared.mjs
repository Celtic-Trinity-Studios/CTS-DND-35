/**
 * Small rules helpers shared across areas.
 *
 * Conventions on prepared actor data (system.attributes):
 *   traits       { evasion, improvedEvasion, uncannyDodge, improvedUncannyDodge, uncannyDodgeLevel, ... }
 *   immunities   { "mind-affecting": true, poison: true, sleep: true, paralysis: true, ... } lowercase tags
 *   hitDice      total Hit Dice
 * On a weapon's system.derived:
 *   extraDamage  [{ formula, type, label, onCrit?: bool, vs?: "evil"|"undead"|..., precision?: bool }]
 *                Never multiplied on a critical hit. onCrit rows apply only on a confirmed crit.
 *   bypass       ["magic", "lawful", "adamantine", "epic", ...] extra DR bypass terms
 *   onHit        [{ kind, ... }] riders resolved by the area that added them
 */

const int = (v) => Math.trunc(Number(v) || 0);

/** Total Hit Dice for any actor. */
export function actorHitDice(actor) {
  const system = actor?.system ?? actor ?? {};
  const d = system.details || {};
  const stored = int(system.attributes?.hitDice);
  if (stored > 0) return stored;
  let levels = 0;
  for (const item of actor?.items ?? []) if (item?.type === "class") levels += Math.max(0, int(item.system?.level));
  if (!levels) levels = Math.max(0, int(d.level?.value));
  const racial = Math.max(0, int(d.racialHd));
  const m = /(\d+)\s*d\s*\d+/i.exec(String(d.hitDice || system.attributes?.hp?.formula || ""));
  const fromFormula = m ? int(m[1]) : int(d.hitDice);
  if (actor?.type === "npc" && fromFormula) return Math.max(fromFormula, levels + racial);
  return levels + racial || fromFormula || 0;
}

export function creatureTags(actor) {
  const system = actor?.system ?? actor ?? {};
  const d = system.details || {};
  const text = [d.creatureType, d.creatureSubtype, d.humanoidSubtype, d.race, system.traits?.type, d.alignment]
    .filter(Boolean).join(" ").toLowerCase();
  const tags = new Set(text.split(/[\s,()/;]+/).filter(Boolean));
  const type = String(d.creatureType || system.traits?.type || "").toLowerCase().trim();
  if (type) tags.add(type);
  const align = String(d.alignment || "").trim().toUpperCase();
  const code = /^([LNC])([GNE])$/.exec(align);
  if (code) {
    if (code[1] === "L") tags.add("lawful");
    if (code[1] === "C") tags.add("chaotic");
    if (code[2] === "G") tags.add("good");
    if (code[2] === "E") tags.add("evil");
  }
  return [...tags];
}

export function isImmune(actor, tag) {
  const system = actor?.system ?? actor ?? {};
  return Boolean(system.attributes?.immunities?.[String(tag || "").toLowerCase()]);
}

export function coverReflexBonus(system) {
  const cover = String(system?.attributes?.combat?.coverSelf || "none");
  return cover === "improved" ? 4 : cover === "partial" || cover === "cover" ? 2 : 0;
}

/**
 * Damage taken from an effect that allows a save for half.
 * Evasion and improved evasion apply to Reflex saves.
 */
export function savedDamage(system, amount, { save = "ref", saved = false, half = true } = {}) {
  const n = Math.max(0, int(amount));
  if (!half) return saved ? 0 : n;
  const t = system?.attributes?.traits || {};
  if (save === "ref") {
    if (saved && (t.evasion || t.improvedEvasion)) return 0;
    if (!saved && t.improvedEvasion) return Math.floor(n / 2);
  }
  return saved ? Math.floor(n / 2) : n;
}

/** Daily-use counters stored at system.rules.used.<key>; cleared on a long rest. */
export function usesSpent(actor, key) {
  const system = actor?.system ?? actor ?? {};
  return Math.max(0, int(system.rules?.used?.[key]));
}
export function spendUsePatch(actor, key, amount = 1) {
  return { [`system.rules.used.${key}`]: Math.max(0, usesSpent(actor, key) + int(amount)) };
}

/** Bonus to one saving throw from cover and situational modifiers. */
export function saveBonusFor(system, save, tags = [], situational = null) {
  let bonus = save === "ref" ? coverReflexBonus(system) : 0;
  if (situational && tags?.length) bonus += situational(system, save, tags);
  return bonus;
}

/** Extra damage rows on a weapon that apply to this hit. */
export function extraDamageFor(derived, target, { crit = false } = {}) {
  const rows = Array.isArray(derived?.extraDamage) ? derived.extraDamage : [];
  if (!rows.length) return [];
  const tags = target ? creatureTags(target) : [];
  return rows.filter((row) => {
    if (!row?.formula) return false;
    if (row.onCrit && !crit) return false;
    if (row.vs) return String(row.vs).toLowerCase().split(/[,|]/).some((t) => tags.includes(t.trim()));
    return true;
  });
}

const restHooks = [];
/** fn(actorData, plan, options) may add to plan.actorPatch, plan.itemUpdates, plan.summaryLines. */
export function registerRestHook(fn) {
  if (!restHooks.includes(fn)) restHooks.push(fn);
}
export function runRestHooks(actorData, plan, options = {}) {
  if (plan.isLong && options.resetResources !== false) {
    const used = actorData?.system?.rules?.used || {};
    let cleared = false;
    for (const [key, v] of Object.entries(used)) {
      if (int(v) > 0) {
        plan.actorPatch[`system.rules.used.${key}`] = 0;
        cleared = true;
      }
    }
    if (cleared) plan.summaryLines.push("Daily abilities restored");
  }
  for (const fn of restHooks) {
    try {
      fn(actorData, plan, options);
    } catch (err) {
      console.error("CTS 3.5e SRD | rest hook failed", err);
    }
  }
}

const damageFilters = [];
/** fn(actor, hit) may change hit.amount and hit.nonlethal before damage lands. hit.damageType may be "". */
export function registerDamageFilter(fn) {
  if (!damageFilters.includes(fn)) damageFilters.push(fn);
}
export function filterDamage(actor, hit) {
  for (const fn of damageFilters) {
    try {
      fn(actor, hit);
    } catch (err) {
      console.error("CTS 3.5e SRD | damage filter failed", err);
    }
  }
  return hit;
}

/** Runtime event listeners: "attackResolved", "damageApplied", "spellCast". */
const listeners = new Map();
export function onRulesEvent(name, fn) {
  if (!listeners.has(name)) listeners.set(name, []);
  listeners.get(name).push(fn);
}
export async function emitRulesEvent(name, payload) {
  for (const fn of listeners.get(name) || []) {
    try {
      await fn(payload);
    } catch (err) {
      console.error(`CTS 3.5e SRD | ${name} listener failed`, err);
    }
  }
}
const useHandlers = [];
/**
 * Intercept using an item from a sheet. fn(item, actor, event) returns true when it handled the use.
 * Runs before the built-in attack, spell, and consumable handling.
 */
export function registerItemUseHandler(fn) {
  if (!useHandlers.includes(fn)) useHandlers.push(fn);
}
export async function runItemUseHandlers(item, actor, event) {
  for (const fn of useHandlers) {
    if (await fn(item, actor, event)) return true;
  }
  return false;
}
/** GM Tools extensions. */
export const gmToolOverrides = new Map();
export const gmTools = [];
/** Replace a built-in GM Tools action, e.g. "create-familiar", "create-summon", "quote-craft". fn(rootElement). */
export function overrideGmTool(action, fn) {
  gmToolOverrides.set(action, fn);
}
/** Add a button to GM Tools. */
export function addGmTool(label, fn, title = "") {
  gmTools.push({ label, fn, title });
}