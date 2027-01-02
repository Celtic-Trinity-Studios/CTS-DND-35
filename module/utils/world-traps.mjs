/** Traps and breakable objects in play. */

import { evaluateAttackRoll, getTargetDefense } from "../helpers/combat-resolution.mjs";
import { situationalBonus } from "../helpers/item-changes.mjs";
import { isImmune, savedDamage } from "../helpers/rules-shared.mjs";
import { trainingGate } from "../helpers/world-skills.mjs";
import {
  SRD_OBJECTS, SRD_TRAPS, TRAP_MODES, TRAP_RESETS, describeTrap, disableOutcome, hasTrapfinding, normalizeTrap,
  objectActorData, rectsOverlap, stateAfterTrigger, trapActorData, trapGate, trapPoison,
} from "../helpers/world-traps.mjs";
import { exposeToAffliction } from "./afflictions.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { dealDamage } from "./quick-attack.mjs";
import { addSheetPanel, applyCondition, chatButton, confirmDialog, esc, promptFields, rollD20, rollFormula, rollSave, targetedActors } from "./rules-actions.mjs";
import { abilityCheckMod, actorName, info, int, isCreature, isDead, killActor, para, rollCheck, setHp, skillMod, warn, worldCard } from "./world-common.mjs";
import { startBreath } from "./world-health.mjs";

const PATH = "system.rules.world.trap";
const setTrap = (actor, patch) => actor.update(Object.fromEntries(Object.entries(patch).map(([k, v]) => [`${PATH}.${k}`, v])));
const trapOf = (actor) => normalizeTrap(actor.system);

async function roll(formula, rolls) {
  const f = String(formula || "").trim();
  if (!f) return 0;
  if (/^\d+$/.test(f)) return int(f);
  const r = await rollFormula(f);
  rolls.push(r);
  return Math.max(0, int(r.total));
}

const tagsFor = (t) => ["trap", ...(t.kind === "magic" ? ["spell"] : []), ...(t.type ? [t.type] : []), ...(t.effect === "death" ? ["death"] : [])];

async function damage(source, target, t, amount, type = t.type) {
  if (amount <= 0) return { amount: 0, text: "0 damage" };
  const noDr = type === "fall" || (t.kind === "magic" && !["slashing", "piercing", "bludgeoning"].includes(type));
  const res = await dealDamage(target, amount, {
    damageType: type === "fall" ? "" : type, derived: noDr ? { ignoreDr: true } : {}, nonlethal: t.nonlethal, source, label: source.name,
  });
  return { amount: res.finalAmount, text: `<strong>${res.finalAmount}</strong>${t.nonlethal ? " nonlethal" : ""}${type && type !== "fall" ? ` ${esc(type)}` : ""} damage${res.notes.length ? ` (${esc(res.notes.join(", "))})` : ""}` };
}

async function attackRoll(target, bonus, { ranged = false, touch = false, threat = 20, crit = 2, formula = "" }, rolls) {
  const def = getTargetDefense(target.system, { isRanged: ranged, isTouch: touch, target });
  const ac = def.ac + situationalBonus(target.system, "ac", ["trap"]) + (def.deniedDex ? 0 : situationalBonus(target.system, "dodge", ["trap"]));
  const r = await rollD20(bonus);
  rolls.push(r);
  const ev = evaluateAttackRoll({ total: r.total, natural: r.natural, targetAc: ac, threat, critImmune: def.critImmune });
  if (!ev.hit) return { hit: false, raw: 0, text: `${r.total} misses` };
  let times = 1;
  if (ev.isThreat && formula) {
    const c = await rollD20(bonus);
    rolls.push(c);
    if (evaluateAttackRoll({ total: c.total, natural: c.natural, targetAc: ac }).hit && !(def.fortification && Math.random() * 100 < def.fortification)) times = crit;
  }
  let raw = 0;
  if (formula) for (let i = 0; i < times; i++) raw += Math.max(1, await roll(formula, rolls));
  return { hit: true, raw, text: `${r.total} ${times > 1 ? "<strong>critical hit</strong>" : "hits"}` };
}

