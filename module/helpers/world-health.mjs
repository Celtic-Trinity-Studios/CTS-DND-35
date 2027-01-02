/**
 * Pure health rules: temporary max HP, dying, fast healing, regeneration,
 * falling, falling objects, environmental hazards, and object hardness.
 */

import { createTypedBonusPool } from "./house-rules.mjs";
import { evaluateChanges, normalizeItemChanges } from "./item-changes.mjs";
import { actorHitDice } from "./rules-shared.mjs";
import { resolveBuffModifierTypes } from "./spell-automation.mjs";
import { isImmuneToNonlethal } from "./status-effects.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const mod = (score) => Math.floor((Math.max(0, score) - 10) / 2);
const typeOf = (s) => String(s?.details?.creatureType || s?.traits?.type || "").toLowerCase();

/**
 * Constitution change contributed by active buff items only.
 * Gear, feats, and other permanent sources are left out because stored HP may already include them.
 */
export function temporaryConBonus(actor, system, { stackAll = false } = {}) {
  const items = [...(actor?.items ?? [])];
  const buffs = items.filter((i) => i?.type === "buff" && on(i.system?.active));
  if (!buffs.length) return 0;
  const otherKeys = Object.keys(system?.attributes?.hp?.adjustments || {}).filter((k) => k !== "changes").map((k) => k.toLowerCase());
  const temp = [];
  const seen = new Set();
  for (const b of buffs) {
    const name = String(b.name || "").trim().toLowerCase();
    if (!stackAll && name && seen.has(name)) continue;
    seen.add(name);
    if (b.flags?.["cts-dnd-35"]?.skipConHp) continue;
    const rows = evaluateChanges([b], actor).active;
    // Another rules area, or the buff itself, already grants the hit points.
    if (rows.some((r) => r.key === "hp") || n(b.system?.modifiers?.hp)) continue;
    if (otherKeys.some((k) => k && (name.includes(k) || k.includes(name.replace(/[^a-z]/g, ""))))) continue;
    const flat = n(b.system?.modifiers?.con);
    if (flat) {
      const { modifierTypes, defaultType } = resolveBuffModifierTypes(b);
      temp.push({ value: flat, type: Object.prototype.hasOwnProperty.call(modifierTypes, "con") ? modifierTypes.con : defaultType });
    }
    for (const r of rows) if (r.key === "con") temp.push({ value: r.value, type: r.bonusType });
  }
  if (!temp.length) return 0;
  const base = createTypedBonusPool({ stackAll });
  const all = createTypedBonusPool({ stackAll });
  const others = items.filter((i) => i?.type !== "buff" && normalizeItemChanges(i?.system?.changes).some((c) => c.key === "con"));
  for (const r of evaluateChanges(others, actor).active) {
    if (r.key !== "con") continue;
    base.add("con", r.value, r.bonusType);
    all.add("con", r.value, r.bonusType);
  }
  for (const r of temp) all.add("con", r.value, r.type);
  return all.total("con") - base.total("con");
}

/** Temporary max-HP shifts from negative levels and Constitution changes. */
export function healthAdjustments(actor, system, { stackAll = false, applied = 0 } = {}) {
  const out = {};
  const attrs = system?.attributes || {};
  if (on(system?.rules?.world?.noHpAdjust)) return out;
  const baseMax = n(attrs.hp?.max) - n(applied);
  if (baseMax <= 0) return out;
  const levels = Math.max(0, n(attrs.negativeLevels));
  if (levels) out.negativeLevels = -5 * levels;

  const con = system?.abilities?.con;
  if (!con || isImmuneToNonlethal(typeOf(system))) return out;
  const loss = Math.max(0, n(con.damage)) + Math.max(0, n(con.drain)) + Math.max(0, n(con.burn));
  const temp = temporaryConBonus(actor, system, { stackAll });
  if (!loss && !temp) return out;
  const hd = Math.max(1, actorHitDice(actor) || 1);
  const now = n(con.effective ?? con.value);
  const without = now + loss - temp;
  let delta = (mod(now) - mod(without)) * hd;
  if (delta < 0) delta = Math.max(delta, Math.min(0, hd - baseMax));
  if (delta) out.constitution = delta;
  return out;
}

