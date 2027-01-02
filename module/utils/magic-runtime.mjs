/**
 * Resolves a cast spell against each target: attacks, spell resistance,
 * immunities, saving throws, and the resulting effects.
 */

import { creatureIsPartySide, resolveSpellAutomation, spellSkipsPartyDebuff } from "../helpers/spell-automation.mjs";
import {
  activeMagicBuffs, conditionImmunity, energyPatch, limitTargets, magicFx, maximizedFormula, metamagicTotal,
  patchPlan, saveOutcome, skipReason, spellBlock, spellLevelOf, spellResistanceAgainst,
  spellTags, splitDamage, subPlan, targetFacts, touchAttackBonus,
} from "../helpers/magic-resolve.mjs";
import { srdSpell } from "../helpers/magic-meta.mjs";
import { describeDamageRoll } from "../helpers/damage-breakdown.mjs";
import { rollMissChance } from "../helpers/combat-attack-mods.mjs";
import { chatButton, esc, onChatAction, promptFields, postCard, registerGmAction, rollD20, rollFormula, rollSave, runGmAction } from "./rules-actions.mjs";
import { actorFromUuid, isDead } from "./world-common.mjs";
import { liveMatchup, tokenOf } from "./combat-actions.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { applyExtraEffects, endTimed, fmtRounds, setBuffFx, timedList } from "./magic-effects.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const warn = (m) => globalThis.ui?.notifications?.warn(m);

let engine = null;
/** The spell automation hook supplies its apply and remove dispatchers. */
export function bindEngine(e) { engine = e; }
export async function getEngine() {
  if (!engine) await import("../hooks/spell-automation.mjs");
  return engine;
}

/* ---------------- Small edits on other actors ---------------- */

async function edit({ uuid, op, id, fx, pred }) {
  const actor = await actorFromUuid(uuid);
  if (!actor) return { ok: false };
  const item = id ? actor.items.get(id) : null;
  if (op === "remove" && item?.type === "buff" && item.flags?.["cts-dnd-35"]?.magic) await item.delete();
  if (op === "fx" && item?.type === "buff") await setBuffFx(item, fx);
  if (op === "slay") await applyExtraEffects(actor, { magic: { kill: true } }, []);
  if (op === "end") await endTimed(actor, (t) => (pred.flag ? t[pred.flag] : t.key === pred.key));
  if (op === "break") {
    for (const b of activeMagicBuffs(actor)) if (b.breaksOnAttack || b.fx.breaksOnAttack) await b.item.delete();
    await endTimed(actor, (t) => t.breaksOnAttack);
  }
  return { ok: true };
}
registerGmAction("magicEdit", edit);
export const editActor = (actor, data) => (actor.isOwner ? edit({ uuid: actor.uuid, ...data }) : runGmAction("magicEdit", { uuid: actor.uuid, ...data }));
export const dropBuff = (actor, b) => editActor(actor, { op: "remove", id: b.item.id });

export async function breakOnAttack(actor) {
  if (!actor) return;
  if (activeMagicBuffs(actor).some((b) => b.breaksOnAttack || b.fx.breaksOnAttack) || timedList(actor).some((t) => t.breaksOnAttack)) {
    await editActor(actor, { op: "break" });
  }
}

/* ---------------- Rolling ---------------- */

async function roll(formula, rolls, mods = {}) {
  const f = String(formula ?? "0").trim() || "0";
  if (/^-?\d+$/.test(f)) return Math.max(0, int(f));
  try {
    const r = await rollFormula(f);
    if (r.roll) rolls?.push(r.roll);
    const max = mods.maximized ? (await rollFormula(maximizedFormula(f))).total : null;
    if (mods.out) mods.out.detail = describeDamageRoll(r.roll, { formula: f, total: r.total });
    return metamagicTotal(f, r.total, mods, max);
  } catch (err) {
    console.warn(`CTS 3.5e SRD | Could not roll "${f}"`, err);
    return 0;
  }
}
export const rollAmount = roll;

async function rollRounds(v, plan, rolls) {
  if (v == null) return plan.durationRounds || 0;
  if (typeof v === "number") return v > 0 ? v * (plan.magic?.extended ? 2 : 1) : 0;
  return (await roll(v, rolls)) * (plan.magic?.extended ? 2 : 1);
}

const modsOf = (plan) => ({ empowered: Boolean(plan.damage?.empowered ?? plan.heal?.empowered ?? plan.magic?.empowered), maximized: Boolean(plan.magic?.maximized) });

async function rollDamage(dmg, plan, rolls) {
  const mods = modsOf(plan);
  const out = {};
  let parts;
  if (dmg.parts?.length) {
    parts = [];
    for (const p of dmg.parts) parts.push({ damageType: p.damageType, amount: await roll(p.formula, rolls, mods) });
    out.detail = dmg.parts.map((p) => `${p.formula} ${p.damageType}`).join(" + ");
  } else {
    const total = await roll(dmg.formula, rolls, { ...mods, out });
    parts = dmg.split ? splitDamage(total, dmg.split) : [{ damageType: dmg.damageType, amount: total }];
  }
  return { parts, total: parts.reduce((s, p) => s + p.amount, 0), detail: out.detail || dmg.formula };
}

