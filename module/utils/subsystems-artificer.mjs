/**
 * Artificer in play: infusion effects, stored infusion actions, crafting and UMD helpers.
 */

import { esc, rollD20, promptFields, addSheetPanel, chatButton, onChatAction, registerGmAction, runGmAction } from "./rules-actions.mjs";
import { bestAttack } from "./quick-attack.mjs";
import { gpToCp, subtractCpFromActorCurrency } from "./currency.mjs";
import { int, clamp, slug, itemsOf, emptyPlan, actorCtx, abilityMod, subState, describeChange, describeExtra, hasExtra, readDescription, SKILL_OPTIONS } from "../helpers/subsystems-effects.mjs";
import * as I from "../helpers/infusion-effects.mjs";
import { itemUsesCharges, normalizeCharges } from "../helpers/item-charges.mjs";
import * as R from "./subsystems-runtime.mjs";

const dcFor = (spell, caster) => (spell.system?.derived?.dc != null ? int(spell.system.derived.dc) : 10 + int(spell.system?.spellLevel) + abilityMod(caster?.system, "int"));

/** Build an infusion effect, asking for any choice it offers. */
export async function prepareInfusion(spell, caster, level) {
  const ctx = { ...actorCtx(caster?.system, level), dc: dcFor(spell, caster) };
  let fx = I.infusionEffect(spell, level, ctx);
  if (fx.own && fx.plan.choices.length) {
    const choice = await R.askChoice(spell.name, fx.plan);
    if (choice) fx = I.infusionEffect(spell, level, { ...ctx, choice });
  }
  return { ...fx, dc: ctx.dc };
}

registerGmAction("sub-charges", async ({ uuid, itemId, delta }) => {
  const item = (await R.actorFromUuid(uuid))?.items.get(itemId);
  if (!item) return { ok: false };
  const c = normalizeCharges(item.system);
  await item.update({ "system.charges": { value: Math.max(0, c.value + int(delta)), max: Math.max(c.max, c.value + int(delta)) } });
  return { ok: true };
});

async function runAction(spell, caster, target, fx, item) {
  const a = fx.action;
  const key = slug(spell.name);
  const store = async (data, text) => {
    await R.applyBuff(target, spell.name, { rounds: fx.rounds, caster, img: spell.img, extra: { action: { ...a, ...data, name: spell.name, level: fx.level, dc: fx.dc } }, description: text });
    return `${esc(text)}. ${chatButton("sub-infusion", "Use", { uuid: target.uuid, key })}`;
  };
  if (a.type === "charges") {
    const list = itemsOf(target).filter(itemUsesCharges);
    if (!list.length) return "no charged item carried";
    let id = list[0].id;
    if (list.length > 1) id = (await promptFields(spell.name, [{ name: "id", label: "Item", type: "select", options: list.map((i) => ({ value: i.id, label: i.name })) }]))?.id;
    if (!id) return "no item chosen";
    await runGmAction("sub-charges", { uuid: target.uuid, itemId: id, delta: a.amount });
    return `${a.amount} temporary charge${a.amount === 1 ? "" : "s"} on ${esc(target.items.get(id).name)}`;
  }
  if (a.type === "pool") return store({ left: a.dice }, `${a.dice}d${a.die} stored`);
  if (a.type === "reroll") return store({}, `one reroll of a ${a.what}`);
  if (a.type === "store") {
    const v = await promptFields(spell.name, [{ name: "spell", label: `Spell to store (level ${a.max} or lower)` }]);
    if (!v?.spell) return "no spell stored";
    const s = await R.lookupSpell(v.spell);
    if (!s) return `no spell named ${esc(v.spell)} found`;
    const lvl = int(s.system.spellLevel);
    if (lvl > a.max) return `${esc(s.name)} is above level ${a.max}`;
    const dc = 20 + lvl * 3;
    const r = await rollD20(I.umdBonus(caster));
    const text = `Use Magic Device ${r.total} vs DC ${dc}`;
    if (r.total < dc) {
      if (dc - r.total >= 10) return `${text}: mishap, ${esc(caster.name)} takes ${(await R.hurt(caster, await R.roll("2d6"), { label: spell.name })).amount} damage`;
      return `${text}: failed`;
    }
    return `${text}. ${await store({ spell: s.name, item: item?.name || "" }, `${s.name} stored`)}`;
  }
  return "";
}

