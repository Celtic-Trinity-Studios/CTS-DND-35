/**
 * Poison and disease in play.
 *   exposeToAffliction(actor, { name, kind: "poison"|"disease", dc, initial, secondary, tags })
 * Ongoing afflictions are stored in system.rules.world.afflictions.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { isImmune } from "../helpers/rules-shared.mjs";
import {
  SRD_DISEASES, SRD_POISONS, abilityIsProtected, afflictionImmunity, afflictionList, describeAffliction,
  formatSeconds, hasDelayPoison, isNoEffect, nextDiseaseState, parseAfflictionEffect, resolveAffliction, zeroAbilityCondition,
} from "../helpers/world-afflictions.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { applyCondition, chatButton, clearCondition, esc, promptFields, rollFormula, rollSave, updateAnyActor } from "./rules-actions.mjs";
import { actorName, int, isDead, killActor, newId, para, rollCheck, serial, skillMod, warn, worldCard, worldTime } from "./world-common.mjs";

export { SRD_DISEASES, SRD_POISONS, afflictionList };

const PATH = "system.rules.world.afflictions";
const DAY = 86400;
const IMMUNE_TAG = { paralyzed: "paralysis", stunned: "stun", fatigued: "fatigue", exhausted: "fatigue", shaken: "fear" };

const store = (actor, list) => updateAnyActor(actor, { [PATH]: list });
const queue = (actor, fn) => serial(`afflict:${actor.uuid || actor.id}`, fn);
const card = (actor, a, lines, rolls) => worldCard(actor, `${a.name} (${a.kind})`, para(lines), rolls, { gmOnly: Boolean(a.secret) });

async function roll(formula, rolls) {
  if (/^\d+$/.test(String(formula))) return int(formula);
  const r = await rollFormula(formula);
  rolls.push(r);
  return Math.max(0, int(r.total));
}

async function save(actor, a, rolls) {
  const s = await rollSave(actor, "fort", a.dc, 0, a.tags || [a.kind]);
  rolls.push(s);
  if (a.care != null && a.care > s.total && s.natural !== 20) {
    const success = a.care >= a.dc;
    return { success, text: `${s.text}. Healer's check <strong>${a.care}</strong> used instead: ${success ? "saved" : "failed"}` };
  }
  return s;
}

async function loseAbility(actor, ability, amount, drain, lines) {
  const ab = actor.system?.abilities?.[ability];
  if (!ab || amount <= 0) return 0;
  const label = CTSDND35.abilityAbbreviations[ability];
  if (abilityIsProtected(actor, ability)) {
    lines.push(`Immune to ${label} damage.`);
    return 0;
  }
  const score = int(ab.effective ?? ab.value);
  const loss = Math.min(amount, Math.max(0, score));
  const field = drain ? "drain" : "damage";
  if (loss > 0) await updateAnyActor(actor, { [`system.abilities.${ability}.${field}`]: int(ab[field]) + loss });
  lines.push(`<strong>${loss} ${label}</strong> ${drain ? "drain" : "damage"}.`);
  if (score - loss <= 0 && score > 0) {
    const cond = zeroAbilityCondition(ability);
    if (cond === "dead") await killActor(actor);
    else await applyCondition(actor, cond);
    lines.push(`${label} reaches 0: <strong>${cond}</strong>.`);
  }
  return loss;
}

/** Apply one effect string. Timed conditions are pushed onto `pending`. */
async function applyEffect(actor, a, text, lines, rolls, pending) {
  let total = 0;
  let last = null;
  for (const e of parseAfflictionEffect(text)) {
    if (e.type === "ability") {
      const loss = await loseAbility(actor, e.ability, await roll(e.formula, rolls), e.drain, lines);
      total += loss;
      if (loss && !e.drain) last = e.ability;
    } else if (e.type === "hp") {
      const n = await roll(e.formula, rolls);
      if (n) await applyDamageToTarget(actor, { amount: n, nonlethal: e.nonlethal, attackName: a.name, damageType: a.kind });
      lines.push(`<strong>${n}</strong> ${e.nonlethal ? "nonlethal " : ""}damage.`);
    } else if (e.type === "condition") {
      const tag = IMMUNE_TAG[e.condition] || (/sleep/i.test(String(text)) ? "sleep" : "");
      if (tag && isImmune(actor, tag)) { lines.push(`Immune to ${tag}.`); continue; }
      const secs = e.formula ? (await roll(e.formula, rolls)) * e.seconds : 0;
      await applyCondition(actor, e.condition);
      if (secs) pending.push({ id: newId(), kind: "effect", name: a.name, condition: e.condition, due: worldTime() + secs, secret: Boolean(a.secret) });
      lines.push(`<strong>${esc(e.condition)}</strong>${secs ? ` for ${formatSeconds(secs)}` : ""}.`);
    } else if (e.type === "death") {
      if (isImmune(actor, "death")) lines.push("Immune to death effects.");
      else { await killActor(actor); lines.push("<strong>Slain.</strong>"); }
    } else {
      lines.push(`Effect: ${esc(e.text)}`);
    }
  }
  return { total, last };
}