async function rider(target, t, lines, rolls) {
  if (isDead(target)) return;
  if (t.condition) {
    const tag = { paralyzed: "paralysis", stunned: "stun" }[t.condition];
    if (tag && isImmune(target, tag)) lines.push(`Immune to ${tag}.`);
    else {
      const rounds = await roll(t.rounds, rolls);
      await applyCondition(target, t.condition, rounds);
      lines.push(`Now <strong>${esc(t.condition)}</strong>${rounds ? ` for ${rounds} rounds` : ""}.`);
    }
  }
  if (t.effect === "death") {
    if (isImmune(target, "death") || /undead|construct/i.test(target.system?.details?.creatureType || "")) lines.push("Immune to death effects.");
    else { await killActor(target); lines.push("<strong>Slain.</strong>"); }
  } else if (t.effect === "drain") {
    if (isImmune(target, "energy-drain") || /undead|construct/i.test(target.system?.details?.creatureType || "")) lines.push("Immune to energy drain.");
    else {
      const lv = await roll("2d4", rolls);
      await target.update({ "system.attributes.negativeLevels": int(target.system.attributes.negativeLevels) + lv });
      lines.push(`<strong>${lv} negative levels.</strong>`);
    }
  } else if (t.effect === "stun") {
    const hp = int(target.system?.attributes?.hp?.value);
    const f = hp <= 50 ? "4d4" : hp <= 100 ? "2d4" : hp <= 150 ? "1d4" : "";
    if (!f || isImmune(target, "stun") || isImmune(target, "mind-affecting")) lines.push("Unaffected.");
    else {
      const rounds = await roll(f, rolls);
      await applyCondition(target, "stunned", rounds);
      lines.push(`<strong>Stunned</strong> for ${rounds} rounds.`);
    }
  }
}

async function affect(source, target, t, shared, rolls) {
  const lines = [];
  let hits = 0;
  let exposures = 0;
  if (t.mode === "attack") {
    const count = Math.min(20, Math.max(1, await roll(t.attacks, rolls)));
    for (let i = 0; i < count; i++) {
      const a = await attackRoll(target, t.attack, { ...t, formula: t.damage }, rolls);
      let text = a.text;
      if (a.hit) {
        hits += 1;
        if (t.damage) {
          const d = await damage(source, target, t, a.raw);
          text += ` for ${d.text}`;
          if (d.amount > 0) exposures += 1;
        } else exposures += 1;
      }
      lines.push(`Attack ${text}.`);
    }
  } else if (t.mode === "save") {
    const s = await rollSave(target, t.save, t.dc, 0, tagsFor(t));
    rolls.push(s);
    let text = s.text;
    if (t.damage) {
      const taken = savedDamage(target.system, shared, { save: t.save, saved: s.success, half: t.half });
      const d = await damage(source, target, t, taken);
      text += `, ${d.text}`;
      if (!s.success && d.amount > 0) exposures = 1;
    } else if (!s.success) exposures = 1;
    if (s.success && t.savedDamage) text += `, ${(await damage(source, target, t, await roll(t.savedDamage, rolls))).text}`;
    lines.push(`${text}.`);
    if (!s.success) hits = 1;
  } else {
    hits = 1;
    if (t.damage) {
      const d = await damage(source, target, t, shared);
      lines.push(`${d.text}.`);
      exposures = d.amount > 0 ? 1 : 0;
    } else exposures = 1;
  }
  if (hits && t.spikes) {
    exposures = 0;
    const count = await roll("1d4", rolls);
    for (let i = 0; i < count; i++) {
      const a = await attackRoll(target, 10, { formula: t.spikes }, rolls);
      if (!a.hit) { lines.push(`Spike ${a.text}.`); continue; }
      const d = await damage(source, target, t, a.raw, "piercing");
      if (d.amount > 0) exposures += 1;
      lines.push(`Spike ${a.text} for ${d.text}.`);
    }
  }
  if (hits) await rider(target, t, lines, rolls);
  return { html: `<p><strong>${esc(actorName(target))}</strong>: ${lines.join(" ") || "Caught."}</p>`, exposures: Math.min(exposures, 4) };
}