/** One round of dying: 10% chance to stabilize, otherwise lose 1 HP. */
export function stabilizationStep(hp, d100) {
  return d100 <= 10 ? { stable: true, hp: n(hp) } : { stable: false, hp: n(hp) - 1 };
}

export function isDying(system, deathAt = -10) {
  const hp = n(system?.attributes?.hp?.value);
  const st = system?.details?.status || {};
  if (hp >= 0 || hp <= deathAt || st.vitality === "stable" || st.vitality === "dead" || on(st.conditions?.dead)) return false;
  return !isImmuneToNonlethal(typeOf(system));
}

/** Hit points recovered at the start of a turn. Fast healing removes nonlethal damage first. */
export function recoveryTick(system) {
  const attrs = system?.attributes || {};
  const fast = Math.max(0, n(attrs.fastHealing));
  const regen = Math.max(0, n(attrs.regeneration));
  const hp = n(attrs.hp?.value);
  const max = n(attrs.hp?.max);
  const nl = Math.max(0, n(attrs.hp?.nonlethal));
  const locked = Math.min(nl, Math.max(0, n(system?.rules?.world?.lockedNonlethal)));
  let free = nl - locked;
  const regenHeal = Math.min(free, regen);
  free -= regenHeal;
  const fastNl = Math.min(free, fast);
  const healed = Math.max(0, Math.min(fast - fastNl, max - hp));
  const removed = regenHeal + fastNl;
  const patch = {};
  if (removed) patch["system.attributes.hp.nonlethal"] = nl - removed;
  if (healed) patch["system.attributes.hp.value"] = hp + healed;
  return { patch, healed, removed };
}

const ALIASES = { electrical: "electricity", lightning: "electricity", flame: "fire", frost: "cold", magical: "magic", holy: "good", unholy: "evil", silvered: "silver" };
const words = (s) => String(s || "").toLowerCase().replace(/coldiron/g, "cold iron").replace(/alchemicalsilver/g, "silver")
  .split(/[^a-z]+/).filter(Boolean).map((w) => ALIASES[w] || w);

/** True when this damage type bypasses regeneration. */
export function bypassesRegeneration(bypass, damageType) {
  const text = (Array.isArray(bypass) ? bypass.join(", ") : String(bypass || "")).toLowerCase().trim();
  if (!text || /^(-|—|–|none)$/.test(text)) return false;
  const groups = (Array.isArray(damageType) ? damageType.join(",") : String(damageType || "")).split(",").map((g) => new Set(words(g)));
  const have = new Set(groups.flatMap((g) => [...g]));
  if (!have.size) return false;
  if (/^(all|any)$/.test(text)) return true;
  return text.split(/,|\/|;|\bor\b|\band\b/).some((term) => {
    const need = words(term).filter((w) => !["damage", "weapons", "weapon", "aligned", "attacks", "attack", "spells", "effects", "with", "the", "descriptor"].includes(w));
    if (!need.length) return false;
    // Cold iron is a material: plain cold damage does not count, and the reverse.
    if (need.includes("cold") && need.includes("iron")) return groups.some((g) => g.has("cold") && g.has("iron"));
    if (need.length === 1 && need[0] === "cold") return groups.some((g) => g.has("cold") && !g.has("iron"));
    return need.every((w) => have.has(w));
  });
}

export function regenerationFilter(actor, hit) {
  const s = actor?.system || {};
  if (n(s.attributes?.regeneration) <= 0 || hit.nonlethal || n(hit.amount) <= 0) return;
  if (isImmuneToNonlethal(typeOf(s)) || on(s.rules?.world?.regenOff)) return;
  if (/^(starvation|thirst|suffocation|lethal)$/i.test(String(hit.damageType || ""))) return;
  if (bypassesRegeneration(s.attributes.regenerationBypass, hit.damageType)) return;
  hit.nonlethal = true;
  hit.regenerated = true;
}

