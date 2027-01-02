/** Foundry hooks for subsystems. See ../rules-hooks.mjs. */

import { activeEffects, hitLog, linking } from "../../helpers/ext/subsystems-ext.mjs";
import { wantedGrants, grantOf, scopeFits } from "../../helpers/subsystems-active.mjs";
import { int, subState, itemsOf, change, emptyPlan, ABILITY_LABELS } from "../../helpers/subsystems-effects.mjs";
import { canManifest, psiState, ppMax } from "../../helpers/subsystems-psionics.mjs";
import { creatureTags, onRulesEvent, registerItemUseHandler, savedDamage, actorHitDice } from "../../helpers/rules-shared.mjs";
import { shapedEffects } from "../../helpers/subsystems-incarnum.mjs";
import { classLevelsForSpecialClasses } from "../../helpers/special-classes.mjs";
import { esc, isActiveGm, onActorSheet, onTurnStart, rollSave } from "../../utils/rules-actions.mjs";
import { isSpellShapedManeuver } from "../../helpers/martial-maneuvers.mjs";
import { initiateMartialManeuver } from "../../helpers/martial-maneuver-use.mjs";
import { applyDamageToTarget } from "../../utils/combat-damage.mjs";
import * as R from "../../utils/subsystems-runtime.mjs";
import { manifestPower, renderPsionicsPanel, adjustPP } from "../../utils/subsystems-psionics.mjs";
import { handlesInvocation, useInvocation, renderWarlockPanel } from "../../utils/subsystems-warlock.mjs";
import { renderArtificerPanel } from "../../utils/subsystems-artificer.mjs";
import { crusaderTurn, offerCounters, rememberAttack, clearBoosts, renderMartialPanel } from "../../utils/martial-runtime.mjs";
import { usePactItem, renderIncarnumPanel, renderBinderPanel, renderShadowPanel, renderTruenamerPanel } from "../../utils/subsystems-pact.mjs";

const guard = (fn) => (...a) => Promise.resolve().then(() => fn(...a)).catch((err) => console.error("CTS 3.5e SRD | subsystems hook failed", err));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const entry = (actor) => [{ actor, token: R.tokenOf(actor) }];
const living = (a) => !creatureTags(a).some((t) => t === "undead" || t === "construct");
const PANELS = [renderPsionicsPanel, renderWarlockPanel, renderArtificerPanel, renderMartialPanel, renderIncarnumPanel, renderBinderPanel, renderShadowPanel, renderTruenamerPanel];

async function useItem(item, actor) {
  if (!actor || (item?.type !== "spell" && item?.type !== "feature")) return false;
  if (isSpellShapedManeuver(item)) { await initiateMartialManeuver(actor, item); return true; }
  if (canManifest(actor, item)) { await manifestPower(actor, item); return true; }
  if (handlesInvocation(actor, item)) { await useInvocation(actor, item); return true; }
  return usePactItem(item, actor);
}

/* ---------- granted weapons ---------- */

function grantData(actor, g) {
  const size = actor.system.traits?.size || "med";
  const natural = !g.manufactured && !g.unarmed;
  return {
    name: `${g.name} (${g.source})`, type: "weapon", img: "icons/svg/combat.svg",
    system: {
      description: `<p>Granted by ${esc(g.source)}.${g.count > 1 ? ` ${g.count} attacks.` : ""}</p>`,
      quantity: 1, weight: 0, price: 0, equipped: true, proficient: true,
      weaponType: g.unarmed ? "unarmed" : natural ? "natural" : "martial", natural, weaponSubtype: "melee",
      damageFormula: g.damage, damageType: g.type || "", damage: { parts: [[g.damage, g.type || ""]] },
      damageSize: size, weaponSize: size, enhancement: 0, critRange: 20, critMultiplier: g.mult || 2,
    },
    flags: { "cts-dnd-35": { subGrant: JSON.parse(JSON.stringify(g)) } },
  };
}

const syncing = new Map();
function queueSync(actor) {
  if (!actor?.uuid || actor.pack || (actor.type !== "character" && actor.type !== "npc")) return;
  const l = classLevelsForSpecialClasses({ items: itemsOf(actor) });
  if (!(l.incarnate || l.soulborn || l.totemist || l.binder) && !itemsOf(actor).some(grantOf)) return;
  clearTimeout(syncing.get(actor.uuid));
  syncing.set(actor.uuid, setTimeout(guard(async () => { syncing.delete(actor.uuid); await syncGrants(actor); }), 700));
}