async function diseaseDamage(actor, a, lines, rolls, pending) {
  const { total, last } = await applyEffect(actor, a, a.secondary, lines, rolls, pending);
  if (a.special === "blinding" && total >= 2 && !actor.system?.details?.status?.conditions?.blinded) {
    const s = await save(actor, { ...a, care: null }, rolls);
    lines.push(`Sight: ${s.text}.`);
    if (!s.success) { await applyCondition(actor, "blinded"); lines.push("<strong>Permanently blinded.</strong>"); }
  }
  if (a.special === "drain" && last) {
    const s = await save(actor, { ...a, care: null }, rolls);
    lines.push(`Lasting harm: ${s.text}.`);
    if (!s.success) {
      const ab = actor.system.abilities[last];
      await updateAnyActor(actor, {
        [`system.abilities.${last}.damage`]: Math.max(0, int(ab.damage) - 1),
        [`system.abilities.${last}.drain`]: int(ab.drain) + 1,
      });
      lines.push("1 point becomes permanent drain.");
    }
  }
}

async function expose(actor, spec) {
  const a = { ...resolveAffliction(spec), id: newId(), secret: Boolean(spec.secret) };
  const lines = [];
  const rolls = [];
  const immune = afflictionImmunity(actor, a);
  if (immune) {
    lines.push(`${esc(actorName(actor))} is unaffected (${esc(immune)}).`);
    await card(actor, a, lines, rolls);
    return { ok: true, immune: true, saved: true, afflicted: false, text: lines.join(" ") };
  }
  const list = afflictionList(actor);
  if (a.kind === "disease" && list.some((x) => x.kind === "disease" && x.name.toLowerCase() === a.name.toLowerCase())) {
    return { ok: true, immune: false, saved: false, afflicted: true, already: true, text: `Already infected with ${a.name}.` };
  }
  if (a.kind === "poison" && !spec.released && hasDelayPoison(actor)) {
    await store(actor, [...list, { ...a, stage: "delayed", delayed: true, due: worldTime() }]);
    lines.push("Delay poison holds off the effects until the spell ends.");
    await card(actor, a, lines, rolls);
    return { ok: true, immune: false, saved: false, afflicted: true, delayed: true, id: a.id, text: lines.join(" ") };
  }

  const pending = [];
  let saved = true;
  let afflicted = false;
  if (a.kind === "disease") {
    const s = await save(actor, a, rolls);
    saved = s.success;
    lines.push(`${s.text}.`);
    if (!saved) {
      const days = Math.max(0, await roll(a.incubation, rolls));
      const state = { ...a, stage: "incubating", streak: 0, due: worldTime() + days * DAY };
      if (days === 0) {
        await diseaseDamage(actor, state, lines, rolls, pending);
        Object.assign(state, { stage: "active", due: worldTime() + DAY });
      } else lines.push(`Infected. Symptoms begin in ${days} day${days === 1 ? "" : "s"}.`);
      pending.push(state);
      afflicted = true;
    }
  } else {
    if (!isNoEffect(a.initial)) {
      const s = await save(actor, a, rolls);
      saved = s.success;
      lines.push(`Initial: ${s.text}.`);
      if (!saved) await applyEffect(actor, a, a.initial, lines, rolls, pending);
    } else lines.push("No immediate effect.");
    if (!isNoEffect(a.secondary) && !isDead(actor)) {
      pending.push({ ...a, stage: "secondary", due: worldTime() + 60 });
      afflicted = true;
      lines.push(`Secondary effect (${esc(a.secondary)}) in 1 minute. ${chatButton("world-afflict-now", "Resolve now", { uuid: actor.uuid, id: a.id })}`);
    }
  }
  if (pending.length) await store(actor, [...afflictionList(actor), ...pending]);
  await card(actor, a, lines, rolls);
  return { ok: true, immune: false, saved, afflicted, id: afflicted ? a.id : null, text: lines.join(" ") };
}