const dmgLabel = (d) => (d.parts.length > 1 ? d.parts.map((p) => `${p.amount} ${esc(p.damageType)}`).join(" + ") : esc(d.parts[0]?.damageType || ""));

/* ---------------- Attacks and resistance ---------------- */

export async function spellAttack(caster, target, mode, { base = null, bonus = 0, weapon = false, damageType = "", casterToken = null, targetToken = null, rolls = [], canCrit = false } = {}) {
  const isRanged = mode === "ranged";
  const attack = { mode: { isRanged, isTouch: !weapon }, derived: { magic: true }, damageType };
  const m = liveMatchup(caster, target, attack, { attackerToken: casterToken, targetToken });
  const mod = touchAttackBonus(caster, mode, { base, bonus }) + int(m.attackMod);
  const r = await rollD20(mod);
  rolls.push(r.roll);
  const ac = m.defense?.ac ?? 10;
  let hit = r.natural === 20 || (r.natural !== 1 && r.total >= ac);
  let why = "";
  if (hit && m.missChance && rollMissChance(m.missChance, { reroll: m.blindFight }).missed) { hit = false; why = " (concealment)"; }
  if (hit && m.incorporeal && rollMissChance(m.incorporeal).missed) { hit = false; why = " (incorporeal)"; }
  let crit = false;
  if (hit && canCrit && r.natural === 20 && !m.defense?.critImmune) {
    const c = await rollD20(mod);
    rolls.push(c.roll);
    crit = c.natural === 20 || (c.natural !== 1 && c.total >= ac);
  }
  const one = magicFx(caster, "oneShot");
  if (one && base == null) await dropBuff(caster, one);
  const show = globalThis.game?.user?.isGM || target.isOwner;
  const label = weapon ? "Attack" : isRanged ? "Ranged touch" : "Melee touch";
  const notes = m.notes?.length ? ` <small>(${esc(m.notes.join(", "))})</small>` : "";
  return { hit, crit, text: `${label} <strong>${r.total}</strong>${show ? ` vs AC ${ac}` : ""}: ${crit ? "<strong>critical hit</strong>" : hit ? "hit" : `miss${why}`}${notes}` };
}

async function save(target, key, dc, extra, tags, rolls) {
  const s = await rollSave(target, key, dc, extra, tags);
  rolls.push(s.roll);
  const one = magicFx(target, "oneShotSave");
  if (one) await dropBuff(target, one);
  return s;
}

/* ---------------- Building payloads ---------------- */

async function rollFx(fx, target, rolls) {
  const out = structuredClone(fx || {});
  for (const k of ["images", "turning"]) if (typeof out[k] === "string") out[k] = await roll(out[k], rolls);
  return out;
}

