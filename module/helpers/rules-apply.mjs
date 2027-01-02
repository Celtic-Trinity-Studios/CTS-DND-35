/**
 * Applies evaluated Changes to actor data and keeps derived values out of stored fields.
 */

import { acBucketForChange, evaluateChanges, totalChanges } from "./item-changes.mjs";
import { combineTypedBonus } from "./house-rules.mjs";
import { collectRulesChanges } from "./rules-extensions.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const POOLED = ["attack", "meleeAttack", "rangedAttack", "damage", "meleeDamage", "rangedDamage", "fort", "ref", "will", "init", "bab", "grapple", "landSpeed"];
const ENERGY = { resistFire: "fire", resistCold: "cold", resistAcid: "acid", resistElectricity: "electricity", resistSonic: "sonic" };

export function gatherChanges(actor, system) {
  return evaluateChanges(actor.items, actor.items ? actor : { system }, collectRulesChanges(actor, system));
}

/** Feed ability changes into the same typed pool buffs use. */
export function poolAbilityChanges(pool, rows) {
  for (const row of rows) if (ABILITIES.includes(row.key)) pool.add(row.key, row.value, row.bonusType);
}

/** Feed scalar and skill changes into the buff pool. */
export function poolScalarChanges(pool, rows, system, skillKeys, specialties) {
  for (const row of rows) {
    if (row.key === "saves") {
      for (const s of ["fort", "ref", "will"]) pool.add(s, row.value, row.bonusType);
    } else if (POOLED.includes(row.key)) {
      pool.add(row.key, row.value, row.bonusType);
    } else if (row.key === "allSkills") {
      for (const k of skillKeys) pool.add(`skill:${k}`, row.value, row.bonusType);
    } else if (row.key.startsWith("skill:")) {
      const k = row.key.slice(6);
      if (system.skills?.[k]) pool.add(`skill:${k}`, row.value, row.bonusType);
      for (const spec of specialties(system.skills, k)) pool.add(`skill:${spec.key}`, row.value, row.bonusType);
    }
  }
}

/** Apply everything the buff pool does not cover. */
export function applyRemainingChanges(system, gathered, { stackAll = false } = {}) {
  const attrs = system.attributes;
  const totals = totalChanges(gathered.active, { stackAll });
  attrs.changeTotals = totals;
  attrs.situational = gathered.situational;
  attrs.changeToggles = gathered.toggles;
  attrs.hp.adjustments = {};
  if (totals.hp) attrs.hp.adjustments.changes = totals.hp;

  const acb = attrs.ac.bonuses;
  for (const row of gathered.active) {
    const bucket = acBucketForChange(row);
    if (!bucket) continue;
    const stacks = ["dodge", "misc", "circumstance"].includes(bucket)
      || (bucket === "naturalArmor" && !row.bonusType);
    acb[bucket] = stacks ? n(acb[bucket]) + row.value : combineTypedBonus(acb[bucket], row.value, { stackAll });
  }

  for (const mode of ["fly", "swim", "climb", "burrow"]) {
    attrs.speed[mode].effectBonus = n(attrs.speed[mode].effectBonus) + n(totals[`${mode}Speed`]);
  }
  if (totals.sr) attrs.sr.value = Math.max(n(attrs.sr.value), totals.sr);

  const drBest = new Map();
  for (const row of gathered.active) {
    if (row.key !== "dr") continue;
    const bypass = String(row.note || "").replace(/^[—-]$/, "").trim();
    const prev = drBest.get(bypass.toLowerCase());
    if (!prev || row.value > prev.amount) drBest.set(bypass.toLowerCase(), { amount: row.value, bypass, source: row.source || "Modifier", derived: true });
  }
  for (const row of drBest.values()) attrs.dr.push(row);

  for (const [key, type] of Object.entries(ENERGY)) {
    if (totals[key]) attrs.energy.resist[type] = Math.max(n(attrs.energy.resist[type]), totals[key]);
  }
  if (totals.fortification) attrs.fortification = Math.min(100, Math.max(n(attrs.fortification), totals.fortification));
  if (totals.concealment) attrs.combat.concealment = Math.min(100, Math.max(n(attrs.combat.concealment), totals.concealment));
  attrs.fastHealing = Math.max(n(attrs.fastHealing), n(totals.fastHealing));
  attrs.regeneration = Math.max(n(attrs.regeneration), n(totals.regeneration));
  if (totals.regeneration) {
    const best = gathered.active.filter((r) => r.key === "regeneration").sort((a, b) => b.value - a.value)[0];
    attrs.regenerationBypass = best?.note || attrs.regenerationBypass || "";
  }
  const senses = system.traits?.senses;
  if (senses && totals.darkvision) senses.darkvision = Math.max(n(senses.darkvision), totals.darkvision);
  return totals;
}

