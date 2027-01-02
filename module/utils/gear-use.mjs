/** Using gear in play: casting from items, activated powers, and on-hit riders. */

import { evaluateAttackRoll, getTargetDefense } from "../helpers/combat-resolution.mjs";
import { actionLabel, canUse, describeChange, drainLevels, gearActions, payFor, recallOptions, riderBlock } from "../helpers/gear-actions.mjs";
import { armsSystem } from "../helpers/gear-build.mjs";
import { itemSpellDc, parseSpellEntry, spokenSpellName } from "../helpers/gear-consumables.mjs";
import { ENERGIES, IOUN_STONES, chosenEnergy, gearEffects, toChange } from "../helpers/gear-effects.mjs";
import { gearContext } from "../helpers/gear-runtime.mjs";
import { normalizeCharges } from "../helpers/item-charges.mjs";
import { saveAbilityFromText, spellKey, spellMeta } from "../helpers/magic-meta.mjs";
import { actorHitDice } from "../helpers/rules-shared.mjs";
import { resolveSpellAutomation } from "../helpers/spell-automation.mjs";
import { parseSpellRangeFt } from "../helpers/spell-range.mjs";
import { dealDamage, resolveSaveEffect } from "./quick-attack.mjs";
import {
  addBuff, applyCondition, chatButton, clearCondition, confirmDialog, esc, findCompendiumDoc, onChatAction, postCard,
  promptFields, rollD20, rollFormula, rollSave, updateAnyActor,
} from "./rules-actions.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const warn = (m) => globalThis.ui?.notifications?.warn(m);
const tokenOf = (a) => a?.getActiveTokens?.()?.[0] ?? null;
const targets = () => [...(globalThis.game?.user?.targets ?? [])].filter((t) => t?.actor).map((t) => ({ actor: t.actor, token: t }));
const selfOf = (a) => [{ actor: a, token: tokenOf(a) }];
const who = (a) => `<strong>${esc(a?.name || "Target")}</strong>`;
const cap = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
const ABIL = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

export function card(actor, title, lines, rolls = []) {
  return postCard(actor, title, lines.filter(Boolean).map((l) => (/^<(div|ul|p|table|button)\b/i.test(String(l).trim()) ? l : `<p>${l}</p>`)).join(""), rolls);
}

async function roll(f, rolls) {
  const s = String(f ?? 0).trim();
  if (/^-?\d+$/.test(s)) return n(s);
  const r = await rollFormula(s);
  rolls.push(r);
  return r.total;
}

async function kill(actor) {
  const { killActor } = await import("./world-common.mjs");
  return killActor(actor);
}

async function tempHp(actor, label, amount, stack = false) {
  if (!(amount > 0)) return;
  const list = structuredClone(actor.system?.attributes?.hp?.tempSources || []);
  const i = list.findIndex((r) => r?.label === label);
  if (i >= 0) list[i] = { label, amount: stack ? n(list[i].amount) + amount : Math.max(n(list[i].amount), amount) };
  else list.push({ label, amount });
  await updateAnyActor(actor, { "system.attributes.hp.tempSources": list });
}

/* ---------------- Spells ---------------- */

/** Find a spell document by uuid or name in the world or compendiums. */
export async function findSpell(name, uuid = "") {
  if (uuid) {
    const doc = await Promise.resolve(fromUuid(uuid)).catch(() => null);
    if (doc?.type === "spell") return doc;
  }
  const key = parseSpellEntry(name).key || spellKey(name);
  const world = [...(game.items ?? [])].find((i) => i.type === "spell" && spellKey(i.name) === key);
  if (world) return world;
  const pack = game.packs?.get("cts-dnd-35.srd-spells");
  const hit = pack && [...(await pack.getIndex())].find((e) => spellKey(e.name) === key);
  if (hit) return pack.getDocument(hit._id);
  const doc = await findCompendiumDoc([name, key, spokenSpellName(key)], { type: "Item", pack: "cts-dnd-35.srd-spells" });
  return doc?.type === "spell" ? doc : null;
}