/** Apply the parsed effect of an infusion to a creature. */
export async function applyCreatureInfusion(spell, caster, targets, level) {
  const { resolveSpellAutomation } = await import("../helpers/spell-automation.mjs");
  if (!I.ownsInfusion(spell, level) || resolveSpellAutomation(spell, level)) return [];
  const fx = { ...(await prepareInfusion(spell, caster, level)), level };
  const list = targets.length ? targets : fx.plan.hostile ? [] : [{ actor: caster, token: R.tokenOf(caster) }];
  if (fx.action) {
    const t = list[0]?.actor || caster;
    return [`<strong>${esc(t.name)}</strong>: ${await runAction(spell, caster, t, fx)}`];
  }
  const { headers } = readDescription(spell);
  const sr = /^yes/i.test(headers["spell resistance"] || "");
  if (fx.plan.alias) {
    const s = await R.lookupSpell(fx.plan.alias);
    if (!s) return [];
    return (await R.castAlias(caster, s, { name: spell.name, img: spell.img, level, dc: fx.dc, rounds: fx.rounds, targets: list, tags: ["spell"] }))?.lines || [];
  }
  const res = await R.resolvePlan(caster, fx.plan, list, { name: spell.name, img: spell.img, level, dc: fx.dc, sr, tags: ["spell"], viaSpell: true });
  return res.lines;
}

/** Apply the parsed effect of an infusion placed on an item. */
export async function applyGearInfusion(spell, caster, actor, item, statusId, fx, level) {
  if (!fx.own) return "";
  if (fx.action) return runAction(spell, caster, actor, { ...fx, level }, item);
  const { changes, extra, tempHp } = fx.plan;
  if (changes.length || hasExtra(extra)) await R.setSub(actor, `inf.${statusId}`, { name: spell.name, itemId: item.id, changes, extra });
  const bits = [...changes.map(describeChange), ...describeExtra(extra)];
  if (tempHp) { const n = await R.roll(tempHp); await R.giveTempHp(actor, spell.name, n); bits.push(`${n} temporary HP`); }
  return esc(bits.join(", "));
}

async function useStored(actor, key) {
  const fx = subState(actor).fx?.[key];
  const a = fx?.action;
  if (!a || !R.hasBuff(actor, fx.name)) return R.warn("That infusion has ended.");
  const rolls = [];
  if (a.type === "reroll") {
    let mod = 0;
    if (a.what === "attack roll") mod = int(bestAttack(actor)?.primaryBonus);
    else {
      const opts = a.what === "saving throw" ? Object.entries(R.SAVE_NAMES).map(([value, label]) => ({ value, label })) : SKILL_OPTIONS;
      const v = await promptFields(a.name, [{ name: "k", label: "Reroll", type: "select", options: opts }]);
      if (!v) return;
      mod = int(a.what === "saving throw" ? actor.system.attributes.savingThrows?.[v.k]?.total : actor.system.skills?.[v.k]?.total);
    }
    const r = await rollD20(mod);
    await R.removeBuff(actor, fx.name);
    return R.card(actor, a.name, [`Rerolled ${a.what}: <strong>${r.total}</strong>.`], [r]);
  }
  if (a.type === "store") {
    const s = await R.lookupSpell(a.spell);
    if (!s) return;
    const res = await R.castAlias(actor, s, { name: s.name, img: s.img, level: a.level, dc: 10 + int(s.system.spellLevel) + abilityMod(actor.system, "int"), tags: ["spell"] });
    if (!res) return;
    await R.removeBuff(actor, fx.name);
    return R.card(actor, a.name, res.lines, res.rolls);
  }
  if (a.type === "pool") {
    const t = R.targetList()[0];
    if (!t) return R.warn("Target a creature first.");
    if (R.distanceFt(actor, t.token) > a.range) return R.warn(`Out of range (${a.range} ft).`);
    const v = await promptFields(a.name, [{ name: "n", label: `Dice to release (1-${a.left})`, type: "number", value: a.left }]);
    if (!v) return;
    const n = clamp(int(v.n), 1, a.left);
    const res = await R.resolvePlan(actor, emptyPlan({ hostile: true, touch: "ranged", damage: { formula: `${n}d${a.die}`, type: a.damageType } }), [t], { name: a.name, level: a.level, dc: a.dc, rolls });
    if (a.left - n > 0) await R.setSub(actor, `fx.${key}.action.left`, a.left - n);
    else await R.removeBuff(actor, fx.name);
    return R.card(actor, a.name, [...res.lines, `${a.left - n} dice left.`], rolls);
  }
}
onChatAction("sub-infusion", async ({ uuid, key }) => {
  const actor = await R.actorFromUuid(uuid);
  if (actor?.isOwner) await useStored(actor, key);
});

