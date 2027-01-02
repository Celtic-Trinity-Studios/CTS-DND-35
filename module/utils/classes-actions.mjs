/**
 * Runtime actions for core class features.
 */

import {
  addBuff, applyCondition, chatButton, clearCondition, confirmDialog, createActorFor, esc, monsterData,
  onChatAction, placeTokenNear, postCard, promptFields, registerGmAction, removeBuff, rollD20, rollFormula, rollSave,
  runGmAction, signed, targetedActors, updateAnyActor,
} from "./rules-actions.mjs";
import { bestAttack, dealDamage, quickAttack, usableAttacks } from "./quick-attack.mjs";
import { applyDamageToTarget, applyHealingToTarget } from "./combat-damage.mjs";
import { actorForPersist } from "./persist-actor.mjs";
import { getHouseRules } from "./house-rules.mjs";
import * as R from "../helpers/classes-rules.mjs";
import * as C from "../helpers/companion-rules.mjs";
import { formAttackItems, formFromMonster, hitDiceOf, sizeKeyOf } from "../helpers/classes-forms.mjs";
import { actorHitDice, creatureTags, isImmune, spendUsePatch, usesSpent } from "../helpers/rules-shared.mjs";
import { currentWorldTime, durationTiming } from "../helpers/calendar.mjs";
import { naturalHealing } from "../helpers/phb-rest.mjs";
import { featureTogglePatch } from "../helpers/feature-toggles.mjs";
import { getSizeLabel, gridSizeForSizeKey } from "../helpers/size-rules.mjs";
import { getTargetDefense, tokenDistanceFt } from "../helpers/combat-resolution.mjs";
import { deniedDexAgainst, isUnarmedWeapon } from "../helpers/combat-traits.mjs";
import { targetImmuneToSneak } from "../helpers/sneak-attack.mjs";
import { CTSDND35 } from "../helpers/config.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const S = "system.rules.classes";
const warn = (m) => { globalThis.ui?.notifications?.warn(m); return false; };
const info = (m) => globalThis.ui?.notifications?.info(m);
const doc = (a) => actorForPersist(a) ?? a;
const nameOf = (a) => a?.token?.name || a?.name || "Creature";
const who = (a) => `<strong>${esc(nameOf(a))}</strong>`;
const paras = (lines) => lines.filter(Boolean).map((l) => `<p>${l}</p>`).join("");
const card = (a, title, lines, rolls = [], extra = "") => postCard(a, title, paras(lines) + extra, rolls);
const mod = (a, k) => n(a.system?.abilities?.[k]?.mod);
const cond = (a, k) => on(a.system?.details?.status?.conditions?.[k]);
const stateOf = (a) => a.system?.rules?.classes || {};
const feats = (a) => R.classFeatures(a);
const save = (a, patch) => doc(a).update(patch);
const setState = (a, key, value) => save(a, { [`${S}.${key}`]: value });
const spend = (a, pool, amount = 1) => (pool.weekly ? R.weeklySpendPatch(a.system, pool.key, amount) : spendUsePatch(a, pool.key, amount));
const typeOf = (a) => String(a.system?.details?.creatureType || a.system?.traits?.type || "").toLowerCase();
const isUndead = (a) => /\bundead\b/.test(typeOf(a));
const left = (pool, spent = 1) => `${Math.max(0, pool.left - spent)}/${pool.max} left ${pool.weekly ? "this week" : "today"}.`;
const others = (a) => targetedActors().filter((t) => t.uuid !== a.uuid);
const need = (pool, label) => (pool?.left > 0 ? true : warn(`No ${label} uses left.`));
const needTarget = (a) => others(a)[0] || (warn("Target a creature first."), null);
const mindless = (a) => isImmune(a, "mind-affecting") || /undead|construct|ooze|plant|vermin/.test(typeOf(a));

async function actorBy(uuid) {
  if (!uuid) return null;
  const d = await fromUuid(uuid).catch(() => null);
  return (d?.documentName === "Token" ? d.actor : d) || null;
}

async function kill(a) {
  try {
    const w = await import("./world-common.mjs");
    if (w.killActor) return await w.killActor(a);
  } catch (err) { console.warn(err); }
  return updateAnyActor(a, { "system.details.status.vitality": "dead", "system.details.status.conditions.dead": true });
}

function tokenOf(a) {
  if (a?.token) return a.token;
  return a?.getActiveTokens?.(false, true)?.[0] ?? null;
}
function distance(a, b) {
  const ta = tokenOf(a);
  const tb = tokenOf(b);
  const grid = ta?.parent?.grid;
  if (!ta || !tb || !grid || ta.parent !== tb.parent) return null;
  return tokenDistanceFt(ta, tb, grid.size, grid.distance);
}
/** Allies near an actor: same token disposition within range. */
function alliesNear(a, range) {
  const t = tokenOf(a);
  if (!t?.parent) return [];
  const out = [];
  for (const o of t.parent.tokens) {
    if (o.id === t.id || !o.actor || o.hidden || o.disposition !== t.disposition || !o.disposition) continue;
    if (!["character", "npc"].includes(o.actor.type) || cond(o.actor, "dead")) continue;
    const d = distance(a, o.actor);
    if (d != null && d <= range && !out.some((x) => x.uuid === o.actor.uuid)) out.push(o.actor);
  }
  return out;
}

async function ownBuff(actor, key, { name, img, rounds = 0, description = "", changes = [], data = {} }) {
  const timing = durationTiming(rounds || null);
  const meta = {
    spellName: name, casterName: actor.name, casterActorUuid: actor.uuid, casterTokenId: actor.token?.id ?? null, casterActorId: actor.id,
    roundsRemaining: rounds || null, durationLabel: rounds ? `${rounds} rounds` : "", createdRound: game.combat?.round ?? null, appliedAt: Date.now(),
    appliedAtWorldTime: timing.appliedAtWorldTime, durationSeconds: timing.durationSeconds, expiresAtWorldTime: timing.expiresAtWorldTime,
  };
  return doc(actor).createEmbeddedDocuments("Item", [{
    name, img: img || "icons/svg/aura.svg", type: "buff",
    system: { active: true, description, changes, modifiers: {} },
    flags: { "cts-dnd-35": { spellAutomation: meta, rulesBuff: true, classFeature: key, classData: data } },
  }]);
}

async function askAmount(title, pool, label, suggested = pool.left) {
  const v = await promptFields(title, [{ name: "amount", label: `${label} (up to ${pool.left})`, type: "number", value: Math.max(1, Math.min(pool.left, suggested)) }]);
  if (!v) return 0;
  return Math.max(0, Math.min(pool.left, n(v.amount)));
}
const missingHp = (a) => Math.max(0, n(a.system?.attributes?.hp?.max) - n(a.system?.attributes?.hp?.value));

async function healFromPool(actor, target, pool, title) {
  if (!need(pool, title)) return;
  const amount = await askAmount(title, pool, "Hit points", missingHp(target) || pool.left);
  if (!amount) return;
  const res = await applyHealingToTarget(target, { amount });
  if (res && res.ok === false) return warn(res.error || "Could not heal.");
  const used = res?.healed === undefined ? amount : Math.min(amount, Math.max(n(res.healed), n(res.nonlethalRemoved)));
  if (!used) return warn(`${nameOf(target)} needs no healing.`);
  await save(actor, spend(actor, pool, used));
  return card(actor, title, [`${who(target)} heals <strong>${used}</strong> hit points.`, left(pool, used)]);
}

/* ---------- Barbarian ---------- */