async function buildPayload(ctx, plan, target, { damage = null, effects = true } = {}) {
  const m = plan.magic || {};
  const rolls = ctx.rolls;
  const mods = modsOf(plan);
  const areaId = ctx.zone || ctx.opts.areaId || "";
  const aura = Boolean(m.zone?.aura && areaId);
  const rounds = aura ? int(m.baseRounds) : await rollRounds(m.rounds, plan, rolls);
  const p = {
    spellName: ctx.plan.spellName,
    casterName: ctx.casterToken?.name || ctx.caster?.name || "Caster",
    casterActorUuid: ctx.caster?.uuid ?? null,
    casterActorId: ctx.caster?.id ?? null,
    casterTokenId: ctx.casterToken?.id ?? null,
    createdRound: globalThis.game?.combat?.started ? game.combat.round : null,
    buff: null, conditions: [], damage: null, heal: null, tempHp: null,
    notes: [...(plan.notes || [])],
    magic: {
      key: m.key || plan.spellKey, cl: plan.casterLevel, dc: ctx.dc, level: ctx.level, rounds, condRounds: {},
      breaksOnAttack: Boolean(m.breaksOnAttack), wakeOnDamage: Boolean(m.wakeOnDamage),
      resave: m.resave && ctx.dc != null ? plan.save.ability || "will" : "",
      tags: m.resave ? spellTags(plan, ctx.caster) : [], zone: aura ? areaId : "",
    },
  };
  const blocked = [];
  if (damage) {
    let parts = damage.parts.map((x) => ({ ...x }));
    if (m.minHp != null) {
      const hp = target.system?.attributes?.hp || {};
      const temp = int(hp.temp) + (hp.tempSources || []).reduce((s, r) => s + int(r.amount), 0);
      let room = Math.max(0, int(hp.value) - int(m.minHp)) + temp;
      parts = parts.map((x) => { const a = Math.min(x.amount, room); room -= a; return { ...x, amount: a }; });
    }
    const total = parts.reduce((s, x) => s + x.amount, 0);
    if (total > 0) p.damage = { amount: total, damageType: parts[0].damageType, nonlethal: Boolean(plan.damage?.nonlethal), ...(parts.length > 1 ? { parts } : {}) };
  }
  if (!effects) return { p, blocked };

  if (plan.buff) {
    const b = structuredClone(plan.buff);
    for (const [k, cfg] of Object.entries(b.dynamicModifiers || {})) {
      if (!cfg?.formula) continue;
      let v = (Number(cfg.sign) < 0 ? -1 : 1) * (await roll(cfg.formula, rolls, mods));
      const ab = target.system?.abilities?.[k];
      if (v < 0 && ab) v = -Math.min(-v, Math.max(0, int(ab.effective ?? ab.value) - 1));
      b.modifiers[k] = int(b.modifiers[k]) + v;
    }
    delete b.dynamicModifiers;
    if (b.changes) b.changes = b.changes.map((c) => (c.formula === "@speed" ? { ...c, formula: String(int(target.system?.attributes?.speed?.land?.total) || 30) } : c));
    if (b.fx) {
      b.fx = await rollFx(b.fx, target, rolls);
      if (b.fx.images) p.notes.push(`${b.fx.images} images.`);
      if (b.fx.turning && b.fx.turning < 1000) p.notes.push(`${b.fx.turning} spell levels of turning.`);
    }
    b.durationRounds = rounds > 0 ? rounds : null;
    if (aura) b.durationLabel = "While inside the area";
    else if (typeof m.rounds === "string" || (m.rounds && !plan.durationRounds)) b.durationLabel = fmtRounds(rounds);
    p.buff = b;
  }
  let prev = 0;
  for (const c of plan.conditions || []) {
    const imm = plan.isHostile ? conditionImmunity(target, c, plan) : "";
    if (imm) { blocked.push(`immune to ${imm}`); continue; }
    let spec = m.condRounds?.[c];
    let r = rounds;
    if (spec != null) {
      const add = typeof spec === "string" && spec.startsWith("+");
      if (add) spec = spec.slice(1);
      r = (await rollRounds(spec, plan, rolls)) + (add ? prev : 0);
    }
    prev = r;
    p.conditions.push(c);
    p.magic.condRounds[c] = r;
  }
  if (blocked.length && p.buff && plan.conditions?.length && !p.conditions.length && !m.fx) p.buff = null;
  if (plan.heal) p.heal = { amount: ctx.healFor(plan) ?? (await roll(plan.heal.formula, rolls, mods)) };
  if (plan.tempHp) p.tempHp = { amount: ctx.tempFor(plan) ?? (await roll(plan.tempHp.formula, rolls, mods)), label: plan.tempHp.label };
  if (m.ability?.length) {
    p.magic.ability = [];
    for (const a of m.ability) {
      let n = await roll(a.formula, rolls, mods);
      if (a.halved) n = Math.floor(n / 2);
      p.magic.ability.push({ ab: a.ab, amount: n, drain: Boolean(a.drain) });
    }
  }
  if (m.negLevels) p.magic.negLevels = await roll(m.negLevels, rolls, mods);
  if (m.kill) p.magic.kill = true;
  if (m.affliction) p.magic.affliction = m.affliction;
  if (m.cure) {
    p.magic.cure = { ...m.cure };
    if (m.cure.ability && m.cure.ability !== "all") p.magic.cure.ability = await roll(m.cure.ability, rolls, mods);
  }
  if (m.dot) {
    p.magic.dot = { formula: m.dot.formula, damageType: m.dot.damageType || "", ...mods };
    p.buff = { name: plan.spellName, img: ctx.spell?.img || "icons/svg/acid.svg", modifiers: {}, modifierTypes: {}, durationRounds: int(m.dot.rounds) + 1, durationLabel: `${m.dot.rounds} more rounds`, isDebuff: true };
    p.notes.push(`${m.dot.formula} ${m.dot.damageType || ""} damage each round for ${m.dot.rounds} rounds.`);
  }
  return { p, blocked };
}

const payloadEmpty = (p) => !p.buff && !p.conditions.length && !p.damage && !p.heal && !p.tempHp
  && !["ability", "negLevels", "kill", "affliction", "cure"].some((k) => p.magic[k]);

/* ---------------- Sides ---------------- */