/* ---------- crafting ---------- */

const setReserve = (actor, current) => {
  const a = actor.system.specialClasses.artificer;
  return actor.update({ "system.spellcasting.craftReserve": { level: a.level, current, max: a.craftReserveMax }, "system.rules.subsystems.art.retained": Math.max(0, current - a.craftReserveMax) });
};

async function umdCheck(actor) {
  const v = await promptFields("Use Magic Device", [
    { name: "task", label: "Task", type: "select", options: I.UMD_TASKS.map((t) => ({ value: t.key, label: t.label })) },
    { name: "cl", label: "Caster level", type: "number", value: I.artificerLevel(actor) },
    { name: "sl", label: "Spell level", type: "number", value: 1 },
  ]);
  if (!v) return;
  const t = I.UMD_TASKS.find((x) => x.key === v.task);
  const dc = t.dc(int(v.cl), int(v.sl));
  const r = await rollD20(I.umdBonus(actor));
  const fail = r.natural === 1 && r.total < dc ? " Natural 1: no retry for 24 hours." : "";
  await R.card(actor, "Use Magic Device", [`${t.label}: <strong>${r.total}</strong> vs DC ${dc}, ${r.total >= dc ? "success" : "failure"}.${fail}`], [r]);
}

async function knowledge(actor) {
  const r = await rollD20(I.artificerKnowledge(actor));
  await R.card(actor, "Artificer Knowledge", [`Check <strong>${r.total}</strong> vs DC 15: ${r.total >= 15 ? "detects whether the item has magic" : "learns nothing"}.`], [r]);
}

async function craft(actor) {
  const art = actor.system.specialClasses?.artificer;
  if (!art) return;
  const kinds = I.artificerCraftKinds(actor);
  const v = await promptFields("Create Magic Item", [
    { name: "name", label: "Item name" },
    { name: "kind", label: "Kind", type: "select", options: kinds.length ? kinds : ["scroll"] },
    { name: "sl", label: "Spell level", type: "number", value: 1 },
    { name: "cl", label: "Caster level", type: "number", value: art.itemCasterLevel },
    { name: "enh", label: "Enhancement (weapon/armor)", type: "number", value: 1 },
    { name: "price", label: "Market price (other kinds)", type: "number", value: 1000 },
    { name: "emulate", label: "Emulate a spell prerequisite (UMD)", type: "checkbox", value: true },
    { name: "pay", label: "Pay costs and add the item", type: "checkbox", value: false },
  ], { intro: `Craft reserve: ${art.craftReserve}. Item creation caster level up to ${art.itemCasterLevel}.` });
  if (!v) return;
  const cl = int(v.cl);
  if (cl > art.itemCasterLevel) return R.warn(`Your item creation caster level is at most ${art.itemCasterLevel}.`);
  const q = I.artificerQuote({ kind: v.kind, spellLevel: v.sl, casterLevel: cl, enhancement: v.enh, marketPriceGp: v.price }, art.craftReserve);
  if (!q.marketPriceGp) return R.warn("Enter a market price.");
  const lines = [`${esc(v.name || v.kind)}: market ${q.marketPriceGp} gp. Costs ${q.gold} gp and ${q.xp} XP (${q.fromReserve} from craft reserve, ${q.xpPaid} from XP) over ${q.days} day${q.days === 1 ? "" : "s"}.`];
  const rolls = [];
  if (v.emulate) {
    const r = await rollD20(I.umdBonus(actor));
    rolls.push(r);
    const dc = I.emulateDc(cl);
    lines.push(`Emulating the spell: Use Magic Device <strong>${r.total}</strong> vs DC ${dc}, ${r.total >= dc ? "success" : "failure"}.`);
    if (r.total < dc) return R.card(actor, "Create Magic Item", lines, rolls);
  }
  if (v.pay) {
    const wallet = subtractCpFromActorCurrency(actor, gpToCp(q.gold));
    if (!wallet) return R.warn(`You need ${q.gold} gp.`);
    const xp = int(actor.system.details?.level?.xp);
    if (q.xpPaid > xp) return R.warn(`You need ${q.xpPaid} more XP.`);
    await actor.update({ "system.currency": wallet, ...(q.xpPaid ? { "system.details.level.xp": xp - q.xpPaid } : {}) });
    if (q.fromReserve) await setReserve(actor, q.reserveLeft);
    const charged = v.kind === "wand" || v.kind === "staff";
    const consumable = charged || v.kind === "scroll" || v.kind === "potion";
    const type = consumable ? "consumable" : v.kind === "weapon" || v.kind === "armor" ? v.kind : "equipment";
    await actor.createEmbeddedDocuments("Item", [{
      name: v.name || `Crafted ${v.kind}`, type,
      system: { price: q.marketPriceGp, quantity: 1, magic: true, casterLevel: cl, description: `<p>Crafted by ${esc(actor.name)} at caster level ${cl}.</p>`, ...(charged ? { charges: { value: 50, max: 50 } } : {}), ...(type === "weapon" || type === "armor" ? { enhancement: clamp(int(v.enh), 0, 5) } : {}) },
    }]);
    lines.push("Costs paid and item added to inventory.");
  }
  await R.card(actor, "Create Magic Item", lines, rolls);
}