export async function startRage(actor) {
  const r = feats(actor).rage;
  if (!r) return warn("This character cannot rage.");
  if (r.active) return endRage(actor);
  if (!need(r.pool, "rage")) return;
  if ((cond(actor, "fatigued") || cond(actor, "exhausted")) && !r.tireless) return warn(`${actor.name} is fatigued and cannot rage.`);
  const con = n(actor.system.abilities.con.effective);
  const rounds = R.rageDuration(Math.floor((con + r.ability - 10) / 2));
  await save(actor, spend(actor, r.pool));
  if (r.toggle) await r.toggle.update(featureTogglePatch(r.toggle, true));
  else {
    await ownBuff(actor, "rage", {
      name: r.label, img: "icons/svg/fire.svg", rounds, data: { fatigue: !r.tireless },
      description: `<p>+${r.ability} Strength and Constitution, +${r.will} morale on Will saves, -2 AC.${r.indomitable ? " +4 on Will saves against enchantment." : ""}</p>`,
    });
  }
  return card(actor, r.label, [
    `${who(actor)} rages for <strong>${rounds}</strong> rounds: +${r.ability} Str and Con, +${r.will} Will, -2 AC.`,
    r.indomitable ? "Indomitable will: +4 on Will saves against enchantment." : "", left(r.pool),
  ], [], chatButton("classes.endRage", "End rage", { uuid: actor.uuid }));
}

export async function endRage(actor) {
  const r = feats(actor).rage;
  if (r?.buff) return r.buff.delete();
  if (r?.toggle && r.active) {
    await r.toggle.update(featureTogglePatch(r.toggle, false));
    return afterRage(actor, !r.tireless);
  }
}

export async function afterRage(actor, fatigue) {
  const tired = fatigue && !isImmune(actor, "fatigue");
  if (tired) {
    await updateAnyActor(actor, {
      "system.details.status.conditions.fatigued": true, "system.details.status.durations.fatigued": 0, [`${S}.rageFatigue`]: true,
    });
  }
  return card(actor, "Rage ends", [tired ? `${who(actor)} is fatigued for the rest of the encounter.` : `${who(actor)} stops raging.`], [],
    tired ? chatButton("classes.clearFatigue", "End fatigue", { uuid: actor.uuid }) : "");
}

export async function clearRageFatigue(actor) {
  if (!stateOf(actor).rageFatigue) return;
  await updateAnyActor(actor, { "system.details.status.conditions.fatigued": false, [`${S}.rageFatigue`]: false });
}

export async function trapSave(actor) {
  const v = await promptFields("Reflex save against a trap", [{ name: "dc", label: "DC", type: "number", value: 15 }]);
  if (!v) return;
  const s = await rollSave(actor, "ref", v.dc, 0, ["trap"]);
  return card(actor, "Trap Sense", [s.text], [s]);
}

export async function lureSave(actor) {
  const v = await promptFields("Resist Nature's Lure", [
    { name: "save", label: "Save", type: "select", value: "will", options: [{ value: "fort", label: "Fortitude" }, { value: "ref", label: "Reflex" }, { value: "will", label: "Will" }] },
    { name: "dc", label: "DC", type: "number", value: 15 },
  ]);
  if (!v) return;
  const s = await rollSave(actor, v.save, v.dc, 0, ["fey"]);
  return card(actor, "Resist Nature's Lure", [s.text], [s]);
}

/* ---------- Bard ---------- */

const skillOptions = () => Object.entries(CTSDND35.skills).filter(([, d]) => !d.noCheck).map(([value, d]) => ({ value, label: d.label }));
export const skillLabel = (k) => CTSDND35.skills[k]?.label || k;

export async function bardicKnowledge(actor) {
  const b = feats(actor).bard;
  if (b?.knowledge == null) return;
  const r = await rollD20(b.knowledge);
  return card(actor, "Bardic Knowledge", [`Check <strong>${r.total}</strong>: ${R.bardicKnowledgeBand(r.total)} information.`], [r]);
}

export async function performSong(actor, key) {
  const b = feats(actor).bard;
  const song = b?.songs.find((s) => s.key === key);
  if (!song) return warn("That performance is not available.");
  const free = key === "suggestion" || key === "massSuggestion";
  if (!free && !need(b.pool, "bardic music")) return;
  if (b.perform.ranks > 0 && b.perform.ranks < song.ranks) return warn(`${song.name} requires ${song.ranks} ranks in Perform.`);

  const max = R.songTargets(key, b.level);
  let targets = targetedActors();
  const rolls = [];
  const lines = [];
  const affected = [];
  const buff = (t, changes, rounds, description) => addBuff(t, { name: song.name, img: "icons/svg/sound.svg", changes, rounds, description, caster: actor });

  if (key === "courage" || key === "countersong") {
    targets = targets.length ? targets : alliesNear(actor, key === "countersong" ? 30 : 60);
    if (!targets.some((t) => t.uuid === actor.uuid)) targets = [actor, ...targets];
  } else if (free) {
    if (!targets.length) targets = (await Promise.all((b.active?.key === "fascinate" ? b.active.targets : []).map(actorBy))).filter(Boolean);
    targets = targets.filter((t) => cond(t, "fascinated"));
    if (!targets.length) return warn("Target a fascinated creature first.");
  } else if (key === "fascinate" || key === "competence" || key === "freedom") {
    targets = key === "freedom" ? targets : others(actor);
    if (!targets.length && key === "freedom") targets = [actor];
    if (!targets.length) return warn(`Target ${key === "competence" ? "an ally" : "a creature"} first.`);
  } else if (!targets.length) targets = [actor];
  if (targets.length > max) {
    lines.push(`Only ${max} creature${max > 1 ? "s" : ""} can be affected.`);
    targets = targets.slice(0, max);
  }

  let skill = "";
  if (key === "competence") {
    const v = await promptFields(song.name, [{ name: "skill", label: "Skill", type: "select", value: "dip", options: skillOptions() }]);
    if (!v) return;
    skill = v.skill;
  }
  if (!free) {
    if (b.active) await endSong(actor, { quiet: true });
    await save(actor, spend(actor, b.pool));
  }

  const perform = async () => {
    const r = await rollD20(b.perform.total);
    rolls.push(r);
    lines.push(`Perform check <strong>${r.total}</strong>.`);
    return r.total;
  };
  const level = Math.max(b.level, song.level);
  const changes = R.songChanges(key, key === "courage" ? ({ 1: 1, 2: 8, 3: 14, 4: 20 }[b.courage] || level) : level, skill);

  if (key === "countersong") {
    const total = await perform();
    for (const t of targets) { await buff(t, [], 10, `<p>May use ${total} in place of a save against sonic or language-dependent magic.</p>`); affected.push(t); }
    lines.push(`Allies within 30 ft. may use ${total} in place of saves against sonic or language-dependent magic for up to 10 rounds.`);
  } else if (key === "fascinate") {
    const total = await perform();
    for (const t of targets) {
      if (mindless(t)) { lines.push(`${who(t)} is immune.`); continue; }
      const s = await rollSave(t, "will", total, 0, ["enchantment", "compulsion", "mind-affecting"]);
      rolls.push(s);
      lines.push(`${who(t)}: ${s.text}.`);
      if (!s.success) { await applyCondition(t, "fascinated", b.level); affected.push(t); }
    }
    if (affected.length) lines.push(`Fascinated for up to ${b.level} rounds.`);
  } else if (free) {
    for (const t of targets) {
      const s = await rollSave(t, "will", b.dc, 0, ["enchantment", "compulsion", "mind-affecting", "language-dependent"]);
      rolls.push(s);
      lines.push(`${who(t)}: ${s.text}.${s.success ? "" : ` Follows the suggestion for up to ${b.level} hour${b.level > 1 ? "s" : ""}.`}`);
      if (!s.success) await buff(t, [], 600 * b.level, `<p>Following a suggestion from ${esc(actor.name)}.</p>`);
    }
  } else if (key === "freedom") {
    const t = targets[0];
    const r = await rollD20(Math.min(15, b.level));
    rolls.push(r);
    const freed = ["charmed", "confused", "petrified", "paralyzed", "fascinated"].filter((k) => cond(t, k));
    for (const k of freed) await clearCondition(t, k);
    lines.push(`${who(t)} is affected as break enchantment. Caster level check <strong>${r.total}</strong>.`, freed.length ? `Freed from: ${freed.join(", ")}.` : "");
  } else {
    const rounds = key === "competence" ? 20 : 0;
    for (const t of targets) {
      if (mindless(t) && t.uuid !== actor.uuid) { lines.push(`${who(t)} is immune.`); continue; }
      let note = "";
      if (key === "greatness") {
        const r = await rollFormula(`2d10 ${signed(2 * mod(t, "con"))}`);
        rolls.push(r);
        const hp = Math.max(2, r.total);
        const src = (t.system.attributes.hp.tempSources || []).filter((x) => x.label !== song.name).map((x) => ({ ...x }));
        await updateAnyActor(t, { "system.attributes.hp.tempSources": [...src, { label: song.name, amount: hp }] });
        note = ` (+${hp} temporary HP)`;
      }
      await buff(t, changes, rounds, `<p>${song.name} from ${esc(actor.name)}.</p>`);
      affected.push(t);
      lines.push(`${who(t)}${note}`);
    }
    lines.unshift({
      courage: `+${Math.max(1, b.courage)} morale on attack and weapon damage rolls and on saves against charm and fear.`,
      competence: `+4 competence on ${esc(skillLabel(skill))} checks.`,
      greatness: "+2 competence on attacks and +1 competence on Fortitude saves.",
      heroics: "+4 morale on saves and +4 dodge to AC.",
    }[key]);
  }
  if (!free) lines.push(left(b.pool));
  const lasting = !free && key !== "freedom" && affected.length;
  if (lasting) await setState(actor, "song", { key, name: song.name, targets: affected.map((t) => t.uuid) });
  return card(actor, song.name, lines, rolls, lasting ? chatButton("classes.endSong", "Stop performing", { uuid: actor.uuid }) : "");
}

