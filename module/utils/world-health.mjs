/** Dying, recovery, falling, and environmental hazards in play. */

import { getTargetDefense, resolveIncomingDamage } from "../helpers/combat-resolution.mjs";
import { isImmune, savedDamage } from "../helpers/rules-shared.mjs";
import { isImmuneToNonlethal } from "../helpers/status-effects.mjs";
import { abilityIsProtected } from "../helpers/world-afflictions.mjs";
import {
  HAZARDS, breathRounds, breathStep, canDive, diveDc, fallingObjectDamageDice, fallingPlan, isDying,
  recoveryTick, slowFallDistance, stabilizationStep, thirstGraceHours,
} from "../helpers/world-health.mjs";
import { exposeToAffliction } from "./afflictions.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { applyCondition, chatButton, esc, promptFields, rollFormula, rollSave, selectedActor, targetedActors, updateAnyActor } from "./rules-actions.mjs";
import {
  abilityCheckMod, actorName, chosenActors, deathThreshold, int, isCreature, isDead, killActor, para, rollCheck,
  serial, setHp, skillMod, warn, worldCard, worldState,
} from "./world-common.mjs";

const W = "system.rules.world";
const hpOf = (a) => a.system?.attributes?.hp || {};
const ctype = (a) => a.system?.details?.creatureType || a.system?.traits?.type || "";
const conds = (a) => a.system?.details?.status?.conditions || {};

async function roll(formula, rolls) {
  const r = await rollFormula(formula);
  rolls.push(r);
  return Math.max(0, int(r.total));
}

/** Apply damage after energy resistance. Falling and hazards ignore DR. */
async function hurt(actor, amount, { type = "", nonlethal = false, label = "" } = {}) {
  const res = resolveIncomingDamage({ rawAmount: amount, damageType: type, derived: { ignoreDr: true }, targetDefense: getTargetDefense(actor.system) });
  if (res.finalAmount > 0) await applyDamageToTarget(actor, { amount: res.finalAmount, nonlethal, attackName: label, damageType: type });
  return { amount: res.finalAmount, text: `<strong>${res.finalAmount}</strong> ${nonlethal ? "nonlethal " : ""}${type ? `${type} ` : ""}damage${res.notes.length ? ` (${esc(res.notes.join(", "))})` : ""}` };
}

/* ---------- Dying ---------- */

export const actorIsDying = (actor) => isCreature(actor) && isDying(actor.system, deathThreshold(actor));

export function stabilizePatch() {
  return { "system.details.status.vitality": "stable", "system.details.status.conditions.dying": false, "system.details.status.conditions.unconscious": true };
}

export async function rollStabilization(actor) {
  if (!actorIsDying(actor)) return null;
  const r = await rollFormula("1d100");
  const step = stabilizationStep(hpOf(actor).value, r.total);
  if (step.stable) await updateAnyActor(actor, stabilizePatch());
  else await setHp(actor, step.hp);
  const body = step.stable
    ? `Rolled ${r.total} on d100: <strong>stabilizes</strong> at ${step.hp} HP.`
    : `Rolled ${r.total} on d100 (needs 10 or less): loses 1 HP, now <strong>${step.hp}</strong>. ${actorIsDying(actor) ? chatButton("world-first-aid", "First aid (Heal DC 15)", { uuid: actor.uuid }) : ""}${actorIsDying(actor) && !actor.inCombat ? ` ${chatButton("world-stabilize", "Next round", { uuid: actor.uuid })}` : ""}`;
  await worldCard(actor, "Dying", para([body]), [r]);
  return step;
}

export async function firstAid(healer, patient) {
  if (!healer) return warn("Select the healer's token first.");
  if (!patient) return warn("Target the dying creature first.");
  if (healer.uuid === patient.uuid) return warn("A dying creature cannot treat itself. Select another creature.");
  if (!actorIsDying(patient)) return warn(`${actorName(patient)} is not dying.`);
  const r = await rollCheck(skillMod(healer, "hea"), 15);
  if (r.success) await updateAnyActor(patient, stabilizePatch());
  await worldCard(healer, "First aid", para([`Heal check ${r.text}.`, r.success ? `${esc(actorName(patient))} is <strong>stable</strong>.` : `${esc(actorName(patient))} is still dying.`]), [r]);
  return r.success;
}

