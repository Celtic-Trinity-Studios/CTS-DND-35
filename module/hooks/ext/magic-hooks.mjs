/** Foundry hooks for magic. See ../rules-hooks.mjs. */
import { wardLog } from "../../helpers/ext/magic-ext.mjs";
import { preparedCount } from "../../helpers/magic-casting.mjs";
import { spellKey } from "../../helpers/magic-meta.mjs";
import { activeMagicBuffs, creatureType, magicSpec } from "../../helpers/magic-resolve.mjs";
import { addGmTool, onRulesEvent, overrideGmTool } from "../../helpers/rules-shared.mjs";
import { resolveSpellAutomation } from "../../helpers/spell-automation.mjs";
import { resolveEnergyDamage } from "../../helpers/damage-breakdown.mjs";
import { esc, isActiveGm, onActorSheet, onTurnStart, postCard, rollSave } from "../../utils/rules-actions.mjs";
import { actorFromUuid, deathThreshold, isDead, para, serial, setHp } from "../../utils/world-common.mjs";
import { applyDamageToTarget } from "../../utils/combat-damage.mjs";
import { spendPreparedPatch } from "../../utils/magic-cast.mjs";
import { applyExtraEffects, endTimed, setBuffFx, timedList } from "../../utils/magic-effects.mjs";
import { breakOnAttack, dropBuff, editActor, resolveCast, rollAmount } from "../../utils/magic-runtime.mjs";
import { activeSummons, dismissSummon, expireSummons, gmSummon } from "../../utils/magic-special.mjs";
import { addMagicPanels } from "../../utils/magic-ui.mjs";
import { getActiveSpellAreas, tokensInSquares } from "../spell-areas.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const guard = (fn) => (...a) => Promise.resolve().then(() => fn(...a)).catch((err) => console.error("CTS 3.5e SRD | magic hook failed", err));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (lines) => lines.map((l) => (/^<div/.test(l) ? l : `<p>${l}</p>`)).join("");

async function hurt(actor, amount, type, label) {
  const n = int(resolveEnergyDamage({ rolled: amount, damageType: type || "", energy: actor.system?.attributes?.energy ?? {} }).finalAmount);
  if (n > 0) await applyDamageToTarget(actor, { amount: n, damageType: type || "", attackName: label });
  return n;
}

/* ---------------- Persistent areas ---------------- */

const zoneOf = (rec) => magicSpec(spellKey(rec.spellName), Math.max(1, int(rec.casterLevel)))?.zone || null;

function zoneSpell(rec) {
  return { name: rec.spellName, type: "spell", system: { school: rec.school, spellLevel: rec.spellLevel, metamagic: rec.metamagic || {}, srdName: rec.spellName } };
}

async function triggerZone(rec, token, scale = 1) {
  const caster = await actorFromUuid(rec.casterActorUuid);
  const cl = Math.max(1, int(rec.casterLevel));
  const spell = zoneSpell(rec);
  const owned = caster?.items?.get?.(rec.spellId);
  if (owned?.system?.derived) spell.system.derived = { spellPenetration: owned.system.derived.spellPenetration };
  const casterToken = globalThis.canvas?.tokens?.get?.(rec.casterTokenId) ?? null;
  const dc = rec.saveDc ?? owned?.system?.derived?.dc ?? null;
  const res = await resolveCast({ spell, caster, casterToken, targets: [{ actor: token.actor, token }], casterLevel: cl, saveDc: dc, hasArea: true, magic: { gate: true, zone: rec.id, scale } });
  if (res.lines.some((l) => l.includes("<li>"))) await postCard(caster, rec.spellName, wrap(res.lines), res.rolls);
}

function alreadyHeld(rec, actor, zone) {
  if (zone.repeatHeld) return false;
  const key = spellKey(rec.spellName);
  if (timedList(actor).some((t) => t.kind === "cond" && t.key === key && actor.system.details.status.conditions?.[t.cond])) return true;
  const plan = resolveSpellAutomation(zoneSpell(rec), Math.max(1, int(rec.casterLevel)));
  return Boolean(plan?.conditions?.length) && !plan.damage && plan.conditions.every((c) => actor.system.details.status.conditions?.[c]);
}

