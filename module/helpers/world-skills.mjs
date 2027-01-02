/** Pure rules for taking 10 and 20, opposed checks, and trained-only skills. */

import { CTSDND35 } from "./config.mjs";
import { actorHitDice } from "./rules-shared.mjs";
import { skillDefinitionForKey } from "./skill-specialties.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const parentOf = (key) => String(key || "").split("--")[0];
const isKnowledge = (key) => /^k[a-z]{2}$/.test(key) && /^Knowledge/.test(CTSDND35.skills[key]?.label || "");

export const OPPOSED_BY = {
  hid: "spt", spt: "hid", mov: "lis", lis: "mov", blf: "sen", sen: "blf", dis: "spt", soh: "spt",
  for: "for", uro: "esc", esc: "grapple", int: "intimidate",
};

const NO_TAKE_10 = new Set(["umd", "upd"]);
const NO_TAKE_20 = new Set(["apr", "blf", "clm", "con", "crf", "dcp", "dip", "dsb", "dis", "gai", "han", "hea", "hid", "int", "mov", "prf", "pro", "sen", "soh", "spc", "psc", "tmb", "umd", "upd", "ahp"]);

const hasItem = (actor, re) => [...(actor?.items ?? [])].some((i) => ["feat", "feature"].includes(i?.type) && re.test(i.name || ""));

/**
 * Whether this check is barred for lack of training.
 * Returns { blocked, cap, reason }. `cap` limits an allowed untrained check (Knowledge 10).
 */
export function trainingGate(actor, key) {
  const skills = actor?.system?.skills || {};
  const skill = skills[key];
  const base = parentOf(key);
  if (!skill?.untrainedBlocked) return { blocked: false, cap: null, reason: "" };
  if (actor.system?.rules?.world?.allowUntrained) return { blocked: false, cap: null, reason: "" };
  if (hasItem(actor, /jack of all trades/i)) return { blocked: false, cap: null, reason: "" };
  // Monsters and many imports store the whole bonus in misc.
  if (n(skill.misc) > 0) return { blocked: false, cap: null, reason: "" };
  if (actor.type === "npc" && !Object.values(skills).some((s) => Number(s?.ranks) > 0)) return { blocked: false, cap: null, reason: "" };
  if (isKnowledge(base)) return { blocked: false, cap: 10, reason: "Untrained Knowledge checks cannot exceed 10." };
  if (base === "han") return { blocked: false, cap: null, reason: "Untrained: only a Charisma check to handle a domestic animal." };
  const label = skillDefinitionForKey(key, skills)?.label || key;
  return { blocked: true, cap: null, reason: `${label} can only be used with at least 1 rank.` };
}

/** Whether taking 10 or 20 is allowed. Returns { ok, reason, total }. */
export function takeCheck(actor, key, value, { inCombat = false, mod = 0 } = {}) {
  const skill = actor?.system?.skills?.[key] || {};
  const base = parentOf(key);
  const total = value + n(skill.total) + n(mod);
  const speed = actor?.system?.attributes?.speed || {};
  const natural = (base === "swm" && n(speed.swim?.base) > 0) || (base === "clm" && n(speed.climb?.base) > 0);
  if (value === 10) {
    if (NO_TAKE_10.has(base)) return { ok: false, total, reason: "You cannot take 10 on this skill." };
    const pressed = inCombat || actor?.system?.attributes?.combat?.distracted;
    if (pressed && !natural && !hasItem(actor, /skill mastery/i)) return { ok: false, total, reason: "You cannot take 10 while threatened or distracted." };
    return { ok: true, total, reason: "" };
  }
  if (NO_TAKE_20.has(base) || isKnowledge(base)) return { ok: false, total, reason: "This skill normally does not allow taking 20, because failure has a cost or cannot be retried." };
  if (inCombat) return { ok: false, total, reason: "Taking 20 needs plenty of time, which combat does not allow." };
  return { ok: true, total, reason: "" };
}

/** Modifier and label for one side of an opposed check. */
export function opposedSide(actor, key) {
  const s = actor?.system || {};
  const pen = n(s.attributes?.abilityCheckPenalty);
  if (key === "grapple") return { label: "Grapple", mod: n(s.attributes?.grapple?.total) };
  if (key === "intimidate") {
    const fear = (s.attributes?.situational || []).filter((r) => (r.key === "will" || r.key === "saves") && /fear/i.test(r.condition)).reduce((t, r) => t + n(r.value), 0);
    return { label: "Level check", mod: actorHitDice(actor) + n(s.abilities?.wis?.mod) + fear - pen };
  }
  if (key.startsWith("ab:")) {
    const ab = key.slice(3);
    return { label: CTSDND35.abilities[ab] || ab, mod: n(s.abilities?.[ab]?.mod) - pen };
  }
  const def = skillDefinitionForKey(key, s.skills);
  return { label: def?.label || key, mod: n(s.skills?.[key]?.total) };
}

/** "a", "b", or "tie". Equal totals go to the higher modifier. */
export function opposedWinner(a, b) {
  if (a.total !== b.total) return a.total > b.total ? "a" : "b";
  if (a.mod !== b.mod) return a.mod > b.mod ? "a" : "b";
  return "tie";
}