export function firstAidOnTarget(healer) {
  let patient = targetedActors()[0];
  if (!patient) {
    const dying = (globalThis.canvas?.tokens?.placeables ?? []).map((t) => t.actor).filter((a) => a && a.uuid !== healer.uuid && actorIsDying(a));
    if (dying.length === 1) patient = dying[0];
  }
  return firstAid(healer, patient);
}

/* ---------- Recovery ---------- */

export async function tickRecovery(actor, { quiet = true } = {}) {
  if (isDead(actor)) return;
  const t = recoveryTick(actor.system);
  if (!Object.keys(t.patch).length) {
    if (!quiet) warn(`${actorName(actor)} has nothing to recover.`);
    return;
  }
  await updateAnyActor(actor, t.patch);
  if (!quiet) {
    const parts = [t.healed && `+${t.healed} HP`, t.removed && `${t.removed} nonlethal removed`].filter(Boolean).join(", ");
    await worldCard(actor, "Recovery", para([parts]));
  }
}

/* ---------- Falling ---------- */

const trained = (a, k) => (Number(a.system?.skills?.[k]?.ranks) || 0) >= 1 || int(a.system?.skills?.[k]?.misc) > 0;

export async function applyFall(actor, { feet = 20, deliberate = false, mitigate = "auto", surface = "hard", depth = 10, nearWall = false } = {}) {
  const lines = [`Falls ${int(feet)} ft.`];
  const rolls = [];
  const feather = [...(actor.items ?? [])].some((i) => i.type === "buff" && /feather fall/i.test(i.name) && (i.system?.active === true || i.system?.active === "true"));
  if (feather) {
    await worldCard(actor, "Falling", para([...lines, "Feather fall: no damage."]));
    return { lethal: 0, nonlethal: 0 };
  }
  const slowFall = nearWall ? slowFallDistance(actor) : 0;
  const water = surface === "water" && depth >= 10;
  let softened = false;
  let dived = false;
  const pick = (opts) => opts.filter((k) => k !== "tmb" || trained(actor, k)).sort((a, b) => skillMod(actor, b) - skillMod(actor, a))[0];
  const names = { jmp: "Jump", tmb: "Tumble", swm: "Swim" };
  if (mitigate !== "none" && feet - slowFall >= 10) {
    let skill = "";
    let dc = 15;
    if (water) {
      if (deliberate && canDive(feet, depth)) { skill = mitigate === "auto" || mitigate === "jmp" ? pick(["swm", "tmb"]) : mitigate; dc = diveDc(feet); }
      else if (deliberate) lines.push("The water is too shallow for a safe dive.");
    } else {
      skill = mitigate === "auto" ? pick(deliberate ? ["jmp", "tmb"] : ["tmb"]) : mitigate;
      if (skill === "jmp" && !deliberate) skill = "";
    }
    if (skill && names[skill]) {
      const r = await rollCheck(skillMod(actor, skill), dc);
      rolls.push(r);
      lines.push(`${names[skill]} ${r.text}.`);
      if (water) dived = r.success; else softened = r.success;
    }
  }
  const plan = fallingPlan({ feet, deliberate, softened, surface, depth, slowFall, dived });
  if (plan.notes.length) lines.push(`${plan.notes.join(". ")}.`);
  let lethal = 0;
  let nonlethal = 0;
  if (plan.lethal) lethal = (await hurt(actor, await roll(plan.lethal, rolls), { label: "Falling" })).amount;
  if (plan.nonlethal) {
    const immune = isImmuneToNonlethal(ctype(actor));
    const amt = await roll(plan.nonlethal, rolls);
    if (immune) lethal += (await hurt(actor, amt, { label: "Falling" })).amount;
    else nonlethal = (await hurt(actor, amt, { nonlethal: true, label: "Falling" })).amount;
  }
  if (!plan.lethal && !plan.nonlethal) lines.push("No damage.");
  else lines.push(`${[plan.lethal && `${plan.lethal} lethal`, plan.nonlethal && `${plan.nonlethal} nonlethal`].filter(Boolean).join(" + ")}: <strong>${lethal}</strong> lethal, <strong>${nonlethal}</strong> nonlethal.`);
  if (lethal > 0 && !water && !isDead(actor)) {
    await applyCondition(actor, "prone");
    lines.push("Lands prone.");
  }
  await worldCard(actor, "Falling", para(lines), rolls);
  return { lethal, nonlethal };
}