function sideInfo(actor, token) {
  const id = token?.document?.actorId ?? actor?.id;
  const base = (id && globalThis.game?.actors?.get?.(id)) || actor;
  return { type: base?.type ?? "", hasPlayerOwner: Boolean(base?.hasPlayerOwner ?? actor?.hasPlayerOwner), folderName: base?.folder?.name ?? "", disposition: token?.document?.disposition ?? token?.disposition ?? base?.prototypeToken?.disposition };
}
function isFoe(ctx, e) {
  if (e.actor.uuid === ctx.caster?.uuid) return false;
  const a = sideInfo(ctx.caster, ctx.casterToken);
  const b = sideInfo(e.actor, e.token);
  if (creatureIsPartySide(a) || creatureIsPartySide(b)) return creatureIsPartySide(a) !== creatureIsPartySide(b);
  return Number(a.disposition) !== Number(b.disposition);
}

/* ---------------- Per target ---------------- */

function planFor(ctx, e) {
  let plan = ctx.plan;
  if (plan.magic?.foeSpec && isFoe(ctx, e)) plan = patchPlan(plan, { ...plan.magic.foeSpec, modifierTypes: {}, hostile: true, harmless: false, notes: [] });
  const en = energyPatch(plan, e.facts);
  if (en?.skip) return { skip: en.skip };
  if (en) plan = patchPlan(plan, en);
  const by = plan.magic?.byTarget?.(e.facts);
  if (by?.skip) return { skip: by.skip };
  if (by) plan = patchPlan(plan, by);
  const skip = skipReason(e.actor, plan, e.facts);
  return skip ? { skip } : { plan };
}

async function deliver(ctx, e, plan, opts) {
  const { p, blocked } = await buildPayload(ctx, plan, e.actor, opts);
  const bits = [...blocked];
  if (payloadEmpty(p)) return { bits, dealt: 0 };
  const res = await ctx.engine.apply(e.actor, e.token, p);
  if (!res?.ok) return { bits: [`<span class="notes">Could not apply (${esc(res?.error || "unknown error")}).</span>`], dealt: 0 };
  bits.push(...(res.applied || []));
  if (res.buffId && res.targetActorUuid && !ctx.zone && !p.magic.zone) bits.push(`<button type="button" class="cts-spell-auto-btn cts-sa-remove-buff" data-actor-uuid="${esc(res.targetActorUuid)}" data-buff-id="${esc(res.buffId)}" title="Remove this buff">Remove</button>`);
  if (p.buff) ctx.notes.push(`Applied to ${e.name}`);
  if (res.breakdown) ctx.notes.push(`${e.name}: ${res.breakdown}`);
  return { bits, dealt: int(res.dealt) };
}