/**
 * Expose a creature to a poison or disease. Rolls the save, applies effects, and tracks what follows.
 * Missing fields are filled from the SRD tables when `name` matches.
 * @returns {Promise<{ok, immune, saved, afflicted, id?, text}>}
 */
export async function exposeToAffliction(actor, spec = {}) {
  if (actor?.documentName === "Token" || (!actor?.system && actor?.actor)) actor = actor.actor;
  if (!actor?.system) return { ok: false, immune: false, saved: false, afflicted: false, text: "No target." };
  if (typeof spec === "string") spec = { name: spec };
  return queue(actor, () => expose(actor, spec || {}));
}

async function advance(actor, a, now) {
  const lines = [];
  const rolls = [];
  const pending = [];
  let next = null;
  if (a.kind === "effect") {
    const auto = actor.getFlag?.("cts-dnd-35", "autoConditions") || [];
    if (actor.system?.details?.status?.conditions?.[a.condition] && !auto.includes(a.condition)) {
      await clearCondition(actor, a.condition);
      await worldCard(actor, a.name, para([`${esc(actorName(actor))} is no longer ${esc(a.condition)}.`]), [], { gmOnly: a.secret });
    }
    return { next, pending };
  }
  if (isDead(actor)) return { next, pending };
  if (a.kind === "poison") {
    if (hasDelayPoison(actor)) return { next: a, pending };
    const s = await save(actor, a, rolls);
    lines.push(`Secondary: ${s.text}.`);
    if (!s.success) await applyEffect(actor, a, a.secondary, lines, rolls, pending);
  } else {
    let state = { ...a };
    let steps = 0;
    do {
      steps += 1;
      if (state.stage === "incubating") {
        lines.push("Symptoms appear.");
        await diseaseDamage(actor, state, lines, rolls, pending);
        state.stage = "active";
      } else {
        const s = await save(actor, state, rolls);
        lines.push(`Daily save: ${s.text}.`);
        if (!s.success) await diseaseDamage(actor, state, lines, rolls, pending);
        state = nextDiseaseState(state, s.success);
        if (!state.cured && s.success && state.savesToCure) lines.push(`${state.streak} of ${state.savesToCure} saves in a row.`);
      }
      state.care = null;
      state.due = Math.max(state.due + DAY, 0);
    } while (!state.cured && state.due <= now && steps < 30 && !isDead(actor));
    if (state.due <= now) state.due = now + DAY;
    if (state.cured) lines.push("<strong>Recovered.</strong>");
    else if (!isDead(actor)) next = state;
  }
  await card(actor, a, lines, rolls);
  return { next, pending };
}

/** Resolve every affliction that has come due. `only` forces one entry; `advanceBy` pretends time passed. */
export function processAfflictions(actor, { only = "", advanceBy = 0 } = {}) {
  if (!afflictionList(actor).length) return Promise.resolve();
  return queue(actor, async () => {
    const now = worldTime();
    const out = [];
    const released = [];
    let changed = false;
    for (const entry of afflictionList(actor)) {
      const a = advanceBy ? { ...entry, due: entry.due - advanceBy } : entry;
      if (advanceBy) changed = true;
      if (a.delayed) {
        if (hasDelayPoison(actor) && only !== a.id) { out.push(a); continue; }
        released.push(a);
        changed = true;
        continue;
      }
      const due = only ? only === a.id : a.due <= now;
      if (!due) { out.push(a); continue; }
      changed = true;
      const { next, pending } = await advance(actor, a, now);
      if (next) out.push(next);
      out.push(...pending);
    }
    if (changed) await store(actor, out);
    for (const a of released) await expose(actor, { ...a, released: true });
  });
}

