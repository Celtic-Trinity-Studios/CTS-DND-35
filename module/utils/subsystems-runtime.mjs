/**
 * Runtime side of the subsystem effect plans: targeting, resistance checks,
 * saves, and applying damage, healing, buffs, and conditions.
 */

import {
  esc, rollFormula, rollD20, rollSave, postCard, promptFields, updateAnyActor, applyCondition, clearCondition,
  addBuff, removeBuff, chatButton, onChatAction, spellData, registerGmAction, runGmAction,
} from "./rules-actions.mjs";
import { dealDamage } from "./quick-attack.mjs";
import { applyDamageToTarget, applyHealingToTarget } from "./combat-damage.mjs";
import { actorHitDice, creatureTags, isImmune, savedDamage } from "../helpers/rules-shared.mjs";
import {
  int, slug, SUB, subState, emptyPlan, hasExtra, hasEffect, describeChange, describeExtra, describePlan, formatRounds,
  ABILITY_LABELS, parseEffect, readDescription, parseSave, durationRounds, spellAlias, actorCtx, ENERGY_TYPES,
} from "../helpers/subsystems-effects.mjs";
import { parseSpellRangeFt } from "../helpers/spell-range.mjs";
import { parseSpellArea, parseSpellDuration } from "../helpers/spell-area.mjs";

export const SAVE_NAMES = { fort: "Fortitude", ref: "Reflex", will: "Will" };
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const COND_IMMUNITY = { stunned: "stun", paralyzed: "paralysis", charmed: "charm", frightened: "fear", shaken: "fear", panicked: "fear", cowering: "fear", fatigued: "fatigue", exhausted: "fatigue", unconscious: "sleep", confused: "mind-affecting", fascinated: "mind-affecting", petrified: "petrification" };

export const tokenOf = (actor) => actor?.getActiveTokens?.()?.[0] ?? null;
export const targetList = () => [...(globalThis.game?.user?.targets ?? [])].filter((t) => t?.actor).map((t) => ({ actor: t.actor, token: t }));
export const warn = (msg) => globalThis.ui?.notifications?.warn(msg);
export const para = (lines) => lines.filter(Boolean).map((l) => (/^<(div|ul|p|table)/.test(l) ? l : `<p>${l}</p>`)).join("");
export const card = (actor, title, lines, rolls = []) => postCard(actor, title, para(lines), rolls);
export const setSub = (actor, path, value) => updateAnyActor(actor, { [`${SUB}.${path}`]: value });

export async function actorFromUuid(uuid) {
  if (!uuid) return null;
  const doc = await fromUuid(uuid);
  return doc?.documentName === "Token" ? doc.actor : doc;
}

/** Distance in feet between two tokens (or actors). */
export function distanceFt(a, b) {
  const ta = a?.document ? a : tokenOf(a);
  const tb = b?.document ? b : tokenOf(b);
  if (!ta || !tb) return 0;
  const g = globalThis.canvas?.grid?.size || 100;
  const per = globalThis.canvas?.scene?.grid?.distance || 5;
  const da = ta.document ?? ta;
  const db = tb.document ?? tb;
  const gap = (p, s, q, t) => Math.max(0, Math.max(p, q) - Math.min(p + s, q + t));
  const dx = Math.round(gap(da.x, (da.width || 1) * g, db.x, (db.width || 1) * g) / g);
  const dy = Math.round(gap(da.y, (da.height || 1) * g, db.y, (db.height || 1) * g) / g);
  return (Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2) + 1) * per;
}

/** Other tokens within `feet` of a token. side: "enemies" | "allies" | "all". */
export function nearby(center, feet, side = "all", viewer = center) {
  const c = center?.document ? center : tokenOf(center);
  const v = viewer?.document ? viewer : tokenOf(viewer);
  if (!c) return [];
  const disp = Number(v?.document?.disposition ?? 0);
  return (globalThis.canvas?.tokens?.placeables ?? []).filter((t) => {
    if (!t.actor || t.id === c.id || t.document?.hidden) return false;
    if (t.actor.system?.details?.status?.conditions?.dead) return false;
    if (distanceFt(c, t) > feet) return false;
    const d = Number(t.document?.disposition ?? 0);
    if (side === "enemies") return t.id !== v?.id && (disp === 0 || d !== disp);
    if (side === "allies") return d === disp;
    return true;
  }).sort((x, y) => distanceFt(c, x) - distanceFt(c, y)).map((t) => ({ actor: t.actor, token: t }));
}

export async function roll(formula, rolls) {
  const f = String(formula ?? "0").trim() || "0";
  if (/^-?\d+$/.test(f)) return int(f);
  const r = await rollFormula(f);
  rolls?.push(r);
  return r.total;
}

export async function giveTempHp(actor, label, amount) {
  if (!(amount > 0)) return;
  const list = structuredClone(actor.system?.attributes?.hp?.tempSources || []);
  const i = list.findIndex((r) => String(r?.label || "").toLowerCase() === label.toLowerCase());
  if (i >= 0) list[i] = { label, amount: Math.max(int(list[i].amount), amount) };
  else list.push({ label, amount });
  await updateAnyActor(actor, { "system.attributes.hp.tempSources": list });
}

export async function heal(actor, amount) {
  if (!(amount > 0)) return 0;
  const res = await applyHealingToTarget(actor, { amount });
  return int(res?.healed) + (res?.healed ? 0 : int(res?.nonlethalRemoved));
}

export async function hurt(actor, amount, { type = "", nonlethal = false, source = null, label = "", dr = false, derived = {} } = {}) {
  if (!(amount > 0)) return { amount: 0, notes: [] };
  const res = await dealDamage(actor, amount, {
    damageType: type, nonlethal, source, label,
    derived: dr || PHYSICAL.includes(type) ? { magic: true, ...derived } : { ignoreDr: true },
  });
  return { amount: res.finalAmount, notes: res.notes || [] };
}