async function retainEssence(actor) {
  const art = actor.system.specialClasses?.artificer;
  const list = itemsOf(actor).filter((i) => ["weapon", "armor", "equipment", "consumable"].includes(i.type) && Number(i.system?.price) >= 25 && (i.system.magic || int(i.system.enhancement) || itemUsesCharges(i) || i.type === "consumable"));
  if (!list.length) return R.warn("No priced magic items in inventory.");
  const v = await promptFields("Retain Essence", [{ name: "id", label: "Item to drain", type: "select", options: list.map((i) => ({ value: i.id, label: `${i.name} (+${I.retainedEssence(i.system.price)})` })) }], { intro: "The item is destroyed.", okLabel: "Drain" });
  const item = v && actor.items.get(v.id);
  if (!item) return;
  const n = I.retainedEssence(item.system.price);
  const name = item.name;
  await item.delete();
  await setReserve(actor, art.craftReserve + n);
  await R.card(actor, "Retain Essence", [`${esc(name)} is drained for ${n} craft reserve.`]);
}

export function renderArtificerPanel(actor, root) {
  const stored = Object.entries(subState(actor).fx || {}).filter(([, f]) => f?.action && R.hasBuff(actor, f.name));
  const useButtons = stored.map(([key, f]) => ({ label: `Use ${f.name}${f.action.left ? ` (${f.action.left}d${f.action.die})` : f.action.spell ? ` (${f.action.spell})` : ""}`, onClick: () => useStored(actor, key) }));
  const level = I.artificerLevel(actor);
  if (!level) {
    if (useButtons.length) addSheetPanel(root, ["combat", "main"], "sub-infusions", "Stored Infusions", useButtons);
    return;
  }
  const art = actor.system.specialClasses?.artificer || {};
  const buttons = [
    { label: "Create item", onClick: () => craft(actor) },
    { label: "Use Magic Device", onClick: () => umdCheck(actor) },
    { label: "Artificer knowledge", onClick: () => knowledge(actor) },
    ...(level >= 5 ? [{ label: "Retain essence", onClick: () => retainEssence(actor) }] : []),
    ...useButtons,
  ];
  addSheetPanel(root, R.classTab(actor, /^artificer/i), "sub-artificer", "Artificer Crafting", buttons,
    `<p>Craft reserve ${int(art.craftReserve)}. Item creation caster level ${level + 2}. UMD ${I.umdBonus(actor) >= 0 ? "+" : ""}${I.umdBonus(actor)} (includes +2). Can craft: ${I.artificerCraftKinds(actor).join(", ")}.</p>`, { top: true });
}