async function resolveTarget(ctx, e) {
  let { plan } = e;
  let target = e.actor;
  const m = plan.magic || {};
  const bits = [];
  const done = (t) => [...bits, t].filter(Boolean).join(" — ");
  const self = target.uuid === ctx.caster?.uuid;
  const hostile = plan.isHostile && !plan.isHarmless;
  if (m.note) bits.push(esc(m.note));
  if (ctx.zone && plan.buff && activeMagicBuffs(target).some((b) => b.key === m.key)) {
    if (!plan.damage) return "";
    plan = patchPlan(plan, { modifiers: null, changes: null, fx: null, buffOnly: false });
  }

  const block = spellBlock(target, plan, { level: ctx.level, self });
  if (block) return done(esc(block));

  if (hostile && !self && ctx.caster) {
    const sanc = magicFx(target, "sanctuary");
    if (sanc && !ctx.hasArea) {
      const s = await save(ctx.caster, "will", sanc.dc ?? 12, 0, ["spell"], ctx.rolls);
      bits.push(`Sanctuary: ${s.text}`);
      if (!s.success) return done("cannot attack");
    }
  }

  // Attack rolls
  let damage = null;
  const rays = int(m.rays) > 1 && m.rayFormula ? int(e.rays ?? m.rays) : 0;
  const mode = m.touch === "weapon" ? (m.rangedWeapon ? "ranged" : "melee") : m.touch;
  const attacks = Boolean(mode) && hostile && !self && ctx.gate && ctx.caster && !ctx.zone && !(ctx.hasArea && mode === "melee");
  if (attacks || (rays && plan.damage)) {
    const count = rays || 1;
    const parts = [];
    let hits = 0;
    const abil = int(ctx.caster?.system?.abilities?.[ctx.spell?.system?.derived?.ability || "wis"]?.mod);
    for (let i = 0; i < count; i++) {
      let crit = false;
      if (attacks) {
        const base = m.attackBase != null ? int(m.attackBase) + abil : null;
        const a = await spellAttack(ctx.caster, target, mode, { base, bonus: int(m.attackBonus) + (m.touch === "weapon" && base == null && !m.rangedWeapon ? abil - int(ctx.caster.system?.abilities?.str?.mod) : 0), weapon: m.touch === "weapon", damageType: plan.damage?.damageType || "", casterToken: ctx.casterToken, targetToken: e.token, rolls: ctx.rolls, canCrit: Boolean(plan.damage) });
        bits.push(a.text);
        if (!a.hit) continue;
        crit = a.crit;
      }
      hits++;
      if (!plan.damage) continue;
      const spec = rays ? { ...plan.damage, formula: m.rayFormula } : plan.damage;
      const d = await rollDamage(spec, plan, ctx.rolls);
      if (crit) for (const [j, x] of (await rollDamage(spec, plan, ctx.rolls)).parts.entries()) d.parts[j].amount += x.amount;
      for (const x of d.parts) {
        const same = parts.find((y) => y.damageType === x.damageType);
        if (same) same.amount += x.amount; else parts.push({ ...x });
      }
    }
    if (!hits) { ctx.notes.push(`Missed ${e.name}`); return done(""); }
    if (plan.damage) damage = { parts, total: parts.reduce((s, x) => s + x.amount, 0) };
  }

  // Spell resistance
  if (hostile && !self && ctx.gate && m.meta?.sr) {
    const turn = !ctx.hasArea && magicFx(target, "turning");
    if (turn && int(turn.fx.turning) > 0 && ctx.caster) {
      const left = int(turn.fx.turning) - Math.max(1, ctx.level);
      if (left <= 0) await dropBuff(target, turn); else await editActor(target, { op: "fx", id: turn.item.id, fx: { turning: left } });
      bits.push(`turned back on ${esc(ctx.caster.name)}`);
      e = { ...e, actor: ctx.caster, token: ctx.casterToken, facts: targetFacts(ctx.caster, { caster: ctx.caster }) };
      target = ctx.caster;
      const again = planFor(ctx, e);
      if (again.skip) return done(esc(again.skip));
      plan = again.plan;
    }
    const sr = spellResistanceAgainst(target, plan, ctx.caster);
    if (sr > 0) {
      ctx.srRoll ??= await rollD20(ctx.cl + int(ctx.spell?.system?.derived?.spellPenetration));
      if (!ctx.srShown) { ctx.rolls.push(ctx.srRoll.roll); ctx.srShown = true; }
      const show = globalThis.game?.user?.isGM || target.isOwner;
      const ok = ctx.srRoll.total >= sr;
      bits.push(`SR check <strong>${ctx.srRoll.total}</strong>${show ? ` vs ${sr}` : ""}: ${ok ? "penetrated" : "resisted"}`);
      if (!ok) { ctx.notes.push(`${e.name} resisted`); return done(""); }
    }
  }

  if (m.grapple != null) {
    const held = ctx.zone && target.system?.details?.status?.conditions?.grappled;
    if (!held) {
      const bonus = int(m.grapple) + (m.grappleAbility ? int(ctx.caster?.system?.abilities?.[ctx.spell?.system?.derived?.ability || "int"]?.mod) : 0);
      const a = await rollD20(bonus);
      const b = await rollD20(int(target.system?.attributes?.grapple?.total));
      ctx.rolls.push(a.roll, b.roll);
      const win = a.total > b.total;
      bits.push(`Grapple <strong>${a.total}</strong> vs ${b.total}: ${win ? "success" : "failure"}`);
      if (!win) return done("");
    }
  }

  if (!damage && plan.damage) damage = ctx.damageFor(plan) ?? (await rollDamage(plan.damage, plan, ctx.rolls));
  if (damage && m.damageScale != null) {
    const parts = damage.parts.map((x) => ({ ...x, amount: Math.floor(x.amount * m.damageScale) }));
    damage = { parts, total: parts.reduce((s, x) => s + x.amount, 0) };
  }

  const dc = m.fixedDc ?? ctx.dc;
  const tags = spellTags(plan, ctx.caster);
  let out = { damage: damage?.total ?? 0, effects: true, onSave: false };
  if (hostile && dc != null && Number.isFinite(Number(dc))) {
    if (m.preSave) {
      const s = await save(target, m.preSave, dc, int(m.saveMod), tags, ctx.rolls);
      bits.push(s.text);
      if (s.success) { ctx.notes.push(`${e.name} saved`); return done("effect negated."); }
    }
    if (plan.save.ability) {
      const s = await save(target, plan.save.ability, dc, int(m.saveMod), tags, ctx.rolls);
      bits.push(s.text);
      if (s.success) ctx.notes.push(`${e.name} saved`);
      out = saveOutcome(plan, target.system, damage?.total ?? 0, s.success);
      if (out.evaded) bits.push(out.damage ? "improved evasion" : "evasion");
    }
  }
  let final = null;
  if (damage && out.damage > 0) {
    const ratio = damage.total ? out.damage / damage.total : 0;
    final = { parts: damage.parts.map((x) => ({ ...x, amount: Math.floor(x.amount * ratio) })) };
  }

  const results = [];
  let dealt = 0;
  const take = (r) => { results.push(...r.bits); dealt += r.dealt; };
  if (out.effects && m.special) {
    const { resolveTargetSpecial } = await import("./magic-special.mjs");
    results.push(await resolveTargetSpecial(ctx, e, plan));
  } else if (out.effects || final) take(await deliver(ctx, e, plan, { damage: final, effects: out.effects }));
  if (out.onSave) {
    const sub = subPlan(plan, m.onSave);
    if (sub) take(await deliver(ctx, e, sub, { damage: sub.damage ? await rollDamage(sub.damage, sub, ctx.rolls) : null }));
  }
  if (m.always) {
    const sub = subPlan(plan, m.always);
    if (sub) take(await deliver(ctx, e, sub, {}));
  }

  if (m.drainToTemp && dealt > 0 && ctx.caster) {
    const gain = Math.min(dealt, Math.max(0, e.facts.hp + 10));
    const sub = subPlan(plan, { hostile: false, harmless: true, tempHp: { formula: String(gain) }, rounds: 600 });
    if (sub && gain > 0) results.push(...(await deliver(ctx, { actor: ctx.caster, token: ctx.casterToken, name: ctx.caster.name }, sub, {})).bits.map((b) => `${esc(ctx.caster.name)}: ${b}`));
  }
  if (m.casterGain && out.effects && ctx.caster) {
    const g = m.casterGain;
    const sub = subPlan(plan, { hostile: false, harmless: true, tempHp: { formula: g.tempHp }, modifiers: g.modifiers, changes: g.changes, rounds: g.roundsPerHd * e.facts.hd });
    if (sub) results.push(...(await deliver(ctx, { actor: ctx.caster, token: ctx.casterToken, name: ctx.caster.name }, sub, {})).bits.map((b) => `${esc(ctx.caster.name)}: ${b}`));
  }
  if (out.effects || dealt > 0) ctx.affected.push(e);
  if (!results.length && m.marker) return done(out.effects ? "affected." : "effect negated.");
  return done(results.length ? results.join("; ") : out.effects ? (damage ? "no damage." : "no effect.") : "effect negated.");
}

