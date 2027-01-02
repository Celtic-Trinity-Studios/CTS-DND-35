/** Sheet panels and procedure handlers for the world rules. */

import { actorHitDice, isImmune, spendUsePatch, usesSpent } from "../helpers/rules-shared.mjs";
import { actorSkillKeys, skillDefinitionForKey } from "../helpers/skill-specialties.mjs";
import { DROMITE_ENERGIES, energyRay, psionicRace, xephBurstSpeed } from "../helpers/srd-racial-traits.mjs";
import { opposedSide } from "../helpers/world-skills.mjs";
import { afflictionList, afflictionSummary, cureAffliction, processAfflictions, promptAffliction, treatAffliction } from "./afflictions.mjs";
import { dealDamage } from "./quick-attack.mjs";
import { addBuff, addSheetPanel, applyCondition, chatButton, confirmDialog, esc, promptFields, rollD20, rollFormula, rollSave, targetedActors, updateAnyActor } from "./rules-actions.mjs";
import { promptAddAura } from "./world-auras.mjs";
import { actorName, int, isCreature, killActor, para, selectedOrNull, skillMod, rollCheck, warn, worldCard, worldState } from "./world-common.mjs";
import { postTreasureFor } from "./world-gm-tools.mjs";
import {
  actorIsDying, breathTick, burnTick, endBreath, endExposure, firstAid, firstAidOnTarget, isHoldingBreath, promptFall,
  promptFallingObject, promptHazard, rollStabilization, stabilizePatch, startBreath, tickRecovery,
} from "./world-health.mjs";
import { findRulesJournal, openRulesJournal } from "./world-reference.mjs";
import { opposedCheck, takeSkill } from "./world-skills.mjs";
import { breakObject, damageObject, promptQuickTrap, triggerTrap } from "./world-traps.mjs";

const W = "system.rules.world";
const isGm = () => Boolean(game.user?.isGM);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/* ---------- Actions ---------- */

export async function promptEnergyDrain(actor, levels = 1) {
  const v = await promptFields(`Energy drain: ${actorName(actor)}`, [
    { name: "levels", label: "Negative levels gained", type: "number", value: levels || 1 },
    { name: "dc", label: "Fortitude DC to remove after 24 hours", type: "number", value: int(worldState(actor).drainDc) || 15 },
  ], { okLabel: "Apply" });
  if (!v || v.levels <= 0) return;
  if (isImmune(actor, "energy-drain")) return worldCard(actor, "Energy drain", para(["Immune to energy drain."]));
  const total = int(actor.system.attributes.negativeLevels) + v.levels;
  await updateAnyActor(actor, { "system.attributes.negativeLevels": total, [`${W}.drainDc`]: v.dc });
  const hd = actorHitDice(actor);
  const lines = [`Gains ${v.levels} negative level${v.levels > 1 ? "s" : ""} (now ${total}): −${total} on attacks, saves, and checks, −${5 * total} HP.`];
  if (hd && total >= hd) {
    lines.push("<strong>Negative levels equal Hit Dice. The creature dies.</strong>");
    await killActor(actor);
  } else lines.push(`In 24 hours: Fortitude DC ${v.dc} for each. ${chatButton("world-drain-save", "Roll removal saves", { uuid: actor.uuid })}`);
  await worldCard(actor, "Energy drain", para(lines));
}

export async function rollDrainSaves(actor) {
  const count = int(actor.system?.attributes?.negativeLevels);
  if (!count) return warn(`${actorName(actor)} has no negative levels.`);
  let dc = int(worldState(actor).drainDc);
  if (!dc) {
    const v = await promptFields("Remove negative levels", [{ name: "dc", label: "Fortitude DC", type: "number", value: 15 }], { okLabel: "Roll" });
    if (!v) return;
    dc = v.dc;
  }
  const lines = [];
  const rolls = [];
  let removed = 0;
  for (let i = 0; i < Math.min(count, 20); i++) {
    const s = await rollSave(actor, "fort", dc, 0, ["energy-drain", "death"]);
    rolls.push(s);
    if (s.success) removed += 1;
    lines.push(`${s.text}: ${s.success ? "removed" : "<strong>permanent level loss</strong>"}.`);
  }
  if (removed) await updateAnyActor(actor, { "system.attributes.negativeLevels": count - removed });
  if (removed < count) lines.push("Failed levels stay on the sheet until the GM applies the level loss.");
  await worldCard(actor, "Negative levels", para(lines), rolls);
}