export async function openSpell(name, uuid) {
  const doc = await findSpell(name, uuid);
  if (doc) doc.sheet?.render(true);
  else warn(`Spell "${name}" was not found.`);
}

/** Decide who a spell from an item affects. Returns null to cancel. */
export function spellTargets(caster, plan, meta, { self = false, drink = false, picked = targets() } = {}) {
  const kind = parseSpellRangeFt(meta.range, 1).kind;
  if (self || kind === "personal" || plan?.magic?.self) return selfOf(caster);
  const hostile = plan ? plan.isHostile && !plan.isHarmless : Boolean(saveAbilityFromText(meta.save)) && !/harmless/i.test(meta.save);
  if (drink) {
    // Potions go to the drinker unless an ally is targeted.
    const mine = tokenOf(caster)?.document?.disposition;
    const ally = picked.find((t) => t.actor.isOwner && (mine == null || t.token?.document?.disposition === mine));
    return ally ? [ally] : selfOf(caster);
  }
  if (picked.length) return picked;
  return hostile ? [] : selfOf(caster);
}

async function castSpell(caster, spell, { casterLevel, dc, list, gate = true }) {
  const meta = spellMeta(spell);
  const rangeKind = parseSpellRangeFt(meta.range, casterLevel).kind;
  const { applySpellAutomation } = await import("../hooks/spell-automation.mjs");
  const res = (await applySpellAutomation({ spell, caster, casterToken: tokenOf(caster), targets: list, casterLevel, saveDc: dc, rangeKind, hasArea: false, magic: { gate } })) || {};
  const save = saveAbilityFromText(meta.save) && !/harmless/i.test(meta.save);
  const lines = [`Casts ${esc(spell.name)} at caster level ${casterLevel}${save ? `, save DC ${dc} (${esc(meta.save)})` : ""}.`, ...(res.lines || [])];
  if (!res.lines?.length) {
    const d = String(spell.system?.description?.value ?? spell.system?.description ?? "");
    const body = d.replace(/<table[\s\S]*?<\/table>/i, "").replace(/<h\d>[\s\S]*?<\/h\d>/i, "");
    if (body.trim()) lines.push(body.length > 900 ? `<div><details><summary>Spell description</summary>${body}</details></div>` : `<div>${body}</div>`);
  }
  return { lines, rolls: res.rolls || [] };
}

/* ---------------- Riders ---------------- */