async function syncGrants(actor) {
  const want = wantedGrants(activeEffects(actor));
  const have = itemsOf(actor).filter(grantOf);
  // Soulmeld text may still be loading; keep its weapons until then.
  const pending = have.length > 0 && shapedEffects(actor).some((r) => !r.fx.known);
  const drop = [];
  const updates = [];
  const seen = new Set();
  for (const i of have) {
    const g = grantOf(i);
    if (!g.key) { if (g.buff && !R.hasBuff(actor, g.buff)) drop.push(i.id); continue; }
    const w = want.find((x) => x.key === g.key);
    if (!w || seen.has(g.key)) { if (!pending || w) drop.push(i.id); continue; }
    seen.add(g.key);
    if (i.system.damageFormula !== w.damage) updates.push({ _id: i.id, "system.damageFormula": w.damage, "system.damage.parts": [[w.damage, w.type || ""]] });
  }
  if (drop.length) await actor.deleteEmbeddedDocuments("Item", drop);
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  const add = want.filter((w) => !seen.has(w.key)).map((w) => grantData(actor, w));
  if (add.length) await actor.createEmbeddedDocuments("Item", add);
}

/* ---------- attacks ---------- */

const stackName = (n) => `${n} (stacked)`;
function stackOf(actor, name) {
  const b = itemsOf(actor).find((i) => i.type === "buff" && i.name === stackName(name));
  return int(b?.system?.changes?.[0]?.formula);
}
const setStack = (actor, name, keys, n, type = "", rounds = 0) => R.applyBuff(actor, stackName(name), { changes: keys.map((k) => change(k, n, type)), rounds, caster: actor });

const rends = new Map();
function attackItem(ev) {
  return ev.attack?.item || { name: ev.attack?.name || "", system: { weaponType: ev.attack?.isUnarmedFallback ? "unarmed" : "", weaponSubtype: ev.attack?.mode?.isRanged ? "ranged" : "melee" } };
}