export async function promptFall(actors) {
  actors = [actors].flat().filter(Boolean);
  if (!actors.length) return warn("Target or select a creature first.");
  const fields = [
    { name: "feet", label: "Distance (ft)", type: "number", value: 20 },
    { name: "surface", label: "Landing", type: "select", value: "hard", options: [{ value: "hard", label: "Hard ground" }, { value: "soft", label: "Soft ground or mud" }, { value: "water", label: "Water" }] },
    { name: "depth", label: "Water depth (ft)", type: "number", value: 10 },
    { name: "deliberate", label: "Deliberate jump or dive", type: "checkbox", value: false },
    { name: "mitigate", label: "Mitigating check", type: "select", value: "auto", options: [{ value: "auto", label: "Best available" }, { value: "tmb", label: "Tumble" }, { value: "jmp", label: "Jump (deliberate)" }, { value: "swm", label: "Swim (dive)" }, { value: "none", label: "None" }] },
  ];
  if (actors.some((a) => slowFallDistance(a) > 0)) fields.push({ name: "nearWall", label: "Within arm's reach of a wall (slow fall)", type: "checkbox", value: true });
  const v = await promptFields("Falling damage", fields, { intro: actors.map((a) => esc(actorName(a))).join(", "), okLabel: "Fall" });
  if (!v) return;
  for (const a of actors) await applyFall(a, v);
}

export async function applyFallingObject(actor, { pounds = 200, feet = 20, dc = 15 } = {}) {
  const dice = fallingObjectDamageDice(pounds, feet);
  const lines = [`A ${pounds} lb object falls ${feet} ft.`];
  const rolls = [];
  if (!dice) lines.push("Too light or too short a drop to deal damage.");
  else {
    const s = dc > 0 ? await rollSave(actor, "ref", dc) : null;
    if (s) { rolls.push(s); lines.push(`${s.text}.`); }
    if (!s?.success) lines.push(`${dice}d6: ${(await hurt(actor, await roll(`${dice}d6`, rolls), { label: "Falling object" })).text}.`);
    else lines.push("Avoids the object.");
  }
  await worldCard(actor, "Falling object", para(lines), rolls);
}

export async function promptFallingObject(actors, pounds = 200) {
  actors = [actors].flat().filter(Boolean);
  if (!actors.length) return warn("Target or select a creature first.");
  const v = await promptFields("Falling object", [
    { name: "pounds", label: "Weight (lb)", type: "number", value: pounds || 200 },
    { name: "feet", label: "Drop (ft)", type: "number", value: 20 },
    { name: "dc", label: "Reflex DC to avoid (0 = none)", type: "number", value: 15 },
  ], { okLabel: "Drop" });
  if (v) for (const a of actors) await applyFallingObject(a, v);
}

/* ---------- Hazards ---------- */

const hasItem = (a, re, types) => [...(a.items ?? [])].some((i) => re.test(i.name || "") && (!types || types.includes(i.type))
  && (i.type !== "buff" || i.system?.active === true || i.system?.active === "true"));
const wearsArmor = (a) => [...(a.items ?? [])].some((i) => i.type === "armor" && i.system?.equipped && i.system?.armorType !== "shield");
const conScore = (a) => int(a.system?.abilities?.con?.effective ?? a.system?.abilities?.con?.value ?? 10);