/** Spring a trap on the given creatures. */
export async function triggerTrap(source, targets, { force = false } = {}) {
  const t = trapOf(source);
  targets = (targets || []).filter(isCreature);
  if (!targets.length) return warn("Target the creatures caught by the trap.");
  if (t.state !== "armed" && !force && !(await confirmDialog("Trap not armed", `<p>${esc(source.name)} is ${t.state}. Trigger it anyway?</p>`))) return;
  const rolls = [];
  const shared = t.mode !== "attack" && t.damage ? await roll(t.damage, rolls) : 0;
  const results = [];
  for (const target of targets) results.push({ target, ...(await affect(source, target, t, shared, rolls)) });
  await setTrap(source, { state: stateAfterTrigger(t), found: true });
  const token = source.token;
  if (token?.hidden) await token.update({ hidden: false });
  await worldCard(source.adhoc ? null : source, `${source.name} springs!`, `${results.map((r) => r.html).join("")}${t.note ? `<p><em>${esc(t.note)}</em></p>` : ""}`, rolls);
  const poison = trapPoison(t);
  for (const r of results) {
    if (poison) for (let i = 0; i < r.exposures && !isDead(r.target); i++) await exposeToAffliction(r.target, poison);
    if (t.effect === "drown") await startBreath(r.target);
  }
}

async function gateOk(reason) {
  return !reason || confirmDialog("Trap", `<p>${esc(reason)}</p><p>Allow the attempt anyway?</p>`);
}

export async function searchTrap(source, searcher, { take = 0 } = {}) {
  if (!isCreature(searcher)) return warn("Target the searching creature.");
  const t = trapOf(source);
  if (!(await gateOk(trapGate(t, "search", { trapfinding: hasTrapfinding(searcher) })))) return;
  const mod = skillMod(searcher, "src") + situationalBonus(searcher.system, "skill:src", ["trap"]);
  const r = take ? { total: take + mod, success: take + mod >= t.searchDc } : await rollCheck(mod, t.searchDc);
  const how = take ? ` (take ${take})` : "";
  if (r.success) {
    await setTrap(source, { found: true });
    if (source.token?.hidden) await source.token.update({ hidden: false });
    await worldCard(searcher, "Trap found", para([`Search <strong>${r.total}</strong>${how}: ${esc(actorName(searcher))} discovers <strong>${esc(source.name)}</strong>.`]), take ? [] : [r]);
  } else {
    await worldCard(searcher, "Search", para([`Search <strong>${r.total}</strong>${how}: nothing found.`]), take ? [] : [r]);
    await worldCard(searcher, "Search (GM)", para([`${esc(source.name)} needed DC ${t.searchDc}.`]), [], { gmOnly: true });
  }
}

export async function disableTrap(source, disabler, { take = 0 } = {}) {
  if (!isCreature(disabler)) return warn("Target the creature disarming the trap.");
  const t = trapOf(source);
  const tf = hasTrapfinding(disabler);
  if (!(await gateOk(trapGate(t, "disable", { trapfinding: tf, trained: !trainingGate(disabler, "dsb").blocked })))) return;
  const mod = skillMod(disabler, "dsb");
  const r = take ? { total: take + mod } : await rollCheck(mod);
  const out = disableOutcome(r.total, t.disableDc, tf);
  const head = `Disable Device <strong>${r.total}</strong>${take ? ` (take ${take})` : ""} vs DC ${t.disableDc}`;
  const text = {
    bypass: "disarmed. Beating the DC by 10 also reveals how to bypass it.",
    disabled: "the trap is <strong>disarmed</strong>.",
    failed: "failed, but may try again.",
    sprung: "failed by 5 or more and <strong>springs the trap</strong>!",
  }[out];
  if (out === "bypass" || out === "disabled") await setTrap(source, { state: "disabled", found: true });
  await worldCard(disabler, `Disarm ${source.name}`, para([`${head}: ${text}`]), take ? [] : [r]);
  if (out === "sprung" && t.state === "armed") await triggerTrap(source, [disabler], { force: true });
}