async function onAttack(ev) {
  const { attacker, target, attack, derived, hit, crit } = ev;
  if (!attacker) return;
  rememberAttack(ev);
  const dealt = hit ? int(ev.damage) : 0;
  const ranged = Boolean(attack?.mode?.isRanged);
  const lines = [];
  const rolls = [];
  const item = attackItem(ev);
  const self = target && target.uuid === attacker.uuid;

  if (hit) {
    for (const h of derived?.onHit || []) {
      if (h?.kind !== "sub" || (h.onCrit && !crit)) continue;
      if (h.once && h.buff && !R.hasBuff(attacker, h.buff)) continue;
      if (h.strike && !psiState(attacker).blade?.charged) continue;
      if (h.needs?.length && !(target && h.needs.every((t) => creatureTags(target).includes(t)))) continue;
      if (h.once && h.buff) await R.removeBuff(attacker, h.buff);
      if (h.strike) await R.setSub(attacker, "psi.blade.charged", false);
      if (h.selfDamage) {
        const n = (await R.hurt(attacker, await R.roll(h.selfDamage, rolls), { label: h.label })).amount;
        lines.push(`${esc(h.label)}: ${esc(attacker.name)} takes ${n} damage.`);
        continue;
      }
      if (h.bodyfeeder) {
        const n = Math.floor(dealt / 2);
        if (n > 0) { await R.giveTempHp(attacker, h.label, n); lines.push(`${h.label}: ${esc(attacker.name)} gains ${n} temporary HP.`); }
        continue;
      }
      if (h.mindfeeder) {
        if (target && ppMax(target)) {
          const n = -(await adjustPP(target, -Math.floor(dealt / 2)));
          if (n) lines.push(`${h.label}: ${esc(target.name)} loses ${n} PP, ${esc(attacker.name)} gains ${await adjustPP(attacker, n)}.`);
        }
        continue;
      }
      if (h.poison) {
        if (target && dealt > 0) {
          const { exposeToAffliction } = await import("../../utils/afflictions.mjs");
          const ab = h.poison.ability[0].toUpperCase() + h.poison.ability.slice(1);
          const f = `${h.poison.formula} ${ab}`;
          await exposeToAffliction(target, { name: h.label, kind: "poison", dc: h.dc, initial: f, secondary: f });
        }
        continue;
      }
      if (!h.plan) continue;
      const res = await R.resolvePlan(attacker, emptyPlan(structuredClone(h.plan)), target ? entry(target) : [], { name: h.label, dc: h.dc, level: h.level || actorHitDice(attacker), rolls, noButton: Boolean(target) });
      lines.push(...res.lines.map((l) => (/^<button/.test(l) ? l : `${esc(h.label)}: ${l}`)));
      if (h.siphon && res.affected) {
        const n = Math.min(int(h.siphon), stackOf(attacker, h.label) + 1);
        await setStack(attacker, h.label, ["str"], n, "enhancement", 600);
        lines.push(`${esc(attacker.name)} now has +${n} ${ABILITY_LABELS.str}.`);
      }
    }
  }

  for (const r of activeEffects(attacker)) {
    const x = r.extra;
    if (!hit) break;
    if (x.healOnHit && dealt > 0 && scopeFits(x.scope, item) && (!target || living(target)) && (!x.healVs || (target && creatureTags(target).includes(x.healVs)))) {
      const n = await R.heal(attacker, x.healOnHit === "half" ? Math.floor(dealt / 2) : await R.roll(x.healOnHit, rolls));
      if (n) lines.push(`${esc(r.name)}: ${esc(attacker.name)} heals ${n}.`);
    }
    if (x.onCritStack && crit) {
      const n = stackOf(attacker, r.name) + int(x.onCritStack);
      await setStack(attacker, r.name, ["attack", "damage"], n);
      lines.push(`${esc(r.name)}: +${n} attack and damage.`);
    }
    if (x.rend && target && !ranged) {
      const k = `${attacker.uuid}|${target.uuid}|${r.name}`;
      const rec = rends.get(k) || { hits: 0, attacker, target, name: r.name, table: x.rend, type: attack?.damageType || "", derived };
      rec.hits++;
      clearTimeout(rec.timer);
      rec.timer = setTimeout(guard(() => finishRend(k)), 8000);
      rends.set(k, rec);
    }
  }

  if (target && !self) {
    for (const r of activeEffects(target)) {
      const x = r.extra;
      if (x.oneAttack && r.buff) await R.removeBuff(target, r.name);
      if (x.acOnMiss && !hit) {
        const n = stackOf(target, r.name) + int(x.acOnMiss);
        await setStack(target, r.name, ["dodge"], n, "dodge", 1);
        lines.push(`${esc(r.name)}: ${esc(target.name)} has +${n} AC.`);
      }
      const t = x.retaliate;
      if (t && hit && (!ranged || t.any)) {
        let n = t.max ? Math.min(int(t.max), dealt) : await R.roll(t.formula, rolls);
        let text = "";
        if (n > 0 && t.save) {
          const s = await rollSave(attacker, t.save, int(t.dc) || 10);
          rolls.push(s);
          text = ` (${s.text})`;
          n = savedDamage(attacker.system, n, { save: t.save, saved: s.success, half: true });
        }
        if (n > 0) lines.push(`${esc(r.name)}: ${esc(attacker.name)} takes <strong>${(await R.hurt(attacker, n, { type: t.type, source: target, label: r.name })).amount}</strong> ${t.type ? `${esc(t.type)} ` : ""}damage${text}.`);
        else if (text) lines.push(`${esc(r.name)}: ${esc(attacker.name)} takes no damage${text}.`);
      }
    }
  }
  if (lines.length) await R.card(attacker, attack?.name || "Attack effects", lines, rolls);
  await offerCounters(ev);
}

async function finishRend(k) {
  const rec = rends.get(k);
  if (!rec) return;
  rends.delete(k);
  clearTimeout(rec.timer);
  const best = Object.keys(rec.table).map(int).filter((n) => n <= rec.hits).sort((a, b) => b - a)[0];
  if (!best) return;
  const rolls = [];
  const n = await R.roll(rec.table[best], rolls);
  const res = await R.hurt(rec.target, n, { type: rec.type, source: rec.attacker, label: rec.name, dr: true, derived: { magic: rec.derived?.magic, bypass: rec.derived?.bypass || [] } });
  await R.card(rec.attacker, rec.name, [`${rec.hits} hits rend ${esc(rec.target.name)} for <strong>${res.amount}</strong> damage.`], rolls);
}

/* ---------- damage ---------- */