async function exposureDamage(actor, amount, h, lines) {
  const hp = hpOf(actor);
  const out = int(hp.nonlethal) > int(hp.value);
  if (out && (h.exposure === "cold" || h.exposure === "heat")) {
    lines.push(`Already unconscious: ${(await hurt(actor, amount, { type: h.type, label: h.label })).text}.`);
    return;
  }
  const res = await hurt(actor, amount, { type: h.type || (h.exposure === "food" ? "starvation" : h.exposure === "water" ? "thirst" : ""), nonlethal: true, label: h.label });
  lines.push(`${res.text}.`);
  if (!res.amount) return;
  const patch = { [`${W}.lockedNonlethal`]: int(worldState(actor).lockedNonlethal) + res.amount };
  if (!isImmune(actor, "fatigue") && !conds(actor).fatigued) {
    patch["system.details.status.conditions.fatigued"] = true;
    patch[`${W}.exposureFatigue`] = true;
    lines.push("Now fatigued.");
  }
  await updateAnyActor(actor, patch);
}

/** End exposure so locked nonlethal damage can heal again. */
export async function endExposure(actor) {
  const patch = { [`${W}.lockedNonlethal`]: 0, [`${W}.exposure`]: false, [`${W}.smokeChoke`]: 0 };
  for (const k of Object.keys(worldState(actor).hazardChecks || {})) patch[`${W}.hazardChecks.${k}`] = 0;
  await updateAnyActor(actor, patch);
  await worldCard(actor, "Exposure ended", para(["Nonlethal damage from exposure, hunger, or thirst can heal again."]));
}

export async function applyHazard(actor, key, { times = 1, bonus = 0, depth = 100 } = {}) {
  const h = HAZARDS[key];
  if (!h || !actor) return;
  if (h.special === "breath") return startBreath(actor);
  if (h.special === "fumes") return exposeToAffliction(actor, { name: "Acid fumes", kind: "poison", dc: 13, initial: "1 Con", secondary: "1d4 Con" });
  if (h.special === "mold") return exposeToAffliction(actor, { name: "Yellow mold", kind: "poison", dc: 15, initial: "1d6 Con", secondary: "2d6 Con" });
  if (h.special === "fire") return burnTick(actor, { start: true, bonus });
  const lines = [];
  const rolls = [];
  const title = h.label.replace(/\s*\(.*\)$/, "");
  const weather = h.exposure === "cold" || h.exposure === "heat";
  if ((h.exposure || h.special === "slow") && isImmuneToNonlethal(ctype(actor))) return worldCard(actor, title, para(["Unaffected."]));
  if (weather && !h.auto && hasItem(actor, /endure elements/i, ["buff"])) return worldCard(actor, title, para(["Protected by endure elements."]));
  if ((h.exposure === "food" || h.exposure === "water") && hasItem(actor, /ring of sustenance/i)) return worldCard(actor, title, para(["Sustained by the ring of sustenance."]));
  if (h.exposure === "food") lines.push("Applies after 3 days without food.");
  if (h.exposure === "water") lines.push(`Applies after ${thirstGraceHours(conScore(actor))} hours without water (1 day + Con hours).`);

  let checks = int(worldState(actor).hazardChecks?.[key]);
  let choke = int(worldState(actor).smokeChoke);
  let mod = int(bonus);
  if (h.check) {
    if ((weather || h.special === "slow" || h.exposure) && hasItem(actor, /^endurance$/i, ["feat"])) { mod += 4; lines.push("Endurance +4."); }
    if (h.exposure === "heat" && wearsArmor(actor)) { mod -= 4; lines.push("Armor −4."); }
  }
  for (let i = 0; i < Math.min(50, Math.max(1, int(times))); i++) {
    if (isDead(actor)) break;
    if (h.special === "slime") {
      if (abilityIsProtected(actor, "con")) { lines.push("Unaffected."); break; }
      const score = conScore(actor);
      const loss = Math.min(score, await roll("1d6", rolls));
      await updateAnyActor(actor, { "system.abilities.con.damage": int(actor.system.abilities.con.damage) + loss });
      lines.push(`<strong>${loss} CON</strong> damage.`);
      if (score - loss <= 0) { await killActor(actor); lines.push("<strong>Dead.</strong>"); }
      continue;
    }
    if (h.auto) lines.push(`${(await hurt(actor, await roll(h.auto, rolls), { type: h.type, label: title })).text}.`);
    let saved = false;
    if (h.check) {
      const dc = h.dc + (h.rising ? checks : 0);
      checks += 1;
      const r = h.check === "con" ? await rollCheck(abilityCheckMod(actor, "con") + mod, dc) : await rollSave(actor, h.check, dc, mod, h.type ? [h.type] : []);
      rolls.push(r);
      saved = r.success;
      lines.push(`${h.check === "con" ? "Constitution check " : ""}${r.text}.`);
    }
    if (h.special === "smoke") {
      choke = saved ? 0 : choke + 1;
      if (choke) lines.push("Chokes and coughs this round.");
      if (choke >= 2) lines.push(`${(await hurt(actor, await roll("1d6", rolls), { nonlethal: true, label: title })).text}.`);
      continue;
    }
    if (saved && !h.half) continue;
    const formula = h.special === "pressure" ? `${Math.max(1, Math.floor(int(depth) / 100))}d6` : h.damage;
    let amount = await roll(formula, rolls);
    if (h.half) amount = savedDamage(actor.system, amount, { save: h.check, saved, half: true });
    if (h.exposure) { await exposureDamage(actor, amount, h, lines); continue; }
    lines.push(`${(await hurt(actor, amount, { type: h.type, nonlethal: Boolean(h.nonlethal), label: title })).text}.`);
    if (h.special === "caveIn" && !saved) {
      await applyCondition(actor, "pinned");
      lines.push("<strong>Buried</strong> (pinned). 1d6 nonlethal per minute; escape with a DC 25 Strength check.");
    }
    if (h.special === "slow" && int(hpOf(actor).nonlethal) > int(hpOf(actor).value)) {
      await setHp(actor, Math.min(-1, int(hpOf(actor).value)), { [`${W}.breath`]: { left: 0, checks: 0, stage: 2 } });
      lines.push("Collapses and is dying. Suffocates next round.");
      break;
    }
  }
  const patch = {};
  if (h.rising) patch[`${W}.hazardChecks.${key}`] = checks;
  if (h.special === "smoke") patch[`${W}.smokeChoke`] = choke;
  if (h.exposure) patch[`${W}.exposure`] = true;
  if (Object.keys(patch).length) await updateAnyActor(actor, patch);
  lines.push(chatButton("world-hazard-again", "Next interval", { uuid: actor.uuid, key, bonus, depth }));
  return worldCard(actor, title, para(lines), rolls);
}

