/**
 * Applies the extra parts of a spell effect on a client that may edit the target,
 * and keeps track of timed conditions and temporary hit points.
 */

import { currentWorldTime } from "../helpers/calendar.mjs";
import { actorHitDice, isImmune } from "../helpers/rules-shared.mjs";
import { activeMagicBuffs, buffMagic, dispelInfo, dispelOrder } from "../helpers/magic-resolve.mjs";
import { spellKey } from "../helpers/magic-meta.mjs";
import { abilityIsProtected, zeroAbilityCondition } from "../helpers/world-afflictions.mjs";
import { formAttackItems } from "../helpers/classes-forms.mjs";
import { gridSizeForSizeKey } from "../helpers/size-rules.mjs";
import { normalizeItemStatuses } from "../helpers/item-status.mjs";
import { offTurnRounds } from "../helpers/combat-flow.mjs";
import { esc, rollD20 } from "./rules-actions.mjs";
import { deathThreshold, isDead } from "./world-common.mjs";
import { combatantOf, activeCombat, isTurnOf } from "./combat-actions.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const SCOPE = "cts-dnd-35";
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

export const timedList = (actor) => (Array.isArray(actor?.system?.rules?.magic?.timed) ? actor.system.rules.magic.timed : []);
const TIMED = "system.rules.magic.timed";
const condOn = (actor, k) => Boolean(actor.system?.details?.status?.conditions?.[k]);
const autoConds = (actor) => actor.getFlag?.(SCOPE, "autoConditions") || [];

export function fmtRounds(r) {
  const n = int(r);
  if (n >= 14400 && n % 14400 === 0) return `${n / 14400} day${n === 14400 ? "" : "s"}`;
  if (n >= 600 && n % 600 === 0) return `${n / 600} hr`;
  if (n >= 20 && n % 10 === 0) return `${n / 10} min`;
  return `${n} rd${n === 1 ? "" : "s"}`;
}

function effectMeta(payload) {
  const m = payload.magic || {};
  return { key: m.key || spellKey(payload.spellName), name: String(payload.spellName || ""), cl: int(m.cl), dc: m.dc ?? null, casterUuid: payload.casterActorUuid || "", at: currentWorldTime() };
}

/* ---------------- Buffs ---------------- */

export function buffFlag(payload) {
  const m = payload.magic;
  if (!m && !payload.buff?.fx) return null;
  return clone({
    ...effectMeta(payload),
    fx: payload.buff?.fx || {},
    debuff: Boolean(payload.buff?.isDebuff),
    level: int(m?.level),
    dot: m?.dot || null,
    breaksOnAttack: Boolean(m?.breaksOnAttack),
    resave: m?.resave || "",
    tags: m?.tags || [],
    zone: m?.zone || "",
    linked: Boolean(payload.conditions?.length),
  });
}

/* ---------------- Conditions ---------------- */

/** Build the patch for timed conditions. Mutates `timed`. */
export function conditionPatch(actor, payload, keys, timed) {
  const patch = {};
  const m = payload.magic || {};
  const combat = activeCombat();
  const inCombat = Boolean(combat && combatantOf(actor, combat));
  const labels = [];
  for (const key of keys) {
    const rounds = Math.max(0, int(m.condRounds?.[key] ?? m.rounds));
    const prior = timed.findIndex((t) => t.kind === "cond" && t.cond === key);
    const held = condOn(actor, key) && prior < 0;
    if (prior >= 0) timed.splice(prior, 1);
    patch[`system.details.status.conditions.${key}`] = true;
    if (held && rounds > 0) { labels.push({ key, rounds: 0 }); continue; }
    patch[`system.details.status.durations.${key}`] = rounds > 0 && inCombat ? offTurnRounds(rounds, isTurnOf(actor)) : rounds;
    timed.push({
      ...effectMeta(payload), kind: "cond", cond: key,
      expires: rounds > 0 ? currentWorldTime() + rounds * 6 : null,
      combat: inCombat,
      wake: Boolean(m.wakeOnDamage), breaksOnAttack: Boolean(m.breaksOnAttack),
      resave: m.resave || "", tags: m.tags || [],
      permanent: rounds <= 0,
    });
    labels.push({ key, rounds });
  }
  return { patch, labels };
}

export function tempTimer(payload, label) {
  const rounds = int(payload.magic?.tempRounds ?? payload.magic?.rounds);
  return rounds > 0 ? { ...effectMeta(payload), kind: "temp", label, expires: currentWorldTime() + rounds * 6 } : null;
}