export async function resetTrap(source) {
  const t = trapOf(source);
  if (t.reset === "none" && t.state === "sprung" && !(await confirmDialog("No reset", "<p>This trap has no reset and must be rebuilt. Re-arm it anyway?</p>"))) return;
  await setTrap(source, { state: "armed" });
  info(`${source.name} is armed.`);
}

/** Optional: spring armed traps when a creature steps onto them. */
export async function trapsUnderMover(tokenDoc, origin, destination = null) {
  const mover = tokenDoc.actor;
  if (!isCreature(mover) || isDead(mover)) return;
  const grid = tokenDoc.parent?.grid?.size || 100;
  for (const tok of tokenDoc.parent?.tokens ?? []) {
    if (tok.actor?.type !== "trap") continue;
    const t = trapOf(tok.actor);
    if (!t.autoTrigger || t.state !== "armed" || !rectsOverlap(tok, { x: destination?.x ?? tokenDoc.x, y: destination?.y ?? tokenDoc.y, width: tokenDoc.width, height: tokenDoc.height }, grid)) continue;
    if (origin && rectsOverlap(tok, { x: origin.x, y: origin.y, width: tokenDoc.width, height: tokenDoc.height }, grid)) continue;
    await triggerTrap(tok.actor, [mover]);
  }
}

/* ---------- Objects ---------- */

export async function breakObject(obj, breaker, { mod = 0 } = {}) {
  if (!isCreature(breaker)) return warn("Target the creature trying to break this.");
  const dc = int(obj.system?.details?.object?.breakDc) || 15;
  const r = await rollCheck(abilityCheckMod(breaker, "str") + int(mod), dc);
  if (r.success) await setHp(obj, 0);
  await worldCard(breaker, `Break ${obj.name}`, para([`Strength check ${r.text}. ${r.success ? `<strong>${esc(obj.name)} breaks.</strong>` : "It holds."}`]), [r]);
}

export async function damageObject(obj) {
  const v = await promptFields(`Damage ${obj.name}`, [
    { name: "amount", label: "Damage (number or dice)", value: "1d8" },
    { name: "type", label: "Type", type: "select", value: "", options: [["", "Physical"], ["fire", "Fire (half)"], ["electricity", "Electricity (half)"], ["cold", "Cold (quarter)"], ["acid", "Acid"], ["sonic", "Sonic"], ["adamantine", "Adamantine weapon"]].map(([value, label]) => ({ value, label })) },
  ], { intro: `Hardness ${int(obj.system?.details?.object?.hardness)} is subtracted.`, okLabel: "Apply" });
  if (!v) return;
  const rolls = [];
  const raw = await roll(v.amount, rolls);
  const res = await applyDamageToTarget(obj, { amount: raw, damageType: v.type, attackName: "Damage" });
  await worldCard(obj, obj.name, para([`${raw} damage, <strong>${res?.hpLost ?? 0}</strong> after hardness. ${res?.nextHp ?? 0} HP left.${res?.nextHp <= 0 ? " <strong>Destroyed.</strong>" : ""}`]), rolls);
}

/* ---------- Creation ---------- */

export async function actorFolder(name) {
  let f = game.folders.find((x) => x.type === "Actor" && x.name === name);
  f ??= await Folder.create({ name, type: "Actor" });
  return f.id;
}

export async function seedTrapsAndObjects() {
  const have = new Set([...game.actors].map((a) => `${a.type}:${a.name}`));
  const traps = SRD_TRAPS.filter((t) => !have.has(`trap:${t.name}`));
  const objects = SRD_OBJECTS.filter((o) => !have.has(`object:${o.name}`));
  const docs = [];
  if (traps.length) { const folder = await actorFolder("SRD Traps"); docs.push(...traps.map((t) => ({ ...trapActorData(t), folder }))); }
  if (objects.length) { const folder = await actorFolder("SRD Objects"); docs.push(...objects.map((o) => ({ ...objectActorData(o), folder }))); }
  if (docs.length) await Actor.createDocuments(docs);
  return docs.length;
}