export async function demoralize(actor) {
  const targets = targetedActors().filter((t) => t.uuid !== actor.uuid);
  if (!targets.length) return warn("Target the creature to demoralize.");
  const lines = [];
  const rolls = [];
  for (const t of targets) {
    if (isImmune(t, "fear") || isImmune(t, "mind-affecting")) { lines.push(`${esc(actorName(t))} is immune to fear.`); continue; }
    const a = await rollCheck(skillMod(actor, "int"));
    const b = await rollCheck(opposedSide(t, "intimidate").mod);
    rolls.push(a, b);
    const margin = a.total - b.total;
    const won = margin > 0 || (margin === 0 && a.mod > b.mod);
    let text = `${esc(actorName(t))}: <strong>${a.total}</strong> vs ${b.total}.`;
    if (won) {
      const rounds = 1 + Math.floor(margin / 5);
      const c = t.system?.details?.status?.conditions || {};
      const next = c.frightened || c.panicked ? "panicked" : c.shaken ? "frightened" : "shaken";
      await applyCondition(t, next, rounds);
      text += ` <strong>${cap(next)}</strong> for ${rounds} round${rounds > 1 ? "s" : ""}.`;
    } else text += " Unmoved.";
    lines.push(text);
  }
  await worldCard(actor, "Demoralize", para(lines), rolls);
}

async function promptTake(actor) {
  const skills = actor.system.skills || {};
  const options = actorSkillKeys(skills).filter((k) => skills[k] && !skills[k].noCheck)
    .map((k) => ({ value: k, label: skillDefinitionForKey(k, skills)?.label || k })).sort((a, b) => a.label.localeCompare(b.label));
  const v = await promptFields("Take 10 or 20", [
    { name: "key", label: "Skill", type: "select", value: "src", options },
    { name: "n", label: "Take", type: "select", value: "10", options: ["10", "20"] },
  ]);
  if (v) await takeSkill(actor, v.key, int(v.n));
}

/** Handle a sheet procedure with live rules. Returns false to fall back to the calculator. */
export async function runWorldProcedure(id, actor, amount = 0) {
  const targets = targetedActors();
  const victims = targets.filter(isCreature).length ? targets.filter(isCreature) : [actor];
  const trap = actor.type === "trap" ? actor : targets.find((t) => t.type === "trap");
  const obj = actor.type === "object" ? actor : targets.find((t) => t.type === "object");
  if (id === "trap") {
    if (!isGm()) return false;
    if (trap) await triggerTrap(trap, victims);
    else await promptQuickTrap(victims, amount || 1);
    return true;
  }
  if (id === "hardness") {
    if (!obj) return false;
    if (obj === actor) await damageObject(obj); else await breakObject(obj, actor);
    return true;
  }
  if (id === "treasure") {
    if (!isGm()) return false;
    await postTreasureFor(actor, amount);
    return true;
  }
  if (!isCreature(actor)) return false;
  const at = actor.system.attributes || {};
  const run = {
    opposed: () => opposedCheck(actor),
    "take-10": () => promptTake(actor),
    "fast-healing": int(at.fastHealing) || int(at.regeneration) ? () => tickRecovery(actor, { quiet: false }) : null,
    poison: () => promptAffliction(victims, { kind: "poison", dc: amount }),
    disease: () => promptAffliction(victims, { kind: "disease", dc: amount }),
    "energy-drain": () => promptEnergyDrain(actor, amount || 1),
    dying: actorIsDying(actor) ? () => rollStabilization(actor) : victims.some((v) => v !== actor && actorIsDying(v)) ? () => firstAidOnTarget(actor) : null,
    "falling-object": () => promptFallingObject([actor], amount || 200),
    suffocate: () => (isHoldingBreath(actor) ? breathTick(actor) : startBreath(actor)),
    drown: () => (isHoldingBreath(actor) ? breathTick(actor) : startBreath(actor)),
    "env-damage": () => promptHazard([actor], "fire"),
    starvation: () => promptHazard([actor], "starvation"),
    "extreme-temp": () => promptHazard([actor], "cold"),
    demoralize: targets.length ? () => demoralize(actor) : null,
    "sense-motive": targets.length ? () => opposedCheck(actor, "sen") : null,
  }[id];
  if (typeof run !== "function") return false;
  await run();
  return true;
}