/* ---------- checks ---------- */

export function penetrationBonus(actor) {
  const a = actor?.system?.attributes || {};
  return int(a.featProfile?.spellPenetration) + int(a.spellPenetrationBonus ?? a.changeTotals?.spellPenetration);
}

/** Caster level check against spell or power resistance. */
export async function checkResistance(caster, target, { level, bonus = null, tags = [], label = "spell resistance", rolls = [] } = {}) {
  const attrs = target?.system?.attributes || {};
  let sr = int(attrs.sr?.value);
  if (tags.includes("mind-affecting")) sr = Math.max(sr, int(attrs.subsystems?.mindSr));
  if (sr <= 0) return { ok: true, text: "" };
  const r = await rollD20(int(level) + (bonus ?? penetrationBonus(caster)));
  rolls.push(r);
  const ok = r.total >= sr;
  return { ok, total: r.total, sr, text: `${esc(target.name)}: ${label} check <strong>${r.total}</strong> vs ${sr}, ${ok ? "overcome" : "<strong>resisted</strong>"}` };
}

export function touchBonus(actor, kind) {
  const ctx = actor?.ctsAttackContext || {};
  const a = actor?.system?.attributes || {};
  const ranged = kind === "ranged";
  const mod = int(actor?.system?.abilities?.[ranged ? "dex" : "str"]?.mod);
  return int(ctx.bab ?? a.bab?.total) + mod + int(ctx.sizeAttack) - int(ctx.attackPenalty) - int(ranged ? ctx.rangedAttackPenalty : ctx.meleeAttackPenalty);
}

export async function touchAttack(attacker, target, kind, { mod = 0, rolls = [], crit = true } = {}) {
  const { getTargetDefense, evaluateAttackRoll } = await import("../helpers/combat-resolution.mjs");
  const def = getTargetDefense(target.system || {}, { isRanged: kind === "ranged", isTouch: true, attacker });
  const bonus = touchBonus(attacker, kind) + mod;
  const miss = Math.max(int(def.concealment), int(attacker.system?.attributes?.missChance));
  const r = await rollD20(bonus);
  rolls.push(r);
  const ev = evaluateAttackRoll({ total: r.total, natural: r.natural, targetAc: def.ac, threat: 20, critImmune: def.critImmune, concealmentPct: miss, concealmentRoll: miss ? Math.ceil(Math.random() * 100) : null });
  let isCrit = false;
  if (ev.hit && ev.isThreat && crit) {
    const c = await rollD20(bonus);
    rolls.push(c);
    isCrit = evaluateAttackRoll({ total: c.total, natural: c.natural, targetAc: def.ac }).hit;
  }
  return { hit: ev.hit, crit: isCrit, text: `${kind === "ranged" ? "Ranged" : "Melee"} touch vs ${esc(target.name)}: <strong>${r.total}</strong> (touch AC ${def.ac}) ${ev.hit ? (isCrit ? "<strong>critical hit</strong>" : "hits") : "misses"}` };
}

/* ---------- buffs ---------- */

export async function applyBuff(actor, name, { changes = [], extra = {}, rounds = 0, caster = null, img, sizeSteps = 0, description = "", hostile = false } = {}) {
  const text = description || [...changes.map(describeChange), ...describeExtra(extra), ...(sizeSteps ? [`${sizeSteps > 0 ? "+" : ""}${sizeSteps} size category`] : [])].join(", ");
  const key = slug(name);
  // Updates merge into stored objects, so record which fields belong to this application.
  if (hasExtra(extra)) {
    const live = Object.fromEntries(Object.entries(extra).filter(([, v]) => v != null));
    const nested = {};
    for (const [k, v] of Object.entries(live)) if (v && typeof v === "object" && !Array.isArray(v)) nested[k] = Object.keys(v);
    await setSub(actor, `fx.${key}`, { name, off: false, ...live, keys: Object.keys(live), nested });
  }
  else if (subState(actor).fx?.[key]) await setSub(actor, `fx.${key}`, { name, off: true, keys: [] });
  await addBuff(actor, {
    name, img: img || (hostile ? "icons/svg/downgrade.svg" : "icons/svg/aura.svg"), changes, rounds,
    description: text ? `<p>${esc(text)}</p>` : "", modifiers: sizeSteps ? { sizeSteps } : {}, caster,
  });
  if (sizeSteps) {
    try { (await import("../hooks/spell-automation.mjs")).syncActorTokenSizes?.(actor); } catch { /* token size is cosmetic */ }
  }
  return `${text || "active"}${rounds ? ` (${formatRounds(rounds)})` : ""}`;
}

export const hasBuff = (actor, name) => [...(actor?.items ?? [])].some((i) => i.type === "buff" && i.name === name);
export { removeBuff };

/* ---------- targeting ---------- */

/**
 * Choose targets for a plan. Returns { targets, area } or null when cancelled.
 * With explicit targets an area is only used when `forceArea`.
 */