async function resolveRider(r, source, target, ctx) {
  const { lines, rolls } = ctx;
  const def = getTargetDefense(target.system || {});
  const block = riderBlock(r, target, { crit: ctx.crit, critImmune: def.critImmune });
  if (block === "skip") return;
  const head = `${esc(r.label || "Effect")} on ${who(target)}`;
  if (block) { lines.push(`${head}: ${esc(block)}.`); return; }
  let prefix = "";
  if (r.save && r.dc) {
    const s = await rollSave(target, r.save, r.dc, 0, r.tags || []);
    rolls.push(s);
    if (s.success) { lines.push(`${head}: ${s.text}.`); return; }
    prefix = `${s.text}. `;
  }
  switch (r.kind) {
    case "save": {
      const rounds = r.rounds ? await roll(r.rounds, rolls) : 0;
      await applyCondition(target, r.condition, rounds);
      lines.push(`${head}: ${prefix}${esc(r.condition)}${rounds ? ` for ${rounds} rounds` : ""}.`);
      break;
    }
    case "slay":
      if (r.charge) {
        const c = normalizeCharges(ctx.item?.system || {});
        const left = c.max ? c : { value: 9, max: 9 };
        if (left.value < 1) return;
        await ctx.item?.update?.({ "system.charges": { value: left.value - 1, max: left.max } });
      }
      await kill(target);
      lines.push(`${head}: ${prefix}<strong>slain</strong>.`);
      break;
    case "vorpal": {
      const nat = ctx.natural;
      if (nat === 20 || (nat == null && n(ctx.threat) >= 20)) {
        await kill(target);
        lines.push(`${head}: the head is severed. <strong>Slain</strong>.`);
      } else if (nat == null) {
        lines.push(`${head}: if the attack roll was a natural 20, the head is severed. ${chatButton("gear-slay", "Sever head", { uuid: target.uuid })}`);
      }
      break;
    }
    case "drain": {
      const lv = drainLevels(r, await roll(r.levels, rolls), ctx.crit);
      const total = n(target.system?.attributes?.negativeLevels) + lv;
      await updateAnyActor(target, { "system.attributes.negativeLevels": total });
      let text = `${head}: ${lv} negative level${lv === 1 ? "" : "s"}.`;
      const hd = actorHitDice(target);
      if (hd && total >= hd) { await kill(target); text += " <strong>Slain</strong>."; }
      const temp = r.temp ? await roll(r.temp, rolls) : (r.tempPerLevel || 0) * lv;
      if (temp) { await tempHp(source, r.label, temp, true); text += ` ${who(source)} gains ${temp} temporary hp.`; }
      if (r.selfLevels) {
        await updateAnyActor(source, { "system.attributes.negativeLevels": n(source.system?.attributes?.negativeLevels) + r.selfLevels });
        text += ` ${who(source)} gains ${r.selfLevels} negative level.`;
      }
      lines.push(text);
      break;
    }
    case "ability": {
      const v = await roll(r.formula, rolls);
      await updateAnyActor(target, { [`system.abilities.${r.ability}.damage`]: n(target.system?.abilities?.[r.ability]?.damage) + v });
      let text = `${head}: ${prefix}${v} ${ABIL[r.ability] || r.ability} damage`;
      if (r.also) {
        const w = await roll(r.formula, rolls);
        await updateAnyActor(target, { [`system.abilities.${r.also}.damage`]: n(target.system?.abilities?.[r.also]?.damage) + w });
        text += ` and ${w} ${ABIL[r.also]} damage`;
      }
      lines.push(`${text}.`);
      break;
    }
    case "recoil": {
      const v = await roll(r.formula, rolls);
      const res = await dealDamage(source, v, { derived: { ignoreDr: true }, source, label: r.label });
      lines.push(`${esc(r.label)}: ${who(source)} takes ${res.finalAmount} damage.`);
      break;
    }
    case "feed":
      if (ctx.damage > 0) { await tempHp(source, r.label, ctx.damage); lines.push(`${esc(r.label)}: ${who(source)} gains ${ctx.damage} temporary hp.`); }
      break;
    case "spell": {
      const spell = await findSpell(r.spell);
      if (!spell) { lines.push(`${head}: spell "${esc(r.spell)}" not found.`); break; }
      await ctx.item?.update?.({ "system.storedSpell": "" });
      const level = n(spell.system?.spellLevel);
      const res = await castSpell(source, spell, { casterLevel: r.cl, dc: itemSpellDc(level), list: [{ actor: target, token: tokenOf(target) }], gate: false });
      lines.push(`${head}: stored spell released.`, ...res.lines);
      rolls.push(...res.rolls);
      break;
    }
    default: break;
  }
}

export async function onAttackResolved(ev) {
  const riders = (ev?.derived?.onHit || []).filter((r) => r?.gear);
  if (!riders.length || !ev.hit || !ev.target || !ev.attacker) return;
  const id = ev.attack?.id || ev.attack?.itemId || ev.attack?.item?.id;
  const ctx = {
    lines: [], rolls: [], crit: Boolean(ev.crit), damage: n(ev.damage),
    natural: ev.natural ?? ev.rolls?.[0]?.natural ?? null, threat: ev.derived.threat ?? ev.attack?.threat,
    item: (id && ev.attacker.items?.get?.(id)) || ev.attack?.item || null,
  };
  for (const r of riders) await resolveRider(r, ev.attacker, ev.target, ctx);
  if (ctx.lines.length) await card(ev.attacker, ev.attack?.name || "Weapon effect", ctx.lines, ctx.rolls);
}