export async function burnTick(actor, { start = false, bonus = 0 } = {}) {
  const rolls = [];
  const s = await rollSave(actor, "ref", 15, bonus, ["fire"]);
  rolls.push(s);
  const lines = [`${s.text}${bonus ? ` (includes ${bonus > 0 ? "+" : ""}${bonus})` : ""}.`];
  if (s.success) {
    if (worldState(actor).burning) await updateAnyActor(actor, { [`${W}.burning`]: false });
    lines.push(start ? "Avoids catching fire." : "The flames go out.");
  } else {
    await updateAnyActor(actor, { [`${W}.burning`]: true });
    lines.push(`Burning: ${(await hurt(actor, await roll("1d6", rolls), { type: "fire", label: "On fire" })).text}.`);
    lines.push(`${chatButton("world-burn", "Next round", { uuid: actor.uuid, bonus: 0 })} ${chatButton("world-burn", "Roll on the ground (+4)", { uuid: actor.uuid, bonus: 4 })}`);
  }
  await worldCard(actor, "On fire", para(lines), rolls);
}

export async function startBreath(actor, { skip = false } = {}) {
  if (isImmuneToNonlethal(ctype(actor))) return worldCard(actor, "Suffocation", para(["Does not need to breathe."]));
  const left = skip ? 0 : breathRounds(conScore(actor));
  await updateAnyActor(actor, { [`${W}.breath`]: { left, checks: 0, stage: 0 } });
  await worldCard(actor, "Holding breath", para([
    `${esc(actorName(actor))} can hold breath for <strong>${left}</strong> rounds. After that, a DC 10 Constitution check each round (+1 per success).`,
    `${chatButton("world-breath", "Next round", { uuid: actor.uuid })} ${chatButton("world-breath", "Breath runs out", { uuid: actor.uuid, skip: true })}`,
  ]));
}