export async function chooseTargets(caster, plan, { name = "", range = "", area = "", level = 1, targets = null, forceArea = false, max = 0, square = null, wrap = (fn) => fn() } = {}) {
  let list = targets ?? targetList();
  const casterToken = tokenOf(caster);
  if (plan.self) return { targets: [{ actor: caster, token: casterToken }], area: null };
  const parsed = parseSpellRangeFt(range, level);
  const rangeFt = Number.isFinite(parsed.feet) ? parsed.feet : null;
  if (area && (!list.length || forceArea || square) && globalThis.canvas?.ready && canvas.scene) {
    const spec = parseSpellArea({ name: "", system: { area, range, description: "" } }, level, { rangeFt, headers: { area, range } });
    if (spec && !spec.paintable) {
      const A = await import("../hooks/spell-areas.mjs");
      const origin0 = A.resolveTokenSquare(casterToken);
      let place = null;
      if (spec.centeredOnCaster && !spec.needsDirection && origin0) place = { origin: origin0, angleDeg: 0 };
      else if (list[0]?.token || square) {
        const sq = square ? { gx: square.gx, gy: square.gy } : A.resolveTokenSquare(list[0].token);
        const origin = spec.fromCaster && origin0 ? origin0 : sq;
        const from = origin0 ?? origin;
        place = { origin, angleDeg: spec.needsDirection ? (Math.atan2(sq.gy - from.gy, sq.gx - from.gx) * 180) / Math.PI : 0 };
      } else {
        const sheet = caster.sheet;
        const el = sheet?.rendered ? (sheet.element instanceof HTMLElement ? sheet.element : sheet.element?.[0]) : null;
        const prev = el?.style.display;
        if (el) el.style.display = "none";
        try {
          place = await wrap(() => A.pickSpellSquare({ spellName: name, area: spec, casterToken, rangeFt }));
        } finally {
          if (el) el.style.display = prev;
        }
        if (!place) return null;
      }
      const squares = place.squares ?? A.resolveAreaSquares(place.origin, spec, { angleDeg: place.angleDeg });
      A.flashSpellArea(squares, { origin: place.origin });
      let hits = A.tokensInSquares(squares, undefined, { casterToken, area: spec }).map((t) => ({ actor: t.actor, token: t }));
      if (plan.hostile && (spec.fromCaster || spec.centeredOnCaster)) hits = hits.filter((h) => h.token.id !== casterToken?.id);
      if (!plan.hostile && casterToken) hits = hits.filter((h) => h.token.document?.disposition === casterToken.document?.disposition);
      return { targets: hits, area: { spec, squares, origin: place.origin, angleDeg: place.angleDeg } };
    }
  }
  if (!list.length && !plan.hostile) list = [{ actor: caster, token: casterToken }];
  if (max && list.length > max) list = list.slice(0, max);
  return { targets: list, area: null };
}

export async function drawPersistentArea(caster, spell, area, rounds) {
  if (!area || !(rounds > 0)) return;
  try {
    const A = await import("../hooks/spell-areas.mjs");
    const duration = parseSpellDuration(`${rounds} rounds`, 1);
    const rec = A.buildSpellAreaRecord({ spell, caster, casterToken: tokenOf(caster), origin: area.origin, angleDeg: area.angleDeg, area: area.spec, duration, squares: area.squares });
    if (rec.squares?.length) await A.addSpellArea(rec, canvas.scene);
  } catch (err) {
    console.warn("CTS 3.5e SRD | area not drawn", err);
  }
}

/* ---------- resolution ---------- */

async function automation() {
  return import("../hooks/spell-automation.mjs");
}

function synthSpell(name, spec, { save = "", kind = "", img, rounds = 0 } = {}) {
  const saveText = save ? `${SAVE_NAMES[save]} ${kind || "negates"}` : "None";
  return {
    name, img: img || "icons/svg/aura.svg", type: "spell",
    system: {
      description: `<table><tr><th>Saving Throw</th><td>${saveText}</td></tr><tr><th>Spell Resistance</th><td>No</td></tr></table>`,
      saveText, spellResistance: false, duration: rounds ? `${rounds} rounds` : "",
      derived: { saveAbility: save || "none", halfOnSave: kind === "half" },
      automation: spec, subsystemsResolved: true,
    },
  };
}

async function viaAutomation(opts) {
  const { applySpellAutomation } = await automation();
  return applySpellAutomation({ casterToken: tokenOf(opts.caster), ...opts });
}

const TYPES = ["aberration", "animal", "construct", "dragon", "elemental", "fey", "giant", "humanoid", "magical beast", "monstrous humanoid", "ooze", "outsider", "plant", "undead", "vermin"];
/** True when the target is known to be outside the allowed creature types. */
function wrongType(target, only) {
  if (!only) return false;
  const tags = creatureTags(target);
  return tags.some((t) => TYPES.includes(t)) && !tags.some((t) => only.includes(t));
}

function immuneReason(target, plan, tags) {
  for (const t of [...tags, ...(plan.tags || [])]) {
    if (["mind-affecting", "poison", "disease", "death", "fear", "sleep", "charm", "compulsion", "polymorph", "paralysis"].includes(t) && isImmune(target, t)) return t;
  }
  return "";
}

async function applyAbility(target, row, mult, rolls) {
  if (isImmune(target, "ability-damage") && !row.drain) return "immune to ability damage";
  const n = Math.max(0, Math.floor((await roll(row.formula, rolls)) * mult));
  if (!n) return "";
  const field = row.drain ? "drain" : "damage";
  await updateAnyActor(target, { [`system.abilities.${row.ability}.${field}`]: int(target.system.abilities?.[row.ability]?.[field]) + n });
  return `${n} ${ABILITY_LABELS[row.ability]} ${field}`;
}

