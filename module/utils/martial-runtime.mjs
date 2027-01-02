/**
 * Resolving martial maneuvers in play: strikes that damage targets, counters,
 * boosts, and class recovery.
 */

import { esc, rollD20, rollSave, promptFields, chatButton, onChatAction, addSheetPanel, applyCondition, updateAnyActor } from "./rules-actions.mjs";
import { bestAttack, usableAttacks, quickAttack, dealDamage } from "./quick-attack.mjs";
import {
  card, warn, roll, heal, hurt, giveTempHp, targetList, nearby, tokenOf, resolvePlan, chooseTargets, applyBuff, removeBuff,
  lookupSpell, castAlias, shiftInitiative, cureAfflictions, touchAttack, actorFromUuid, setSub, classTab, panelRows, SAVE_NAMES,
} from "./subsystems-runtime.mjs";
import { int, change, hasExtra, hasEffect, subState, skillLabel, describeChange, describeExtra, ABILITY_LABELS, itemsOf, sentences } from "../helpers/subsystems-effects.mjs";
import { creatureTags } from "../helpers/rules-shared.mjs";
import { getSizeMods } from "../helpers/size-rules.mjs";
import { parseMartialManeuver, actorClassLevel, martialManeuverKindForActor, martialMeleeDamageBonus } from "../helpers/martial-maneuvers.mjs";
import { ADEPTS, maneuverEffects, martialCtx, describeManeuver, initiatorLevel, crusaderDeal, crusaderAdvance, martialLists } from "../helpers/martial-effects.mjs";

const skillMod = (actor, key) => int(actor.system?.skills?.[key]?.total);
const abMod = (actor, key) => int(actor.system?.abilities?.[key]?.mod);
const has = (list, n) => list.some((x) => String(x).toLowerCase() === String(n).toLowerCase());
const self = (actor) => [{ actor, token: tokenOf(actor) }];
const summary = (c, x) => [...(c || []).map(describeChange), ...describeExtra(x || {})].join(", ");
const tail = (body) => esc(sentences(body).filter((s) => /\d|as part of|you can|you may|if /i.test(s)).join(" ").slice(0, 600) || body.slice(0, 500));

export const effectsFor = (actor, item) => maneuverEffects(item, martialCtx(actor, item));

/* ---------- strikes ---------- */

async function pickAttack(actor, title) {
  const list = usableAttacks(actor, { meleeOnly: true }).filter((a) => !a.derived?.subBlast);
  const real = list.filter((a) => !a.isUnarmedFallback);
  const best = real.sort((a, b) => b.primaryBonus - a.primaryBonus)[0] || list[0] || null;
  if (real.length < 2) return { attack: best, list };
  const v = await promptFields(title, [{ name: "id", label: "Attack with", type: "select", value: best.id, options: real.map((a) => ({ value: a.id, label: `${a.name} (${a.attackLabel})` })) }], { okLabel: "Strike" });
  if (!v) return null;
  return { attack: real.find((a) => a.id === v.id) || best, list: real };
}

function strikeAttack(attack, s, extra, { mult = 1, noDamage = false } = {}) {
  const d = { ...(attack.derived || {}) };
  d.extraDamage = noDamage ? [] : [...(d.extraDamage || []), ...extra];
  if (s.ignoreDr) d.ignoreDr = true;
  let base = attack.baseDamageFormula;
  if (noDamage) {
    base = "0";
    Object.assign(d, { damageFormula: "0", damageFormulaNoSneak: "0", damageFormulaSingle: "0", baseDamageFormula: "0", sneakDamageFormula: "" });
  } else if (mult > 1) {
    const scale = (f) => (f && f !== "0" ? `(${f}) * ${mult}` : f);
    base = scale(base);
    for (const k of ["damageFormula", "damageFormulaNoSneak", "damageFormulaSingle", "baseDamageFormula"]) if (d[k]) d[k] = scale(d[k]);
  }
  return { ...attack, baseDamageFormula: base, derived: d, threat: noDamage ? 21 : attack.threat };
}

async function healRecipient(actor, foes) {
  const ally = targetList().find((t) => !foes.includes(t) && tokenOf(actor) && t.token.document?.disposition === tokenOf(actor).document?.disposition);
  return ally?.actor || actor;
}