/** Patch that ends the given timed entries. */
export function endTimedPatch(actor, ending) {
  const patch = {};
  const list = timedList(actor);
  const ids = new Set(ending);
  const keep = list.filter((t) => !ids.has(t));
  let sources = null;
  for (const t of ending) {
    if (t.kind === "cond") {
      if (!autoConds(actor).includes(t.cond)) patch[`system.details.status.conditions.${t.cond}`] = false;
      patch[`system.details.status.durations.${t.cond}`] = 0;
    } else if (t.kind === "temp") {
      sources ??= clone(actor.system?.attributes?.hp?.tempSources || []);
      sources = sources.filter((s) => String(s.label).toLowerCase() !== String(t.label).toLowerCase());
    }
  }
  if (sources) patch["system.attributes.hp.tempSources"] = sources;
  patch[TIMED] = keep;
  return patch;
}

export async function endTimed(actor, pred) {
  const ending = timedList(actor).filter(pred);
  if (ending.length) await actor.update(endTimedPatch(actor, ending));
  return ending;
}

/** Expire timed conditions and temporary hit points. */
export async function syncTimedEffects(actor, now = currentWorldTime()) {
  const list = timedList(actor);
  if (!list.length) return [];
  const combat = activeCombat();
  const fighting = Boolean(combat && combatantOf(actor, combat));
  const sources = actor.system?.attributes?.hp?.tempSources || [];
  const stale = [];
  const ending = [];
  for (const t of list) {
    if (t.kind === "cond" && !condOn(actor, t.cond)) { stale.push(t); continue; }
    if (t.kind === "temp" && !sources.some((s) => String(s.label).toLowerCase() === String(t.label).toLowerCase() && int(s.amount) > 0)) { stale.push(t); continue; }
    if (t.expires == null || now < t.expires) continue;
    // In combat the turn tracker counts conditions down.
    if (t.kind === "cond" && t.combat && fighting && int(actor.system.details.status.durations?.[t.cond]) > 0 && now < t.expires + 12) continue;
    ending.push(t);
  }
  if (!stale.length && !ending.length) return [];
  const patch = endTimedPatch(actor, ending);
  patch[TIMED] = patch[TIMED].filter((t) => !stale.includes(t));
  await actor.update(patch);
  return ending;
}

/* ---------------- Extra effects ---------------- */

async function afflictions() {
  try { return await import("./afflictions.mjs"); } catch { return null; }
}

async function slay(actor) {
  await actor.update({
    "system.attributes.hp.value": Math.min(int(actor.system?.attributes?.hp?.value), deathThreshold(actor)),
    "system.details.status.vitality": "dead",
    "system.details.status.conditions.dead": true,
  });
}

export async function applyExtraEffects(actor, payload, applied) {
  const m = payload.magic;
  if (!m) return;

  for (const row of m.ability || []) {
    const ab = actor.system?.abilities?.[row.ab];
    const amount = int(row.amount);
    if (!ab || amount <= 0) continue;
    const label = row.ab.toUpperCase();
    if (abilityIsProtected(actor, row.ab) || (row.drain && isImmune(actor, "ability-drain"))) { applied.push(`immune to ${label} damage`); continue; }
    const score = int(ab.effective ?? ab.value);
    const loss = Math.min(amount, Math.max(0, score));
    const field = row.drain ? "drain" : "damage";
    if (loss > 0) await actor.update({ [`system.abilities.${row.ab}.${field}`]: int(ab[field]) + loss });
    applied.push(`<strong>${loss} ${label}</strong> ${row.drain ? "drain" : "damage"}`);
    if (loss > 0 && score - loss <= 0) {
      const c = zeroAbilityCondition(row.ab);
      if (c === "dead") await slay(actor);
      else await actor.update({ [`system.details.status.conditions.${c}`]: true });
      applied.push(`${label} 0: <strong>${c}</strong>`);
    }
  }

  if (int(m.negLevels) > 0) {
    if (isImmune(actor, "energy-drain")) applied.push("immune to energy drain");
    else {
      const total = int(actor.system?.attributes?.negativeLevels) + int(m.negLevels);
      const patch = { "system.attributes.negativeLevels": total };
      if (m.dc != null) patch["system.rules.world.drainDc"] = int(m.dc);
      await actor.update(patch);
      applied.push(`<strong>${int(m.negLevels)}</strong> negative level${int(m.negLevels) === 1 ? "" : "s"} (now ${total})`);
      if (total >= (actorHitDice(actor) || 1)) { await slay(actor); applied.push("<strong>slain</strong>"); }
    }
  }

  if (m.kill) {
    await slay(actor);
    applied.push("<strong>slain</strong>");
  }

  if (m.affliction) {
    const mod = await afflictions();
    if (mod?.exposeToAffliction) {
      const r = await mod.exposeToAffliction(actor, { ...m.affliction, dc: m.dc ?? undefined });
      applied.push(r?.immune ? "immune" : r?.saved && !r?.afflicted ? `${esc(m.affliction.name)} resisted` : `afflicted by <strong>${esc(m.affliction.name)}</strong>`);
    }
  }

  if (m.cure) await applyCure(actor, m.cure, applied);
  if (payload.buff?.fx?.form) await applyForm(actor, payload.buff.fx.form);
}