export async function cureAfflictions(target, cure) {
  const out = [];
  const patch = {};
  for (const k of cure.conditions || []) {
    if (target.system?.details?.status?.conditions?.[k]) {
      patch[`system.details.status.conditions.${k}`] = false;
      patch[`system.details.status.durations.${k}`] = 0;
      out.push(`${k} removed`);
    }
  }
  if (cure.ability) {
    for (const k of Object.keys(ABILITY_LABELS)) {
      const d = int(target.system.abilities?.[k]?.damage);
      if (!d) continue;
      const fix = cure.ability === true ? d : Math.min(d, await roll(cure.ability));
      patch[`system.abilities.${k}.damage`] = d - fix;
      out.push(`${fix} ${ABILITY_LABELS[k]} restored`);
    }
  }
  if (cure.drain) {
    for (const k of Object.keys(ABILITY_LABELS)) if (int(target.system.abilities?.[k]?.drain)) { patch[`system.abilities.${k}.drain`] = 0; out.push(`${ABILITY_LABELS[k]} drain removed`); }
  }
  if (cure.negativeLevels && int(target.system.attributes?.negativeLevels)) { patch["system.attributes.negativeLevels"] = 0; out.push("negative levels removed"); }
  if (Object.keys(patch).length) await updateAnyActor(target, patch);
  return out.join(", ") || "nothing to cure";
}

async function slay(target, source, label) {
  const hp = target.system.attributes?.hp || {};
  await applyDamageToTarget(target, { amount: Math.max(0, int(hp.value)) + int(hp.temp) + int(hp.tempSourcesSum) + 10, sourceActorName: source?.name || "", attackName: label });
  await applyCondition(target, "dead");
  return "<strong>slain</strong>";
}

const specials = new Map();
/** Register a custom resolver: fn({ caster, target, plan, ctx, rolls }) -> text. */
export function registerSpecial(key, fn) { specials.set(key, fn); }

/**
 * Resolve a plan against targets.
 * ctx: { name, img, level, dc, sr, srBonus, srLabel, tags, viaSpell, noButton }
 * Returns { lines, rolls, dealt, affected }.
 */