async function onStrikeHit(actor, fx, s, target, res, out, foes) {
  const ctx = { name: fx.name, level: initiatorLevel(actor, fx.name), dc: s.dc, rolls: out.rolls, noButton: true };
  if (s.rider) {
    const before = int(target.actor.system.attributes?.negativeLevels);
    const r = await resolvePlan(actor, s.rider, [target], ctx);
    out.lines.push(...r.lines);
    const gained = int(target.actor.system.attributes?.negativeLevels) - before;
    if (s.tempPerNegative && gained > 0) {
      await giveTempHp(actor, fx.name, gained * s.tempPerNegative);
      out.lines.push(`${esc(actor.name)} gains ${gained * s.tempPerNegative} temporary HP.`);
    }
  }
  if (out.rewarded) return;
  out.rewarded = true;
  if (s.selfHeal) {
    const who = await healRecipient(actor, foes);
    const n = await roll(s.selfHeal, out.rolls);
    out.lines.push(`${esc(who.name)} heals <strong>${await heal(who, n)}</strong> (rolled ${n}).`);
  }
  if (s.healAlias) {
    const spell = await lookupSpell(s.healAlias);
    const who = await healRecipient(actor, foes);
    if (spell) {
      const r = await castAlias(actor, spell, { ...ctx, targets: self(who) });
      if (r) { out.lines.push(...r.lines); out.rolls.push(...r.rolls); }
    }
  }
  if (s.selfTempHp) {
    const n = await roll(s.selfTempHp, out.rolls);
    await giveTempHp(actor, fx.name, n);
    out.lines.push(`${esc(actor.name)} gains ${n} temporary HP.`);
  }
  if (s.selfBuff) out.lines.push(`${esc(actor.name)}: ${esc(await applyBuff(actor, `${fx.name} (self)`, { ...s.selfBuff, caster: actor }))}`);
  if (s.allyBuff) {
    const allies = nearby(actor, 60, "allies");
    for (const a of allies) await applyBuff(a.actor, fx.name, { ...s.allyBuff, caster: actor });
    out.lines.push(`Allies gain ${esc(summary(s.allyBuff.changes))}${allies.length ? `: ${allies.map((a) => esc(a.actor.name)).join(", ")}` : " (none nearby)"}.`);
  }
}

async function runTrip(actor, fx, s, target, out) {
  const t = await touchAttack(actor, target.actor, "melee", { rolls: out.rolls, crit: false });
  out.lines.push(t.text);
  if (!t.hit) return;
  const best = (a) => Math.max(abMod(a, "str"), abMod(a, "dex")) + int(getSizeMods(a.system?.traits?.effectiveSize || a.system?.traits?.size || "med")?.grapple);
  const mine = await rollD20(best(actor) + s.trip.bonus);
  const theirs = await rollD20(best(target.actor));
  out.rolls.push(mine, theirs);
  const won = mine.total > theirs.total;
  out.lines.push(`Trip check <strong>${mine.total}</strong> vs ${theirs.total}: ${won ? "success" : "failed"}.`);
  if (!won) return;
  await applyCondition(target.actor, "prone");
  out.lines.push(`${esc(target.actor.name)} is prone.`);
  if (s.trip.damage) {
    const r = await hurt(target.actor, await roll(s.trip.damage, out.rolls), { source: actor, label: fx.name });
    out.lines.push(`${esc(target.actor.name)} takes <strong>${r.amount}</strong> damage.`);
  }
}