/* ---------------- Entry ---------------- */

export function snapshot(spell) {
  const s = spell.system || {};
  const d = s.derived || {};
  const sys = { school: s.school, source: s.source, casterClass: s.casterClass, spellLevel: s.spellLevel, spellResistance: s.spellResistance, metamagic: s.metamagic, duration: s.duration, range: s.range, save: s.save, saveText: s.saveText, subschool: s.subschool, descriptors: s.descriptors, automation: s.automation, damage: s.damage, srdName: spell.name,
    derived: { saveAbility: d.saveAbility, halfOnSave: d.halfOnSave, empower: d.empower, spellPenetration: d.spellPenetration, ability: d.ability } };
  if (s.automation || !srdSpell(spell.name)) sys.description = typeof s.description === "object" ? s.description?.value : s.description;
  return JSON.parse(JSON.stringify({ name: spell.name, img: spell.img, type: "spell", system: sys }));
}

export async function resolveCast({ spell, caster, casterToken = null, targets = [], casterLevel = 1, saveDc = null, rangeKind = "", hasArea = false, magic = {} }) {
  let plan = resolveSpellAutomation(spell, casterLevel);
  const empty = { enabled: true, lines: [], notes: [], rolls: [], affected: [] };
  if (!plan) return empty;
  const rolls = [];
  const lines = [];
  const notes = [];
  const sys = spell.system || {};
  const ctx = {
    spell, caster, casterToken, plan, cl: plan.casterLevel, dc: saveDc, hasArea, rolls, lines, notes, affected: [],
    level: spellLevelOf(spell), gate: magic.gate ?? (!sys.subsystemsResolved && !plan.magic?.custom && !plan.magic?.meta?.isPower), zone: magic.zone || "", squares: magic.squares || null,
    choice: magic.choice || "", engine: await getEngine(), opts: magic,
  };

  if (plan.magic?.choices?.length) {
    let pick = plan.magic.choices.find((c) => c.id === ctx.choice);
    if (!pick && !ctx.zone) {
      const r = await promptFields(plan.spellName, [{ name: "c", label: "Effect", type: "select", options: plan.magic.choices.map((c) => ({ value: c.id, label: c.label })) }]);
      pick = plan.magic.choices.find((c) => c.id === r?.c);
      if (!pick) return { ...empty, lines: ["No effect chosen."] };
    }
    pick ??= plan.magic.choices[0];
    ctx.choice = pick.id;
    plan = ctx.plan = patchPlan(plan, pick.spec);
    lines.push(`Effect: <strong>${esc(pick.label)}</strong>`);
  }
  const m = plan.magic || {};
  const mods = modsOf(plan);
  const modLabel = `${mods.maximized ? " (maximized)" : ""}${mods.empowered ? " (empowered)" : ""}`;

  if (m.special && ["summon", "dispel", "gear", "roll", "spellImmunity", "polymorph"].includes(m.special.kind) && !m.special.hostile) {
    const { resolveSpecial } = await import("./magic-special.mjs");
    await resolveSpecial(ctx, (targets || []).filter((t) => t?.actor), rangeKind);
    return { enabled: true, lines, notes, rolls, affected: ctx.affected };
  }

  const chatData = () => ({ s: snapshot(spell), c: caster?.uuid || "", cl: ctx.cl, dc: saveDc, ch: ctx.choice, g: ctx.gate });
  let list = (Array.isArray(targets) ? targets : []).filter((t) => t?.actor && t.actor.documentName === "Actor");
  if (m.self && caster) list = [{ actor: caster, token: casterToken }];
  else if (rangeKind === "personal" && caster && (!list.length || (!hasArea && !ctx.zone && !plan.isHostile && !m.custom && !/touch|close|medium|long/i.test(m.meta?.range || "")))) list = [{ actor: caster, token: casterToken }];
  else if (!list.length && plan.isHarmless && caster && !hasArea && !m.custom && /^(touch|personal)/i.test(m.meta?.range || "")) list = [{ actor: caster, token: casterToken }];
  if (m.manual && !magic.manual && ctx.gate) list = [];

  const perTarget = (m.touch && ctx.gate && !ctx.zone && !(hasArea && m.touch === "melee")) || int(m.rays) > 1;
  let baseDamage = null;
  let baseHeal = null;
  let baseTemp = null;
  if (plan.damage && !(perTarget && list.length)) {
    baseDamage = await rollDamage(plan.damage, plan, rolls);
    lines.push(`Spell damage: <strong>${baseDamage.total}</strong> ${dmgLabel(baseDamage)} <small>(${esc(baseDamage.detail)}${modLabel})</small>`);
    notes.push(`Dmg ${baseDamage.total}${plan.damage.damageType ? ` ${plan.damage.damageType}` : ""}`);
  }
  if (plan.heal) {
    baseHeal = await roll(plan.heal.formula, rolls, mods);
    lines.push(`Healing: <strong>${baseHeal}</strong> HP <small>(${esc(plan.heal.formula)}${modLabel})</small>`);
    notes.push(`Heal ${baseHeal}`);
  }
  if (plan.tempHp) {
    baseTemp = await roll(plan.tempHp.formula, rolls, mods);
    lines.push(`Temporary HP: <strong>+${baseTemp}</strong> <small>(${esc(plan.tempHp.formula)})</small>`);
    notes.push(`+${baseTemp} temp HP`);
  }
  ctx.damageFor = (p) => (baseDamage && p.damage?.formula === plan.damage?.formula ? baseDamage : null);
  ctx.healFor = (p) => (baseHeal != null && p.heal?.formula === plan.heal?.formula ? baseHeal : null);
  ctx.tempFor = (p) => (baseTemp != null && p.tempHp?.formula === plan.tempHp?.formula ? baseTemp : null);

  if (m.casterDamage && caster && !magic.manual && !ctx.zone) {
    const n = await roll(m.casterDamage, rolls);
    await applyDamageToTarget(caster, { amount: n, attackName: plan.spellName });
    lines.push(`${esc(caster.name)} takes <strong>${n}</strong> backlash damage.`);
  }

  let skipped = 0;
  if (hasArea && spellSkipsPartyDebuff(plan) && creatureIsPartySide(sideInfo(caster, casterToken))) {
    const before = list.length;
    list = list.filter((e) => !creatureIsPartySide(sideInfo(e.actor, e.token)));
    skipped = before - list.length;
  }

  if (!list.length) {
    if (ctx.zone) return empty;
    const msg = m.manual && !magic.manual && ctx.gate ? "Apply this effect when it triggers."
      : skipped ? "Party members in the area were left unaffected."
        : hasArea ? "No creatures in the spell's area — nothing was applied automatically."
          : "No target selected — nothing was applied automatically.";
    lines.push(`<div class="cts-spell-auto-box">${msg} ${chatButton("magic-apply", "Apply to Selected Token", chatData())}</div>`);
    for (const n of plan.notes || []) lines.push(`<span class="notes">${esc(n)}</span>`);
    return { enabled: true, lines, notes, rolls, affected: [] };
  }

  const rows = [];
  const row = (e, t) => rows.push(`<li><strong>${esc(e.name)}</strong>: ${t}</li>`);
  let entries = [];
  for (const [index, t] of list.entries()) {
    const e = { actor: t.actor, token: t.token ?? null, name: t.token?.name || t.actor.name || "Target" };
    if (isDead(e.actor) && !m.cure?.raise && (hasArea || plan.isHostile)) { if (!hasArea) row(e, "is dead."); continue; }
    e.facts = targetFacts(e.actor, { index, caster, roll8: 1 + Math.floor(Math.random() * 8) });
    const r = planFor(ctx, e);
    if (r.skip) { if (!(ctx.zone && m.zone?.aura) && !(hasArea && m.only && !plan.isHostile)) row(e, `unaffected (${esc(r.skip)}).`); continue; }
    e.plan = r.plan;
    entries.push(e);
  }
  if (m.hdPool != null || m.hpPool != null || m.maxTargets != null) {
    const hdPool = m.hdPool != null ? await roll(m.hdPool, rolls) : null;
    if (hdPool != null) lines.push(`Affects up to <strong>${hdPool}</strong> HD.`);
    const lim = limitTargets(entries, { hdPool, hpPool: m.hpPool ?? null, maxTargets: m.maxTargets ?? null });
    entries = lim.kept;
    for (const e of lim.dropped) row(e, "unaffected (beyond the spell's limit).");
  }
  if (int(m.rays) > 1 && entries.length > 1) {
    entries = entries.slice(0, m.rays);
    entries.forEach((e, i) => { e.rays = Math.floor(m.rays / entries.length) + (i < m.rays % entries.length ? 1 : 0); });
  }
  if (magic.scale > 1) for (const e of entries) if (e.plan.damage) e.plan = patchPlan(e.plan, { damage: { ...e.plan.damage, formula: Array(Math.min(20, magic.scale)).fill(e.plan.damage.formula).join(" + ") } });

  for (const e of entries) {
    try {
      const text = await resolveTarget(ctx, e);
      if (text) row(e, text);
    } catch (err) {
      console.error("CTS 3.5e SRD | spell resolution failed", err);
      row(e, `<span class="notes">Could not apply (${esc(err?.message || err)}).</span>`);
    }
  }
  if (rows.length) {
    const wrap = (r) => `<div class="cts-spell-auto-box"><ul class="cts-spell-auto-list">${r}</ul></div>`;
    // Subsystem callers look for one target's save result per line.
    if (sys.subsystemsResolved) lines.push(...rows.map(wrap)); else lines.push(wrap(rows.join("")));
  }
  if (skipped) lines.push(`<span class="notes">Party members in the area were left unaffected.</span>`);
  if (m.repeat && !magic.manual && !ctx.zone) lines.push(`<div>${chatButton("magic-apply", "Use again on target", { ...chatData(), t: 1 })}</div>`);
  if (!ctx.zone) for (const n of (plan.buff ? plan.notes.slice(0, 1) : plan.notes) || []) lines.push(`<span class="notes">${esc(n)}</span>`);
  return { enabled: true, lines, notes, rolls, affected: ctx.affected, choice: ctx.choice };
}