export async function endSong(actor, { quiet = false } = {}) {
  const song = stateOf(actor).song;
  if (!song?.key) return;
  await setState(actor, "song", { key: "", name: "", targets: [] });
  const lingers = ["courage", "greatness", "heroics"].includes(song.key);
  const b = feats(actor).bard;
  for (const uuid of song.targets || []) {
    const t = await actorBy(uuid);
    if (!t) continue;
    if (song.key === "fascinate") { if (cond(t, "fascinated")) await clearCondition(t, "fascinated"); continue; }
    const item = [...t.items].find((i) => i.type === "buff" && i.name === song.name);
    if (!item) continue;
    if (lingers) {
      const changes = [...(item.system.changes || [])].map((c) => ({ ...c }));
      await addBuff(t, { name: song.name, img: item.img, changes: changes.length ? changes : R.songChanges(song.key, b?.level || 1), rounds: 5, description: item.system.description, caster: actor });
    } else await removeBuff(t, song.name);
  }
  if (!quiet) return card(actor, song.name, [lingers ? "The performance ends. Its effect lasts 5 more rounds." : "The performance ends."]);
}

/* ---------- Cleric ---------- */

function turnResistance(a) {
  const t = a.system?.attributes?.traits || {};
  const known = n(t.turnResistance ?? a.system?.attributes?.turnResistance);
  if (known) return known;
  for (const i of a.items) {
    if (i.type !== "feature") continue;
    const v = R.turnResistanceFrom(`${i.name} ${i.system?.description || ""}`);
    if (v) return v;
  }
  return R.turnResistanceFrom(String(a.system?.details?.biography || "").slice(0, 6000));
}

export async function turnUndead(actor, { greater = false } = {}) {
  const t = actor.system.attributes?.turning || {};
  if (!t.pool || !(t.remaining > 0)) return warn(`${actor.name} has no turn undead uses left.`);
  if (greater && usesSpent(actor, "greaterTurning")) return warn("Greater turning has already been used today.");
  const f = feats(actor).turning || {};
  const cha = mod(actor, "cha");
  const rebuke = Boolean(f.rebuke) && !greater;
  const check = await rollD20(f.checkBonus ?? cha);
  const dmg = await rollFormula(`2d6 ${signed(n(t.level) + cha)}`);
  await save(actor, { "system.attributes.turning.expended": n(t.expended) + 1, ...(greater ? spendUsePatch(actor, "greaterTurning") : {}) });

  const targets = others(actor).filter(isUndead).map((a) => ({ id: a.uuid, name: nameOf(a), hd: actorHitDice(a) || 1, resistance: turnResistance(a), d: distance(actor, a) ?? 0 }))
    .sort((x, y) => x.d - y.d || x.hd - y.hd);
  const res = R.resolveTurning({ level: n(t.level), check: check.total, damage: dmg.total, targets, rebuke, greater });
  const hit = res.results.filter((r) => r.outcome !== "unaffected");
  const half = Math.floor(n(t.level) / 2);
  return card(actor, greater ? "Greater Turning" : rebuke ? "Rebuke Undead" : "Turn Undead", [
    `Check <strong>${check.total}</strong>: affects undead of up to <strong>${res.maxHd}</strong> HD.`,
    `Turning damage <strong>${Math.max(0, dmg.total)}</strong> total HD.`,
    greater ? "All affected undead are destroyed." : half ? `Undead of ${half} HD or fewer are ${rebuke ? "commanded" : "destroyed"}.` : "",
    ...res.results.map((r) => `<strong>${esc(r.name)}</strong> (${r.effectiveHd} HD${r.resistance ? `, +${r.resistance} turn resistance` : ""}): ${r.outcome}${r.reason ? `, ${r.reason}` : ""}.`),
    `${Math.max(0, n(t.remaining) - 1)}/${t.pool} left today.`,
  ], [check, dmg], hit.length ? chatButton("classes.applyTurning", "Apply to targets", { list: hit.map((r) => [r.id, r.outcome]) }) : "");
}

export const setTurnMode = (actor, mode) => setState(actor, "turnMode", mode);

/* ---------- Druid ---------- */

export async function wildEmpathy(actor) {
  const f = feats(actor);
  if (f.wildEmpathy == null) return;
  const t = others(actor)[0];
  const beast = t && typeOf(t).includes("magical beast");
  const own = t && t.system?.rules?.classes?.companion?.master?.id === actor.id && t.system.rules.classes.companion.kind === "animal";
  const v = await promptFields("Wild Empathy", [
    { name: "start", label: "Starting attitude", type: "select", value: "indifferent", options: R.ATTITUDES },
    { name: "beast", label: "Magical beast (-4)", type: "checkbox", value: Boolean(beast) },
  ]);
  if (!v) return;
  const r = await rollD20(f.wildEmpathy - (v.beast ? 4 : 0) + (own ? 4 : 0));
  return card(actor, "Wild Empathy", [`Check <strong>${r.total}</strong>: ${t ? who(t) : "the animal"} goes from ${v.start} to <strong>${R.attitudeAfter(v.start, r.total)}</strong>.`], [r]);
}