async function runStrike(actor, fx, s, targets) {
  const out = { lines: [], rolls: [] };
  const level = initiatorLevel(actor, fx.name);
  const ctx = { name: fx.name, level, dc: s.dc, rolls: out.rolls };
  if (s.mode !== "melee") {
    let list = targets;
    if (s.mode === "effect") {
      const picked = await chooseTargets(actor, s.rider, { name: fx.name, range: s.range, area: s.area, level, targets });
      if (!picked) return null;
      list = picked.targets;
      if (picked.area) out.lines.push(`Area: ${esc(picked.area.spec.label)}, ${list.length} affected.`);
    }
    if (s.trip) {
      if (!list.length) { warn(`Target a creature before using ${fx.name}.`); return null; }
      await runTrip(actor, fx, s, list[0], out);
    } else if (hasEffect(s.rider)) {
      const r = await resolvePlan(actor, s.rider, s.rider.touch ? list.slice(0, 1) : list, ctx);
      out.lines.push(...r.lines);
      if (r.affected || r.dealt) await onStrikeHit(actor, fx, { ...s, rider: null }, list[0], r, out, list);
    } else out.lines.push(tail(fx.body));
    return out;
  }

  const me = tokenOf(actor);
  let foes = targets.filter((t) => t.actor !== actor);
  if (me && foes.length > 1) {
    const hostile = foes.filter((t) => t.token.document?.disposition !== me.document?.disposition);
    if (hostile.length) foes = hostile;
  }
  const chosen = await pickAttack(actor, fx.name);
  if (!chosen) return null;
  const { attack, list } = chosen;
  if (!attack) { out.lines.push("No melee attack available."); return out; }
  if (s.all && !foes.length) foes = nearby(actor, attack.reachFt || 5, "enemies");
  if (!foes.length) {
    out.lines.push(`${esc(describeManeuver({ strike: s }) || "Melee attack")}.`);
    out.lines.push(chatButton("sub-strike", "Resolve against targeted tokens", { actor: actor.uuid, name: fx.name }));
    return out;
  }

  const swing = async (target, atk, bonus = null, extraMod = 0) => {
    let mod = s.mod + extraMod;
    let acMode = s.acMode;
    let extra = [...s.extra];
    let mult = 1;
    let rider = s.rider;
    if (s.vsMod && creatureTags(target.actor).includes(s.vsMod.vs)) mod += s.vsMod.mod;
    if (s.check) {
      const dc = s.check.dc || int(target.actor.system.attributes?.ac?.normal) || 10;
      const r = await rollD20(skillMod(actor, s.check.skill));
      out.rolls.push(r);
      const ok = r.total >= dc;
      out.lines.push(`${skillLabel(s.check.skill)} check <strong>${r.total}</strong> vs DC ${dc}: ${ok ? "success" : "failed"}.`);
      if (ok) { extra.push(...s.check.extra); mult = s.check.mult; if (s.check.flat) acMode = "flatFooted"; }
      else { mod += s.check.failMod; if (s.check.gate) { extra = []; acMode = "auto"; rider = null; } }
    }
    const flat = target.actor.system.attributes?.combat?.flatFooted === true || acMode === "flatFooted";
    const bonusDmg = martialMeleeDamageBonus(actor, { flanked: flat, targetActor: target.actor });
    if (bonusDmg) extra.push({ formula: String(bonusDmg), type: "", label: "Battle cunning" });
    const res = await quickAttack(actor, target.actor, strikeAttack(atk, s, extra, { mult, noDamage: Boolean(s.checkDamage) }), { bonus, mod, acMode, origin: "strike", sneak: !s.checkDamage });
    out.rolls.push(...res.rolls);
    out.lines.push(s.checkDamage && res.hit ? res.text.replace(/ for <strong>.*?<\/strong>.*$/, ".") : res.text);
    if (res.hit && s.checkDamage) {
      const r = await rollD20(skillMod(actor, "con"));
      out.rolls.push(r);
      const d = await dealDamage(target.actor, Math.max(0, r.total * s.checkDamage), { damageType: atk.damageType, derived: atk.derived, source: actor, label: fx.name });
      out.lines.push(`Concentration check ${r.total}: <strong>${d.finalAmount}</strong> damage.`);
    }
    if (res.hit) await onStrikeHit(actor, fx, { ...s, rider }, target, res, out, foes);
    return res;
  };

  const down = (t) => int(t.actor.system.attributes?.hp?.value) <= 0;
  if (s.full) {
    const seq = [...(attack.attackBonuses || [attack.primaryBonus])];
    if (s.extraAttack) seq.unshift(attack.primaryBonus);
    for (let i = 0; i < s.full; i++) for (const b of seq) await swing(foes.find((f) => !down(f)) || foes[0], attack, b);
  } else if (s.repeat) {
    let pen = 0;
    for (let i = 0; i < 12; i++) {
      const r = await swing(foes[0], attack, null, -pen);
      if (!r.hit || r.dropped) break;
      pen += s.repeat;
    }
  } else if (s.all) {
    for (const f of foes) for (let i = 0; i < s.attacks; i++) await swing(f, attack);
  } else {
    for (let i = 0; i < s.attacks; i++) {
      const off = s.twoWeapons && i === 1 ? list.find((a) => a.id !== attack.id) || attack : attack;
      await swing(s.spread ? foes[i % foes.length] : foes[0], off);
    }
  }
  if (s.selfPenalty.length || s.selfFlat) {
    out.lines.push(`${esc(actor.name)}: ${esc(await applyBuff(actor, `${fx.name} (opening)`, { changes: s.selfPenalty, extra: s.selfFlat ? { flatFooted: true } : {}, rounds: 1, caster: actor, hostile: true }))}`);
  }
  out.lines.push(...s.notes.map(esc));
  return out;
}