/** Damage an object takes after hardness. Energy damage is halved first. */
export function objectDamage(amount, hardness, damageType = "", { energyHalved = true } = {}) {
  let dmg = Math.max(0, n(amount));
  const h = Math.max(0, n(hardness));
  const t = String(damageType || "").toLowerCase().replace(/cold\s*iron/g, "");
  if (energyHalved && /fire|electric|lightning|cold/.test(t)) dmg = Math.floor(dmg / 2);
  if (energyHalved && /cold/.test(t)) dmg = Math.floor(dmg / 2);
  if (/adamantine/.test(t) && h < 20) return dmg;
  return Math.max(0, dmg - h);
}

export function hardnessFilter(actor, hit) {
  if (actor?.type !== "object") return;
  const s = actor.system || {};
  if (hit.nonlethal) { hit.amount = 0; return; }
  let dmg = objectDamage(hit.amount, s.details?.object?.hardness, hit.damageType);
  const hp = n(s.attributes?.hp?.value);
  if (n(s.attributes?.hp?.max) > 0) dmg = Math.min(dmg, Math.max(0, hp));
  hit.amount = dmg;
}

/**
 * Falling damage dice.
 * @returns {{ lethal: string, nonlethal: string, notes: string[] }}
 */
export function fallingPlan({ feet = 0, deliberate = false, softened = false, surface = "hard", depth = 10, dived = false, slowFall = 0 } = {}) {
  const notes = [];
  let dist = Math.max(0, n(feet));
  if (slowFall > 0) {
    dist = Math.max(0, dist - slowFall);
    notes.push(`Slow fall ignores ${slowFall === Infinity ? "the whole fall" : `${slowFall} ft`}`);
  }
  let tens = Math.floor(dist / 10);
  const f = (c, d = 6) => (c > 0 ? `${Math.min(20, c)}d${d}` : "");
  if (surface === "water" && n(depth) >= 10) {
    if (dived) return { lethal: "", nonlethal: "", notes: [...notes, "Clean dive"] };
    const nl = Math.min(2, Math.max(0, tens - 2));
    return { lethal: f(Math.max(0, tens - 4)), nonlethal: f(nl, 3), notes: [...notes, "Deep water absorbs the first 20 ft"] };
  }
  let convert = 0;
  if (deliberate) {
    if (softened) { tens = Math.max(0, tens - 1); notes.push("First 10 ft avoided"); }
    convert += 1;
  } else if (softened) {
    tens = Math.max(0, tens - 1);
    notes.push("Tumble shortens the fall by 10 ft");
  }
  if (surface === "soft") { convert += 1; notes.push("Soft landing"); }
  tens = Math.min(20, tens);
  const nl = Math.min(tens, convert);
  return { lethal: f(tens - nl), nonlethal: f(nl), notes };
}

export function diveDc(feet) {
  return 15 + 5 * Math.floor(Math.max(0, n(feet)) / 50);
}
export function canDive(feet, depth) {
  return n(depth) >= 10 && n(depth) >= n(feet) / 3;
}

/** Monk slow fall distance in feet. */
export function slowFallDistance(actor) {
  const trait = Number(actor?.system?.attributes?.traits?.slowFall) || 0;
  if (trait > 0) return trait;
  let lvl = 0;
  for (const i of actor?.items ?? []) if (i?.type === "class" && /^monk\b/i.test(i.name || "")) lvl += n(i.system?.level);
  if (lvl >= 20) return Infinity;
  return lvl >= 4 ? 20 + 10 * Math.floor((lvl - 4) / 2) : 0;
}

/** d6s dealt by a falling object (SRD). */
export function fallingObjectDamageDice(pounds, feet) {
  const w = Number(pounds) || 0;
  const d = Math.max(0, n(feet));
  if (w < 1) return 0;
  if (w >= 200) return d < 10 ? 0 : Math.min(20, Math.floor(w / 200) + Math.floor(d / 10) - 1);
  const step = w > 100 ? 20 : w > 50 ? 30 : w > 30 ? 40 : w > 10 ? 50 : w > 5 ? 60 : 70;
  return Math.min(20, Math.floor(d / step));
}

export const breathRounds = (con) => Math.max(0, n(con)) * 2;
export const thirstGraceHours = (con) => 24 + Math.max(0, n(con));