async function applyCure(actor, cure, applied) {
  const patch = {};
  const done = [];
  const s = actor.system;
  const cleared = [];
  for (const c of cure.conditions || []) {
    if (!condOn(actor, c) || autoConds(actor).includes(c)) continue;
    patch[`system.details.status.conditions.${c}`] = false;
    patch[`system.details.status.durations.${c}`] = 0;
    cleared.push(c);
  }
  for (const [from, to] of Object.entries(cure.downgrade || {})) {
    if (!condOn(actor, from)) continue;
    patch[`system.details.status.conditions.${from}`] = false;
    patch[`system.details.status.durations.${from}`] = 0;
    patch[`system.details.status.conditions.${to}`] = true;
    cleared.push(from);
  }
  if (cleared.length) {
    done.push(`removed ${cleared.join(", ")}`);
    patch[TIMED] = timedList(actor).filter((t) => !(t.kind === "cond" && cleared.includes(t.cond)));
  }
  if (cure.ability) {
    const hurt = ABILITIES.filter((k) => int(s.abilities?.[k]?.damage) > 0).sort((a, b) => int(s.abilities[b].damage) - int(s.abilities[a].damage));
    for (const k of cure.oneAbility ? hurt.slice(0, 1) : hurt) {
      const cur = int(s.abilities[k].damage);
      const heal = cure.ability === "all" ? cur : Math.min(cur, int(cure.ability));
      patch[`system.abilities.${k}.damage`] = cur - heal;
      done.push(`${heal} ${k.toUpperCase()} restored`);
    }
  }
  if (cure.drain) {
    const hurt = ABILITIES.filter((k) => int(s.abilities?.[k]?.drain) > 0).sort((a, b) => int(s.abilities[b].drain) - int(s.abilities[a].drain));
    for (const k of cure.drain === "one" ? hurt.slice(0, 1) : hurt) {
      patch[`system.abilities.${k}.drain`] = 0;
      done.push(`${k.toUpperCase()} drain removed`);
    }
  }
  if (cure.negLevels && int(s.attributes?.negativeLevels) > 0) {
    patch["system.attributes.negativeLevels"] = 0;
    done.push("negative levels removed");
  }
  if (cure.raise) {
    if (!isDead(actor)) done.push("is not dead");
    else {
      const max = int(s.attributes?.hp?.max);
      const hp = cure.raise === "hd" ? Math.max(1, actorHitDice(actor)) : Math.max(1, max);
      Object.assign(patch, {
        "system.attributes.hp.value": hp, "system.attributes.hp.nonlethal": 0, "system.details.status.vitality": "normal",
        "system.details.status.conditions.dead": false, "system.details.status.conditions.dying": false,
        "system.details.status.conditions.unconscious": false, "system.details.status.conditions.disabled": false,
      });
      done.push(`<strong>returns to life</strong> with ${hp} hp`);
    }
  }
  if (Object.keys(patch).length) await actor.update(patch);

  const names = new Set((cure.removeBuffs || []).map(spellKey));
  const drop = [];
  for (const item of actor.items ?? []) {
    if (item.type !== "buff") continue;
    const key = buffMagic(item)?.key || spellKey(item.name);
    if (names.has(key)) drop.push(item);
    else if (cure.breakEnchantment) {
      const info = dispelInfo(key, buffMagic(item)?.cl, { curses: true });
      const harmful = buffMagic(item)?.debuff || key === "bestow curse";
      if (harmful && (["enchantment", "transmutation"].includes(info.school) || key === "bestow curse")) {
        const r = await rollD20(int(cure.breakEnchantment));
        if (r.total >= 11 + info.cl) drop.push(item);
        else done.push(`${esc(item.name)} holds (${r.total} vs ${11 + info.cl})`);
      }
    }
  }
  if (drop.length) {
    done.push(`ended ${drop.map((i) => esc(i.name)).join(", ")}`);
    await actor.deleteEmbeddedDocuments("Item", drop.map((i) => i.id));
  }
  if (cure.afflictions?.length) {
    const mod = await afflictions();
    let n = 0;
    for (const kind of cure.afflictions) n += int(await mod?.cureAffliction?.(actor, { kind }));
    if (n) done.push(`${n} affliction${n === 1 ? "" : "s"} cured`);
  }
  applied.push(done.length ? done.join(", ") : "nothing to cure");
}