onChatAction("sub-strike", async (data, _msg, btn) => {
  const actor = await actorFromUuid(data.actor);
  if (!actor?.isOwner) return warn("Only the owner can resolve this strike.");
  const item = itemsOf(actor).find((i) => i.name === data.name);
  const targets = targetList();
  if (!item || !targets.length) return warn("Target one or more tokens first.");
  const fx = effectsFor(actor, item);
  const res = await runStrike(actor, fx, fx.strike || fx.counter?.strike, targets);
  if (!res) return;
  btn.disabled = true;
  await card(actor, fx.name, res.lines, res.rolls);
});

/* ---------- counters ---------- */

const lastHits = new Map();
/** Remember the latest attack on an actor so a counter can answer it. */
export function rememberAttack(ev) {
  if (!ev?.target?.uuid) return;
  lastHits.set(ev.target.uuid, { attacker: ev.attacker?.uuid, total: int(ev.rolls?.[0]?.total), damage: int(ev.damage), hit: Boolean(ev.hit), at: Date.now() });
}
function recentHit(actor) {
  const h = lastHits.get(actor.uuid);
  return h && Date.now() - h.at < 10 * 60000 ? h : null;
}

async function refund(actor, n, out) {
  if (!(n > 0)) return;
  await heal(actor, n);
  out.lines.push(`${n} damage from the countered attack is undone.`);
}