/**
 * Environmental hazards. Each application is one interval.
 * check: "fort" | "ref" | "con" | "" ; rising DCs climb by 1 per previous check.
 */
export const HAZARDS = {
  cold: { label: "Cold weather (per hour)", check: "fort", dc: 15, rising: true, damage: "1d6", type: "cold", exposure: "cold" },
  severeCold: { label: "Severe cold (per 10 min)", check: "fort", dc: 15, rising: true, damage: "1d6", type: "cold", exposure: "cold" },
  extremeCold: { label: "Extreme cold (per minute)", auto: "1d6", check: "fort", dc: 15, rising: true, damage: "1d4", type: "cold", exposure: "cold" },
  heat: { label: "Very hot weather (per hour)", check: "fort", dc: 15, rising: true, damage: "1d4", type: "fire", exposure: "heat" },
  severeHeat: { label: "Severe heat (per 10 min)", check: "fort", dc: 15, rising: true, damage: "1d4", type: "fire", exposure: "heat" },
  extremeHeat: { label: "Extreme heat (per 5 min)", auto: "5d6", check: "fort", dc: 15, rising: true, damage: "1d4", type: "fire", exposure: "heat" },
  starvation: { label: "Starvation (per day after 3 days)", check: "con", dc: 10, rising: true, damage: "1d6", exposure: "food" },
  thirst: { label: "Thirst (per hour after grace period)", check: "con", dc: 10, rising: true, damage: "1d6", exposure: "water" },
  suffocation: { label: "Suffocation / drowning (start holding breath)", special: "breath" },
  slowSuffocation: { label: "Slow suffocation (per 15 min)", damage: "1d6", nonlethal: true, special: "slow" },
  fire: { label: "Catching on fire", check: "ref", dc: 15, damage: "1d6", type: "fire", special: "fire" },
  lava: { label: "Lava contact (per round)", damage: "2d6", type: "fire" },
  lavaImmersion: { label: "Lava immersion (per round)", damage: "20d6", type: "fire" },
  acid: { label: "Acid contact (per round)", damage: "1d6", type: "acid" },
  acidImmersion: { label: "Acid immersion (per round)", damage: "10d6", type: "acid" },
  acidFumes: { label: "Acid fumes (inhaled poison)", special: "fumes" },
  boiling: { label: "Boiling water", damage: "1d6", type: "fire" },
  boilingImmersion: { label: "Boiling water immersion (per round)", damage: "10d6", type: "fire" },
  smoke: { label: "Heavy smoke (per round)", check: "fort", dc: 15, rising: true, special: "smoke" },
  coldWater: { label: "Very cold water (per minute)", damage: "1d6", type: "cold", exposure: "cold" },
  rapids: { label: "Fast-moving water (per round)", damage: "1d3", nonlethal: true },
  rockyRapids: { label: "Rocky rapids (per round)", damage: "1d6" },
  pressure: { label: "Deep water pressure (per minute, per 100 ft)", check: "fort", dc: 15, rising: true, damage: "1d6", special: "pressure" },
  caveIn: { label: "Cave-in, bury zone (CR 8)", check: "ref", dc: 15, damage: "8d6", half: true, special: "caveIn" },
  caveInEdge: { label: "Cave-in, slide zone", check: "ref", dc: 15, damage: "3d6", special: "caveIn" },
  avalanche: { label: "Avalanche, bury zone", check: "ref", dc: 15, damage: "8d6", half: true, special: "caveIn" },
  greenSlime: { label: "Green slime (per round)", special: "slime" },
  yellowMold: { label: "Yellow mold spores", special: "mold" },
  brownMold: { label: "Brown mold (per round)", damage: "3d6", type: "cold", nonlethal: true },
};

/** Next step of holding breath. */
export function breathStep(state, { succeeded = null } = {}) {
  const s = { left: n(state?.left), checks: n(state?.checks), stage: n(state?.stage) };
  if (s.stage > 0) return { ...s, stage: Math.min(3, s.stage + 1) };
  if (s.left > 0) return { ...s, left: s.left - 1 };
  if (succeeded === null) return { ...s, needsCheck: true, dc: 10 + s.checks };
  return succeeded ? { ...s, checks: s.checks + 1 } : { ...s, stage: 1 };
}