export async function promptCreateTrap() {
  const v = await promptFields("Create a trap or object", [
    { name: "pick", label: "Sample", type: "select", value: "t0", options: [...SRD_TRAPS.map((t, i) => ({ value: `t${i}`, label: `CR ${t.cr}: ${t.name}` })), ...SRD_OBJECTS.map((o, i) => ({ value: `o${i}`, label: `Object: ${o.name}` }))] },
    { name: "place", label: "Place on the current scene", type: "checkbox", value: Boolean(canvas?.scene) },
  ], { okLabel: "Create" });
  if (!v) return;
  const i = int(v.pick.slice(1));
  const data = v.pick[0] === "t" ? trapActorData(SRD_TRAPS[i]) : objectActorData(SRD_OBJECTS[i]);
  let actor = game.actors.find((a) => a.type === data.type && a.name === data.name);
  actor ??= await Actor.create({ ...data, folder: await actorFolder(data.type === "trap" ? "SRD Traps" : "SRD Objects") });
  if (v.place && canvas?.scene) {
    const g = canvas.scene.grid.size;
    const td = await actor.getTokenDocument({ x: Math.round(canvas.stage.pivot.x / g) * g, y: Math.round(canvas.stage.pivot.y / g) * g });
    await canvas.scene.createEmbeddedDocuments("Token", [td.toObject()]);
  } else actor.sheet?.render(true);
}

/* ---------- Sheets ---------- */