async function runCounter(actor, fx, c, targets) {
  const out = { lines: [], rolls: [] };
  const last = recentHit(actor);
  const foe = targets[0] || (last ? { actor: await actorFromUuid(last.attacker) } : null);
  const askAttack = async (who) => {
    const h = recentHit(who);
    return promptFields(fx.name, [
      { name: "total", label: "Incoming attack roll", type: "number", value: h?.total || 0 },
      { name: "damage", label: "Damage already taken", type: "number", value: h?.damage || 0 },
    ], { okLabel: "Counter" });
  };
  const askSave = (fixed) => promptFields(fx.name, [
    ...(fixed ? [] : [{ name: "save", label: "Save", type: "select", value: "will", options: Object.entries(SAVE_NAMES).map(([value, label]) => ({ value, label })) }]),
    { name: "dc", label: "Save DC (0 if unknown)", type: "number", value: 0 },
  ], { okLabel: "Roll" });
  const verdict = (r, dc) => (!dc ? "" : (r.natural === 20 || (r.natural !== 1 && r.total >= dc)) ? ` vs DC ${dc}: <strong>saved</strong>` : ` vs DC ${dc}: <strong>failed</strong>`);

  switch (c.kind) {
    case "riposte":
      return runStrike(actor, fx, c.strike, foe?.actor ? [foe] : []);
    case "skillSave": case "rerollSave": case "saveBonus": {
      const v = await askSave(c.save);
      if (!v) return null;
      const save = c.save || v.save;
      if (c.kind === "skillSave") {
        const r = await rollD20(skillMod(actor, c.skill));
        out.rolls.push(r);
        out.lines.push(`${skillLabel(c.skill)} check in place of a ${SAVE_NAMES[save]} save: <strong>${r.total}</strong>${v.dc ? ` vs DC ${v.dc}: <strong>${r.total >= v.dc ? "saved" : "failed"}</strong>` : ""}.`);
      } else {
        const r = await rollSave(actor, save, v.dc || 0, c.bonus || 0);
        out.rolls.push(r);
        out.lines.push(`${SAVE_NAMES[save]} save${c.bonus ? ` (+${c.bonus})` : " reroll"}: <strong>${r.total}</strong>${verdict(r, v.dc)}.`);
      }
      return out;
    }
    case "skillAc": case "parry": case "ac": {
      const who = c.ally ? targets[0]?.actor : actor;
      if (!who) { warn(`Target the ally ${fx.name} protects.`); return null; }
      const v = await askAttack(who);
      if (!v) return null;
      let blocked = false;
      if (c.kind === "ac") {
        const bonus = c.bonus + (c.shield ? int(actor.system.attributes?.ac?.bonuses?.shield) : 0);
        if (v.total) {
          const ac = int(who.system.attributes?.ac?.normal) + bonus;
          blocked = v.total < ac;
          out.lines.push(`${esc(who.name)} gains +${bonus} AC (${ac}) against ${v.total}: <strong>${blocked ? "the attack misses" : "the attack still hits"}</strong>.`);
        } else {
          out.lines.push(`${esc(who.name)}: ${esc(await applyBuff(who, fx.name, { changes: [change(c.type === "dodge" ? "dodge" : "ac", bonus, c.type || "")], extra: { oneAttack: true }, rounds: 1, caster: actor }))} against the next attack.`);
        }
      } else {
        const mod = c.kind === "skillAc" ? skillMod(actor, c.skill) : (bestAttack(actor, { meleeOnly: true })?.primaryBonus || 0) + (c.mod || 0);
        const r = await rollD20(mod);
        out.rolls.push(r);
        blocked = v.total ? (c.kind === "skillAc" ? v.total < r.total : r.total > v.total) : false;
        out.lines.push(`${c.kind === "skillAc" ? `${skillLabel(c.skill)} check as AC` : "Parry roll"}: <strong>${r.total}</strong>${v.total ? ` vs ${v.total}: <strong>${blocked ? "attack turned aside" : "the attack gets through"}</strong>` : ""}.`);
      }
      if (blocked) { await refund(who, v.damage, out); lastHits.delete(who.uuid); }
      return out;
    }
    case "opposed": {
      if (!foe?.actor) { warn(`Target a creature before using ${fx.name}.`); return null; }
      const ab = [...c.abilities].sort((a, b) => abMod(actor, b) - abMod(actor, a))[0];
      const a = await rollD20(abMod(actor, ab));
      const b = await rollD20(abMod(foe.actor, ab));
      out.rolls.push(a, b);
      out.lines.push(`Opposed ${ABILITY_LABELS[ab]} check: <strong>${a.total}</strong> vs ${esc(foe.actor.name)} ${b.total}: ${a.total > b.total ? "success" : "failed"}.`, tail(fx.body));
      return out;
    }
    case "incorporeal":
      out.lines.push(esc(await applyBuff(actor, fx.name, { extra: { incorporeal: true }, rounds: 1, caster: actor })));
      return out;
    case "effect": {
      const picked = await chooseTargets(actor, c.plan, { name: fx.name, targets });
      const r = await resolvePlan(actor, c.plan, picked?.targets || [], { name: fx.name, dc: c.dc, level: initiatorLevel(actor, fx.name), rolls: out.rolls });
      out.lines.push(...r.lines);
      return out;
    }
    default:
      out.lines.push(tail(fx.body));
      return out;
  }
}

/* ---------- boosts ---------- */