/* ---------- Panels ---------- */

/** Inputs that save straight to the actor, outside the sheet form. */
function bindFields(panel, actor) {
  panel?.addEventListener("change", (ev) => {
    const el = ev.target;
    const path = el.dataset?.world;
    if (!path) return;
    ev.stopPropagation();
    let value = el.type === "checkbox" ? el.checked : el.type === "number" ? Math.max(0, int(el.value)) : el.value.trim();
    if (el.dataset.invert) value = !value;
    const patch = { [path]: value };
    const rec = /^system\.attributes\.(fastHealing|regeneration)$/.exec(path)?.[1];
    if (rec) {
      const shown = int(actor.system.attributes[rec]);
      const stored = int(actor._source?.system?.attributes?.[rec]);
      const capped = worldState(actor).recoveryCap?.[rec] != null;
      if (capped || (shown > stored && value < shown)) patch[`${W}.recoveryCap.${rec}`] = value;
    }
    actor.update(patch);
  });
}

const num = (label, path, value, title = "") => `<label title="${esc(title)}">${label}<input type="number" min="0" data-world="${path}" value="${int(value)}"></label>`;
const box = (label, path, checked, { invert = false, title = "" } = {}) => `<label class="cts-world-check" title="${esc(title)}"><input type="checkbox" data-world="${path}"${invert ? ' data-invert="1"' : ""}${checked ? " checked" : ""}>${label}</label>`;

function panel(root, tab, id, title, buttons, html, opts) {
  const el = addSheetPanel(root, tab, id, title, buttons, html, opts);
  el?.classList.add("cts-world-panel");
  return el;
}

export function renderRecoveryPanel(actor, root) {
  const at = actor.system.attributes || {};
  const w = worldState(actor);
  const fast = int(at.fastHealing);
  const regen = int(at.regeneration);
  const bypass = Array.isArray(at.regenerationBypass) ? at.regenerationBypass.join(", ") : at.regenerationBypass || "";
  const html = `<div class="cts-world-grid">
    ${num("Fast healing", "system.attributes.fastHealing", fast, "Hit points regained at the start of each turn")}
    ${num("Regeneration", "system.attributes.regeneration", regen, "Nonlethal damage healed each turn. Other damage becomes nonlethal.")}
    <label title="Damage types that deal lethal damage">Regeneration bypass<input type="text" data-world="system.attributes.regenerationBypass" value="${esc(bypass)}" placeholder="fire, acid"></label>
    ${regen ? box("Convert damage to nonlethal", `${W}.regenOff`, !w.regenOff, { invert: true }) : ""}
  </div>`;
  const buttons = fast || regen ? [{ label: "Recover one round", onClick: () => tickRecovery(actor, { quiet: false }) }] : [];
  bindFields(panel(root, "resistances", "world-recovery", "Fast healing and regeneration", buttons, html), actor);
}

