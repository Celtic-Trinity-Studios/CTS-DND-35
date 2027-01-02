/**
 * Collects every subsystem effect currently active on an actor:
 * buffs, infused gear, stances, soulmelds, vestiges, and psionic features.
 */

import { int, slug, itemsOf, subState, hasExtra, change, ENERGY_TYPES } from "./subsystems-effects.mjs";
import { normalizeItemStatuses } from "./item-status.mjs";
import { activeStanceEffects } from "./martial-effects.mjs";
import { shapedEffects } from "./subsystems-incarnum.mjs";
import { binderEffects, shadowLevel } from "./subsystems-pact.mjs";
import { psionicChanges } from "./subsystems-psionics.mjs";
import { classLevelsForSpecialClasses } from "./special-classes.mjs";

const on = (v) => v === true || v === "true";
const off = (v) => v === false || v === "false";
const idOf = (i) => i?.id ?? i?._id;

/** Effects stored alongside buffs. */
export function buffEffects(actor, system = actor?.system) {
  const fx = subState(system).fx;
  if (!fx) return [];
  const out = [];
  for (const item of itemsOf(actor)) {
    if (item?.type !== "buff" || off(item.system?.active)) continue;
    const key = slug(item.name);
    const row = fx[key];
    if (!row || row.off || row.name !== item.name) continue;
    const keys = Array.isArray(row.keys) ? row.keys : Object.keys(row).filter((k) => k !== "name" && k !== "off");
    const extra = {};
    for (const k of keys) {
      if (row[k] == null) continue;
      const sub = row.nested?.[k];
      extra[k] = Array.isArray(sub) && typeof row[k] === "object" && !Array.isArray(row[k]) ? Object.fromEntries(sub.map((s) => [s, row[k][s]])) : row[k];
    }
    if (hasExtra(extra)) out.push({ name: item.name, key, buff: true, changes: [], extra });
  }
  return out;
}

/** Effects of infusions placed on carried gear. */
export function infusedEffects(actor, system = actor?.system) {
  const inf = subState(system).inf;
  if (!inf) return [];
  const out = [];
  for (const [statusId, row] of Object.entries(inf)) {
    if (!row?.itemId) continue;
    const item = itemsOf(actor).find((i) => idOf(i) === row.itemId);
    if (!item || !normalizeItemStatuses(item.system?.statuses).some((s) => s.id === statusId)) continue;
    if (item.type === "armor" && !on(item.system?.equipped)) continue;
    out.push({ name: row.name, statusId, itemId: item.type === "weapon" ? row.itemId : "", changes: row.changes || [], extra: row.extra || {} });
  }
  return out;
}

const hasStance = (actor) => itemsOf(actor).some((i) => i?.type === "feature" && on(i.system?.active));

/** All active effects. Each row: { name, changes, extra, buff?, key?, itemId?, natural?, dc?, level? }. */
export function collectEffects(actor, system = actor?.system) {
  const st = subState(system);
  const out = [...buffEffects(actor, system), ...infusedEffects(actor, system)];
  if (hasStance(actor)) out.push(...activeStanceEffects(actor, system));
  if (st.psi) {
    const changes = psionicChanges(actor);
    if (changes.length) out.push({ name: "Psionics", changes, extra: {} });
  }
  if (st.crystal) out.push({ name: "Psicrystal", changes: [], extra: { traits: { evasion: true, improvedEvasion: true } } });
  const levels = classLevelsForSpecialClasses({ items: itemsOf(actor) });
  if (levels.incarnate || levels.soulborn || levels.totemist) {
    for (const r of shapedEffects(actor, system)) out.push({ name: r.name, changes: r.fx.changes, extra: r.fx.extra, natural: r.fx.natural, dc: r.dc, level: r.level });
  }
  if (levels.binder) {
    const rows = binderEffects(actor, system) || [];
    const bonus = rows.reduce((s, r) => s + int(r.extra?.vestigeDc), 0);
    const level = levels.binder + int(st.pact?.eblBonus);
    const dc = 10 + Math.floor(level / 2) + int(system.abilities?.cha?.mod) + bonus;
    for (const r of rows) out.push({ name: r.name, changes: r.changes, extra: r.extra, natural: r.natural ? [r.natural] : [], dc, level });
  }
  if (levels.shadowcaster >= 3 && !itemsOf(actor).some((i) => /^umbral sight/i.test(i?.name || ""))) {
    out.push({ name: "Umbral Sight", changes: [change("darkvision", shadowLevel(actor) >= 11 ? 60 : 30)], extra: {} });
  }
  return out;
}