async function runBoost(actor, fx, b, targets, dual) {
  const out = { lines: [], rolls: [] };
  const level = initiatorLevel(actor, fx.name);
  if (b.initiative) {
    out.lines.push((await shiftInitiative(actor, b.initiative)) ? `Initiative improves by ${b.initiative}.` : `Initiative improves by ${b.initiative} (no active combat).`);
    return out;
  }
  if (b.allyInitiative) {
    const ally = targets[0]?.actor;
    const find = (a) => game.combat?.combatants?.find((c) => c.actor?.uuid === a?.uuid || c.actorId === a?.id);
    const mine = find(actor);
    const theirs = find(ally);
    if (!mine || !theirs) { warn(`Target an ally in the same combat before using ${fx.name}.`); return null; }
    await shiftInitiative(ally, (Number(mine.initiative) || 0) - 1 - (Number(theirs.initiative) || 0));
    out.lines.push(`${esc(ally.name)} now acts right after ${esc(actor.name)}.`);
    return out;
  }
  if (b.halfHp) {
    const hp = actor.system.attributes?.hp || {};
    if (int(hp.value) > int(hp.max) / 2) { warn(`${fx.name} requires half your hit points or fewer.`); return null; }
  }
  if (b.plan) {
    const picked = await chooseTargets(actor, b.plan, { name: fx.name, range: fx.headers.range, area: b.area, level, targets });
    if (!picked) return null;
    let list = picked.targets;
    const me = tokenOf(actor);
    if (picked.area && me) list = list.filter((t) => t.token?.document?.disposition !== me.document?.disposition);
    const r = await resolvePlan(actor, b.plan, list, { name: fx.name, level, dc: b.dc, rolls: out.rolls });
    out.lines.push(...r.lines);
    return out;
  }
  if (b.heal) out.lines.push(`${esc(actor.name)} heals <strong>${await heal(actor, await roll(b.heal, out.rolls))}</strong>.`);
  if (b.tempHp) { const n = await roll(b.tempHp, out.rolls); await giveTempHp(actor, fx.name, n); out.lines.push(`${n} temporary HP.`); }
  if (b.cure) out.lines.push(await cureAfflictions(actor, b.cure));
  if (b.skill) {
    const r = await rollD20(skillMod(actor, b.skill));
    out.rolls.push(r);
    out.lines.push(`${skillLabel(b.skill)} check: <strong>${r.total}</strong>.`);
  }
  if (b.invisible) { await applyCondition(actor, "invisible", b.rounds || 1); out.lines.push(`${esc(actor.name)} is invisible.`); }
  if (b.alias) {
    const spell = await lookupSpell(b.alias);
    if (spell) {
      const r = await castAlias(actor, spell, { name: fx.name, level, dc: b.dc, rounds: b.rounds, self: true });
      if (!r) return null;
      out.lines.push(...r.lines); out.rolls.push(...r.rolls);
    }
  }
  const active = b.changes?.length || hasExtra(b.extra);
  if (active) {
    const prev = subState(actor).martial?.boosts || [];
    if (b.endOfTurn && !dual) for (const n of prev) await removeBuff(actor, n);
    const who = [actor, ...(b.allies ? nearby(actor, b.allies, "allies").map((t) => t.actor) : [])];
    for (const a of who) await applyBuff(a, fx.name, { changes: b.changes, extra: b.extra, rounds: b.rounds || 1, caster: actor });
    if (b.endOfTurn) await setSub(actor, "martial.boosts", dual ? [...prev, fx.name] : [fx.name]);
    out.lines.push(`${b.endOfTurn ? "Until the end of your turn" : `For ${b.rounds || 1} round(s)`}: ${esc(summary(b.changes, b.extra))}${who.length > 1 ? ` (${who.length} creatures)` : ""}.`);
  }
  if (b.extraAttacks) {
    const attack = bestAttack(actor, { meleeOnly: true });
    if (attack && targets.length) {
      for (let i = 0; i < b.extraAttacks; i++) {
        const r = await quickAttack(actor, targets[i % targets.length].actor, attack, { origin: "boost", sneak: true });
        out.lines.push(r.text); out.rolls.push(...r.rolls);
      }
    } else out.lines.push(`You may make ${b.extraAttacks} extra attack(s).`, chatButton("sub-extra", "Make extra attacks", { actor: actor.uuid, n: b.extraAttacks, name: fx.name }));
  }
  if (!out.lines.length) {
    if (b.rounds > 1) await applyBuff(actor, fx.name, { rounds: b.rounds, caster: actor, description: fx.body.slice(0, 200) });
    out.lines.push(tail(fx.body));
  }
  return out;
}

onChatAction("sub-extra", async (data, _m, btn) => {
  const actor = await actorFromUuid(data.actor);
  const targets = targetList();
  if (!actor?.isOwner || !targets.length) return warn("Target a creature first.");
  btn.disabled = true;
  const lines = [];
  const rolls = [];
  for (let i = 0; i < data.n; i++) {
    const r = await quickAttack(actor, targets[i % targets.length].actor, bestAttack(actor, { meleeOnly: true }), { origin: "boost", sneak: true });
    lines.push(r.text); rolls.push(...r.rolls);
  }
  await card(actor, data.name, lines, rolls);
});

export async function clearBoosts(actor) {
  const list = subState(actor).martial?.boosts || [];
  if (!list.length) return;
  await setSub(actor, "martial.boosts", []);
  for (const n of list) await removeBuff(actor, n);
}