async function onDamage({ actor }) {
  const log = hitLog.get(actor);
  if (!log) return;
  hitLog.delete(actor);
  const lines = [];
  for (const l of log) {
    if (l.kind === "block") lines.push(`${esc(l.name)}: ${esc(actor.name)} ignores ${l.used} damage.`);
    else if (l.kind === "absorb") {
      lines.push(`${esc(l.name)} absorbs ${l.used} damage${l.left > 0 ? ` (${l.left} left)` : " and ends"}.`);
      if (l.statusId) await R.setSub(actor, `inf.${l.statusId}.extra.absorb`, l.left);
      else if (l.key) { if (l.left > 0) await R.setSub(actor, `fx.${l.key}.absorb`, l.left); else await R.removeBuff(actor, l.name); }
    } else if (l.kind === "link") {
      for (const uuid of l.to) {
        const to = await R.actorFromUuid(uuid);
        if (!to) continue;
        linking.add(to.uuid);
        try { await applyDamageToTarget(to, { amount: l.used, attackName: l.name }); } finally { linking.delete(to.uuid); }
        lines.push(`${esc(l.name)}: ${esc(to.name)} takes ${l.used} damage.`);
      }
    }
  }
  if (lines.length) await R.card(actor, "Damage effects", lines);
}

/* ---------- turns ---------- */

let lastTurn = null;
async function endTurn(actor) {
  for (const [k, rec] of [...rends]) if (rec.attacker.uuid === actor.uuid) await finishRend(k);
  await clearBoosts(actor);
}

async function turnStart(actor, combat) {
  const prev = lastTurn?.combat === combat.id ? lastTurn.actor : null;
  lastTurn = { combat: combat.id, actor };
  if (prev) await endTurn(prev);
  const dots = activeEffects(actor).filter((r) => r.extra.dot?.formula);
  await crusaderTurn(actor);
  if (!dots.length) return;
  await wait(500);
  const lines = [];
  const rolls = [];
  for (const r of dots) {
    const d = r.extra.dot;
    let n = await R.roll(d.formula, rolls);
    let text = "";
    if (d.save && d.dc) {
      const s = await rollSave(actor, d.save, int(d.dc));
      rolls.push(s);
      text = ` (${s.text})`;
      n = savedDamage(actor.system, n, { save: d.save, saved: s.success, half: true });
    }
    const res = await R.hurt(actor, n, { type: d.type, label: r.name });
    lines.push(`${esc(r.name)}: ${esc(actor.name)} takes <strong>${res.amount}</strong> ${d.type ? `${esc(d.type)} ` : ""}damage${text}.`);
  }
  await R.card(actor, "Ongoing damage", lines, rolls);
}

async function combatEnded(combat) {
  if (!isActiveGm()) return;
  lastTurn = null;
  for (const c of combat.combatants ?? []) {
    const a = c.actor;
    if (!a) continue;
    await clearBoosts(a);
    for (const r of activeEffects(a)) if ((r.extra.onCritStack || r.extra.acOnMiss) && R.hasBuff(a, stackName(r.name))) await R.removeBuff(a, stackName(r.name));
    const st = subState(a);
    const patch = {};
    if (st.martial?.granted?.length) patch["system.rules.subsystems.martial.granted"] = [];
    for (const [k, v] of Object.entries(st.cd || {})) if (v) patch[`system.rules.subsystems.cd.${k}`] = 0;
    if (Object.keys(patch).length) await a.update(patch);
  }
}

async function expireSummons() {
  for (const a of [...game.actors]) {
    const s = subState(a).summon;
    if (!s?.rounds) continue;
    if (s.rounds <= 1) { await R.card(a, a.name, [`${esc(a.name)} vanishes.`]); await a.delete(); }
    else await R.setSub(a, "summon.rounds", s.rounds - 1);
  }
}

export function register() {
  registerItemUseHandler(useItem);
  onRulesEvent("attackResolved", onAttack);
  onRulesEvent("damageApplied", onDamage);
  onTurnStart(turnStart);
  onActorSheet((actor, root) => {
    if (actor.type !== "character" && actor.type !== "npc") return;
    for (const fn of PANELS) {
      try { fn(actor, root); } catch (err) { console.error(`CTS 3.5e SRD | ${fn.name} failed`, err); }
    }
    queueSync(actor);
  });
  const mine = (userId) => userId === game.user?.id;
  Hooks.on("updateActor", (actor, changed, _o, userId) => { if (mine(userId) && (changed.system?.incarnum || changed.system?.specialClasses)) queueSync(actor); });
  for (const h of ["createItem", "deleteItem"]) Hooks.on(h, (item, _o, userId) => { if (mine(userId) && !grantOf(item) && ["buff", "class", "feature", "spell"].includes(item.type)) queueSync(item.parent); });
  Hooks.on("updateItem", (item, _c, _o, userId) => { if (mine(userId) && item.type === "class") queueSync(item.parent); });
  Hooks.on("deleteCombat", guard(combatEnded));
  Hooks.on("updateCombat", guard(async (_c, changed, options) => { if (changed.round > 1 && !(options?.direction < 0) && isActiveGm()) await expireSummons(); }));
}