export function renderStatusPanel(actor, root) {
  const at = actor.system.attributes || {};
  const w = worldState(actor);
  const gm = isGm();
  const rows = [];
  const actions = {};
  const act = (key, label, fn, title = "") => { actions[key] = fn; return `<button type="button" data-act="${key}" title="${esc(title)}">${label}</button>`; };
  const row = (text, ...btns) => rows.push(`<div class="cts-world-row"><span>${text}</span><span class="cts-rules-buttons">${btns.join("")}</span></div>`);

  const dying = actorIsDying(actor);
  if (dying) {
    row(`<strong>Dying</strong> at ${int(at.hp.value)} HP`,
      act("stab", "Roll 10%", () => rollStabilization(actor)),
      act("aid", "First aid", () => firstAid(selectedOrNull(), actor), "The selected token makes a DC 15 Heal check"),
      gm ? act("stable", "Stabilize", () => updateAnyActor(actor, stabilizePatch())) : "");
  } else if (actor.system.details?.status?.vitality === "stable") row(`<strong>Stable</strong> at ${int(at.hp.value)} HP`);

  for (const a of afflictionList(actor)) {
    if (a.secret && !gm) continue;
    const isEffect = a.kind === "effect";
    row(`<strong>${esc(a.name)}</strong>${a.secret ? " (secret)" : ""}: ${esc(afflictionSummary(a))}`,
      act(`now-${a.id}`, isEffect ? "End" : "Resolve now", () => processAfflictions(actor, { only: a.id })),
      isEffect || a.delayed ? "" : act(`treat-${a.id}`, "Treat", () => treatAffliction(selectedOrNull() || actor, actor, a.id), "The selected token (or this creature) makes a Heal check"),
      isEffect || !gm ? "" : act(`cure-${a.id}`, "Cure", () => cureAffliction(actor, { id: a.id })));
  }
  if (isHoldingBreath(actor)) {
    const b = w.breath;
    row(`<strong>Holding breath</strong>: ${int(b.stage) ? (int(b.stage) === 1 ? "unconscious" : "dying") : int(b.left) ? `${int(b.left)} rounds left` : `next check DC ${10 + int(b.checks)}`}`,
      act("breath", "Next round", () => breathTick(actor)), act("air", "Breathe again", () => endBreath(actor)));
  }
  if (w.burning) row("<strong>On fire</strong>", act("burn", "Next round", () => burnTick(actor)), act("roll", "Roll on ground", () => burnTick(actor, { bonus: 4 })));
  if (w.exposure || Object.values(w.hazardChecks || {}).some((v) => int(v) > 0)) {
    row(`<strong>Exposure</strong>${int(w.lockedNonlethal) ? `: ${int(w.lockedNonlethal)} nonlethal cannot heal` : ""}`, act("expose", "End exposure", () => endExposure(actor), "Warmth, shelter, food, or water"));
  }
  const nl = int(at.negativeLevels);
  if (nl) row(`<strong>${nl} negative level${nl > 1 ? "s" : ""}</strong>`, act("drain", "Removal saves", () => rollDrainSaves(actor)));

  const adj = at.hp?.adjustments || {};
  const parts = [adj.negativeLevels && `${adj.negativeLevels} from negative levels`, adj.constitution && `${adj.constitution > 0 ? "+" : ""}${adj.constitution} from Constitution`].filter(Boolean);
  const html = `${rows.join("")}${parts.length ? `<p>Max HP adjustment: ${parts.join(", ")}.</p>` : ""}
    <div class="cts-world-grid">${box("Adjust max HP for negative levels and temporary Constitution", `${W}.noHpAdjust`, !w.noHpAdjust, { invert: true, title: "Turn off if this sheet's HP already accounts for them" })}</div>`;
  const buttons = [
    { label: "First aid", title: "Stabilize the targeted dying creature (Heal DC 15)", onClick: () => firstAidOnTarget(actor) },
    { label: "Poison / disease", onClick: () => promptAffliction([actor]) },
    { label: "Fall", onClick: () => promptFall([actor]) },
    { label: "Hazard", onClick: () => promptHazard([actor]) },
    { label: "Energy drain", onClick: () => promptEnergyDrain(actor) },
  ];
  if (int(at.fastHealing) || int(at.regeneration)) buttons.push({ label: "Recover one round", onClick: () => tickRecovery(actor, { quiet: false }) });
  if (gm) buttons.push({ label: "Add aura", onClick: () => promptAddAura(actor) });
  if (gm || findRulesJournal()) buttons.push({ label: "Rules", title: "Open the rules reference", onClick: () => openRulesJournal("Injury, Dying, and Healing") });
  const el = panel(root, "status", "world-health", "Health and hazards", buttons, html, { top: rows.length > 0 });
  bindFields(el, actor);
  el?.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    ev.preventDefault();
    ev.stopPropagation();
    b.disabled = true;
    try { await actions[b.dataset.act]?.(); } catch (err) { console.error(err); ui.notifications?.error(err?.message || String(err)); } finally { b.disabled = false; }
  });
}