/** Resolve a maneuver. Returns { lines, rolls }, or null when cancelled. */
export async function resolveManeuver(actor, item, { dual = false } = {}) {
  const fx = effectsFor(actor, item);
  if (!fx) return { lines: [], rolls: [] };
  const targets = targetList();
  const res = fx.strike ? await runStrike(actor, fx, fx.strike, targets)
    : fx.counter ? await runCounter(actor, fx, fx.counter, targets)
      : fx.boost ? await runBoost(actor, fx, fx.boost, targets, dual) : { lines: [], rolls: [] };
  if (res && fx.action) res.lines.unshift(`<em>${esc(fx.discipline)} ${fx.level} ${esc(fx.type)}, ${esc(fx.action)}</em>`);
  return res;
}

/* ---------- recovery ---------- */

const grantedOf = (actor) => subState(actor).martial?.granted || [];
const inCombat = (actor) => Boolean(globalThis.game?.combat?.started && game.combat.combatants.some((c) => c.actor?.uuid === actor.uuid));

async function storeCrusader(actor, st) {
  await updateAnyActor(actor, { "system.rules.subsystems.martial.granted": st.granted, "system.specialClasses.crusader.maneuversExpended": st.expended });
}

/** Crusaders may only use granted maneuvers during combat. */
export async function crusaderAllows(actor, name) {
  const { readied, expended } = martialLists(actor, "crusader");
  if (!readied.length || !inCombat(actor)) return true;
  let granted = grantedOf(actor).filter((g) => has(readied, g));
  if (!granted.length) {
    granted = crusaderDeal(readied, actorClassLevel(actor, "crusader")).granted;
    await setSub(actor, "martial.granted", granted);
  }
  if (has(granted, name) || has(expended, name)) return true;
  warn(`${name} is withheld. Granted: ${granted.filter((g) => !has(expended, g)).join(", ") || "none"}.`);
  return false;
}

export async function crusaderTurn(actor) {
  const level = actorClassLevel(actor, "crusader");
  const { readied, expended } = martialLists(actor, "crusader");
  if (!level || !readied.length) return;
  const granted = grantedOf(actor);
  const first = !granted.length || subState(actor).martial?.combat !== game.combat?.id;
  const st = first ? crusaderDeal(readied, level) : crusaderAdvance(readied, granted, expended, level);
  await storeCrusader(actor, st);
  if (first) await setSub(actor, "martial.combat", game.combat?.id || "");
  const avail = st.granted.filter((g) => !has(st.expended, g));
  await card(actor, "Granted maneuvers", [`${first ? "Granted" : st.refreshed ? "All maneuvers recovered. Granted" : "Available"}: ${esc(avail.join(", ") || "none")}.`]);
}

export async function recoverManeuvers(actor, kind) {
  const { readied, expended } = martialLists(actor, kind);
  const title = `${kind[0].toUpperCase()}${kind.slice(1)} recovery`;
  const path = `system.specialClasses.${kind}.maneuversExpended`;
  if (kind === "crusader") {
    if (!readied.length) { ui.notifications?.info("No readied maneuvers."); return false; }
    const granted = grantedOf(actor);
    const st = granted.length ? crusaderAdvance(readied, granted, expended, actorClassLevel(actor, kind)) : crusaderDeal(readied, actorClassLevel(actor, kind));
    await storeCrusader(actor, st);
    await card(actor, title, [`${st.refreshed ? "All maneuvers recovered. " : ""}Granted: ${esc(st.granted.filter((g) => !has(st.expended, g)).join(", "))}.`]);
    return true;
  }
  if (!expended.length) { ui.notifications?.info("No expended maneuvers to recover."); return false; }
  if (kind === "swordsage") {
    let pickName = expended[0];
    if (expended.length > 1) {
      const v = await promptFields(title, [{ name: "m", label: "Maneuver", type: "select", options: expended }], { okLabel: "Recover" });
      if (!v) return false;
      pickName = v.m;
    }
    await actor.update({ [path]: expended.filter((n) => n !== pickName) });
    await card(actor, title, [`Recovered ${esc(pickName)} (full-round action).`]);
    return true;
  }
  await actor.update({ [path]: [] });
  const lines = [`Recovered ${esc(expended.join(", "))} (swift action followed by a melee attack or a standard action).`];
  const rolls = [];
  const t = targetList()[0];
  if (kind === "warblade" && t) {
    const r = await quickAttack(actor, t.actor, bestAttack(actor, { meleeOnly: true }), { origin: "recovery", sneak: true });
    lines.push(r.text); rolls.push(...r.rolls);
  }
  await card(actor, title, lines, rolls);
  return true;
}