export function pickedTokens(preferTargets = false) {
  const c = [...(globalThis.canvas?.tokens?.controlled ?? [])].filter((t) => t?.actor);
  const t = [...(globalThis.game?.user?.targets ?? [])].filter((x) => x?.actor);
  return ((preferTargets ? t.length : !c.length) ? t : c).map((x) => ({ actor: x.actor, token: x }));
}

onChatAction("magic-apply", async (d) => {
  const targets = pickedTokens(Boolean(d.t));
  if (!targets.length) return warn("Select or target at least one token first.");
  const caster = await actorFromUuid(d.c);
  const res = await resolveCast({ spell: d.s, caster, casterToken: tokenOf(caster), targets, casterLevel: d.cl, saveDc: d.dc, magic: { gate: d.g, choice: d.ch, manual: true } });
  await postCard(caster, d.s.name, res.lines.map((l) => (/^<div/.test(l) ? l : `<p>${l}</p>`)).join(""), res.rolls);
});

/** Fill in effect data for a spell dropped onto a sheet as a buff. */
export async function prepareBuffPayload(payload, spell, cl, target) {
  const plan = resolveSpellAutomation(spell, cl);
  if (!plan?.magic || !payload.buff) return;
  const m = plan.magic;
  const rounds = await rollRounds(m.rounds, plan, []);
  payload.magic = { key: m.key, cl, dc: spell.system?.derived?.dc ?? null, level: spellLevelOf(spell), rounds, condRounds: {}, breaksOnAttack: Boolean(m.breaksOnAttack), wakeOnDamage: Boolean(m.wakeOnDamage) };
  for (const [c, v] of Object.entries(m.condRounds || {})) payload.magic.condRounds[c] = await rollRounds(String(v).replace(/^\+/, ""), plan, []);
  if (rounds > 0) payload.buff.durationRounds = rounds;
  if (payload.buff.fx) payload.buff.fx = await rollFx(payload.buff.fx, target, []);
  if (payload.buff.changes) payload.buff.changes = payload.buff.changes.map((c) => (c.formula === "@speed" ? { ...c, formula: String(int(target.system?.attributes?.speed?.land?.total) || 30) } : c));
}

/** Apply a sub-effect built by a special handler. */
export async function applySub(ctx, e, plan, sub) {
  const p = subPlan(plan, { hostile: plan.isHostile, harmless: plan.isHarmless, ...sub });
  return p ? (await deliver(ctx, e, p, {})).bits.join("; ") : "";
}