const field = (label, path, value, type = "text", extra = "") => `<label>${esc(label)}<input type="${type}" name="${path}" value="${esc(value ?? "")}" ${extra}></label>`;
const select = (label, path, value, opts) => `<label>${esc(label)}<select name="${path}">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
const check = (label, path, value) => `<label class="cts-world-check"><input type="checkbox" name="${path}"${value ? " checked" : ""}>${esc(label)}</label>`;

/** Put a panel at the top of the main tab, where it can scroll. */
function hostPanel(root, id, title, buttons, html) {
  const panel = addSheetPanel(root, ["main", "combat"], id, title, buttons, html, { top: true });
  panel?.classList.add("cts-world-panel");
  return panel;
}

const openEditors = new Set();
const firstTarget = () => targetedActors().find(isCreature);

export function renderTrapPanel(actor, root) {
  if (!game.user.isGM) return;
  const t = trapOf(actor);
  const x = actor.system.rules?.world?.trap || {};
  const p = (k) => `${PATH}.${k}`;
  const html = `<p><strong class="cts-world-state cts-world-${t.state}">${t.state}</strong> ${t.found ? "(found)" : "(hidden)"} — ${esc(describeTrap(t))}</p>
  <details class="cts-world-details"${openEditors.has(actor.uuid) ? " open" : ""}><summary>Edit trap</summary><div class="cts-world-grid">
    ${root.querySelector('[name="system.details.cr"]') ? "" : field("CR", "system.details.cr", t.cr)}
    ${select("Kind", "system.details.trap.kind", t.kind, [["mechanical", "Mechanical"], ["magic", "Magic"]])}
    ${select("Reset", "system.details.trap.reset", t.reset, TRAP_RESETS)}
    ${select("Resolution", p("mode"), t.mode, TRAP_MODES)}
    ${field("Attacks", p("attacks"), t.attacks)}
    ${field("Crit multiplier", p("crit"), t.crit, "number", 'min="2"')}
    ${select("Save", p("save"), t.save, [["", "—"], ["fort", "Fortitude"], ["ref", "Reflex"], ["will", "Will"]])}
    ${field("Save DC", p("dc"), t.dc, "number")}
    ${field("Damage type", p("type"), t.type, "text", 'placeholder="fire, piercing, fall"')}
    ${field("Pit spikes damage", p("spikes"), t.spikes, "text", 'placeholder="1d4+2"')}
    ${field("Poison", p("poison"), t.poison, "text", 'placeholder="Wyvern poison"')}
    ${field("Poison DC", p("poisonDc"), t.poisonDc || "", "number", 'placeholder="listed"')}
    ${field("Custom initial", p("poisonInitial"), t.poisonInitial, "text", 'placeholder="1d4 Con"')}
    ${field("Custom secondary", p("poisonSecondary"), t.poisonSecondary)}
    ${field("Condition", p("condition"), t.condition, "text", 'placeholder="prone"')}
    ${field("Condition rounds", p("rounds"), t.rounds)}
    ${check("Ranged", p("ranged"), t.ranged)}${check("Touch", p("touch"), t.touch)}${check("Save for half", p("half"), t.half)}${check("Nonlethal", p("nonlethal"), t.nonlethal)}
  </div></details>
  <div class="cts-world-grid">${check("Spring automatically when a token steps on it", p("autoTrigger"), x.autoTrigger)}</div>`;
  const panel = hostPanel(root, "world-trap", "Trap controls", [
    { label: "Trigger", title: "Spring the trap on targeted creatures", onClick: () => triggerTrap(actor, targetedActors()) },
    { label: "Search", title: "The targeted creature searches", onClick: () => searchTrap(actor, firstTarget()) },
    { label: "Search (take 20)", onClick: () => searchTrap(actor, firstTarget(), { take: 20 }) },
    { label: "Disable", title: "The targeted creature tries Disable Device", onClick: () => disableTrap(actor, firstTarget()) },
    { label: "Disable (take 10)", onClick: () => disableTrap(actor, firstTarget(), { take: 10 }) },
    { label: "Reset", onClick: () => resetTrap(actor) },
    { label: "Post card", title: "Whisper a control card to the GM", onClick: () => worldCard(actor, actor.name, para([esc(describeTrap(t)), ["trigger", "search", "disable", "reset"].map((a) => chatButton("world-trap", a[0].toUpperCase() + a.slice(1), { uuid: actor.uuid, a })).join(" ")]), [], { gmOnly: true }) },
  ], html);
  panel?.querySelector("details")?.addEventListener("toggle", (ev) => { if (ev.target.open) openEditors.add(actor.uuid); else openEditors.delete(actor.uuid); });
}

/** Spring a one-off sample trap near the given CR without creating an actor. */
export async function promptQuickTrap(targets, cr = 1) {
  targets = (targets || []).filter(isCreature);
  if (!targets.length) return warn("Target the creatures caught by the trap.");
  const want = Math.max(1, Math.min(10, int(cr) || 1));
  const first = SRD_TRAPS.findIndex((t) => t.cr >= want);
  const v = await promptFields("Spring a trap", [
    { name: "pick", label: "Trap", type: "select", value: String(Math.max(0, first)), options: SRD_TRAPS.map((t, i) => ({ value: String(i), label: `CR ${t.cr}: ${t.name}` })) },
  ], { intro: `Caught: ${targets.map((a) => esc(actorName(a))).join(", ")}`, okLabel: "Trigger" });
  if (!v) return;
  const source = { ...trapActorData(SRD_TRAPS[int(v.pick)]), adhoc: true, update: async () => {} };
  return triggerTrap(source, targets, { force: true });
}

export function trapChatAction(actor, a) {
  if (!game.user.isGM || !actor) return;
  if (a === "trigger") return triggerTrap(actor, targetedActors());
  if (a === "search") return searchTrap(actor, firstTarget());
  if (a === "disable") return disableTrap(actor, firstTarget());
  if (a === "reset") return resetTrap(actor);
}

export function renderObjectPanel(actor, root) {
  const hp = actor.system?.attributes?.hp || {};
  const o = actor.system?.details?.object || {};
  hostPanel(root, "world-object", "Object", [
    { label: "Break (Str check)", title: "The targeted creature tries to break it", onClick: async () => {
      const b = firstTarget();
      if (!b) return warn("Target the creature trying to break this.");
      const v = await promptFields(`Break ${actor.name}`, [{ name: "mod", label: "Modifier (crowbar +2)", type: "number", value: 0 }], { okLabel: "Roll" });
      if (v) await breakObject(actor, b, v);
    } },
    { label: "Apply damage", onClick: () => damageObject(actor) },
    { label: "Repair", onClick: () => setHp(actor, int(hp.max)) },
  ], `<p>Hardness ${int(o.hardness)} · HP ${int(hp.value)}/${int(hp.max)} · Break DC ${int(o.breakDc)}${int(hp.max) > 0 && int(hp.value) <= 0 ? " · <strong>Destroyed</strong>" : ""}</p>`);
}