export async function resolvePlan(caster, plan, targets, ctx = {}) {
  const lines = [];
  const rolls = ctx.rolls || [];
  const name = ctx.name || "Effect";
  const level = Math.max(1, int(ctx.level) || 1);
  const tags = [...new Set([...(ctx.tags || []), ...(plan.tags || []), ...(plan.damage?.type ? [plan.damage.type] : [])])];
  const out = { lines, rolls, dealt: 0, affected: 0 };
  let list = [...(targets || [])];

  if (plan.special && plan.specialOnly && specials.has(plan.special)) {
    const text = await specials.get(plan.special)({ caster, targets: list, plan, ctx, rolls });
    if (text) lines.push(...[].concat(text));
    lines.push(...plan.notes.map(esc));
    return out;
  }

  if (!list.length) {
    if (plan.damage) lines.push(`Damage: <strong>${await roll(plan.damage.formula, rolls)}</strong> ${esc(plan.damage.type || "")} (${esc(plan.damage.formula)})`);
    if (hasEffect(plan)) {
      lines.push(`No target. ${esc(describePlan(plan))}`);
      if (!ctx.noButton) lines.push(chatButton("sub-apply", "Apply to targeted tokens", { caster: caster?.uuid, plan, ctx: { name, img: ctx.img, level, dc: ctx.dc, sr: ctx.sr, srBonus: ctx.srBonus, srLabel: ctx.srLabel, tags: ctx.tags, viaSpell: ctx.viaSpell } }));
    }
    lines.push(...plan.notes.map(esc));
    return out;
  }

  // Hit point pool (sleep-style): weakest first.
  if (plan.hdPool) {
    let pool = await roll(plan.hdPool, rolls);
    lines.push(`Affects up to ${pool} Hit Dice.`);
    list = list.sort((a, b) => actorHitDice(a.actor) - actorHitDice(b.actor)).filter((t) => {
      const hd = actorHitDice(t.actor);
      if (hd > pool) { lines.push(`${esc(t.actor.name)} is unaffected.`); return false; }
      pool -= hd;
      return true;
    });
  }

  const riders = plan.conditions.length || plan.changes.length || plan.ability.length || plan.negativeLevels || hasExtra(plan.extra) || plan.kill || plan.special || plan.sizeSteps || plan.savedChanges.length || plan.savedDamage || plan.drain || plan.savedConditions?.length || plan.cure;
  let shared = null;
  if (plan.damage && !plan.touch && ctx.shared !== false) {
    shared = await roll(plan.damage.formula, rolls);
    lines.push(`Damage rolled: <strong>${shared}</strong> ${esc(plan.damage.type || "")}${plan.damage.nonlethal ? " nonlethal" : ""} (${esc(plan.damage.formula)})`);
  }
  const halfSpell = (target, n) => (target.system?.attributes?.subsystems?.halfSpell && tags.includes("spell") ? Math.floor(n / 2) : n);
  const sharedHeal = plan.heal && !ctx.viaSpell ? await roll(plan.heal, rolls) : null;

  for (const entry of list) {
    const target = entry.actor;
    const who = `<strong>${esc(entry.token?.name || target.name)}</strong>`;
    const bits = [];
    const done = () => { if (bits.length) lines.push(`${who}: ${bits.join("; ")}`); };
    if (plan.hostile) {
      const hd = actorHitDice(target);
      if (plan.maxHd && hd > plan.maxHd) { bits.push(`unaffected (more than ${plan.maxHd} HD)`); done(); continue; }
      if (plan.maxHp && int(target.system.attributes?.hp?.value) > plan.maxHp) { bits.push(`unaffected (more than ${plan.maxHp} hp)`); done(); continue; }
      if (wrongType(target, plan.only)) { bits.push(`unaffected (only ${plan.only.join(", ")})`); done(); continue; }
      if (plan.living && creatureTags(target).some((t) => t === "undead" || t === "construct")) { bits.push("unaffected (not living)"); done(); continue; }
      const imm = immuneReason(target, plan, tags);
      if (imm && !plan.ignoreImmunity) { bits.push(`immune (${imm})`); done(); continue; }
    } else if (wrongType(target, plan.only)) {
      bits.push(`unaffected (only ${plan.only.join(", ")})`); done(); continue;
    }
    let crit = false;
    if (plan.touch) {
      const t = await touchAttack(caster, target, plan.touch, { rolls, crit: Boolean(plan.damage), mod: int(plan.touchMod) });
      lines.push(t.text);
      if (!t.hit) continue;
      crit = t.crit;
    }
    if (ctx.sr && plan.hostile) {
      const r = await checkResistance(caster, target, { level, bonus: ctx.srBonus ?? null, tags, label: ctx.srLabel, rolls });
      if (r.text) lines.push(r.text);
      if (!r.ok) continue;
    }

    const save = plan.hostile ? plan.save?.ability : "";
    const kind = plan.save?.kind || "negates";
    let dmg = plan.damage ? (shared ?? (await roll(plan.damage.formula, rolls))) : 0;
    if (crit) dmg += await roll(plan.damage.formula, rolls);
    if (plan.damage) dmg = halfSpell(target, dmg);
    const dmgSpec = (amount, half = false) => ({ formula: String(amount), damageType: plan.damage.type || "", nonlethal: Boolean(plan.damage.nonlethal), halfOnSave: half });

    // Straight damage, healing, and temp HP go through the shared spell resolver.
    if (ctx.viaSpell && !riders && !plan.cure && (plan.damage || plan.heal || plan.tempHp) && !(plan.damage && (plan.damage.always || kind === "partial"))) {
      const spec = plan.hostile ? { hostile: true, damage: dmgSpec(dmg, kind === "half") } : { harmless: true };
      if (!plan.hostile && plan.heal) spec.heal = { formula: plan.heal };
      if (!plan.hostile && plan.tempHp) spec.tempHp = { formula: plan.tempHp };
      const res = await viaAutomation({ spell: synthSpell(name, spec, { save, kind, img: ctx.img }), caster, targets: [entry], casterLevel: level, saveDc: ctx.dc ?? null });
      if (res.enabled) {
        lines.push(...res.lines);
        rolls.push(...res.rolls);
        out.affected++;
        if (ctx.spent && target.system.attributes?.subsystems?.leech && (res.notes || []).some((n) => / saved$/.test(n))) {
          const { adjustPP } = await import("./subsystems-psionics.mjs");
          const got = await adjustPP(target, Math.max(1, Math.floor(ctx.spent / 2)));
          if (got) lines.push(`${esc(target.name)} leeches ${got} PP.`);
        }
        continue;
      }
    }

    let saved = false;
    if (save && ctx.dc != null) {
      const s = await rollSave(target, save, int(ctx.dc), 0, tags);
      rolls.push(s);
      saved = s.success;
      bits.push(s.text);
      if (saved && ctx.spent && target.system.attributes?.subsystems?.leech) {
        const { adjustPP } = await import("./subsystems-psionics.mjs");
        const got = await adjustPP(target, Math.max(1, Math.floor(ctx.spent / 2)));
        if (got) bits.push(`leeches ${got} PP`);
      }
    }
    let dealt = 0;
    if (plan.damage) {
      let amount = dmg;
      if (saved && plan.savedDamage) amount = await roll(plan.savedDamage, rolls);
      else if (save && !plan.damage.always && kind !== "partial") amount = savedDamage(target.system, dmg, { save, saved, half: kind === "half" });
      if (amount > 0) {
        let handled = false;
        if (ctx.viaSpell) {
          const before = int(target.system.attributes?.hp?.value);
          const res = await viaAutomation({ spell: synthSpell(name, { hostile: true, damage: dmgSpec(amount) }, { img: ctx.img }), caster, targets: [entry], casterLevel: level, saveDc: null });
          if (res.enabled) {
            handled = true;
            dealt = Math.max(0, before - int(target.system.attributes?.hp?.value)) || amount;
            bits.push(`${amount} ${esc(plan.damage.type || "")} damage`.replace("  ", " "));
          }
        }
        if (!handled) {
          const r = await hurt(target, amount, { type: plan.damage.type, nonlethal: plan.damage.nonlethal, source: caster, label: name, dr: plan.damage.dr, derived: plan.damage.derived });
          dealt = r.amount;
          bits.push(`<strong>${dealt}</strong> ${plan.damage.type ? `${esc(plan.damage.type)} ` : ""}damage${r.notes.length ? ` (${esc(r.notes.join(", "))})` : ""}`);
        }
      } else bits.push("no damage");
    } else if (saved && plan.savedDamage) {
      const r = await hurt(target, await roll(plan.savedDamage, rolls), { source: caster, label: name });
      dealt = r.amount;
      bits.push(`${dealt} damage`);
    }
    out.dealt += dealt;
    if (plan.drain && dealt > 0) {
      const gain = plan.drain === "half" && int(target.system.attributes?.hp?.value) > 0 ? Math.floor(dealt / 2) : dealt;
      if (plan.drain === "heal") bits.push(`${esc(caster.name)} heals ${await heal(caster, dealt)}`);
      else { await giveTempHp(caster, name, gain); bits.push(`${esc(caster.name)} gains ${gain} temp HP`); }
    }

    if (plan.heal) {
      const amt = sharedHeal ?? (await roll(plan.heal, rolls));
      bits.push(`healed ${await heal(target, amt)} (rolled ${amt})`);
    }
    if (plan.tempHp) {
      const amt = await roll(plan.tempHp, rolls);
      await giveTempHp(target, name, amt);
      bits.push(`${amt} temporary HP`);
    }
    if (plan.cure) bits.push(await cureAfflictions(target, plan.cure));

    if (!saved) {
      out.affected++;
      if (plan.kill && plan.killHd && actorHitDice(target) > plan.killHd) {
        const r = await hurt(target, await roll(plan.savedDamage, rolls), { source: caster, label: name });
        bits.push(`too powerful to slay, takes ${r.amount} damage`);
      } else if (plan.kill) bits.push(await slay(target, caster, name));
      for (const a of plan.ability) { const t = await applyAbility(target, a, 1, rolls); if (t) bits.push(t); }
      if (plan.negativeLevels) {
        if (isImmune(target, "energy-drain")) bits.push("immune to energy drain");
        else {
          const n = await roll(plan.negativeLevels, rolls);
          await updateAnyActor(target, { "system.attributes.negativeLevels": int(target.system.attributes?.negativeLevels) + n });
          bits.push(`${n} negative level${n === 1 ? "" : "s"}`);
        }
      }
      for (const c of plan.conditions) {
        if (plan.hostile && COND_IMMUNITY[c.key] && isImmune(target, COND_IMMUNITY[c.key])) { bits.push(`immune to ${c.key}`); continue; }
        if (c.save && ctx.dc != null) {
          const s = await rollSave(target, c.save, ctx.dc, 0, tags);
          rolls.push(s);
          if (s.success) { bits.push(`${s.text} (${c.key} avoided)`); continue; }
        }
        const rounds = c.formula ? await roll(c.formula, rolls) : int(c.rounds);
        await applyCondition(target, c.key, rounds);
        bits.push(`${c.key}${rounds ? ` (${formatRounds(rounds)})` : ""}`);
      }
      if (plan.changes.length || hasExtra(plan.extra) || plan.sizeSteps || plan.track) {
        const changes = [];
        for (const c of plan.changes) changes.push(/d\d/.test(c.formula) ? { ...c, formula: String(await roll(c.formula, rolls)) } : c);
        const extra = typeof plan.extra.catapsi === "number" ? { ...plan.extra, catapsi: { cost: plan.extra.catapsi, dc: ctx.dc } } : plan.extra;
        bits.push(esc(await applyBuff(target, name, { changes, extra, rounds: plan.rounds, caster, img: ctx.img, sizeSteps: plan.sizeSteps, hostile: plan.hostile, description: plan.track && !changes.length && !hasExtra(plan.extra) ? plan.track : "" })));
      }
      if (plan.special && specials.has(plan.special)) {
        const t = await specials.get(plan.special)({ caster, target, plan, ctx, rolls });
        if (t) bits.push(t);
      }
    } else {
      for (const a of plan.ability) if (a.half || kind === "half") { const t = await applyAbility(target, a, 0.5, rolls); if (t) bits.push(t); }
      for (const c of plan.savedConditions || []) {
        const rounds = c.formula ? await roll(c.formula, rolls) : int(c.rounds);
        await applyCondition(target, c.key, rounds);
        bits.push(`${c.key}${rounds ? ` (${formatRounds(rounds)})` : ""}`);
      }
      if (plan.savedChanges.length) bits.push(esc(await applyBuff(target, name, { changes: plan.savedChanges, rounds: plan.savedRounds ?? plan.rounds, caster, img: ctx.img, hostile: true })));
      if (!plan.damage && !plan.savedDamage && !plan.savedConditions?.length && !plan.savedChanges.length && kind !== "half") bits.push("effect negated");
    }
    done();
  }

  if (plan.selfHeal) lines.push(`${esc(caster.name)} heals ${await heal(caster, await roll(plan.selfHeal, rolls))}.`);
  if (plan.selfTempHp) { const n = await roll(plan.selfTempHp, rolls); await giveTempHp(caster, name, n); lines.push(`${esc(caster.name)} gains ${n} temporary HP.`); }
  if (plan.selfBuff && (plan.selfBuff.changes.length || hasExtra(plan.selfBuff.extra))) {
    lines.push(`${esc(caster.name)}: ${esc(await applyBuff(caster, `${name} (self)`, { ...plan.selfBuff, rounds: plan.selfBuff.rounds ?? plan.rounds, caster, img: ctx.img }))}`);
  }
  lines.push(...plan.notes.map(esc));
  return out;
}