/** Periapt of wound closure and similar gear stabilize a dying wearer. */
export async function onDamageApplied({ actor, nextHp }) {
  if (!(nextHp < 0) || !actor?.system?.attributes?.traits?.autoStabilize) return;
  const { actorIsDying, stabilizePatch } = await import("./world-health.mjs");
  if (!actorIsDying(actor)) return;
  await updateAnyActor(actor, stabilizePatch());
  await card(actor, "Stabilized", [`${who(actor)} stabilizes automatically at ${nextHp} hp.`]);
}

/* ---------------- Using items ---------------- */

async function choose(title, label, options) {
  if (options.length === 1) return options[0].value;
  const v = await promptFields(title, [{ name: "v", label, type: "select", options }], { okLabel: "Use" });
  return v ? v.v : null;
}

async function needTargets(title) {
  const list = targets();
  if (list.length) return list;
  return (await confirmDialog(title, "<p>No target is selected. Use it anyway?</p>")) ? [] : null;
}

function attackBonus(actor, ranged) {
  const c = actor.ctsAttackContext || {};
  const at = actor.system?.attributes || {};
  return n(c.bab ?? at.bab?.total) + n(actor.system?.abilities?.[ranged ? "dex" : "str"]?.mod) + n(c.sizeAttack) - n(c.attackPenalty);
}

async function runUse(actor, item, a, list, ctx) {
  const u = a.use;
  const { lines, rolls } = ctx;
  if (u.buff) {
    const changes = u.buff.changes.map((r) => toChange(r));
    const text = changes.map(describeChange).join(", ");
    await addBuff(actor, { name: item.name, img: item.img, changes, rounds: u.buff.rounds, description: `<p>${esc(text)}</p>` });
    lines.push(`${who(actor)} gains ${esc(text)}.`);
  } else if (u.tempHp) {
    await tempHp(actor, item.name, u.tempHp);
    lines.push(`${who(actor)} gains ${u.tempHp} temporary hp.`);
  } else if (u.blast) {
    const b = u.blast;
    const type = b.type === "chosen" ? chosenEnergy(item) : b.type;
    const amount = await roll(b.formula, rolls);
    const derived = { ignoreDr: true };
    lines.push(`${esc(a.label)}: <strong>${amount}</strong> ${esc(type)} damage${b.save ? ` (DC ${b.dc})` : ""}.`);
    for (const { actor: t } of list) {
      if (!b.save) {
        const res = await dealDamage(t, amount, { damageType: type, derived, source: actor, label: item.name });
        lines.push(`${who(t)} takes ${res.finalAmount} damage.`);
        continue;
      }
      const res = await resolveSaveEffect(t, { save: b.save, dc: b.dc, amount, damageType: type, half: b.half, tags: type ? [type] : [], derived, source: actor, label: item.name });
      rolls.push(...res.rolls);
      let text = `${res.text}.`;
      if (!res.saved) {
        for (const [cond, r] of [[b.condition, b.rounds], b.also || []]) {
          if (!cond) continue;
          const rounds = await roll(r, rolls);
          await applyCondition(t, cond, rounds);
          text += ` ${esc(cond)} for ${rounds} round${rounds === 1 ? "" : "s"}.`;
        }
      }
      lines.push(text);
    }
  } else if (u.attack) {
    const k = u.attack;
    const bonus = k.bonus ?? attackBonus(actor, k.ranged);
    const r = await rollD20(bonus);
    rolls.push(r);
    const t = list[0]?.actor;
    const def = t ? getTargetDefense(t.system || {}, { isRanged: Boolean(k.ranged), isTouch: Boolean(k.touch), attacker: actor }) : null;
    const ev = evaluateAttackRoll({ total: r.total, natural: r.natural, targetAc: def ? def.ac : null, threat: 20, critImmune: def?.critImmune });
    if (!ev.hit) { lines.push(`${esc(a.label)} vs ${who(t)}: <strong>${r.total}</strong> misses.`); return; }
    let mult = 1;
    if (t && ev.isThreat) {
      const c = await rollD20(bonus);
      rolls.push(c);
      if (evaluateAttackRoll({ total: c.total, natural: c.natural, targetAc: def.ac }).hit) mult = 2;
    }
    const dmg = await roll(mult > 1 ? `(${k.formula})*2` : k.formula, rolls);
    if (!t) { lines.push(`${esc(a.label)}: attack <strong>${r.total}</strong>, ${dmg} ${esc(k.type)} damage.`); return; }
    const physical = /piercing|slashing|bludgeoning/.test(k.type);
    const res = await dealDamage(t, dmg, { damageType: k.type, derived: physical ? { magic: true } : { ignoreDr: true }, source: actor, label: item.name });
    lines.push(`${esc(a.label)} vs ${who(t)}: <strong>${r.total}</strong> ${mult > 1 ? "<strong>critical hit</strong>" : "hits"} for ${res.finalAmount} ${esc(k.type)} damage.`);
  } else if (u.rider) {
    if (!list.length) lines.push(`${esc(a.label)}${u.rider.dc ? `: save DC ${u.rider.dc}` : ""}.`);
    for (const { actor: t } of list) await resolveRider({ ...u.rider, label: a.label }, actor, t, ctx);
  } else if (u.clear) {
    for (const { actor: t } of list) for (const c of u.clear) await clearCondition(t, c);
    lines.push(list.length ? `${list.map((x) => who(x.actor)).join(", ")}: no longer ${esc(u.clear.join(", "))}.` : `${esc(a.label)}.`);
  } else if (u.inherent) {
    const [k, v] = u.inherent;
    await actor.update({ [`system.rules.gear.inherent.${k}`]: v });
    lines.push(`${who(actor)} gains a +${v} inherent bonus to ${ABIL[k]}.`);
  } else if (ctx.recall) {
    await (ctx.recall.item || actor).update(ctx.recall.patch);
    lines.push(`${esc(ctx.recall.label)} restored.`);
  }
}