async function bestiaryIndex() {
  const out = [];
  const seen = new Set();
  const fields = ["system.details.creatureType", "system.details.creatureSubtype", "system.details.hitDice", "system.attributes.hp.formula", "system.traits.size", "system.traits.type"];
  const packs = [...game.packs].filter((p) => p.documentName === "Actor").sort((a, b) => (b.collection === "cts-dnd-35.srd-monsters") - (a.collection === "cts-dnd-35.srd-monsters"));
  for (const p of packs) {
    for (const e of await p.getIndex({ fields })) {
      const key = String(e.name).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const d = e.system?.details || {};
      out.push({ name: e.name, uuid: e.uuid || `Compendium.${p.collection}.Actor.${e._id}`, type: String(d.creatureType || e.system?.traits?.type || "").toLowerCase(), subtype: d.creatureSubtype || "", size: sizeKeyOf(e.system?.traits?.size), hd: hitDiceOf(e.system) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

registerGmAction("classesShapeToken", async ({ uuid, form }, sender) => {
  const actor = await actorBy(uuid);
  if (!actor) return { ok: false };
  if (sender && !sender.isGM && !actor.testUserPermission?.(sender, "OWNER")) return { ok: false };
  const tokens = actor.token ? [actor.token] : actor.getActiveTokens?.(false, true) ?? [];
  for (const t of tokens) {
    const saved = t.flags?.["cts-dnd-35"]?.wildShapeToken;
    if (form) {
      const g = gridSizeForSizeKey(form.size);
      const patch = { width: g.width, height: g.height };
      if (!saved?.src) patch["flags.cts-dnd-35.wildShapeToken"] = { src: t.texture?.src || "", width: t.width, height: t.height };
      if (form.token) patch["texture.src"] = form.token;
      await t.update(patch);
    } else if (saved?.width) {
      await t.update({ width: saved.width, height: saved.height, ...(saved.src ? { "texture.src": saved.src } : {}), "flags.cts-dnd-35.wildShapeToken": { src: "", width: 0, height: 0 } });
    }
  }
  return { ok: true };
});

const shapeItems = (actor) => [...doc(actor).items].filter((i) => i.flags?.["cts-dnd-35"]?.wildShape).map((i) => i.id);

export async function wildShape(actor, { elemental = false } = {}) {
  const w = feats(actor).wildShape;
  if (!w) return warn("This character cannot wild shape.");
  const pool = elemental ? w.elementalPool : w.pool;
  if (!need(pool, elemental ? "elemental wild shape" : "wild shape")) return;
  const list = (await bestiaryIndex()).filter((e) => R.wildShapeAllowed(w, e, elemental));
  if (!list.length) return warn("No suitable creatures were found in the bestiary.");
  const v = await promptFields(elemental ? "Elemental Wild Shape" : "Wild Shape", [
    { name: "uuid", label: "Form", type: "select", value: list.find((e) => e.name === stateOf(actor).lastForm)?.uuid, options: list.map((e) => ({ value: e.uuid, label: `${e.name} (${getSizeLabel(e.size)}, ${e.hd} HD)` })) },
    { name: "token", label: "Change token appearance", type: "checkbox", value: true },
  ], { intro: `Up to ${w.maxHd} HD, lasting ${w.hours} hours.`, okLabel: "Transform" });
  if (!v) return;
  const src = await fromUuid(v.uuid);
  if (!src) return warn("That creature could not be loaded.");
  const form = formFromMonster(src.toObject(), { elemental });
  return assumeForm(actor, form, { token: v.token });
}

export async function assumeForm(actor, form, { token = true } = {}) {
  const w = feats(actor).wildShape;
  const pool = form.elemental ? w.elementalPool : w.pool;
  const a = doc(actor);
  const old = shapeItems(actor);
  if (old.length) await a.deleteEmbeddedDocuments("Item", old);
  const armor = [...a.items].filter((i) => i.type === "armor" && on(i.system?.equipped)).map((i) => i.id);
  const stored = [...new Set([...(w.form?.armor || []), ...armor])];
  if (armor.length) await a.updateEmbeddedDocuments("Item", armor.map((_id) => ({ _id, "system.equipped": false })));
  const { attacks, ...rest } = form;
  await save(actor, {
    ...spend(actor, pool), [`${S}.lastForm`]: form.name,
    [`${S}.wildShape`]: { ...rest, energy: { resist: {}, immune: {}, vulnerable: {}, ...form.energy }, armor: stored, expires: currentWorldTime() + w.hours * 3600 },
  });
  const items = formAttackItems(form);
  if (items.length) await a.createEmbeddedDocuments("Item", items);
  if (token) await runGmAction("classesShapeToken", { uuid: actor.uuid, form: { size: form.size, token: form.token } });
  else if (w.form) await runGmAction("classesShapeToken", { uuid: actor.uuid, form: null });

  let rule = "raw";
  try { rule = getHouseRules()?.restHealingRule || "raw"; } catch { /* default */ }
  const heal = naturalHealing(actorHitDice(actor) || w.level, false, { rule, conMod: mod(actor, "con"), hpMax: n(actor.system.attributes.hp.max) });
  const res = await applyHealingToTarget(actor, { amount: heal.hp });
  const patch = {};
  for (const [k, ab] of Object.entries(actor.system.abilities)) if (n(ab.damage) > 0) patch[`system.abilities.${k}.damage`] = Math.max(0, n(ab.damage) - heal.ability);
  if (Object.keys(patch).length) await save(actor, patch);

  const speeds = Object.entries(form.speed).filter(([, s]) => s).map(([k, s]) => `${k} ${s} ft.${k === "fly" && form.maneuverability ? ` (${form.maneuverability})` : ""}`).join(", ");
  return card(actor, "Wild Shape", [
    `${who(actor)} becomes a <strong>${esc(form.name)}</strong> for up to ${w.hours} hours.`,
    `${getSizeLabel(form.size)}. Str ${form.str}, Dex ${form.dex}, Con ${form.con}. Natural armor +${form.naturalArmor}. ${esc(speeds)}.`,
    attacks.length ? `Attacks: ${esc(attacks.map((x) => `${x.count > 1 ? `${x.count} ` : ""}${x.name} (${x.dice})`).join(", "))}.` : "",
    form.abilities.length ? `Abilities: ${esc(form.abilities.join(", "))}.` : "",
    res?.healed ? `Heals ${res.healed} hit points.` : "", left(pool),
  ], [], chatButton("classes.revert", "Revert", { uuid: actor.uuid }));
}

export async function revertForm(actor) {
  const form = stateOf(actor).wildShape;
  if (!form?.name) return;
  const a = doc(actor);
  const ids = shapeItems(actor);
  if (ids.length) await a.deleteEmbeddedDocuments("Item", ids);
  const armor = (form.armor || []).filter((id) => a.items.get(id));
  await setState(actor, "wildShape", { name: "", armor: [], expires: 0, energy: { resist: {}, immune: {}, vulnerable: {} } });
  if (armor.length) await a.updateEmbeddedDocuments("Item", armor.map((_id) => ({ _id, "system.equipped": true })));
  await runGmAction("classesShapeToken", { uuid: actor.uuid, form: null });
  return card(actor, "Wild Shape", [`${who(actor)} returns to their natural form.`]);
}

/* ---------- Monk ---------- */

export const wholeness = (actor) => healFromPool(actor, actor, feats(actor).monk?.wholeness, "Wholeness of Body");

export async function slowFall(actor) {
  const fall = feats(actor).monk?.slowFall;
  if (!fall) return;
  const v = await promptFields("Slow Fall", [{ name: "feet", label: "Distance fallen (ft)", type: "number", value: 40 }]);
  if (!v) return;
  try {
    const w = await import("./world-health.mjs");
    const h = await import("../helpers/world-health.mjs");
    if (w.applyFall && h.slowFallDistance?.(actor) === fall) return await w.applyFall(actor, { feet: v.feet, nearWall: true });
  } catch (err) { console.warn(err); }
  const dice = R.slowFallDice(v.feet, fall);
  const lines = [`Falls ${n(v.feet)} ft. near a wall. Slow fall negates ${fall === Infinity ? "the whole fall" : `${fall} ft`}.`];
  if (!dice) return card(actor, "Slow Fall", [...lines, "No damage."]);
  const r = await rollFormula(`${dice}d6`);
  await applyDamageToTarget(actor, { amount: r.total, attackName: "Falling" });
  return card(actor, "Slow Fall", [...lines, `${dice}d6: <strong>${r.total}</strong> damage.`], [r]);
}

export async function abundantStep(actor) {
  const s = feats(actor).monk?.step;
  if (!need(s, "abundant step")) return;
  await save(actor, spend(actor, s));
  return card(actor, "Abundant Step", [`${who(actor)} travels as dimension door at caster level ${s.cl} (up to ${400 + 40 * s.cl} ft.) and can take no other actions until their next turn.`]);
}

export async function quiveringPalm(actor) {
  const p = feats(actor).monk?.palm;
  if (!p) return;
  if (p.target) return triggerPalm(actor);
  if (!need(p, "quivering palm")) return;
  const t = needTarget(actor);
  if (!t) return;
  const attack = usableAttacks(actor, { meleeOnly: true }).find((x) => isUnarmedWeapon(x.item?.system || {}, x.name));
  if (!attack) return warn("No unarmed strike available.");
  await save(actor, spend(actor, p));
  const r = await quickAttack(actor, t, attack, { origin: "classes" });
  const lines = [r.text];
  let extra = "";
  if (r.hit && r.damage > 0) {
    if (getTargetDefense(t.system).critImmune || isImmune(t, "death")) lines.push(`${who(t)} is unaffected by quivering palm.`);
    else if (actorHitDice(t) > p.level) lines.push(`${who(t)} has too many Hit Dice to be affected.`);
    else {
      await setState(actor, "palm", { uuid: t.uuid, name: nameOf(t), dc: p.dc });
      lines.push(`Deadly vibrations are set up in ${who(t)}. They can be triggered within ${p.level} days.`);
      extra = chatButton("classes.palm", "Trigger quivering palm", { uuid: actor.uuid });
    }
  } else lines.push("The attempt is wasted.");
  return card(actor, "Quivering Palm", lines, r.rolls, extra);
}

export async function triggerPalm(actor) {
  const p = stateOf(actor).palm;
  if (!p?.uuid) return;
  await setState(actor, "palm", { uuid: "", name: "" });
  const t = await actorBy(p.uuid);
  if (!t) return warn("The target no longer exists.");
  const s = await rollSave(t, "fort", p.dc, 0, ["death"]);
  if (!s.success) await kill(t);
  return card(actor, "Quivering Palm", [`${who(t)}: ${s.text}.`, s.success ? "The vibrations end harmlessly." : `${who(t)} dies.`], [s]);
}

export const dismissPalm = (actor) => setState(actor, "palm", { uuid: "", name: "" });

export async function emptyBody(actor) {
  const e = feats(actor).monk?.empty;
  if (!e) return;
  const active = R.classBuff(actor, "emptyBody");
  if (active) {
    const flags = active.flags["cts-dnd-35"];
    const data = { ...(flags.classData || {}), left: flags.spellAutomation?.roundsRemaining };
    await active.delete();
    return afterEmptyBody(actor, data);
  }
  if (!need(e, "empty body")) return;
  const rounds = await askAmount("Empty Body", e, "Rounds", Math.min(e.left, 5));
  if (!rounds) return;
  await save(actor, spend(actor, e, rounds));
  await ownBuff(actor, "emptyBody", { name: "Empty Body", img: "icons/svg/invisible.svg", rounds, data: { rounds, start: currentWorldTime() }, description: "<p>Ethereal, as the etherealness spell.</p>" });
  return card(actor, "Empty Body", [`${who(actor)} becomes ethereal for ${rounds} rounds.`, left(e, rounds)]);
}

/** Refund unused rounds when empty body ends early. */
export async function afterEmptyBody(actor, data) {
  const used = data.left != null ? Math.max(1, n(data.rounds) - n(data.left)) : Math.max(1, Math.ceil((currentWorldTime() - n(data.start)) / 6));
  const back = n(data.rounds) - used;
  if (back > 0 && usesSpent(actor, "emptyBody") > 0) await save(actor, spendUsePatch(actor, "emptyBody", -back));
}

/* ---------- Paladin ---------- */

export async function smiteEvil(actor) {
  const s = feats(actor).paladin?.smite;
  if (!need(s, "smite evil")) return;
  const t = needTarget(actor);
  if (!t) return;
  const list = usableAttacks(actor, { meleeOnly: true });
  let attack = bestAttack(actor, { meleeOnly: true });
  if (!attack) return warn("No melee attack available.");
  if (list.filter((x) => !x.isUnarmedFallback).length > 1) {
    const v = await promptFields("Smite Evil", [{ name: "id", label: "Attack", type: "select", value: attack.id, options: list.map((x) => ({ value: x.id, label: `${x.name} (${x.attackLabel})` })) }]);
    if (!v) return;
    attack = list.find((x) => x.id === v.id) || attack;
  }
  const evil = creatureTags(t).includes("evil");
  await save(actor, { ...spend(actor, s), [`${S}.smiteArmed`]: false });
  let r;
  if (evil) {
    const d = attack.derived;
    const base = `${d.damageFormulaNoSneak || attack.baseDamageFormula} + ${s.damage}`;
    r = await quickAttack(actor, t, { ...attack, baseDamageFormula: base, derived: { ...d, damageFormulaNoSneak: base } }, { mod: s.attack, origin: "classes" });
  } else r = await quickAttack(actor, t, attack, { origin: "classes" });
  return card(actor, "Smite Evil", [evil ? `+${s.attack} attack, +${s.damage} damage.` : `${who(t)} is not evil. The smite has no effect but is used up.`, r.text, left(s)], r.rolls);
}

export const armSmite = (actor, value) => setState(actor, "smiteArmed", Boolean(value));

export async function layOnHands(actor, harm = false) {
  const pool = feats(actor).paladin?.layOnHands;
  if (!need(pool, "lay on hands")) return;
  if (!harm) {
    const t = targetedActors()[0] || actor;
    if (isUndead(t)) return layOnHands(actor, true);
    return healFromPool(actor, t, pool, "Lay on Hands");
  }
  const t = needTarget(actor);
  if (!t) return;
  if (!isUndead(t)) return warn("Lay on hands only harms undead.");
  const amount = await askAmount("Lay on Hands (harm undead)", pool, "Damage");
  if (!amount) return;
  const at = actor.system.attributes;
  const r = await rollD20(n(at.bab.total) + mod(actor, "str") - n(at.attackRollPenalty));
  const ac = getTargetDefense(t.system, { isTouch: true, attacker: actor, target: t }).ac;
  if (r.natural === 1 || (r.natural !== 20 && r.total < ac)) return card(actor, "Lay on Hands", [`Touch attack <strong>${r.total}</strong> misses ${who(t)}. No points spent.`], [r]);
  await save(actor, spend(actor, pool, amount));
  const res = await dealDamage(t, amount, { damageType: "positive", derived: { ignoreDr: true }, source: actor, label: "Lay on Hands" });
  return card(actor, "Lay on Hands", [`Touch attack <strong>${r.total}</strong> hits ${who(t)} for <strong>${res.finalAmount}</strong> damage.`, left(pool, amount)], [r]);
}

export async function detectEvil(actor) {
  const found = others(actor).filter((t) => creatureTags(t).includes("evil"));
  const aura = (t) => {
    const hd = actorHitDice(t);
    const strong = /undead|outsider/.test(typeOf(t)) || [...t.items].some((i) => i.type === "class" && /cleric/i.test(i.name));
    const [f1, f2, f3] = strong ? [1, 4, 10] : [10, 25, 50];
    return hd <= f1 ? "faint" : hd <= f2 ? "moderate" : hd <= f3 ? "strong" : "overwhelming";
  };
  const lines = [`${who(actor)} concentrates to detect evil in a 60 ft. cone.`];
  if (game.user.isGM) lines.push(...(found.length ? found.map((t) => `${who(t)}: ${aura(t)} aura.`) : [others(actor).length ? "No evil aura on the targets." : ""]));
  return card(actor, "Detect Evil", lines);
}

const AURA = "Aura of Courage";
export async function syncAura(actor, { manual = false } = {}) {
  const active = feats(actor).paladin?.aura && !cond(actor, "unconscious") && !cond(actor, "dead") && !cond(actor, "dying");
  const near = active ? alliesNear(actor, 10) : [];
  const keep = new Set(near.map((a) => a.uuid));
  const mine = (a) => [...a.items].find((i) => i.type === "buff" && i.name === AURA && i.flags?.["cts-dnd-35"]?.spellAutomation?.casterActorUuid === actor.uuid);
  for (const a of near) {
    if (!mine(a)) await addBuff(a, { name: AURA, img: "icons/svg/shield.svg", caster: actor, description: "<p>+4 morale bonus on saves against fear.</p>", changes: [{ key: "saves", formula: "4", bonusType: "morale", condition: "vs:fear" }] });
  }
  for (const t of tokenOf(actor)?.parent?.tokens ?? []) {
    if (t.actor && !keep.has(t.actor.uuid) && mine(t.actor)) await removeBuff(t.actor, AURA);
  }
  if (manual) return card(actor, AURA, [near.length ? `+4 morale on saves against fear: ${near.map(who).join(", ")}.` : "No allies within 10 ft."]);
}

export async function removeDisease(actor) {
  const p = feats(actor).paladin?.removeDisease;
  if (!need(p, "remove disease")) return;
  const t = targetedActors()[0] || actor;
  let cured = 0;
  try {
    const m = await import("./afflictions.mjs");
    cured = n(await m.cureAffliction(t, { kind: "disease" }));
  } catch (err) { console.warn(err); }
  await save(actor, spend(actor, p));
  return card(actor, "Remove Disease", [cured ? `${who(t)} is cured of ${cured} disease${cured > 1 ? "s" : ""}.` : `${who(t)} is affected as remove disease at caster level ${p.level}.`, left(p)]);
}

/* ---------- Ranger ---------- */

export async function chooseFavoredEnemies(actor) {
  const r = feats(actor).ranger;
  if (!r?.slots) return;
  const options = [{ value: "", label: "(none)" }, ...R.FAVORED_ENEMIES.map((e) => ({ value: e.key, label: e.label }))];
  const fields = [];
  for (let i = 0; i < r.slots; i++) {
    fields.push({ name: `e${i}`, label: `Favored enemy ${i + 1}`, type: "select", value: r.enemies[i]?.key || "", options });
    if (r.slots > 1) fields.push({ name: `b${i}`, label: "Bonus", type: "number", value: r.enemies[i]?.base || 2, step: 2 });
  }
  const v = await promptFields("Favored Enemies", fields, { intro: `Each starts at +2. You have ${r.budget} points in total.` });
  if (!v) return;
  const list = [];
  for (let i = 0; i < r.slots; i++) {
    if (!v[`e${i}`] || list.some((e) => e.key === v[`e${i}`])) continue;
    list.push({ key: v[`e${i}`], bonus: Math.max(2, Math.floor(n(v[`b${i}`] || 2) / 2) * 2) });
  }
  if (list.reduce((s, e) => s + e.bonus, 0) > r.budget) return warn(`Those bonuses exceed the ${r.budget} points available.`);
  return save(actor, { [`${S}.favoredEnemies`]: list, [`${S}.favoredFocus`]: list.some((e) => e.key === r.focus) ? r.focus : "" });
}

export const focusFavoredEnemy = (actor, key) => setState(actor, "favoredFocus", key);

export async function chooseCombatStyle(actor) {
  const v = await promptFields("Combat Style", [{ name: "style", label: "Style", type: "select", value: feats(actor).ranger?.style || "archery", options: [{ value: "archery", label: "Archery" }, { value: "twf", label: "Two-weapon combat" }] }]);
  if (v) return setState(actor, "combatStyle", v.style);
}

/* ---------- Rogue ---------- */

export async function chooseRogueSpecials(actor) {
  const r = feats(actor).rogue;
  if (!r?.slots) return;
  const options = [{ value: "", label: "(none)" }, ...R.ROGUE_SPECIALS.map((s) => ({ value: s.key, label: s.name }))];
  const fields = Array.from({ length: r.slots }, (_, i) => ({ name: `s${i}`, label: `Special ability ${i + 1}`, type: "select", value: r.chosen[i] || "", options }));
  const v = await promptFields("Rogue Special Abilities", fields);
  if (!v) return;
  const list = [];
  for (const k of Object.values(v)) if (k && (["skillMastery", "bonusFeat"].includes(k) || !list.includes(k))) list.push(k);
  return setState(actor, "rogueSpecials", list);
}

export async function chooseMastery(actor) {
  const r = feats(actor).rogue;
  const options = skillOptions().filter((o) => Number(actor.system.skills?.[o.value]?.ranks) > 0);
  const v = await promptFields("Skill Mastery", options.map((o) => ({ name: o.value, label: o.label, type: "checkbox", value: r.mastery.includes(o.value) })), { intro: `Choose up to ${r.masteryCount} skills.` });
  if (!v) return;
  const list = Object.keys(v).filter((k) => v[k]);
  if (list.length > r.masteryCount) return warn(`Choose at most ${r.masteryCount} skills.`);
  return setState(actor, "skillMastery", list);
}

export async function defensiveRoll(actor, amount = 0) {
  const pool = feats(actor).rogue?.defensiveRoll;
  if (!need(pool, "defensive roll")) return;
  if (!amount) {
    const v = await promptFields("Defensive Roll", [{ name: "amount", label: "Damage taken", type: "number", value: 10 }]);
    amount = n(v?.amount);
    if (amount <= 0) return;
  }
  await save(actor, spend(actor, pool));
  const s = await rollSave(actor, "ref", amount);
  const back = s.success ? amount - Math.floor(amount / 2) : 0;
  if (back) {
    const hp = actor.system.attributes.hp;
    await save(actor, { "system.attributes.hp.value": Math.min(n(hp.max), n(hp.value) + back) });
  }
  return card(actor, "Defensive Roll", [s.text, back ? `Takes half damage and regains <strong>${back}</strong> hit points.` : "Takes full damage."], [s]);
}

export async function opportunist(actor, target = null) {
  const t = target || needTarget(actor);
  if (!t) return;
  const c = game.combat;
  const stamp = c?.started ? `${c.id}:${c.round}` : "";
  if (stamp && stateOf(actor).opportunistAt === stamp) return warn("Opportunist was already used this round.");
  if (stamp) await setState(actor, "opportunistAt", stamp);
  const r = await quickAttack(actor, t, bestAttack(actor, { meleeOnly: true }), { aoo: "opportunist", sneak: true, origin: "aoo" });
  return card(actor, "Opportunist", [r.text], r.rolls);
}

export async function slipperyMind(actor) {
  const v = await promptFields("Slippery Mind", [{ name: "dc", label: "DC of the enchantment", type: "number", value: 15 }]);
  if (!v) return;
  const s = await rollSave(actor, "will", v.dc, 0, ["enchantment", "mind-affecting", "spell"]);
  return card(actor, "Slippery Mind", [`Second attempt: ${s.text}.`], [s]);
}

/* ---------- Companions ---------- */

export function companionLevel(f, kind) {
  return kind === "animal" ? n(f.companionLevel) : kind === "mount" ? n(f.paladin?.mountLevel) : n(f.familiarLevel);
}
export function linkedCompanion(actor, kind) {
  const id = stateOf(actor).companions?.[kind]?.id;
  return (id && globalThis.game?.actors?.get(id)) || null;
}
function levelFor(master, kind) {
  const l = companionLevel(feats(master), kind);
  return l || (kind === "familiar" && stateOf(master).companions?.familiar?.forced ? actorHitDice(master) || 1 : l);
}
export function companionStale(master, kind) {
  const c = linkedCompanion(master, kind)?.system?.rules?.classes?.companion;
  if (!c) return false;
  const now = C.masterSnapshot(master, levelFor(master, kind));
  return now.level !== c.master.level || (kind !== "animal" && (now.bab !== c.master.bab || (kind === "familiar" && now.hp !== c.master.hp) || ["fort", "ref", "will"].some((k) => now.saves[k] !== c.master.saves?.[k])));
}

export async function createCompanion(master, kind, preset = null) {
  const f = feats(master);
  const forced = Boolean(preset?.forced) && !companionLevel(f, kind);
  const level = companionLevel(f, kind) || (forced ? actorHitDice(master) || 1 : 0);
  if (!level) return warn(`${master.name} is not entitled to a ${C.COMPANION_LABELS[kind].toLowerCase()}.`);
  if (linkedCompanion(master, kind) && !(await confirmDialog(C.COMPANION_LABELS[kind], `<p>Replace the link to ${esc(linkedCompanion(master, kind).name)}? The old actor is kept.</p>`))) return;
  let pick = preset;
  if (!pick) {
    const list = kind === "animal" ? C.animalCompanionChoices(level) : kind === "mount" ? C.mountChoices(sizeKeyOf(master.system.traits?.size)) : C.familiarChoices(level, f.improvedFamiliar);
    const v = await promptFields(C.COMPANION_LABELS[kind], [
      { name: "i", label: "Creature", type: "select", value: String(Math.max(0, list.findIndex((c) => c.name === "Wolf"))), options: list.map((c, i) => ({ value: String(i), label: c.label || `${c.name}${c.adjust ? ` (level -${c.adjust})` : ""}${c.aquatic ? " [aquatic]" : ""}` })) },
      { name: "name", label: "Name (optional)", type: "text", value: "" },
      { name: "custom", label: "Or another bestiary creature", type: "text", value: "" },
    ], { okLabel: "Create" });
    if (!v) return;
    pick = { ...list[n(v.i)], custom: v.name.trim() };
    if (v.custom.trim()) pick = { name: v.custom.trim(), adjust: 0, key: "", custom: v.name.trim() };
  }
  const base = await monsterData(pick.name);
  if (!base) return warn(`${pick.name} was not found in the bestiary.`);
  const owner = master.ownership ? { ...master.ownership } : null;
  const data = C.buildCompanionData(base, { kind, master: C.masterSnapshot(master, level), adjust: pick.adjust, key: pick.key || "", name: pick.custom || "", owner });
  if (!data) return warn("That companion is not available at this level.");
  if (kind === "mount") data.system.details.mount = { ...(data.system.details.mount || {}), warTrained: true };
  const res = await createActorFor(data, { folder: "Companions" });
  if (!res?.ok) return warn(res?.error || "Could not create the companion.");
  const patch = { [`${S}.companions.${kind}`]: { id: res.id, key: pick.key || "", away: false, forced } };
  if (!master.system.details?.companionId || !game.actors.get(master.system.details.companionId)) patch["system.details.companionId"] = res.id;
  await save(master, patch);
  let comp = game.actors.get(res.id);
  for (let i = 0; !comp && i < 10; i++) {
    await new Promise((r) => setTimeout(r, 200));
    comp = game.actors.get(res.id);
  }
  if (kind === "mount" && comp) {
    try { await (await import("../helpers/mount-vehicle-actions.mjs")).linkMount(doc(master), comp); } catch (err) { console.warn(err); }
  }
  const benefit = C.SRD_FAMILIARS.find((x) => x.key === pick.key)?.benefit;
  info(`${data.name} created.`);
  return card(master, C.COMPANION_LABELS[kind], [`${who(master)} gains <strong>${esc(data.name)}</strong> (${esc(base.name)}).`, benefit ? `Master's benefit: ${esc(benefit)}. Alertness while within reach.` : ""]);
}

export async function updateCompanion(master, kind) {
  const comp = linkedCompanion(master, kind);
  if (!comp) return;
  const up = C.companionUpdate(comp._source?.system ?? comp.system, C.masterSnapshot(master, levelFor(master, kind)), { hpApplied: n(comp.getFlag?.("cts-dnd-35", "hpAdjustApplied")) });
  if (!up) return warn("The master's level is too low for this companion.");
  await comp.update(up.patch);
  const item = [...comp.items].find((i) => i.flags?.["cts-dnd-35"]?.companionAdvancement);
  if (item) await item.update({ "system.description": up.feature.system.description });
  else await comp.createEmbeddedDocuments("Item", [up.feature]);
  info(`${comp.name} updated to level ${up.stats.adv.level}.`);
}

export async function releaseCompanion(master, kind) {
  const comp = linkedCompanion(master, kind);
  if (!(await confirmDialog("Release companion", `<p>Unlink ${esc(comp?.name || "this companion")}? The actor is kept in the sidebar.</p>`))) return;
  const patch = { [`${S}.companions.${kind}`]: { id: "", key: "", away: false, forced: false } };
  if (comp && master.system.details?.companionId === comp.id) patch["system.details.companionId"] = "";
  await save(master, patch);
}

export const setFamiliarAway = (master, away) => setState(master, "companions.familiar.away", Boolean(away));

export async function placeCompanion(master, kind) {
  const comp = linkedCompanion(master, kind);
  if (!comp) return;
  if (kind === "mount") {
    const p = feats(master).paladin;
    if (!need(p?.mountPool, "special mount")) return;
    const res = await placeTokenNear(comp.id, master);
    if (!res?.ok) return warn(res?.error || "Could not place the mount.");
    await save(master, spend(master, p.mountPool));
    return card(master, "Special Mount", [`${who(master)} calls <strong>${esc(comp.name)}</strong> for up to ${p.mountLevel * 2} hours.`]);
  }
  const res = await placeTokenNear(comp.id, master);
  if (!res?.ok) warn(res?.error || "Could not place the companion.");
}

export async function scryFamiliar(master) {
  if (usesSpent(master, "scryFamiliar")) return warn("Already used today.");
  await save(master, spendUsePatch(master, "scryFamiliar"));
  return card(master, "Scry on Familiar", [`${who(master)} scries on <strong>${esc(linkedCompanion(master, "familiar")?.name || "their familiar")}</strong>.`]);
}

export async function shareSpells(comp) {
  const c = stateOf(comp).companion;
  const master = game.actors.get(c?.master?.id);
  if (!master) return warn("The master was not found.");
  const buffs = [...master.items].filter((i) => i.type === "buff" && on(i.system.active) && !i.flags?.["cts-dnd-35"]?.classFeature
    && (!i.flags?.["cts-dnd-35"]?.spellAutomation?.casterActorId || i.flags["cts-dnd-35"].spellAutomation.casterActorId === master.id));
  if (!buffs.length) return warn(`${master.name} has no active spell effects to share.`);
  const v = await promptFields("Share Spells", buffs.map((b) => ({ name: b.id, label: b.name, type: "checkbox", value: true })));
  if (!v) return;
  const chosen = buffs.filter((b) => v[b.id]);
  const old = [...comp.items].filter((i) => i.type === "buff" && chosen.some((b) => b.name === i.name)).map((i) => i.id);
  if (old.length) await comp.deleteEmbeddedDocuments("Item", old);
  await comp.createEmbeddedDocuments("Item", chosen.map((b) => { const d = b.toObject(); delete d._id; return d; }));
  return card(comp, "Share Spells", [`Shares ${chosen.map((b) => esc(b.name)).join(", ")} with ${who(master)}.`]);
}

export async function chooseTricks(comp) {
  const c = stateOf(comp).companion;
  const max = C.companionAdvancement(c.kind, n(c.master.level) - n(c.adjust))?.tricks || 0;
  const v = await promptFields("Bonus Tricks", C.ANIMAL_TRICKS.map((t) => ({ name: t, label: t, type: "checkbox", value: (c.tricks || []).includes(t) })), { intro: `Choose up to ${max}.` });
  if (!v) return;
  const list = Object.keys(v).filter((k) => v[k]);
  if (list.length > max) return warn(`Choose at most ${max} tricks.`);
  return setState(comp, "companion.tricks", list);
}

export async function mountCommand(comp) {
  const c = stateOf(comp).companion;
  const max = C.mountAdvancement(c?.master?.level)?.command || 0;
  if (usesSpent(comp, "mountCommand") >= max) return warn("No uses of command left today.");
  const t = needTarget(comp);
  if (!t) return;
  if (actorHitDice(t) >= actorHitDice(comp)) return warn("The target must have fewer Hit Dice than the mount.");
  await save(comp, spendUsePatch(comp, "mountCommand"));
  const s = await rollSave(t, "will", R.classDc(c.master.level, c.master.cha), 0, ["enchantment", "compulsion", "mind-affecting"]);
  return card(comp, "Command", [`${who(t)}: ${s.text}.`], [s]);
}

export async function gmCreateFamiliar(root) {
  const master = globalThis.canvas?.tokens?.controlled?.[0]?.actor || game.user?.character;
  if (!master) return warn("Select the master's token first.");
  const key = root.querySelector("[name='familiar']")?.value || C.SRD_FAMILIARS[0].key;
  return createCompanion(master, "familiar", { key, name: C.familiarMonsterName(key), adjust: 0, forced: true });
}

/* ---------- Leadership ---------- */

export function leadershipFor(actor) {
  const st = stateOf(actor);
  const l = st.leadership || {};
  return R.leadershipSummary({
    level: actorHitDice(actor), cha: mod(actor, "cha"), mods: l.mods || {}, lostCohorts: l.lostCohorts, misc: l.misc,
    hasCompanion: ["animal", "mount", "familiar"].some((k) => st.companions?.[k]?.id),
  });
}

export async function editLeadership(actor) {
  const l = stateOf(actor).leadership || {};
  const v = await promptFields("Leadership Modifiers", [
    ...R.LEADERSHIP_MODS.map((m) => ({ name: m.key, label: `${m.label} (${m.value > 0 ? "+" : ""}${m.value}${m.scope === "both" ? "" : `, ${m.scope}`})`, type: "checkbox", value: on(l.mods?.[m.key]) })),
    { name: "lostCohorts", label: "Cohorts whose death you caused (-2 each)", type: "number", value: n(l.lostCohorts) },
    { name: "misc", label: "Other modifier", type: "number", value: n(l.misc) },
  ]);
  if (!v) return;
  const { lostCohorts, misc, ...mods } = v;
  return setState(actor, "leadership", { mods, lostCohorts, misc });
}

/* ---------- Events ---------- */

export async function onAttackResolved(e) {
  const { attacker, target, attack, derived } = e;
  if (!attacker || !target || attacker.uuid === target.uuid) return;
  const st = stateOf(attacker);
  if (on(st.smiteArmed) && !attack?.mode?.isRanged && e.origin !== "classes") {
    const s = feats(attacker).paladin?.smite;
    if (s?.left > 0) {
      await updateAnyActor(attacker, { ...spend(attacker, s), [`${S}.smiteArmed`]: false });
      await card(attacker, "Smite Evil", [creatureTags(target).includes("evil") ? `Smite used against ${who(target)}.` : `${who(target)} is not evil. The smite is wasted.`, left(s)]);
    }
  }
  if (!e.hit || !(e.damage > 0)) return;
  if ((derived?.sneakDamageFormula || e.sneak) && !targetImmuneToSneak(target.system) && feats(attacker).rogue?.has.cripplingStrike) {
    await updateAnyActor(target, { "system.abilities.str.damage": n(target.system.abilities?.str?.damage) + 2 });
    await card(attacker, "Crippling Strike", [`${who(target)} takes 2 points of Strength damage.`]);
  }
  if (attack?.mode?.isRanged || e.origin === "aoo" || e.dropped) return;
  const side = tokenOf(attacker)?.disposition;
  for (const ally of alliesNear(target, 60)) {
    if (ally.uuid === attacker.uuid || !side || tokenOf(ally)?.disposition !== side) continue;
    if ((distance(ally, target) ?? 99) > Math.max(5, n(ally.system.traits?.reachFt))) continue;
    if (!feats(ally).rogue?.has.opportunist) continue;
    const c = game.combat;
    if (c?.started && stateOf(ally).opportunistAt === `${c.id}:${c.round}`) continue;
    await card(ally, "Opportunist", [`${who(ally)} may make an attack of opportunity against ${who(target)}.`], [], chatButton("classes.opportunist", "Attack", { uuid: ally.uuid, target: target.uuid }));
  }
}

export async function onDamageApplied({ actor, amount, nonlethal, previousHp, nextHp }) {
  if (!actor || nonlethal || !(amount > 0)) return;
  if (cond(actor, "fascinated")) await clearCondition(actor, "fascinated");
  if (previousHp > 0 && nextHp <= 0) {
    const r = feats(actor).rogue;
    if (r?.has.defensiveRoll && r.defensiveRoll.left > 0 && !deniedDexAgainst(actor)) {
      await card(actor, "Defensive Roll", [`${who(actor)} can attempt a defensive roll (Reflex DC ${amount}) to halve this damage.`], [], chatButton("classes.defensiveRoll", "Defensive roll", { uuid: actor.uuid, amount }));
    }
  }
}

export function registerClassChatActions() {
  const mine = (fn) => async (data) => {
    const a = await actorBy(data.uuid);
    if (!a) return warn("That creature no longer exists.");
    if (!a.isOwner) return warn("You do not control that creature.");
    return fn(a, data);
  };
  onChatAction("classes.endRage", mine((a) => endRage(a)));
  onChatAction("classes.clearFatigue", mine((a) => clearRageFatigue(a)));
  onChatAction("classes.endSong", mine((a) => endSong(a)));
  onChatAction("classes.revert", mine((a) => revertForm(a)));
  onChatAction("classes.palm", mine((a) => triggerPalm(a)));
  onChatAction("classes.defensiveRoll", mine((a, d) => defensiveRoll(a, d.amount)));
  onChatAction("classes.opportunist", mine(async (a, d) => opportunist(a, await actorBy(d.target))));
  onChatAction("classes.applyTurning", async ({ list }, _m, button) => {
    for (const [uuid, outcome] of list || []) {
      const t = await actorBy(uuid);
      if (!t) continue;
      if (outcome === "destroyed") await kill(t);
      else if (outcome === "turned") await applyCondition(t, "turned", 10);
      else if (outcome === "rebuked") await applyCondition(t, "cowering", 10);
      else if (outcome === "commanded") await applyCondition(t, "charmed", 0);
    }
    if (button) { button.disabled = true; button.textContent = "Applied"; }
  });
}