/**
 * Turn indices passed while moving forward from one combat position to the next,
 * including the new turn. Skipped (unconscious or dying) combatants are included.
 */
export function turnsPassed(count, from, to) {
  if (!count || to?.turn == null || !to.round) return [];
  if (!from?.round || from.turn == null) return Array.from({ length: to.turn + 1 }, (_, i) => i);
  const span = (to.round - from.round) * count + (to.turn - from.turn);
  if (span <= 0) return [];
  const out = [];
  for (let i = Math.max(1, span - count + 1); i <= span; i++) out.push((from.turn + i) % count);
  return out;
}

/** Rest hook: fast healing and regeneration over the rest, and exposure damage that cannot heal. */
export function worldRestHook(actorData, plan, options = {}) {
  const system = actorData?.system || {};
  const attrs = system.attributes || {};
  const w = system.rules?.world || {};
  const patch = plan.actorPatch;
  plan.worldClockAdvances = Boolean(options.advanceCalendar);
  const replace = (prefix, line) => {
    const i = plan.summaryLines.findIndex((l) => l.startsWith(prefix));
    if (i >= 0) { if (line) plan.summaryLines[i] = line; else plan.summaryLines.splice(i, 1); }
    else if (line) plan.summaryLines.push(line);
  };
  const rounds = Math.max(0, Math.round((Number(plan.hours) || 0) * 600));
  const fast = Math.max(0, n(attrs.fastHealing));
  const regen = Math.max(0, n(attrs.regeneration));
  const canHeal = options.healHp !== false;
  const prev = n(plan.nonlethal?.previous);
  const locked = Math.min(prev, Math.max(0, n(w.lockedNonlethal)));

  if (canHeal && fast && rounds && plan.hp.max > 0 && plan.hp.next < plan.hp.max) {
    const next = Math.min(plan.hp.max, plan.hp.previous + Math.max(plan.hp.healed, fast * rounds));
    if (next > plan.hp.next) {
      plan.hp.next = next;
      plan.hp.healed = next - plan.hp.previous;
      patch["system.attributes.hp.value"] = next;
      replace("HP:", `HP: +${plan.hp.healed} (${plan.hp.previous} → ${next} / ${plan.hp.max}, fast healing)`);
    }
  }
  if (prev > 0) {
    let removed = n(plan.nonlethal.removed);
    if (canHeal && rounds) removed = Math.max(removed, Math.min(prev, (fast + regen) * rounds));
    removed = Math.min(removed, prev - locked);
    if (removed !== n(plan.nonlethal.removed)) {
      plan.nonlethal.removed = removed;
      plan.nonlethal.next = prev - removed;
      if (removed) patch["system.attributes.hp.nonlethal"] = prev - removed;
      else delete patch["system.attributes.hp.nonlethal"];
      replace("Nonlethal:", removed ? `Nonlethal: −${removed} (${prev} → ${prev - removed})` : "");
    }
  }
  if (locked) plan.summaryLines.push(`${locked} nonlethal damage from exposure, hunger, or thirst cannot heal until that ends`);
  if (w.exposureFatigue) {
    const key = "system.details.status.conditions.fatigued";
    if (locked && patch[key] === false) {
      delete patch[key];
      plan.conditions.cleared = plan.conditions.cleared.filter((c) => c !== "Fatigued");
      replace("Conditions cleared:", plan.conditions.cleared.length ? `Conditions cleared: ${plan.conditions.cleared.join(", ")}` : "");
    } else if (patch[key] === false || !on(system.details?.status?.conditions?.fatigued)) {
      patch["system.rules.world.exposureFatigue"] = false;
    }
  }
  const pending = Array.isArray(w.afflictions) ? w.afflictions.filter((a) => a && a.kind !== "effect" && !a.secret) : [];
  if (pending.length) plan.summaryLines.push(`Ongoing afflictions advance: ${pending.map((a) => a.name).join(", ")}`);
}