/** Use one action of an item. Asks which one when `id` is omitted. */
export async function useGear(item, actor = item?.actor, id = "") {
  if (!item || !actor) return false;
  const actions = gearActions(item, actor);
  if (!actions.length) return false;
  let a = actions.find((x) => x.id === id);
  if (!a) {
    const open = actions.filter(canUse);
    if (!open.length) { warn(`${item.name} has no uses left.`); return true; }
    const pick = await choose(item.name, "Use", open.map((x) => ({ value: x.id, label: actionLabel(x) })));
    a = actions.find((x) => x.id === pick);
    if (!a) return true;
  }
  const pay = payFor(item, actor, a);
  if (!pay) { warn(`${item.name}: ${a.label} is not available.`); return true; }

  const ctx = { lines: [], rolls: [], item };
  let spell = null;
  let list = [];
  const u = a.use || {};
  if (a.spell) {
    const name = a.choices?.length ? await choose(item.name, "Spell", a.choices.map((c) => ({ value: c, label: c }))) : a.spell;
    if (!name) return true;
    spell = await findSpell(name, a.uuid);
    if (!spell) { warn(`Spell "${name}" was not found in the world or compendiums.`); return true; }
    const meta = spellMeta(spell);
    let plan = null;
    try { plan = resolveSpellAutomation(spell, a.casterLevel); } catch { plan = null; }
    list = spellTargets(actor, plan, meta, { self: a.self, drink: a.drink });
    if (!list.length && !(await confirmDialog(item.name, `<p>No target is selected for ${esc(spell.name)}. Cast it anyway?</p>`))) return true;
  } else if (u.blast || u.attack || u.rider || u.clear) {
    if (u.blast?.type === "chosen" && !chosenEnergy(item) && !(await chooseGearOption(item))) return true;
    list = a.self ? selfOf(actor) : await needTargets(item.name);
    if (!list) return true;
  } else if (u.recall) {
    const opts = recallOptions(actor, u.recall, u.upTo);
    if (!opts.length) { warn(`No level ${u.upTo ? `1–${u.recall}` : u.recall} spell to recall.`); return true; }
    const pick = await choose(item.name, "Recall", opts.map((o) => ({ value: o.id, label: o.label })));
    ctx.recall = opts.find((o) => o.id === pick);
    if (!ctx.recall) return true;
  } else if (u.inherent) {
    const [k, v] = u.inherent;
    if (n(actor.system?.rules?.gear?.inherent?.[k]) >= v) { warn(`${actor.name} already has an equal or better inherent ${ABIL[k]} bonus.`); return true; }
    if (!(await confirmDialog(item.name, `<p>Read ${esc(item.name)}? It is consumed and grants +${v} inherent ${ABIL[k]}.</p>`))) return true;
  }

  if (Object.keys(pay.actor).length) await actor.update(pay.actor);
  if (Object.keys(pay.item).length) await item.update(pay.item);
  if (spell) {
    const res = await castSpell(actor, spell, { casterLevel: a.casterLevel, dc: a.dc, list });
    ctx.lines.push(...res.lines);
    ctx.rolls.push(...res.rolls);
  } else await runUse(actor, item, a, list, ctx);
  if (a.cost > 0 && a.max) ctx.lines.push(`<small>${a.left - a.cost} of ${a.max} ${a.dailyKey ? "uses left today" : "charges left"}.</small>`);
  await card(actor, item.name, ctx.lines, ctx.rolls);
  return true;
}