/* ---------------- Dispel ---------------- */

/** Ongoing spell effects on an actor. */
export function ongoingEffects(actor, opts = {}) {
  const out = [];
  for (const item of actor.items ?? []) {
    if (item.type === "buff") {
      const f = item.flags?.[SCOPE];
      if (!f?.spellAutomation || f.rulesBuff) continue;
      const mg = f.magic || {};
      out.push({ ...dispelInfo(mg.key || f.spellAutomation.spellName || item.name, mg.cl, opts), kind: "buff", id: item.id, name: item.name });
    } else if (Array.isArray(item.system?.statuses)) {
      for (const st of normalizeItemStatuses(item.system.statuses)) {
        if (st.source === "spell") out.push({ ...dispelInfo(st.spellName, 0, opts), kind: "status", id: st.id, itemId: item.id, name: `${st.spellName} (${item.name})` });
      }
    }
  }
  const seen = new Set();
  for (const t of timedList(actor)) {
    if (t.permanent || seen.has(t.key) || (t.kind === "cond" && !condOn(actor, t.cond))) continue;
    seen.add(t.key);
    if (out.some((e) => e.key === t.key)) continue;
    out.push({ ...dispelInfo(t.key, t.cl, opts), kind: "timed", id: t.key, name: t.name });
  }
  return dispelOrder(out);
}

export async function removeEffect(actor, e) {
  if (e.kind === "buff") {
    const item = actor.items.get(e.id);
    if (item) await item.delete();
  } else if (e.kind === "status") {
    const item = actor.items.get(e.itemId);
    if (item) await item.update({ "system.statuses": normalizeItemStatuses(item.system.statuses).filter((s) => s.id !== e.id) });
  }
  if (e.kind !== "status") await endTimed(actor, (t) => t.key === e.key);
}

/** Run dispel checks. `total` is the shared check result; `limit` caps removals. */
export async function dispelOnActor(actor, { total, limit = 0, curses = false, only = "" }) {
  const removed = [];
  const held = [];
  for (const e of ongoingEffects(actor, { curses })) {
    if (only && e.id !== only) continue;
    if (total >= 11 + e.cl) {
      await removeEffect(actor, e);
      removed.push(e.name);
      if (limit && removed.length >= limit) break;
    } else held.push(`${e.name} (DC ${11 + e.cl})`);
  }
  return { removed, held };
}

/* ---------------- Polymorph ---------------- */

const formItems = (actor) => [...(actor.items ?? [])].filter((i) => i.flags?.[SCOPE]?.magicForm).map((i) => i.id);

async function swapTokens(actor, form) {
  if (!globalThis.game?.user?.isGM) return;
  const tokens = actor.token ? [actor.token] : actor.getActiveTokens?.(false, true) ?? [];
  for (const t of tokens) {
    const saved = t.flags?.[SCOPE]?.magicFormToken;
    if (form) {
      const g = gridSizeForSizeKey(form.size);
      const patch = { width: g.width, height: g.height };
      if (!saved?.width) patch[`flags.${SCOPE}.magicFormToken`] = { src: t.texture?.src || "", width: t.width, height: t.height };
      if (form.token) patch["texture.src"] = form.token;
      await t.update(patch);
    } else if (saved?.width) {
      await t.update({ width: saved.width, height: saved.height, ...(saved.src ? { "texture.src": saved.src } : {}), [`flags.${SCOPE}.magicFormToken`]: { src: "", width: 0, height: 0 } });
    }
  }
}

async function applyForm(actor, form) {
  const old = formItems(actor);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  const data = formAttackItems(form).map((d) => ({ ...d, flags: { [SCOPE]: { magicForm: d.flags[SCOPE].wildShape } } }));
  if (data.length) await actor.createEmbeddedDocuments("Item", data);
  await swapTokens(actor, form);
}

/** Clean up after a spell buff is deleted. */
export async function afterBuffRemoved(actor, item) {
  const mg = buffMagic(item);
  if (!mg) return;
  // Recasting replaces the buff; give the replacement a moment to arrive.
  await new Promise((r) => setTimeout(r, 400));
  if (activeMagicBuffs(actor).some((b) => b.key === mg.key && b.item.id !== item.id)) return;
  if (mg.fx?.form && !activeMagicBuffs(actor).some((b) => b.fx.form)) {
    const ids = formItems(actor);
    if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
    await swapTokens(actor, null);
  }
  if (mg.linked) await endTimed(actor, (t) => t.key === mg.key);
}

/** Update stored effect state on a buff. */
export function setBuffFx(item, fx) {
  return item.update(Object.fromEntries(Object.entries(fx).map(([k, v]) => [`flags.${SCOPE}.magic.fx.${k}`, v])));
}