const inside = (rec, doc, x = doc.x, y = doc.y) => tokensInSquares(rec.squares, [{ actor: doc.actor, x, y, width: doc.width, height: doc.height }]).length > 0;

function squaresCrossed(rec, doc, from, to) {
  const g = doc.parent?.grid?.size || 100;
  const set = new Set(rec.squares.map((s) => `${s.gx},${s.gy}`));
  const [x0, y0, x1, y1] = [from.x, from.y, to.x, to.y].map((v) => Math.floor(v / g));
  const steps = Math.min(100, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
  let n = 0;
  for (let i = 1; i <= steps; i++) if (set.has(`${Math.round(x0 + ((x1 - x0) * i) / steps)},${Math.round(y0 + ((y1 - y0) * i) / steps)}`)) n++;
  return n;
}

async function onMove(doc, from, to) {
  const actor = doc.actor;
  if (!actor || isDead(actor)) return;
  for (const rec of getActiveSpellAreas(doc.parent)) {
    const zone = zoneOf(rec);
    if (!zone) continue;
    const was = inside(rec, doc, from.x, from.y);
    const now = inside(rec, doc, to.x, to.y);
    const crossed = squaresCrossed(rec, doc, from, to);
    if (zone.aura && !now) for (const b of activeMagicBuffs(actor)) if (b.zone === rec.id) await b.item.delete();
    if (zone.perSquare ? crossed > 0 : zone.move ? now || crossed > 0 : zone.enter && now && !was) {
      if (alreadyHeld(rec, actor, zone)) continue;
      await triggerZone(rec, doc.object ?? doc, zone.perSquare ? crossed : 1);
    }
  }
}

async function sweepAuras(scene) {
  const live = new Set(getActiveSpellAreas(scene).map((a) => a.id));
  for (const t of scene.tokens ?? []) {
    if (!t.actor) continue;
    for (const b of activeMagicBuffs(t.actor)) if (b.zone && !live.has(b.zone)) await b.item.delete();
  }
}

/* ---------------- Turns ---------------- */

async function loseTopSpell(actor) {
  const prepared = [...actor.items].filter((i) => i.type === "spell" && i.system?.derived?.preparation === "prepared" && preparedCount(i) > 0)
    .sort((a, b) => int(b.system.spellLevel) - int(a.system.spellLevel))[0];
  if (prepared) { await prepared.update(spendPreparedPatch(prepared, preparedCount(prepared))); return `loses ${esc(prepared.name)}`; }
  for (const row of actor.system.spellcasting?.summary || []) {
    if (row.preparation !== "spontaneous") continue;
    const slot = [...(row.perDay || [])].reverse().find((s) => int(s.remaining) > 0);
    if (!slot) continue;
    const stored = foundry.utils.deepClone(actor.system.spellcasting.classes?.[row.key] || {});
    stored.expended = { ...(stored.expended || {}), [slot.level]: int(stored.expended?.[slot.level]) + 1 };
    await actor.update({ [`system.spellcasting.classes.${row.key}`]: stored });
    return `loses a level ${slot.level} spell slot`;
  }
  return "has no spells left to lose";
}

async function turnStart(actor, combat) {
  // Let the combat tracker finish counting conditions down first.
  await wait(600);
  const lines = [];
  const rolls = [];
  const name = esc(actor.name);
  for (const b of activeMagicBuffs(actor)) {
    if (b.dot) {
      const n = await hurt(actor, await rollAmount(b.dot.formula, rolls, { ...b.dot }), b.dot.damageType, b.item.name);
      lines.push(`${esc(b.item.name)}: ${name} takes <strong>${n}</strong> ${esc(b.dot.damageType)} damage.`);
    }
    if (b.fx.discord) lines.push(`${esc(b.item.name)}: ${name} ${Math.random() < 0.5 ? "<strong>attacks the nearest creature</strong>" : "acts normally"}.`);
    if (b.fx.spellWorm) lines.push(`${esc(b.item.name)}: ${name} ${await loseTopSpell(actor)}.`);
    if (b.resave && b.dc != null && !b.linked) {
      const s = await rollSave(actor, b.resave, b.dc, 0, b.tags || []);
      rolls.push(s.roll);
      if (s.success) await b.item.delete();
      lines.push(`${esc(b.item.name)}: ${s.text}${s.success ? " — the effect ends." : ""}`);
    }
  }
  const tried = new Set();
  for (const t of timedList(actor)) {
    if (!t.resave || t.dc == null || tried.has(t.key) || !actor.system.details.status.conditions?.[t.cond]) continue;
    tried.add(t.key);
    const s = await rollSave(actor, t.resave, t.dc, 0, t.tags || []);
    rolls.push(s.roll);
    if (s.success) {
      await endTimed(actor, (x) => x.key === t.key);
      for (const b of activeMagicBuffs(actor)) if (b.key === t.key) await b.item.delete();
    }
    lines.push(`${esc(t.name)}: ${s.text}${s.success ? " — the effect ends." : ""}`);
  }
  if (lines.length) await postCard(actor, "Ongoing spells", para(lines), rolls);

  const doc = combat.combatant?.token;
  if (!doc?.actor) return;
  for (const rec of getActiveSpellAreas(doc.parent)) {
    const zone = zoneOf(rec);
    if (!zone?.turn || !inside(rec, doc) || alreadyHeld(rec, actor, zone)) continue;
    await triggerZone(rec, doc.object ?? doc);
  }
}

/* ---------------- Attacks and damage ---------------- */

async function refund(actor, amount) {
  if (amount > 0) await setHp(actor, Math.min(int(actor.system.attributes.hp.max), int(actor.system.attributes.hp.value) + amount));
}

async function onAttack({ attacker, target, attack, derived, hit, damage, origin }) {
  if (!attacker) return;
  for (const b of activeMagicBuffs(attacker)) if (b.fx.oneShot) await dropBuff(attacker, b);
  await breakOnAttack(attacker);
  if (!target || target.uuid === attacker.uuid) return;
  const ranged = Boolean(attack?.mode?.isRanged);
  const dealt = hit ? int(damage) : 0;
  const applied = origin !== "sheet" && !attack?.nonlethal;
  const lines = [];
  const rolls = [];
  let negated = false;
  const undo = async (why) => {
    negated = true;
    if (applied) await refund(target, dealt);
    lines.push(`${esc(attacker.name)}'s attack on ${esc(target.name)} fails: ${why}.${dealt && applied ? ` ${dealt} damage undone.` : ""}`);
  };
  for (const b of activeMagicBuffs(target)) {
    const f = b.fx;
    if (f.oneShotDefend) await dropBuff(target, b);
    if (f.sanctuary) {
      const s = await rollSave(attacker, "will", b.dc ?? 12, 0, ["spell", "abjuration"]);
      rolls.push(s.roll);
      if (!s.success) await undo(`${esc(b.item.name)} (${s.text})`); else lines.push(`${esc(b.item.name)}: ${s.text}.`);
    }
    if (!negated && f.hiddenFrom && creatureType(attacker) === f.hiddenFrom) {
      const smart = f.hiddenFrom === "undead" && int(attacker.system?.abilities?.int?.value) > 0;
      const s = smart ? await rollSave(attacker, "will", b.dc ?? 12, 0, ["spell"]) : null;
      if (s) rolls.push(s.roll);
      if (!s?.success) await undo(esc(b.item.name));
    }
    if (!negated && hit && ranged && f.rangedConcealment && Math.random() * 100 < f.rangedConcealment) await undo(`${esc(b.item.name)} (${f.rangedConcealment}% miss chance)`);
    if (!negated && ranged && f.rangedOnly && dealt > 0 && !derived?.magic && !(derived?.bypass || []).includes("magic")) {
      const n = Math.min(10, dealt, int(f.absorb));
      if (applied) await refund(target, n);
      lines.push(`${esc(b.item.name)} absorbs <strong>${n}</strong> damage.`);
      if (int(f.absorb) - n <= 0) await dropBuff(target, b); else await editActor(target, { op: "fx", id: b.item.id, fx: { absorb: int(f.absorb) - n } });
    }
    if (!negated && hit && !ranged && f.retaliate) {
      const n = await hurt(attacker, await rollAmount(f.retaliate.formula, rolls), f.retaliate.type, b.item.name);
      lines.push(`${esc(b.item.name)} burns ${esc(attacker.name)} for <strong>${n}</strong> ${esc(f.retaliate.type)} damage.`);
    }
    if (int(f.images) > 0 && !hit && Math.random() * 100 < (100 * int(f.images)) / (int(f.images) + 1)) {
      const n = int(f.images) - 1;
      if (n <= 0) await dropBuff(target, b); else await editActor(target, { op: "fx", id: b.item.id, fx: { images: n } });
      lines.push(`An image of ${esc(target.name)} is destroyed (${n} left).`);
    }
  }
  if (hit && !negated) {
    for (const r of derived?.onHit || []) {
      if (r.kind !== "magic-slay" || creatureType(target) !== r.vs) continue;
      const s = await rollSave(target, r.save, r.dc, 0, ["spell"]);
      rolls.push(s.roll);
      if (!s.success) await editActor(target, { op: "slay" });
      lines.push(`${esc(r.label)}: ${s.text}${s.success ? "" : ` — ${esc(target.name)} is <strong>destroyed</strong>`}.`);
    }
  }
  if (lines.length) await postCard(target, "Spell defenses", para(lines), rolls);
}

async function onDamage({ actor, amount, nextHp }) {
  const log = wardLog.get(actor) || [];
  wardLog.delete(actor);
  for (const l of log) {
    const b = activeMagicBuffs(actor).find((x) => x.item.id === l.id);
    if (!b) continue;
    if (l.kind === "ward") {
      const n = int(b.fx.ward.amount) - l.used;
      if (n <= 0) await b.item.delete(); else await setBuffFx(b.item, { ward: { ...b.fx.ward, amount: n } });
    } else if (l.kind === "absorb") {
      const n = int(b.fx.absorb) - l.used;
      if (n <= 0) await b.item.delete(); else await setBuffFx(b.item, { absorb: n });
    } else if (l.kind === "share") {
      const to = await actorFromUuid(l.to);
      if (to) await applyDamageToTarget(to, { amount: l.used, attackName: b.item.name });
    }
  }
  if (amount > 0) {
    const woke = await endTimed(actor, (t) => t.wake);
    if (woke.length) await postCard(actor, woke[0].name, `<p>${esc(actor.name)} wakes up.</p>`);
  }
  if (nextHp <= deathThreshold(actor) || isDead(actor)) await revive(actor);
}

async function revive(actor) {
  const b = activeMagicBuffs(actor).find((x) => x.fx.contingent);
  if (!b) return;
  await b.item.delete();
  await actor.update({ "system.details.status.conditions.dead": true });
  const out = [];
  await applyExtraEffects(actor, { magic: { cure: { raise: "full" } } }, out);
  await postCard(actor, b.item.name, `<p>${esc(actor.name)} ${out.join(", ")}.</p>`);
}

export function register() {
  onActorSheet(addMagicPanels);
  onTurnStart((actor, combat) => serial(`magic:${actor.uuid}`, () => turnStart(actor, combat)));
  onRulesEvent("attackResolved", onAttack);
  onRulesEvent("damageApplied", onDamage);
  overrideGmTool("create-summon", () => gmSummon());
  addGmTool("Dismiss all summons", async () => { for (const a of activeSummons()) await dismissSummon(a); }, "Remove every summoned creature");

  Hooks.on("updateWorldTime", guard(async (t) => { if (isActiveGm()) await serial("magic:summons", () => expireSummons(t)); }));
  Hooks.on("moveToken", guard(async (doc, movement) => {
    const from = movement?.origin;
    if (!from || movement.method === "undo" || !isActiveGm() || !doc.actor || !getActiveSpellAreas(doc.parent).length) return;
    const to = movement.destination || doc._source || doc;
    await serial(`magic:${doc.actor.uuid}`, () => onMove(doc, { x: from.x, y: from.y }, { x: to.x, y: to.y }));
  }));
  Hooks.on("updateScene", guard(async (scene, change) => {
    if (isActiveGm() && change.flags?.["cts-dnd-35"]?.spellAreas) await sweepAuras(scene);
  }));
}

export async function ready() {
  if (isActiveGm()) await expireSummons();
}