onChatAction("sub-apply", async (data) => {
  const caster = await actorFromUuid(data.caster);
  const list = targetList();
  if (!list.length) return warn("Target one or more tokens first.");
  const res = await resolvePlan(caster ?? list[0].actor, emptyPlan(data.plan), list, data.ctx);
  await card(caster, data.ctx.name, res.lines, res.rolls);
});

/* ---------- generic activation ---------- */

const spellCache = new Map();
export async function lookupSpell(name) {
  const key = String(name || "").toLowerCase().trim();
  if (!key) return null;
  if (spellCache.has(key)) return spellCache.get(key);
  const names = [key];
  const m = /^(greater|lesser|mass) (.+)$/.exec(key);
  if (m) names.push(`${m[2]}, ${m[1]}`);
  const m2 = /^(.+), (greater|lesser|mass)$/.exec(key);
  if (m2) names.push(`${m2[2]} ${m2[1]}`);
  let doc = null;
  try { doc = await spellData(names); } catch { doc = null; }
  if (doc && doc.type !== "spell") doc = null;
  spellCache.set(key, doc);
  return doc;
}

/** Ask for any choices a plan offers. Returns the chosen value, "" when none, or null on cancel. */
export async function askChoice(title, plan) {
  const c = plan.choices?.[0];
  if (!c) return "";
  const v = await promptFields(title, [{ name: "choice", label: c.label, type: "select", options: c.options }]);
  return v ? v.choice : null;
}