/** Item-use handler: weapons keep their normal attack. */
export async function handleGearUse(item, actor) {
  if (!["consumable", "equipment", "armor"].includes(item?.type)) return false;
  if (actor?.type !== "character" && actor?.type !== "npc") return false;
  if (item.type === "equipment" && item.system?.equipmentType === "service") return false;
  const actions = gearActions(item, actor);
  if (!actions.length) return false;
  if (item.type !== "consumable" && actions[0].kind === "use" && actions.length === 1 && canUse(actions[0])) {
    // Clicking a worn item's name used to just show it, so ask before spending a use.
    if (!(await confirmDialog(item.name, `<p>Use <b>${esc(actionLabel(actions[0]))}</b>?</p>`))) return false;
  }
  return useGear(item, actor);
}

/** Ask for the energy type or ioun stone of an item that comes in variants. */
export async function chooseGearOption(item) {
  const fx = gearEffects(item);
  const stones = fx.needsStone || IOUN_STONES[item.system?.gearChoice];
  const options = stones ? Object.keys(IOUN_STONES) : ENERGIES;
  const v = await promptFields(item.name, [{ name: "v", label: stones ? "Stone" : "Energy type", type: "select", value: item.system?.gearChoice || "", options: options.map((o) => ({ value: o, label: cap(o) })) }]);
  if (!v) return false;
  await item.update({ "system.gearChoice": v.v });
  return true;
}

/** Give a rod or staff its weapon form, or replace an old plain copy of specific arms. */
export async function drawWeaponForm(item) {
  const actor = item.actor;
  const fx = gearEffects(item, gearContext(actor));
  const arms = fx.weaponForm || fx.legacyArms;
  if (!arms) return;
  const s = item.toObject().system;
  const system = { ...armsSystem(arms), description: s.description || "", source: s.source || "", quantity: 1, identified: true, equipped: true };
  if (fx.weaponForm) {
    if (actor.items.some((i) => i.system?.gearFormOf === item.id)) return warn(`${item.name} is already drawn.`);
    Object.assign(system, { gearFormOf: item.id, price: 0, weight: 0 });
    await actor.createEmbeddedDocuments("Item", [{ name: item.name, type: "weapon", img: item.img, system }]);
    return;
  }
  Object.assign(system, { price: s.price || 0, category: arms.kind });
  if (s.changes) system.changes = s.changes;
  await actor.createEmbeddedDocuments("Item", [{ name: item.name, type: arms.kind, img: item.img, system }]);
  await item.delete();
}

export function registerGearChat() {
  onChatAction("gear-slay", async ({ uuid }, _m, btn) => {
    const doc = await fromUuid(uuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor) return;
    await kill(actor);
    btn.disabled = true;
  });
}