/** Remove afflictions. Filter by id, kind, or name. Returns the number removed. */
export function cureAffliction(actor, { id = "", kind = "", name = "" } = {}) {
  return queue(actor, async () => {
    const list = afflictionList(actor);
    const keep = list.filter((a) => !((!id || a.id === id) && (!kind || a.kind === kind) && (!name || a.name.toLowerCase() === name.toLowerCase())));
    for (const a of list) if (!keep.includes(a) && a.kind === "effect") await clearCondition(actor, a.condition);
    if (keep.length !== list.length) await store(actor, keep);
    return list.length - keep.length;
  });
}

/** Heal check to treat poison or disease: the patient may use the result in place of the next save. */
export async function treatAffliction(healer, patient, id) {
  const a = afflictionList(patient).find((x) => x.id === id);
  if (!a) return;
  const r = await rollCheck(skillMod(healer, "hea"));
  await queue(patient, () => store(patient, afflictionList(patient).map((x) => (x.id === id ? { ...x, care: Math.max(r.total, x.care ?? -99) } : x))));
  await worldCard(healer, `Treat ${a.kind}`, para([`Heal check ${r.text}. ${esc(actorName(patient))} may use this in place of the next save against ${esc(a.name)}.`]), [r]);
}

export function afflictionSummary(a) {
  return describeAffliction(a, worldTime());
}

/** Dialog for exposing one or more creatures. */
export async function promptAffliction(actors, { kind = "", dc = 0 } = {}) {
  actors = (Array.isArray(actors) ? actors : [actors]).filter(Boolean);
  if (!actors.length) return warn("Target or select a creature first.");
  const rows = [...(kind === "disease" ? [] : SRD_POISONS), ...(kind === "poison" ? [] : SRD_DISEASES)];
  const options = [
    { value: "custom", label: "Custom…" },
    ...rows.map((r) => ({ value: r.name, label: `${r.name} (${r.kind}, ${r.delivery} DC ${r.dc}: ${r.kind === "poison" ? `${r.initial} / ${r.secondary}` : r.initial})` })),
  ];
  const pick = await promptFields("Expose to poison or disease", [
    { name: "pick", label: "Affliction", type: "select", value: dc ? "custom" : rows[0].name, options },
    { name: "dc", label: "DC override (0 = listed)", type: "number", value: dc },
    { name: "secret", label: "Roll secretly (GM only)", type: "checkbox", value: false },
  ], { intro: `Target: ${actors.map((a) => esc(actorName(a))).join(", ")}`, okLabel: "Expose" });
  if (!pick) return;
  let spec = { name: pick.pick, dc: pick.dc || undefined, secret: pick.secret && game.user.isGM };
  if (pick.pick === "custom") {
    const c = await promptFields("Custom affliction", [
      { name: "name", label: "Name", value: kind === "disease" ? "Disease" : "Poison" },
      { name: "kind", label: "Kind", type: "select", value: kind || "poison", options: [{ value: "poison", label: "Poison" }, { value: "disease", label: "Disease" }] },
      { name: "dc", label: "Fortitude DC", type: "number", value: pick.dc || 13 },
      { name: "initial", label: "Initial / daily effect", value: "1d4 Con" },
      { name: "secondary", label: "Secondary effect (poison)", value: "1d4 Con" },
      { name: "incubation", label: "Incubation in days (disease)", value: "1d3" },
    ], { intro: "Examples: 1d6 Str, 1d3 Dex + 1d3 Con, 1 Con drain, 2d12 hp, Paralysis, Unconsciousness for 2d4 hours." });
    if (!c) return;
    spec = { ...c, secondary: c.kind === "disease" ? c.initial : c.secondary || "0", secret: spec.secret };
  }
  for (const actor of actors) await exposeToAffliction(actor, spec);
}