/** Build a plan from an item's description. */
export function planFromItem(item, ctx, text = null) {
  const { headers, body } = readDescription(item);
  const save = parseSave(headers["saving throw"]);
  const rounds = durationRounds(headers.duration, ctx.level);
  const personal = /^personal/i.test(headers.range || "") || /^you\b/i.test(headers.target || "");
  const plan = parseEffect(text ?? body, { ...ctx, save, rounds, hostile: save.harmless || (personal && !headers.area) ? false : undefined });
  if (personal && !plan.hostile) plan.self = true;
  if (plan.hostile && /^touch/i.test(headers.range || "") && !plan.touch) plan.touch = "melee";
  if (plan.hostile && /^ray/i.test(headers.effect || "")) plan.touch = "ranged";
  return plan;
}

/**
 * Activate a generic ability: duplicate a spell when the text says so, otherwise apply parsed effects.
 * opts: { name, level, dc, sr, tags, text, build(choice), plan, targets, viaSpell, track }
 * Returns { lines, rolls } or null when cancelled.
 */
export async function activateAbility(caster, item, opts = {}) {
  const name = opts.name || item?.name || "Ability";
  const level = Math.max(1, int(opts.level) || 1);
  const { headers, body } = readDescription(item);
  const text = opts.text ?? body;
  const ctx = actorCtx(caster.system, level, opts.ctx || {});
  const build = opts.build || ((choice) => planFromItem(item, { ...ctx, choice }, text));
  const runCtx = { name, img: item?.img, level, dc: opts.dc, sr: opts.sr ?? /^yes/i.test(headers["spell resistance"] || headers["power resistance"] || ""), noSr: opts.sr === false, tags: opts.tags || [], viaSpell: opts.viaSpell };
  let plan = opts.plan || build("");
  let asked = false;
  if (plan.alias && !opts.plan && plan.choices?.length) {
    const choice = await askChoice(name, plan);
    if (choice == null) return null;
    plan = build(choice);
    asked = true;
  }
  if (plan.alias) {
    const spell = await lookupSpell(plan.alias);
    if (spell) {
      const res = await castAlias(caster, spell, { ...runCtx, rounds: plan.rounds, self: Boolean(plan.selfOnly), targets: opts.targets, savedChanges: plan.savedChanges, savedRounds: plan.savedRounds });
      return res;
    }
  }

  if (!opts.plan && !opts.build) {
    const alias = spellAlias(text);
    const spell = alias ? await lookupSpell(alias) : null;
    if (spell) {
      const res = await castAlias(caster, spell, { ...runCtx, rounds: durationRounds(headers.duration, level), self: /\b(on yourself|self only|yourself only|affects only you|you gain the (?:benefit|effect))/i.test(text) || /^personal/i.test(headers.range || ""), targets: opts.targets });
      return res;
    }
  }
  if (!opts.plan && !asked && plan.choices?.length) {
    const choice = await askChoice(name, plan);
    if (choice == null) return null;
    plan = build(choice);
  }
  if (!hasEffect(plan) && opts.track !== false && plan.rounds > 0 && !plan.hostile && !headers.area) {
    plan.track = text.slice(0, 240);
  }
  const range = opts.range ?? plan.range ?? headers.range ?? "";
  runCtx.range = range;
  const picked = plan.specialOnly && plan.special !== "dispel" ? { targets: [], area: null }
    : await chooseTargets(caster, plan, { name, range, area: opts.area ?? plan.area ?? headers.area ?? "", level, targets: opts.targets, max: plan.maxTargets || 0, square: opts.square, wrap: opts.wrap });
  if (!picked) return null;
  const res = await resolvePlan(caster, plan, picked.targets, runCtx);
  if (picked.area) {
    res.lines.unshift(`Area: ${esc(picked.area.spec.label)}, ${picked.targets.length} affected.`);
    if (plan.rounds > 0) await drawPersistentArea(caster, { name, img: item?.img, system: { description: "", school: item?.system?.school || "" } }, picked.area, plan.rounds);
  }
  if (!hasEffect(plan) && !plan.notes.length) res.lines.push(esc(text.length > 500 ? `${text.slice(0, 500)}...` : text || "Used."));
  return res;
}