export const isCharging = (system) => system?.attributes?.combat?.posture === "charge" || Boolean(system?.details?.mount?.mounted && system?.details?.mount?.charging);

export function effectChanges(rows, system = null) {
  const out = [];
  for (const r of rows) {
    for (const c of r.changes || []) {
      const row = { ...c, source: c.source || r.name };
      if (row.condition === "vs:charge") {
        if (!isCharging(system)) continue;
        delete row.condition;
      }
      out.push(row);
    }
  }
  return out;
}

/** Natural weapons that should exist on the actor. */
export function wantedGrants(rows) {
  const out = [];
  for (const r of rows) {
    for (const n of r.natural || []) {
      const key = `${slug(r.name)}-${slug(n.name)}`;
      if (!out.some((g) => g.key === key)) out.push({ ...n, key, source: r.name, dc: r.dc, level: r.level });
    }
  }
  return out;
}

export const grantOf = (item) => item?.flags?.["cts-dnd-35"]?.subGrant || null;

/** Whether an effect limited to a scope applies to this weapon. */
export function scopeFits(scope, item) {
  if (!scope) return true;
  const s = item?.system || {};
  const mode = String(s.derived?.monster?.mode || s.weaponSubtype || s.attackType || s.actionType || "melee").toLowerCase();
  const ranged = on(s.thrown) || /ranged|thrown|rwak|rtouch/.test(mode);
  const natural = on(s.natural) || s.weaponType === "natural" || s.weaponType === "unarmed" || /unarmed/i.test(String(item?.name || ""));
  if (scope === "ranged") return ranged;
  if (scope === "melee") return !ranged;
  if (scope === "natural") return natural && !ranged;
  if (scope === "weapon") return !natural && !ranged;
  return true;
}

export const isEnergy = (t) => ENERGY_TYPES.includes(t);

/** How much of a hit each absorbing or softening effect removes. */
export function filterHit(rows, hit) {
  const type = String(hit.damageType || "").toLowerCase();
  const log = [];
  let amount = Math.max(0, int(hit.amount));
  if (!amount) return { amount, log };
  const physical = !type || /bludgeon|pierc|slash/.test(type);
  for (const r of rows) {
    const x = r.extra;
    if (x.invulnerable) { log.push({ name: r.name, used: amount, kind: "block" }); return { amount: 0, log }; }
    if (x.halfFrom?.some((t) => t !== "spell" && type.includes(t))) amount = Math.floor(amount / 2);
  }
  for (const r of rows) {
    const x = r.extra;
    if (!(int(x.absorb) > 0) || !amount) continue;
    if (x.absorbType && !type.includes(x.absorbType)) continue;
    if (x.absorbPhysical && !physical) continue;
    const used = Math.min(int(x.absorb), amount);
    amount -= used;
    log.push({ name: r.name, key: r.key, statusId: r.statusId, used, kind: "absorb", left: x.absorbOnce ? 0 : int(x.absorb) - used });
  }
  for (const r of rows) {
    const l = r.extra.link;
    if (!l?.to?.length || !amount || hit.nonlethal) continue;
    const share = Math.floor(amount * (Number(l.share) || 1));
    if (!share) continue;
    if (l.split) amount -= share;
    log.push({ name: r.name, used: share, kind: "link", to: l.to });
  }
  return { amount, log };
}