/* ---------- counter offers ---------- */

function availableCounters(actor) {
  return itemsOf(actor).filter((i) => {
    if (i.type !== "feature") return false;
    const p = parseMartialManeuver(i);
    if (p?.type !== "counter") return false;
    const kind = martialManeuverKindForActor(actor, i.name);
    if (!kind) return true;
    const l = martialLists(actor, kind);
    if (has(l.expended, i.name) || (l.readied.length && !has(l.readied, i.name))) return false;
    return kind !== "crusader" || !grantedOf(actor).length || has(grantedOf(actor), i.name);
  });
}

/** Offer readied counters after an attack lands on an adept. */
export async function offerCounters(ev) {
  const actor = ev.target;
  if (!actor || !ev.hit || subState(actor).martial?.noOffer) return;
  if (!ADEPTS.some((k) => actorClassLevel(actor, k))) return;
  rememberAttack(ev);
  const list = availableCounters(actor).filter((i) => ["parry", "ac", "skillAc", "riposte", "incorporeal"].includes(effectsFor(actor, i)?.counter?.kind));
  if (!list.length) return;
  const h = lastHits.get(actor.uuid);
  await card(actor, `${actor.name} may counter`, [list.map((i) => chatButton("sub-counter", i.name, { actor: actor.uuid, name: i.name, hit: h })).join(" ")]);
}

onChatAction("sub-counter", async (data, _m, btn) => {
  const actor = await actorFromUuid(data.actor);
  if (!actor?.isOwner) return warn("Only the owner can use this counter.");
  const item = itemsOf(actor).find((i) => i.name === data.name);
  if (!item) return;
  lastHits.set(actor.uuid, { ...data.hit, at: Date.now() });
  const { initiateMartialManeuver } = await import("../helpers/martial-maneuver-use.mjs");
  if (await initiateMartialManeuver(actor, item)) btn.disabled = true;
});

/* ---------- sheet ---------- */

export function renderMartialPanel(actor, root) {
  const kinds = ADEPTS.filter((k) => actorClassLevel(actor, k));
  if (!kinds.length) return;
  const kind = kinds[0];
  const buttons = kinds.map((k) => ({ label: `Recover (${k})`, title: k === "warblade" ? "Target a foe first to follow with a melee attack" : "", onClick: () => recoverManeuvers(actor, k) }));
  buttons.push({ label: "Refresh all", title: "End of encounter", onClick: async () => {
    const patch = { "system.rules.subsystems.martial.granted": [] };
    for (const k of kinds) patch[`system.specialClasses.${k}.maneuversExpended`] = [];
    await actor.update(patch);
  } });
  const off = Boolean(subState(actor).martial?.noOffer);
  buttons.push({ label: off ? "Counter prompts off" : "Counter prompts on", active: !off, onClick: () => setSub(actor, "martial.noOffer", !off) });
  const panel = addSheetPanel(root, classTab(actor, new RegExp(kind, "i")), "sub-martial", "Maneuver effects", buttons, `<p>Initiator level ${initiatorLevel(actor)}. Target foes, then initiate a maneuver.</p>`);
  const rows = [];
  for (const item of itemsOf(actor)) {
    if (item.type !== "feature") continue;
    const fx = effectsFor(actor, item);
    if (!fx) continue;
    const k = martialManeuverKindForActor(actor, item.name) || kind;
    const l = martialLists(actor, k);
    let state = "";
    if (!fx.stance) {
      if (has(l.expended, item.name)) state = "expended";
      else if (k === "crusader" && grantedOf(actor).length && has(l.readied, item.name)) state = has(grantedOf(actor), item.name) ? "granted" : "withheld";
    } else if (item.system.active === true) state = "active";
    rows.push({ html: `<strong>${esc(item.name)}</strong> <small>${esc(fx.type)}${state ? `, ${state}` : ""}</small><br><small>${esc(describeManeuver(fx) || "manual")}</small>` });
  }
  panelRows(panel, rows);
}
