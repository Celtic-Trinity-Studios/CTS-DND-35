/**
 * Monster full attacks and special attacks in play.
 */

import { buildManeuverDefense, grappleBonus, maneuverBlocked, opposedWins, specialSizeModifier } from "../helpers/combat-maneuvers.mjs";
import { getTargetDefense } from "../helpers/combat-resolution.mjs";
import { frightCondition, fullAttackRoutines, immunityTags, isAreaSpecial, tooBig } from "../helpers/monster-combat.mjs";
import { describeSpecial, findAbilityDamage, triggerMatches } from "../helpers/monster-specials.mjs";
import { actorHitDice, creatureTags, emitRulesEvent, isImmune, savedDamage } from "../helpers/rules-shared.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel } from "../helpers/size-rules.mjs";
import { abilityIsProtected, zeroAbilityCondition } from "../helpers/world-afflictions.mjs";
import { dealDamage, quickAttack, rollHitDamage, usableAttacks } from "./quick-attack.mjs";
import {
  addBuff, applyCondition, chatButton, clearCondition, esc, postCard, promptFields, rollD20, rollFormula, rollSave,
  targetedActors, updateAnyActor,
} from "./rules-actions.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const M = "system.rules.monsters";
const ORIGIN = "monster-full";
const ABBR = { str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" };
const warn = (msg) => globalThis.ui?.notifications?.warn(msg);
const who = (a) => esc(a?.token?.name || a?.name || "Creature");
const conds = (a) => a?.system?.details?.status?.conditions || {};
const isDown = (a) => Boolean(conds(a).dead) || a?.system?.details?.status?.vitality === "dead";
const sizeOf = (a) => getSizeIndex(a?.system?.traits?.effectiveSize || a?.system?.traits?.size || "med");
const stateOf = (a) => a?.system?.rules?.monsters || {};
const para = (lines) => lines.filter(Boolean).map((l) => `<p>${l}</p>`).join("");

export const monsterSpecials = (actor) => actor?.system?.attributes?.monster?.specials || [];
export const findSpecial = (actor, id) => monsterSpecials(actor).find((s) => s.id === id) || null;
export const routinesFor = (actor) => fullAttackRoutines(usableAttacks(actor));
const held = (actor) => (stateOf(actor).held || []).filter(Boolean);
const swallowed = (actor) => (stateOf(actor).swallowed || []).filter(Boolean);

async function actorAt(uuid) {
  if (!uuid) return null;
  const doc = await fromUuid(uuid);
  return (doc?.documentName === "Token" ? doc.actor : doc) || null;
}

async function roll(formula, rolls) {
  if (/^-?\d+$/.test(String(formula))) return n(formula);
  const r = await rollFormula(formula);
  rolls.push(r);
  return r.total;
}

async function kill(actor) {
  try {
    const { killActor } = await import("./world-common.mjs");
    return await killActor(actor);
  } catch {
    return applyCondition(actor, "dead");
  }
}

function naturalDerived(actor) {
  const bypass = actor.system?.attributes?.monster?.bypass || [];
  return { bypass, magic: bypass.includes("magic") };
}

async function hurt(actor, target, amount, type, label) {
  const res = await dealDamage(target, Math.max(0, amount), { damageType: type || "", derived: naturalDerived(actor), source: actor, label });
  return `<strong>${res.finalAmount}</strong>${type ? ` ${esc(type)}` : ""} damage${res.notes?.length ? ` (${esc(res.notes.join(", "))})` : ""}`;
}

function damageParts(actor, s) {
  const parts = [];
  if (s.damage) parts.push({ formula: s.damage, type: s.damageType });
  else if (s.fromAttack) {
    const list = usableAttacks(actor, { meleeOnly: true }).filter((a) => !a.isUnarmedFallback);
    const a = list.find((x) => triggerMatches([s.fromAttack], x.name)) || list[0];
    if (a) parts.push({ formula: a.derived.damageFormulaNoSneak || a.baseDamageFormula, type: a.damageType });
  }
  for (const x of s.extra || []) if (!x.onCrit) parts.push({ formula: x.formula, type: x.type });
  return parts;
}

async function rollParts(parts, rolls) {
  const out = [];
  for (const p of parts) out.push({ ...p, amount: Math.max(1, await roll(p.formula, rolls)) });
  return out;
}
async function applyParts(actor, target, s, rolled) {
  const bits = [];
  for (const p of rolled) bits.push(await hurt(actor, target, p.amount, p.type, s.name));
  return bits.join(" and ") || "no damage listed";
}
const dealParts = async (actor, target, s, rolls) => applyParts(actor, target, s, await rollParts(damageParts(actor, s), rolls));

async function opposed(actor, target, aMod, dMod, rolls, label) {
  const a = await rollD20(aMod);
  const d = await rollD20(dMod);
  rolls.push(a, d);
  return { win: opposedWins(a.total, aMod, d.total, dMod), text: `${label} <strong>${a.total}</strong> vs ${who(target)}'s <strong>${d.total}</strong>` };
}
const grappleCheck = (actor, target, rolls) => opposed(actor, target, grappleBonus(actor), grappleBonus(target), rolls, "Grapple");

async function loseAbilities(target, list, rolls) {
  const bits = [];
  let total = 0;
  for (const a of list || []) {
    const ab = target.system?.abilities?.[a.ability];
    if (!ab) continue;
    if (abilityIsProtected(target, a.ability) || (a.drain && isImmune(target, "ability-drain"))) { bits.push(`immune to ${ABBR[a.ability]} ${a.drain ? "drain" : "damage"}`); continue; }
    const score = n(ab.effective ?? ab.value);
    const loss = Math.min(Math.max(0, await roll(a.formula, rolls)), Math.max(0, score));
    const field = a.drain ? "drain" : "damage";
    if (loss) await updateAnyActor(target, { [`system.abilities.${a.ability}.${field}`]: n(ab[field]) + loss });
    total += loss;
    let bit = `<strong>${loss} ${ABBR[a.ability]}</strong> ${a.drain ? "drain" : "damage"}`;
    if (loss && score - loss <= 0) {
      const c = zeroAbilityCondition(a.ability);
      if (c === "dead") await kill(target); else await applyCondition(target, c);
      bit += ` (${c})`;
    }
    bits.push(bit);
  }
  return { total, text: bits.join(", ") };
}

async function gainTemp(actor, amount) {
  if (amount <= 0) return "";
  await updateAnyActor(actor, { "system.attributes.hp.temp": n(actor.system.attributes.hp.temp) + amount });
  return `${who(actor)} gains ${amount} temporary hit points.`;
}

const immuneTo = (target, tags) => tags.find((t) => isImmune(target, t)) || "";

async function inflict(target, condition, duration, rolls) {
  if (condition === "dead") { await kill(target); return "<strong>slain</strong>"; }
  const rounds = duration ? Math.max(1, await roll(duration, rolls)) : 0;
  await applyCondition(target, condition, rounds);
  return `<strong>${esc(condition)}</strong>${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}`;
}

async function saveVs(target, s, rolls, tags = []) {
  const r = await rollSave(target, s.save || "fort", s.dc, 0, tags);
  rolls.push(r);
  return r;
}

const tooBigText = (s, t) => `${who(t)} is too large (affects ${esc(getSizeLabel(getSizeKey(Math.max(0, s.maxSize))))} or smaller).`;
const button = (actor, s, target, label = s.name, extra = {}) => chatButton("monster-special", label, { a: actor.uuid, id: s.id, t: target?.uuid || "", ...extra });

function followUps(actor, target) {
  return monsterSpecials(actor).filter((x) => ["constrict", "rake", "swallow"].includes(x.kind) || x.onGrapple).map((x) => button(actor, x, target)).join(" ");
}

async function hold(actor, target) {
  await applyCondition(target, "grappled");
  await applyCondition(actor, "grappled");
  await updateAnyActor(actor, { [`${M}.held`]: [...new Set([...held(actor), target.uuid])] });
}

export async function releaseHeld(actor, uuid = "") {
  const list = held(actor);
  for (const id of list) {
    if (uuid && id !== uuid) continue;
    const t = await actorAt(id);
    if (t) await clearCondition(t, "grappled");
  }
  const rest = uuid ? list.filter((id) => id !== uuid) : [];
  await updateAnyActor(actor, { [`${M}.held`]: rest });
  if (!rest.length) await clearCondition(actor, "grappled");
}

/* ---------------- Individual specials ---------------- */

async function rakeSwings(actor, target, s, rolls, mod = 0) {
  const base = usableAttacks(actor, { meleeOnly: true }).find((a) => !a.isUnarmedFallback);
  const bonus = s.attack ?? base?.primaryBonus ?? n(actor.system.attributes.bab?.total);
  const dmg = s.damage || base?.derived?.damageFormulaNoSneak || "1d4";
  const derived = { ...naturalDerived(actor), attackBonuses: [bonus], baseDamageFormula: dmg, damageFormulaNoSneak: dmg, damageFormula: dmg, damageType: s.damageType || "slashing", threat: 20, multiplier: 2, notes: [] };
  const attack = { id: "monster-rake", item: null, name: "Rake", mode: { key: "melee", isRanged: false, isTouch: false }, attackBonuses: [bonus], primaryBonus: bonus, baseDamageFormula: dmg, damageFormula: dmg, damageType: derived.damageType, threat: 20, multiplier: 2, derived, notes: [] };
  const lines = [];
  for (let i = 0; i < (s.count || 2); i++) {
    const r = await quickAttack(actor, target, attack, { mod, origin: ORIGIN });
    rolls.push(...r.rolls);
    lines.push(r.text);
  }
  return lines;
}

async function afflict(actor, target, s, rolls) {
  const kind = s.kind === "disease" ? "disease" : "poison";
  const name = kind === "disease" ? s.affliction || s.name : `${actor.name} ${s.name.toLowerCase()}`;
  try {
    const { exposeToAffliction } = await import("./afflictions.mjs");
    const res = await exposeToAffliction(target, { name, kind, dc: s.dc, initial: s.initial || "", secondary: s.secondary || "", tags: [kind], ...(s.incubation != null ? { incubation: s.incubation } : {}) });
    if (res?.ok !== false) return res.already ? `${who(target)}: ${esc(res.text)}` : "";
  } catch (err) {
    console.warn("CTS 3.5e SRD | affliction fallback", err);
  }
  if (isImmune(target, kind)) return `${who(target)} is immune to ${kind}.`;
  const r = await saveVs(target, { ...s, save: "fort" }, rolls, [kind]);
  if (r.success) return `${who(target)}: ${r.text}.`;
  const list = findAbilityDamage(`${s.initial || ""} damage`);
  return `${who(target)}: ${r.text}. ${list.length ? (await loseAbilities(target, list, rolls)).text : esc(s.initial || "")}`;
}

async function drainLevels(actor, target, s, rolls) {
  if (isImmune(target, "energy-drain")) return [`${who(target)} is immune to energy drain.`];
  const gained = Math.max(1, await roll(s.levels || "1", rolls));
  const total = n(target.system.attributes?.negativeLevels) + gained;
  await updateAnyActor(target, { "system.attributes.negativeLevels": total, "system.rules.world.drainDc": s.dc });
  const lines = [`${who(target)} gains <strong>${gained}</strong> negative level${gained > 1 ? "s" : ""} (now ${total}).`];
  const hd = actorHitDice(target);
  if (hd && total >= hd) { await kill(target); lines.push("<strong>Negative levels equal Hit Dice. The creature dies.</strong>"); }
  else lines.push(`Fortitude DC ${s.dc} to remove each after 24 hours. ${chatButton("world-drain-save", "Roll removal saves", { uuid: target.uuid })}`);
  lines.push(await gainTemp(actor, (s.tempHp || 0) * gained));
  return lines;
}

async function conditionEffect(actor, target, s, rolls) {
  const tags = immunityTags(s);
  const imm = immuneTo(target, tags);
  if (imm) return `${who(target)} is immune (${esc(imm)}).`;
  if (s.kind === "gaze" && conds(target).blinded) return `${who(target)} is blinded and unaffected.`;
  const r = await saveVs(target, s, rolls, tags);
  if (r.success) return `${who(target)}: ${r.text}.`;
  const bits = [];
  if (s.condition) bits.push(await inflict(target, s.condition, s.duration, rolls));
  if (s.abilities?.length) bits.push((await loseAbilities(target, s.abilities, rolls)).text);
  if (s.attackPenalty) {
    const rounds = Math.max(1, await roll(s.duration || "1d4", rolls));
    await addBuff(target, { name: s.name, changes: [{ key: "attack", formula: String(-s.attackPenalty), bonusType: "" }], rounds, caster: actor, description: s.text });
    bits.push(`−${s.attackPenalty} on attack rolls for ${rounds} rounds`);
  }
  if (s.damage) bits.push(await dealParts(actor, target, s, rolls));
  return `${who(target)}: ${r.text}. ${bits.join(", ") || esc(s.text || "Affected.")}`;
}

async function areaDamage(actor, targets, s, rolls) {
  const rolled = await rollParts(damageParts(actor, s), rolls);
  const half = s.half !== false;
  const lines = [];
  for (const t of targets) {
    if (tooBig(s, sizeOf(t))) { lines.push(tooBigText(s, t)); continue; }
    const r = await saveVs(t, s, rolls, [s.damageType, s.kind === "breath" ? "breath" : s.kind].filter(Boolean));
    const taken = rolled.map((p) => ({ ...p, amount: savedDamage(t.system, p.amount, { save: s.save, saved: r.success, half }) }));
    let line = `${who(t)}: ${r.text}. ${taken.some((p) => p.amount > 0) ? await applyParts(actor, t, s, taken) : "No damage"}.`;
    if (s.kind === "crush" && !r.success) { await applyCondition(t, "pinned"); line += " <strong>Pinned.</strong>"; }
    lines.push(line);
  }
  return lines;
}

async function swallowDamage(actor, target, s, rolls) {
  const lines = [`${who(target)} (inside ${who(actor)}) takes ${await dealParts(actor, target, s, rolls)}.`];
  if (s.condition && !conds(target)[s.condition]) lines.push(await conditionEffect(actor, target, { ...s, damage: "", extra: [] }, rolls));
  const drain = s.drains && monsterSpecials(actor).find((x) => x.kind === "energyDrain");
  if (drain) lines.push(...(await drainLevels(actor, target, drain, rolls)));
  return lines;
}

async function resolveOne(actor, t, s, rolls, opts) {
  switch (s.kind) {
    case "grab": {
      if (tooBig(s, sizeOf(t))) return [tooBigText(s, t)];
      const blocked = isImmune(t, "grapple") ? `${who(t)} cannot be grappled.` : t.system?.attributes?.traits?.freedomOfMovement ? "Freedom of movement protects the target from grappling." : "";
      if (blocked) return [blocked];
      const c = await grappleCheck(actor, t, rolls);
      if (!c.win) return [`${c.text}: ${who(t)} breaks free.`];
      await hold(actor, t);
      const lines = [`${c.text}: ${who(t)} is <strong>grappled</strong>.`];
      const con = monsterSpecials(actor).find((x) => x.kind === "constrict");
      if (con) lines.push(...(await resolveOne(actor, t, con, rolls, { won: true })));
      lines.push(`${followUps(actor, t)} ${chatButton("monster-release", "Release", { a: actor.uuid, t: t.uuid })}`);
      return lines;
    }
    case "constrict":
    case "rend": {
      const lines = [];
      if ((s.kind === "constrict" || s.onGrapple) && !opts.won) {
        const c = await grappleCheck(actor, t, rolls);
        lines.push(`${c.text}: ${c.win ? "success" : "failure"}.`);
        if (!c.win) return lines;
      }
      lines.push(`${s.kind === "constrict" ? "Constrict: " : ""}${who(t)} takes ${await dealParts(actor, t, s, rolls)}.`);
      if (s.condition) lines.push(await conditionEffect(actor, t, { ...s, damage: "", extra: [] }, rolls));
      return lines;
    }
    case "rake":
      return rakeSwings(actor, t, s, rolls);
    case "swallow": {
      if (swallowed(actor).includes(t.uuid)) return swallowDamage(actor, t, s, rolls);
      if (tooBig(s, sizeOf(t))) return [tooBigText(s, t)];
      const c = await grappleCheck(actor, t, rolls);
      if (!c.win) return [`${c.text}: ${who(t)} is not swallowed.`];
      const lines = [`${c.text}: ${who(t)} is <strong>swallowed whole</strong>.`];
      const bite = usableAttacks(actor).find((a) => /bite/i.test(a.name));
      if (bite) lines.push(`Bite: ${await applyParts(actor, t, s, await rollParts([{ formula: bite.derived.damageFormulaNoSneak, type: bite.damageType }], rolls))}.`);
      await releaseHeld(actor, t.uuid);
      await applyCondition(t, "grappled");
      await updateAnyActor(actor, { [`${M}.swallowed`]: [...swallowed(actor), t.uuid] });
      lines.push(`Each round inside: ${esc(describeSpecial({ ...s, maxSize: null }))}.${s.escape ? ` Cut free by dealing ${s.escape} damage${s.innerAc ? ` to AC ${s.innerAc}` : ""}.` : ""}`);
      lines.push(`${button(actor, s, t, "Deal round damage")} ${chatButton("monster-release", "Escape", { a: actor.uuid, t: t.uuid, inside: true })}`);
      return lines;
    }
    case "trip": {
      if (conds(t).prone) return [`${who(t)} is already prone.`];
      const blocked = maneuverBlocked("trip", actor, t);
      if (blocked) return [blocked];
      const mod = s.check ?? n(actor.system.abilities?.str?.mod) + specialSizeModifier(actor.system.traits?.effectiveSize || actor.system.traits?.size || "med");
      const c = await opposed(actor, t, mod, buildManeuverDefense("trip", t).bonus, rolls, "Trip");
      if (c.win) await applyCondition(t, "prone");
      return [`${c.text}: ${c.win ? `${who(t)} is <strong>prone</strong>.` : "stays standing."}`];
    }
    case "poison":
    case "disease":
      return [await afflict(actor, t, s, rolls)];
    case "energyDrain":
      return drainLevels(actor, t, s, rolls);
    case "ability": {
      const lines = [];
      if (s.onGrapple && !opts.won) {
        const c = await grappleCheck(actor, t, rolls);
        lines.push(`${c.text}: ${c.win ? "success" : "failure"}.`);
        if (!c.win) return lines;
      }
      let head = `${who(t)}: `;
      if (s.dc) {
        const r = await saveVs(t, s, rolls, ["ability-drain"]);
        head += `${r.text}. `;
        if (r.success) return [...lines, head];
      }
      const res = await loseAbilities(t, s.abilities, rolls);
      lines.push(`${head}${res.text}.`);
      if (res.total) lines.push(await gainTemp(actor, s.tempHp || 0));
      return lines;
    }
    case "frightful": {
      const c = frightCondition(s, actorHitDice(actor), actorHitDice(t));
      if (!c) return [`${who(t)} has too many Hit Dice to be affected.`];
      if (s.dragon && creatureTags(t).includes("dragon")) return [`${who(t)} is a dragon and unaffected.`];
      return [await conditionEffect(actor, t, { ...s, condition: c, tag: "fear" }, rolls)];
    }
    default:
      return [await conditionEffect(actor, t, s, rolls)];
  }
}

/** Resolve a special against targets. Returns { lines, rolls }. */
export async function resolveSpecial(actor, s, targets, opts = {}) {
  const rolls = [];
  const lines = [];
  if (["trample", "crush", "tailSweep"].includes(s.kind) || (s.kind === "breath" && s.damage)) lines.push(...(await areaDamage(actor, targets, s, rolls)));
  else for (const t of targets) lines.push(...(await resolveOne(actor, t, s, rolls, opts)));
  if (s.kind === "breath" && s.recharge) lines.push(`Usable again in ${await roll(s.recharge, rolls)} rounds.`);
  return { lines: lines.filter(Boolean), rolls };
}

async function pickTargets(actor, s) {
  const chosen = targetedActors().filter((t) => t.uuid !== actor.uuid);
  if (chosen.length) return isAreaSpecial(s) ? chosen : chosen.slice(0, 1);
  const ids = s.kind === "swallow" && swallowed(actor).length ? swallowed(actor) : ["constrict", "rake", "swallow"].includes(s.kind) || s.onGrapple ? held(actor) : [];
  const out = (await Promise.all(ids.map(actorAt))).filter(Boolean);
  if (!out.length) warn(`Target ${isAreaSpecial(s) ? "one or more creatures" : "a creature"} first.`);
  return out;
}

export async function useSpecial(actor, id, target = null) {
  const s = findSpecial(actor, id);
  if (!s) return warn("That ability is no longer available.");
  if (s.kind === "pounce") return fullAttack(actor, { pounce: true, target });
  const targets = target ? [target] : await pickTargets(actor, s);
  if (!targets.length) return;
  const { lines, rolls } = await resolveSpecial(actor, s, targets);
  if (lines.length) await postCard(actor, `${actor.name}: ${s.name}`, para([`<em>${esc(describeSpecial(s))}</em>`, ...lines]), rolls);
}

export async function releaseFromCard({ a, t, inside }) {
  const actor = await actorAt(a);
  if (!actor) return;
  if (!actor.isOwner) return warn("You do not control that creature.");
  if (inside) return releaseSwallowed(actor, t);
  return releaseHeld(actor, t);
}

export async function releaseSwallowed(actor, uuid = "") {
  const list = swallowed(actor);
  for (const id of list) {
    if (uuid && id !== uuid) continue;
    const t = await actorAt(id);
    if (t) await clearCondition(t, "grappled");
  }
  await updateAnyActor(actor, { [`${M}.swallowed`]: uuid ? list.filter((id) => id !== uuid) : [] });
}

export async function specialFromCard({ a, id, t }) {
  const actor = await actorAt(a);
  if (!actor) return warn("That creature is gone.");
  if (!actor.isOwner) return warn("You do not control that creature.");
  return useSpecial(actor, id, await actorAt(t));
}

/* ---------------- On-hit riders ---------------- */

const ridersOf = (actor, derived) => (derived?.onHit || []).filter((r) => r.kind === "monster").map((r) => findSpecial(actor, r.id)).filter(Boolean);
const rendCounts = new Map();

function rendReady(actor, target, s) {
  const c = globalThis.game?.combat;
  const turn = c?.started ? `${c.id}:${c.round}:${c.turn}` : `t${Math.floor(Date.now() / 60000)}`;
  const key = `${actor.uuid}|${target.uuid}|${s.id}`;
  const prev = rendCounts.get(key);
  const hits = prev?.turn === turn ? prev.hits + 1 : 1;
  rendCounts.set(key, { turn, hits });
  return hits === (s.hits || 2);
}

/** Riders for one hit. `offered` collects optional riders already offered in this routine. */
async function runRiders(actor, target, derived, offered) {
  const lines = [];
  const rolls = [];
  for (const s of ridersOf(actor, derived)) {
    if (isDown(target)) break;
    if (s.kind === "rend") {
      if (!rendReady(actor, target, s)) continue;
    } else if (s.kind === "grab" || s.kind === "trip") {
      if (offered.has(s.id) || (s.kind === "grab" ? tooBig(s, sizeOf(target)) || conds(target).grappled : conds(target).prone)) continue;
      offered.add(s.id);
      if (!stateOf(actor).autoRiders) { lines.push(button(actor, s, target, `${s.name}: ${target.name}`)); continue; }
    } else if (s.kind === "effect" && conds(target)[s.condition]) continue;
    const r = await resolveSpecial(actor, s, [target]);
    if (r.lines.length) lines.push(`<em>${esc(s.name)}:</em> ${r.lines.join(" ")}`);
    rolls.push(...r.rolls);
  }
  return { lines, rolls };
}

export async function onAttackResolved(ev) {
  const { attacker, target, derived } = ev || {};
  if (!ev?.hit || ev.dropped || !attacker || !target || ev.origin === ORIGIN) return;
  if (stateOf(attacker).noRiders || !derived?.onHit?.some((r) => r.kind === "monster")) return;
  const { lines, rolls } = await runRiders(attacker, target, derived, new Set());
  if (lines.length) await postCard(attacker, `${attacker.name}: ${ev.attack?.name || "Attack"}`, para(lines), rolls);
}

/* ---------------- Full attack ---------------- */

async function autoHit(actor, target, attack) {
  const d = await rollHitDamage(attack, target, getTargetDefense(target.system || {}));
  let dropped = false;
  if (d.damage > 0) {
    const { applyDamageToTarget } = await import("./combat-damage.mjs");
    const res = await applyDamageToTarget(target, { amount: d.damage, sourceActorName: actor.name, attackName: attack.name, damageType: d.damageType });
    dropped = Boolean(res?.ok && res.previousHp > 0 && res.nextHp <= 0);
  }
  const result = { hit: true, crit: false, damage: d.damage, text: `${esc(attack.name)} hits ${who(target)} automatically for <strong>${d.damage}</strong>.`, rolls: d.rolls, dropped };
  await emitRulesEvent("attackResolved", { attacker: actor, target, attack, derived: attack.derived, ...result, bonus: 0, origin: ORIGIN });
  return result;
}

export async function swarmAttack(actor, item) {
  const attack = usableAttacks(actor).find((a) => a.id === item.id);
  const targets = targetedActors().filter((t) => t.uuid !== actor.uuid);
  if (!attack || !targets.length) return false;
  const lines = [];
  const rolls = [];
  for (const t of targets) {
    const r = await autoHit(actor, t, attack);
    lines.push(r.text);
    rolls.push(...r.rolls);
    if (!r.dropped && !stateOf(actor).noRiders) {
      const x = await runRiders(actor, t, attack.derived, new Set());
      lines.push(...x.lines);
      rolls.push(...x.rolls);
    }
  }
  await postCard(actor, `${actor.name}: ${attack.name}`, para(lines), rolls);
  return true;
}

export async function fullAttack(actor, { routine = "", pounce = false, target = null, ask = false } = {}) {
  const targets = target ? [target] : targetedActors().filter((t) => t.uuid !== actor.uuid);
  if (!targets.length) return warn("Target a creature first.");
  let routines = routinesFor(actor);
  if (pounce) routines = routines.filter((r) => r.rows.some((x) => !x.mode?.isRanged));
  if (!routines.length) return warn("This creature has no attacks for a full attack.");
  let pick = routines.find((r) => r.id === routine) || routines[0];
  let mod = pounce ? 2 : 0;
  if (ask || (!routine && routines.length > 1)) {
    const v = await promptFields(`${pounce ? "Pounce" : "Full attack"}: ${actor.name}`, [
      { name: "routine", label: "Attacks", type: "select", value: pick.id, options: routines.map((r) => ({ value: r.id, label: r.label })) },
      { name: "mod", label: "Attack modifier", type: "number", value: mod },
    ], { okLabel: "Attack" });
    if (!v) return;
    pick = routines.find((r) => r.id === v.routine) || pick;
    mod = v.mod;
  }
  const lines = [];
  const rolls = [];
  let total = 0;
  let i = 0;
  let offered = new Set();
  const riders = !stateOf(actor).noRiders;
  for (const row of pick.rows) {
    for (const bonus of row.attackBonuses.slice(0, 40)) {
      const t = targets[i];
      if (!t) break;
      const r = row.derived?.autoHit ? await autoHit(actor, t, row) : await quickAttack(actor, t, row, { bonus, mod, origin: ORIGIN });
      lines.push(r.text);
      rolls.push(...r.rolls);
      total += r.damage;
      if (r.hit && !r.dropped && riders) {
        const x = await runRiders(actor, t, row.derived, offered);
        lines.push(...x.lines);
        rolls.push(...x.rolls);
      }
      if (r.dropped || isDown(t)) { i += 1; offered = new Set(); }
    }
  }
  if (pounce) {
    const rake = monsterSpecials(actor).find((s) => s.kind === "rake");
    if (rake && targets[i]) lines.push(...(await rakeSwings(actor, targets[i], rake, rolls, mod)));
    await addBuff(actor, { name: "Charging", changes: [{ key: "ac", formula: "-2", bonusType: "" }], rounds: 1, caster: actor });
  }
  lines.push(`<strong>Total attack damage: ${total}</strong>`);
  await postCard(actor, `${actor.name}: ${pounce ? "Pounce" : "Full attack"}`, para(lines), rolls);
}

/** Damage swallowed creatures at the start of the swallower's turn. */
export async function swallowTurn(actor) {
  const ids = swallowed(actor);
  if (!ids.length) return;
  const s = monsterSpecials(actor).find((x) => x.kind === "swallow");
  if (!s || isDown(actor)) return;
  const lines = [];
  const rolls = [];
  for (const id of ids) {
    const t = await actorAt(id);
    if (!t || isDown(t)) continue;
    lines.push(...(await swallowDamage(actor, t, s, rolls)));
    lines.push(chatButton("monster-release", `Release ${t.name}`, { a: actor.uuid, t: id, inside: true }));
  }
  if (lines.length) await postCard(actor, `${actor.name}: ${s.name}`, para(lines), rolls);
}