/* ---------- Psionic racial abilities ---------- */

async function useDaily(actor, key, max, label) {
  const used = usesSpent(actor, key);
  if (used >= max && !(await confirmDialog(label, `<p>${esc(label)} has no uses left today. Use it anyway?</p>`))) return false;
  await actor.update(spendUsePatch(actor, key));
  return true;
}

async function fireRay(actor, type) {
  const target = targetedActors()[0];
  if (!target) return warn("Target a creature first.");
  if (!(await useDaily(actor, "worldRay", 1, "Energy ray"))) return;
  const at = actor.system.attributes;
  const ray = energyRay(actorHitDice(actor), type);
  const mod = int(at.bab?.total) + int(actor.system.abilities.dex?.mod) - int(at.attackRollPenalty);
  const r = await rollD20(mod);
  const rolls = [r];
  const hit = r.natural === 20 || (r.natural !== 1 && r.total >= int(target.system.attributes?.ac?.touch));
  let text = `Ranged touch <strong>${r.total}</strong> against ${esc(actorName(target))}: ${hit ? "hit" : "miss"}.`;
  if (hit) {
    const d = await rollFormula(ray.formula);
    rolls.push(d);
    const res = await dealDamage(target, Math.max(1, d.total), { damageType: type, derived: { ignoreDr: true }, source: actor, label: "Energy ray" });
    text += ` <strong>${res.finalAmount}</strong> ${type} damage.`;
  }
  await worldCard(actor, "Energy ray", para([text, `Manifester level ${ray.manifesterLevel}.`]), rolls);
}

export function renderRacePanel(actor, root) {
  if (actor.type !== "character") return;
  const race = psionicRace(actor.system?.details?.race);
  if (!race) return;
  const w = worldState(actor);
  const left = (key, max) => `${Math.max(0, max - usesSpent(actor, key))}/${max}`;
  const buttons = [];
  let html = `<div class="cts-world-grid">`;
  const energy = DROMITE_ENERGIES.includes(w.raceEnergy) ? w.raceEnergy : "";
  if (race.resist) {
    html += `<label>Energy type<select data-world="${W}.raceEnergy"><option value="">Choose…</option>${DROMITE_ENERGIES.map((e) => `<option value="${e}"${e === energy ? " selected" : ""}>${cap(e)}</option>`).join("")}</select></label>`;
  }
  html += `${box("Apply racial bonuses automatically", `${W}.noRaceBonuses`, !w.noRaceBonuses, { invert: true })}</div>`;
  if (race.ray) {
    const type = race.ray === "chosen" ? energy : race.ray;
    buttons.push({ label: `Energy ray (${left("worldRay", 1)})`, title: "Ranged touch attack on the targeted creature", onClick: () => (type ? fireRay(actor, type) : warn("Choose an energy type first.")) });
  }
  if (race.ability === "outburst") {
    buttons.push({ label: `Outburst (${left("worldOutburst", 1)})`, onClick: async () => {
      if (!(await useDaily(actor, "worldOutburst", 1, "Outburst"))) return;
      await addBuff(actor, { name: "Outburst", rounds: 4, changes: [{ key: "str", formula: "2" }, { key: "int", formula: "-2" }, { key: "wis", formula: "-2" }] });
      await worldCard(actor, "Outburst", para(["+2 Strength, −2 Intelligence and Wisdom for 4 rounds."]));
    } });
  }
  if (race.ability === "burst") {
    const ft = xephBurstSpeed(actorHitDice(actor));
    buttons.push({ label: `Burst +${ft} ft (${left("worldBurst", 3)})`, onClick: async () => {
      if (!(await useDaily(actor, "worldBurst", 3, "Burst"))) return;
      await addBuff(actor, { name: "Burst", rounds: 3, changes: [{ key: "landSpeed", formula: String(ft), bonusType: "competence" }] });
      await worldCard(actor, "Burst", para([`+${ft} ft speed for 3 rounds.`]));
    } });
  }
  bindFields(panel(root, "features", "world-race", `${actor.system.details.race} traits`, buttons, html, { top: true }), actor);
}