/** Caster level and DC changes, applied once the spellcasting summary exists. */
export function applySpellChanges(system) {
  const t = system.attributes?.changeTotals || {};
  system.attributes.spellPenetrationBonus = n(t.spellPenetration);
  for (const row of system.spellcasting?.summary || []) {
    if (t.casterLevel && n(row.casterLevel) > 0) row.casterLevel = Math.max(0, n(row.casterLevel) + t.casterLevel);
    if (t.spellDc) {
      for (const slot of [...(row.perDay || []), ...(row.domainPerDay || [])]) slot.dc = n(slot.dc) + t.spellDc;
    }
  }
}

const GUARDED = [
  "attributes.sr.value",
  "attributes.fortification",
  "attributes.fastHealing",
  "attributes.regeneration",
  "attributes.regenerationBypass",
  "attributes.combat.concealment",
  "traits.senses.darkvision",
  "traits.senses.blindsense",
  "traits.senses.blindsight",
  "traits.senses.tremorsense",
  "traits.senses.lowLightVision",
  "traits.senses.scent",
  ...Object.values(ENERGY).flatMap((t) => [`attributes.energy.resist.${t}`, `attributes.energy.immune.${t}`, `attributes.energy.vulnerable.${t}`]),
];
const get = (o, path) => path.split(".").reduce((v, k) => v?.[k], o);

/**
 * Drop form values that only echo a derived overlay (temporary resistance, DR from a buff),
 * so saving the sheet does not make them permanent.
 */
export function stripDerivedFormValues(formSystem, source, prepared) {
  if (!formSystem || !source || !prepared) return formSystem;
  for (const path of GUARDED) {
    const submitted = get(formSystem, path);
    if (submitted === undefined) continue;
    const shown = get(prepared, path);
    const stored = get(source, path);
    const norm = (v) => (v === undefined || v === null || v === "" || v === false ? "0" : String(v));
    if (norm(shown) === norm(stored) || norm(submitted) !== norm(shown)) continue;
    const parts = path.split(".");
    const parent = get(formSystem, parts.slice(0, -1).join("."));
    delete parent[parts.at(-1)];
  }
  const rows = formSystem.attributes?.dr;
  if (Array.isArray(rows)) {
    const shown = Array.isArray(prepared.attributes?.dr) ? prepared.attributes.dr : [];
    const stored = Array.isArray(source.attributes?.dr) ? source.attributes.dr : [];
    formSystem.attributes.dr = rows.flatMap((row, i) => {
      const was = shown[i];
      if (!was?.source || i < stored.length) return [row];
      const same = n(row.amount) === n(was.amount) && String(row.bypass || "") === String(was.bypass || "");
      return same ? [] : [row];
    });
  }
  return formSystem;
}

/** Stored DR rows only. */
export function storedDrRows(actor) {
  const raw = actor?._source?.system?.attributes?.dr ?? actor?.system?.attributes?.dr;
  return Array.isArray(raw) ? raw.filter((r) => !r?.derived).map((r) => ({ ...r })) : [];
}

/** Total of the temporary max-HP adjustments requested during preparation. */
export function hpAdjustmentTotal(system) {
  return Object.values(system?.attributes?.hp?.adjustments || {}).reduce((s, v) => s + n(v), 0);
}

/** Patch that brings stored HP in line with the requested adjustments, or null. */
export function hpAdjustmentPatch(system, applied) {
  const hp = system?.attributes?.hp;
  if (!hp) return null;
  const want = hpAdjustmentTotal(system);
  const delta = want - n(applied);
  if (!delta) return null;
  const max = Math.max(0, n(hp.max) + delta);
  const actual = max - n(hp.max);
  return {
    "system.attributes.hp.max": max,
    "system.attributes.hp.value": Math.min(max, n(hp.value) + actual),
    "flags.cts-dnd-35.hpAdjustApplied": n(applied) + actual,
  };
}