export const isHoldingBreath = (actor) => {
  const b = worldState(actor).breath;
  return Boolean(b && typeof b === "object" && b.left != null && int(b.stage) >= 0);
};

export function breathTick(actor, { skip = false, quiet = false } = {}) {
  return serial(`breath:${actor.uuid}`, async () => {
    if (!isHoldingBreath(actor) || isDead(actor)) return;
    const cur = { ...worldState(actor).breath };
    if (skip) cur.left = 0;
    let next = breathStep(cur);
    const lines = [];
    const rolls = [];
    if (next.needsCheck) {
      const r = await rollCheck(abilityCheckMod(actor, "con"), next.dc);
      rolls.push(r);
      lines.push(`Constitution check ${r.text}.`);
      next = breathStep(cur, { succeeded: r.success });
    }
    const patch = { [`${W}.breath.left`]: next.left, [`${W}.breath.checks`]: next.checks, [`${W}.breath.stage`]: next.stage };
    const hp = int(hpOf(actor).value);
    if (next.stage === 1) {
      await setHp(actor, Math.min(0, hp), { ...patch, "system.details.status.vitality": "unconscious", "system.details.status.conditions.unconscious": true, "system.details.status.conditions.disabled": false });
      lines.push("Falls <strong>unconscious</strong> at 0 HP.");
    } else if (next.stage === 2) {
      await setHp(actor, Math.min(-1, hp), { ...patch, "system.details.status.vitality": "dying" });
      lines.push("Drops to −1 HP and is <strong>dying</strong>.");
    } else if (next.stage >= 3) {
      await updateAnyActor(actor, { [`${W}.breath.stage`]: -1 });
      await killActor(actor);
      lines.push("<strong>Suffocates and dies.</strong>");
    } else {
      await updateAnyActor(actor, patch);
      if (!rolls.length) {
        if (quiet && next.left > 0) return;
        lines.push(next.left ? `${next.left} rounds of breath left.` : "Out of breath. Constitution checks start next round.");
      }
    }
    if (next.stage < 3) lines.push(chatButton("world-breath", "Next round", { uuid: actor.uuid }));
    await worldCard(actor, "Suffocation", para(lines), rolls);
  });
}

export async function endBreath(actor) {
  const stage = int(worldState(actor).breath?.stage);
  const patch = { [`${W}.breath.stage`]: -1 };
  if (stage === 1 && int(hpOf(actor).value) === 0) {
    patch["system.details.status.conditions.unconscious"] = false;
    patch["system.details.status.conditions.disabled"] = true;
    patch["system.details.status.vitality"] = "disabled";
  }
  await updateAnyActor(actor, patch);
}

export async function promptHazard(actors, key = "cold") {
  actors = [actors].flat().filter(Boolean);
  if (!actors.length) return warn("Target or select a creature first.");
  const v = await promptFields("Environmental hazard", [
    { name: "key", label: "Hazard", type: "select", value: key, options: Object.entries(HAZARDS).map(([value, h]) => ({ value, label: h.label })) },
    { name: "times", label: "Intervals", type: "number", value: 1 },
    { name: "bonus", label: "Bonus on checks (e.g. Survival)", type: "number", value: 0 },
    { name: "depth", label: "Depth in ft (pressure only)", type: "number", value: 100 },
  ], { intro: `Affects: ${actors.map((a) => esc(actorName(a))).join(", ")}. Repeated checks keep their rising DC until exposure ends.`, okLabel: "Apply" });
  if (v) for (const a of actors) await applyHazard(a, v.key, v);
}

export const gmHazard = () => promptHazard(chosenActors());
export const gmFall = () => promptFall(chosenActors());
export const gmFallingObject = () => promptFallingObject(chosenActors());
export const healerForChat = () => selectedActor();