/** Resolve an ability that duplicates a spell. */
export async function castAlias(caster, spell, ctx) {
  const { resolveSpellAutomation } = await import("../helpers/spell-automation.mjs");
  const { headers, body } = readDescription(spell);
  const auto = resolveSpellAutomation(spell, ctx.level);
  const save = parseSave(headers["saving throw"]);
  const rounds = ctx.rounds || durationRounds(headers.duration, ctx.level);
  const personal = ctx.self || /^personal/i.test(headers.range || "");
  const lines = [`Duplicates <em>${esc(spell.name)}</em>.`];
  const generic = planFromItem(spell, actorCtx(caster.system, ctx.level));
  if (ctx.rounds) { generic.rounds = ctx.rounds; for (const c of generic.conditions) if (c.key !== "prone") c.rounds = ctx.rounds; }
  if (personal) { generic.self = true; }
  const hostile = auto ? auto.isHostile : generic.hostile || (Boolean(save.ability) && !save.harmless);
  const runCtx = { ...ctx, sr: !ctx.noSr && (/^yes/i.test(headers["spell resistance"] || "") || Boolean(auto?.magic?.meta?.sr)) };
  // Prefer the richer generic plan for riders the shared resolver does not carry.
  if (ctx.savedChanges?.length) { generic.savedChanges = ctx.savedChanges; generic.savedRounds = ctx.savedRounds; }
  const rich = auto?.magic && !auto.magic.custom && auto.magic.meta?.known;
  const useGeneric = !auto || (!rich && ((ctx.savedChanges?.length && hasEffect(generic)) || (generic.hostile && (generic.ability.length || generic.negativeLevels || (generic.conditions.length && !auto.conditions.length))) || (!auto.buff && !generic.hostile && hasExtra(generic.extra))));
  if (useGeneric) {
    if (!hasEffect(generic) && rounds > 0 && !hostile) generic.track = body.slice(0, 240);
    const picked = await chooseTargets(caster, generic, { name: spell.name, range: headers.range, area: headers.area, level: ctx.level, targets: ctx.targets });
    if (!picked) return null;
    const res = await resolvePlan(caster, generic, picked.targets, runCtx);
    lines.push(...res.lines);
    if (!hasEffect(generic)) lines.push(esc(body.length > 500 ? `${body.slice(0, 500)}...` : body));
    return { lines, rolls: res.rolls };
  }
  const picked = await chooseTargets(caster, { self: personal, hostile }, { name: spell.name, range: headers.range, area: headers.area, level: ctx.level, targets: ctx.targets });
  if (!picked) return null;
  const rolls = [];
  const kept = [];
  if (auto?.magic && !auto.magic.custom) {
    const sys = { ...spell.system, spellResistance: runCtx.sr, subsystemsResolved: true, derived: { saveAbility: save.ability || "none", spellPenetration: ctx.srBonus ?? penetrationBonus(caster), ability: "cha" } };
    if (ctx.rounds) Object.assign(sys, { duration: `${ctx.rounds} rounds`, subsystemsRounds: ctx.rounds });
    const res = await viaAutomation({ spell: { name: spell.name, img: spell.img, type: "spell", system: sys }, caster, targets: picked.targets, casterLevel: ctx.level, saveDc: ctx.dc ?? null, rangeKind: personal ? "personal" : "", hasArea: Boolean(picked.area), magic: { gate: true } });
    lines.push(...res.lines);
    rolls.push(...res.rolls);
    await savedRiders(caster, ctx, picked.targets, res, lines);
    return { lines, rolls };
  }
  for (const t of picked.targets) {
    const touch = generic.touch;
    if (hostile && touch) {
      const a = await touchAttack(caster, t.actor, touch, { rolls, crit: false });
      lines.push(a.text);
      if (!a.hit) continue;
    }
    if (hostile && runCtx.sr) {
      const r = await checkResistance(caster, t.actor, { level: ctx.level, rolls });
      if (r.text) lines.push(r.text);
      if (!r.ok) continue;
    }
    kept.push(t);
  }
  if (picked.targets.length && !kept.length) return { lines, rolls };
  const copy = { name: spell.name, img: spell.img, type: "spell", system: { ...spell.system, spellResistance: false, derived: { saveAbility: save.ability || "none" }, subsystemsResolved: true } };
  if (ctx.rounds) copy.system.duration = `${ctx.rounds} rounds`;
  const res = await viaAutomation({ spell: copy, caster, targets: kept, casterLevel: ctx.level, saveDc: ctx.dc ?? null, rangeKind: personal ? "personal" : "", hasArea: Boolean(picked.area) });
  lines.push(...res.lines);
  rolls.push(...res.rolls);
  await savedRiders(caster, ctx, kept, res, lines);
  return { lines, rolls };
}

async function savedRiders(caster, ctx, list, res, lines) {
  if (!ctx.savedChanges?.length) return;
  for (const t of list) {
    if ((res.notes || []).includes(`${t.token?.name || t.actor.name} saved`)) {
      lines.push(`${esc(t.actor.name)}: ${esc(await applyBuff(t.actor, ctx.name, { changes: ctx.savedChanges, rounds: ctx.savedRounds, caster, hostile: true }))}`);
    }
  }
}

/* ---------- cooldown (once every N rounds) ---------- */

export function cooldownLeft(actor, key) {
  const until = Number(subState(actor).cd?.[key]) || 0;
  const now = Number(globalThis.game?.time?.worldTime) || 0;
  return until > now ? Math.ceil((until - now) / 6) : 0;
}
export function startCooldown(actor, key, rounds = 5) {
  if (!globalThis.game?.combat?.started) return null;
  return setSub(actor, `cd.${key}`, (Number(game.time?.worldTime) || 0) + rounds * 6);
}

/* ---------- misc ---------- */

registerGmAction("sub-init", async ({ combatId, combatantId, delta }) => {
  const combat = game.combats.get(combatId);
  const c = combat?.combatants.get(combatantId);
  if (!c) return { ok: false };
  await combat.setInitiative(combatantId, (Number(c.initiative) || 0) + int(delta));
  return { ok: true };
});
export async function shiftInitiative(actor, delta) {
  const combat = globalThis.game?.combat;
  const c = combat?.combatants?.find((x) => x.actor?.uuid === actor.uuid || x.actorId === actor.id);
  if (!c) return false;
  return (await runGmAction("sub-init", { combatId: combat.id, combatantId: c.id, delta }))?.ok;
}

export function classTab(actor, rx, fallback = "features") {
  const c = [...(actor.items ?? [])].find((i) => i.type === "class" && rx.test(i.name));
  return [c ? `class-${c.id}` : "", fallback, "features", "main"].filter(Boolean);
}

/** Rows with inline buttons for a sheet panel. rows: [{ html, actions: [{ label, title, onClick, disabled, active }] }] */
export function panelRows(panel, rows) {
  if (!panel || !rows.length) return;
  const box = document.createElement("div");
  box.className = "cts-sub-rows";
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "cts-rules-row cts-sub-row";
    row.innerHTML = `<span>${r.html}</span>`;
    for (const a of r.actions || []) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = a.label;
      if (a.title) b.title = a.title;
      if (a.disabled) b.disabled = true;
      if (a.active) b.classList.add("active");
      b.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        try { await a.onClick(ev); } catch (err) { console.error(err); ui.notifications?.error(`${a.label}: ${err?.message || err}`); }
      });
      row.appendChild(b);
    }
    box.appendChild(row);
  }
  panel.appendChild(box);
}

export { clearCondition, ENERGY_TYPES };
