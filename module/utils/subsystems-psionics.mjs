/**
 * Psionics in play: manifesting, focus, mind blade, psicrystal.
 */

import {
  esc, rollD20, rollSave, promptFields, confirmDialog, updateAnyActor, applyCondition, addSheetPanel,
  registerGmAction, runGmAction, monsterData, createActorFor, placeTokenNear, findCompendiumDoc, chatButton, onChatAction,
} from "./rules-actions.mjs";
import { quickAttack, bestAttack, usableAttacks } from "./quick-attack.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import {
  int, clamp, slug, SUB, subState, change, emptyPlan, hasEffect, describePlan, describeChange, addToFormula, skillLabel,
  ABILITY_LABELS, SKILL_OPTIONS, itemsOf, hasItem, actorCtx as ctxOf,
} from "../helpers/subsystems-effects.mjs";
import { isPower, powerInfo, powerPlan, powerCost, augmentsFor, applyAugments } from "../helpers/subsystems-powers.mjs";
import * as P from "../helpers/subsystems-psionics.mjs";
import { parseSpellRangeFt } from "../helpers/spell-range.mjs";
import { creatureTags } from "../helpers/rules-shared.mjs";
import * as R from "./subsystems-runtime.mjs";

const { card, warn, roll } = R;
const setPsi = (actor, key, value) => R.setSub(actor, `psi.${key}`, value);

/* ---------- power points ---------- */

registerGmAction("sub-pp", async ({ uuid, delta }) => {
  const actor = await R.actorFromUuid(uuid);
  if (!actor) return { ok: false };
  const before = P.ppNow(actor);
  const after = clamp(before + int(delta), 0, Math.max(P.ppMax(actor), before));
  await actor.update({ "system.spellcasting.powerPointsCurrent": after });
  return { ok: true, delta: after - before };
});
export async function adjustPP(actor, delta) {
  const before = P.ppNow(actor);
  const after = clamp(before + int(delta), 0, Math.max(P.ppMax(actor), before));
  if (after === before) return 0;
  if (actor.isOwner || game.user?.isGM) await actor.update({ "system.spellcasting.powerPointsCurrent": after });
  else await runGmAction("sub-pp", { uuid: actor.uuid, delta });
  return after - before;
}

/* ---------- focus ---------- */

export async function gainFocus(actor, { take10 = false } = {}) {
  const bonus = P.focusCheckBonus(actor);
  const r = take10 ? { total: 10 + bonus } : await rollD20(bonus);
  const ok = r.total >= 20;
  if (ok) await setPsi(actor, "focused", true);
  await card(actor, "Psionic Focus", [`Concentration ${take10 ? "(take 10) " : ""}<strong>${r.total}</strong> vs DC 20 (${P.focusAction(actor)}): ${ok ? "<strong>psionically focused</strong>." : "failed."}`], take10 ? [] : [r]);
}
export const expendFocus = (actor) => setPsi(actor, "focused", false);

async function useFocusFeat(actor, f) {
  if (!P.isFocused(actor)) return warn("You are not psionically focused.");
  if (f.skill) {
    await expendFocus(actor);
    const r = await rollD20(int(actor.system.skills?.[f.skill]?.total) + f.bonus);
    return card(actor, f.feat, [`${skillLabel(f.skill)} check <strong>${r.total}</strong> (+${f.bonus}, focus expended).`], [r]);
  }
  const t = R.targetList()[0];
  if (!t) return warn("Target a creature first.");
  const list = usableAttacks(actor).filter((a) => scopeFits(f.scope, a, actor));
  const attack = list.sort((a, b) => (a.isUnarmedFallback ? 1 : 0) - (b.isUnarmedFallback ? 1 : 0) || b.primaryBonus - a.primaryBonus)[0];
  if (!attack) return warn(`No suitable attack for ${f.feat}.`);
  await expendFocus(actor);
  const derived = { ...attack.derived, extraDamage: [...(attack.derived?.extraDamage || [])] };
  if (f.dice) derived.extraDamage.push({ formula: f.dice, type: "", label: f.feat });
  if (f.key === "aligned") derived.bypass = [...(derived.bypass || []), ...creatureTags(actor).filter((x) => ["good", "evil", "lawful", "chaotic"].includes(x))];
  const res = await quickAttack(actor, t.actor, { ...attack, derived }, { acMode: f.touch ? "touch" : "auto" });
  const lines = [res.text];
  if (f.wound && res.hit) {
    const w = await R.resolvePlan(actor, emptyPlan({ hostile: true, ability: [{ ability: "con", formula: "1" }] }), [t], { name: f.feat, rolls: res.rolls });
    lines.push(...w.lines);
  }
  lines.push("Psionic focus expended.");
  await card(actor, f.feat, lines, res.rolls);
}

function scopeFits(scope, attack, actor) {
  if (!scope) return true;
  const item = actor.items.get?.(attack.itemId || attack.id);
  const s = item?.system || {};
  const natural = Boolean(attack.isUnarmedFallback || s.natural || s.weaponType === "natural" || s.weaponType === "unarmed" || /unarmed/i.test(attack.name));
  const ranged = Boolean(attack.mode?.isRanged);
  return scope === "ranged" ? ranged : scope === "natural" ? natural && !ranged : !natural && !ranged;
}

/* ---------- manifesting ---------- */

function planOpts(actor, m, more) {
  const hp = actor.system.attributes?.hp || {};
  const c = ctxOf(actor.system, m.level);
  return { ml: m.level, mod: m.mod, dc: m.dc, mods: c.mods, landSpeed: c.landSpeed, size: actor.system.traits?.effectiveSize || actor.system.traits?.size || "med", wounds: Math.max(0, int(hp.max) - int(hp.value)), ...more };
}

export async function manifestPower(actor, item, opts = {}) {
  const info = powerInfo(item);
  const m = P.manifesterFor(actor, info);
  m.level += int(opts.mlBonus);
  m.dc += int(opts.dcBonus);
  const aug = augmentsFor(info);
  const targets0 = opts.targets ?? R.targetList();
  const base = powerPlan(item, planOpts(actor, m, { count: targets0.length }));
  const focused = P.isFocused(actor);
  const metas = focused ? P.knownMetapsionics(actor).filter((x) => !x.fits || x.fits(base)) : [];
  const focusOpts = focused ? P.manifestFocusOptions(actor) : [];
  const wilder = /wilder/i.test(m.className) || !m.className ? P.wilderOf(actor) : P.wilderStats(0);
  const oc = hasItem(actor, /^overchannel$/i, ["feat"]) ? P.overchannelMax(m.level) : 0;
  const cost0 = powerCost(m.powerLevel);
  const avail = opts.free ? 999 : P.ppNow(actor);
  if (cost0 > avail) return warn(`${item.name} costs ${cost0} power points; you have ${avail}.`);
  if (m.score < 10 + m.powerLevel && !(await confirmDialog(item.name, `<p>${ABILITY_LABELS[m.ability]} ${m.score} is too low to manifest a level ${m.powerLevel} power. Manifest anyway?</p>`))) return;

  const room = Math.max(0, Math.min(m.level + Math.max(wilder.surge, oc), avail + wilder.surge) - cost0);
  const fields = [];
  for (const c of base.choices || []) fields.push({ name: "choice", label: c.label, type: "select", options: c.options });
  for (const o of aug.options) {
    const maxN = Math.floor(room / o.cost);
    if (maxN < 1) continue;
    const label = `${o.text.charAt(0).toUpperCase()}${o.text.slice(1, 110)}`;
    if (o.repeat) fields.push({ name: o.id, label, type: "select", value: 0, options: Array.from({ length: Math.min(maxN, 30) + 1 }, (_, n) => ({ value: n, label: n ? `+${n * o.cost} PP (x${n})` : "No augmentation" })) });
    else fields.push({ name: o.id, label: `${label} (+${o.cost} PP)`, type: "checkbox" });
  }
  if (wilder.surge) fields.push({ name: "surge", label: "Wild surge (free augmentation)", type: "select", value: 0, options: Array.from({ length: wilder.surge + 1 }, (_, n) => ({ value: n, label: n ? `+${n} (${P.enervationChance(n)}% enervation)` : "None" })) });
  if (oc) fields.push({ name: "oc", label: "Overchannel", type: "select", value: 0, options: Array.from({ length: oc + 1 }, (_, n) => ({ value: n, label: n ? `+${n} (take ${P.overchannelDamage(n)})` : "None" })) });
  for (const x of metas) if (x.cost <= room) fields.push({ name: `m_${x.key}`, label: `${x.feat} (+${x.cost} PP)`, type: "checkbox" });
  if (focusOpts.length) fields.push({ name: "focus", label: "Expend focus", type: "select", value: "", options: [{ value: "", label: "Keep focus" }, ...focusOpts.map((f) => ({ value: f.key, label: f.label }))] });
  const crystal = crystalOf(actor);
  if (crystal && base.self) fields.push({ name: "share", label: "Share with psicrystal", type: "checkbox" });

  let v = {};
  let chosen = [];
  let price;
  for (;;) {
    if (fields.length && !opts.quick) {
      v = await promptFields(item.name, fields.map((f) => ({ ...f, value: v[f.name] ?? f.value })), {
        intro: `Cost <strong>${cost0}</strong> PP. You have ${avail}. Manifester level ${m.level} (spend up to ${m.level} on one power). Save DC ${m.dc}.${hasEffect(base) ? `<br>${esc(describePlan(base))}` : ""}`,
        okLabel: "Manifest",
      });
      if (!v) return;
    }
    chosen = metas.filter((x) => v[`m_${x.key}`]);
    const a = applyAugments(aug, v);
    price = P.manifestCost({ powerLevel: m.powerLevel, ml: m.level, augment: a.spent, meta: chosen, surge: int(v.surge), overchannel: int(v.oc), available: avail, focused, needsFocus: Boolean(v.focus) });
    if (price.ok) break;
    if (!fields.length || opts.quick) {
      if (cost0 > m.level && (await confirmDialog(item.name, `<p>${esc(price.error)} Manifest anyway?</p>`))) break;
      if (cost0 <= m.level) warn(price.error);
      return;
    }
    warn(price.error);
  }

  const meta = Object.fromEntries(chosen.map((x) => [x.key, true]));
  const fo = focusOpts.find((f) => f.key === v.focus) || {};
  const ml = price.effective;
  const dc0 = m.dc + int(fo.dc);
  const build = (more = {}) => powerPlan(item, planOpts(actor, m, { ml, dc: dc0, steps: v, choice: v.choice || "", count: targets0.length, ...meta, ...more }));
  let plan = build();
  let range = plan.range;
  if (meta.enlarge) {
    const ft = parseSpellRangeFt(range, ml).feet;
    if (Number.isFinite(ft)) range = `${ft * 2} ft.`;
  }
  const special = plan.special && plan.specialOnly;
  let picked = { targets: targets0, area: null };
  if (!special || ["dispel", "maneuver", "link", "attack"].includes(plan.special)) {
    picked = await R.chooseTargets(actor, plan, { name: item.name, range, area: plan.area, level: ml, targets: targets0, max: meta.split ? 2 : plan.maxTargets || 0, square: opts.square, wrap: opts.wrap, forceArea: Boolean(opts.wrap && plan.area) });
    if (!picked) return;
  }
  if (plan.enemiesOnly) {
    const disp = R.tokenOf(actor)?.document?.disposition;
    if (picked.area && disp) picked.targets = picked.targets.filter((t) => t.token?.document?.disposition !== disp);
  }
  if (picked.targets.length > 1 && picked.targets.length !== targets0.length) plan = build({ count: picked.targets.length });
  const dc = dc0 + plan.dcMod;
  if (plan.damage) {
    const near = !picked.targets[0] || R.distanceFt(actor, picked.targets[0].token || picked.targets[0].actor) <= 30;
    const extra = P.powerDamageBonus(actor, plan, { spec: fo.spec, mod: m.mod, near });
    if (extra) plan.damage = { ...plan.damage, formula: addToFormula(plan.damage.formula, extra) };
  }

  const rolls = [];
  const lines = [];
  let paid = opts.free ? 0 : price.paid;
  let failed = false;
  // Extra costs imposed by others.
  let tax = 0;
  if (info.discipline === "telepathy") {
    for (const t of picked.targets) {
      if (t.actor.uuid === actor.uuid) continue;
      const vm = P.wilderOf(t.actor).volatile;
      if (vm) { tax += vm; lines.push(`${esc(t.actor.name)}'s volatile mind costs ${vm} extra PP.`); }
      const trap = t.actor.system.attributes?.subsystems?.mindTrap;
      if (trap) { const n = await roll(trap, rolls); tax += n; lines.push(`Mind trap drains ${n} PP.`); }
    }
  }
  const cat = actor.system.attributes?.subsystems?.catapsi;
  if (cat) {
    const s = await rollSave(actor, "will", int(cat.dc) || 15);
    rolls.push(s);
    lines.push(`Catapsi: ${s.text}`);
    if (!s.success) tax += int(cat.cost) || 4;
  }
  if (tax && !opts.free) {
    if (paid + tax > avail) { failed = true; lines.push("Not enough power points remain; the power fails."); }
    paid = Math.min(avail, paid + tax);
  }
  if (paid) await adjustPP(actor, -paid);
  if (chosen.length || v.focus) await expendFocus(actor);

  lines.unshift(`Level ${m.powerLevel} ${esc(info.discipline || "power")}, manifester level ${ml}. Spent <strong>${paid}</strong> PP (${P.ppNow(actor)} left).`);
  if (plan.aug.spent) lines.push(`Augmented with ${plan.aug.spent} PP.`);
  if (int(v.surge)) lines.push(`Wild surge +${int(v.surge)}.`);
  if (chosen.length) lines.push(`${chosen.map((x) => x.feat).join(", ")}. ${chosen.map((x) => x.note || "").join(" ")}`);
  if (plan.aug.action) lines.push(`Manifested as a ${plan.aug.action} action.`);
  if (plan.hostile && plan.save.ability) lines.push(`${R.SAVE_NAMES[plan.save.ability]} DC <strong>${dc}</strong> (${plan.save.kind}).`);

  const defensive = actor.system.attributes?.combat?.castDefensively;
  if (!failed && (defensive === true || defensive === "true")) {
    const r = await rollD20(int(actor.system.skills?.con?.total) + (hasItem(actor, /^combat manifestation$/i, ["feat"]) ? 4 : 0));
    rolls.push(r);
    failed = r.total < 15 + m.powerLevel;
    lines.push(`Defensive manifesting: <strong>${r.total}</strong> vs DC ${15 + m.powerLevel}, ${failed ? "power lost" : "success"}.`);
  }

  if (!failed) {
    const ctx = { name: item.name, img: item.img, level: ml, dc, sr: info.sr, srBonus: R.penetrationBonus(actor) + plan.pen + int(fo.pen), srLabel: "power resistance", tags: ["spell", "power", info.discipline].filter(Boolean), viaSpell: true, rolls, range, choice: v.choice, spent: price.total };
    if (v.share && crystal) picked.targets = [...picked.targets, { actor: crystal, token: R.tokenOf(crystal) }];
    if (picked.area) {
      lines.push(`Area: ${esc(picked.area.spec.label)}, ${picked.targets.length} creature(s).`);
      if (plan.rounds > 0 && !plan.self) await R.drawPersistentArea(actor, item, picked.area, plan.rounds);
    }
    if (plan.useShared) {
      const { applySpellAutomation } = await import("../hooks/spell-automation.mjs");
      const res = await applySpellAutomation({ spell: item, caster: actor, casterToken: R.tokenOf(actor), targets: picked.targets, casterLevel: ml, saveDc: dc, hasArea: Boolean(picked.area) });
      lines.push(...res.lines);
      rolls.push(...res.rolls);
    } else if (plan.alias && (await R.lookupSpell(plan.alias))) {
      const res = await R.castAlias(actor, await R.lookupSpell(plan.alias), { ...ctx, targets: targets0 });
      if (res) { lines.push(...res.lines); rolls.push(...res.rolls); }
    } else if (!hasEffect(plan)) {
      lines.push(...plan.notes.map(esc));
      lines.push(`<div><details><summary>Power description</summary><p>${esc(info.text)}</p></details></div>`);
    } else {
      const run = async (p, list) => {
        const res = await R.resolvePlan(actor, p, list, ctx);
        lines.push(...res.lines);
        for (const g of p.extra?.grant || []) await grantWeapon(actor, g, item.name);
        return res;
      };
      await run(plan, picked.targets);
      if (meta.twin) { lines.push("<strong>Twinned:</strong>"); await run(plan, picked.targets); }
      if (meta.chain && picked.targets[0] && plan.damage) {
        const first = picked.targets[0];
        const others = R.nearby(first.token || first.actor, 30, "enemies", actor).slice(0, Math.min(20, ml));
        if (others.length) {
          lines.push("<strong>Chained:</strong>");
          const half = emptyPlan({ hostile: true, damage: { ...plan.damage, formula: `floor((${plan.damage.formula}) / 2)` }, save: plan.save.ability ? plan.save : { ability: "ref", kind: "half" } });
          await run(half, others);
        }
      }
    }
    if (info.xp) lines.push(`Costs ${info.xp} XP.`);
  }

  if (int(v.oc) && !(fo.talented && m.powerLevel <= 3)) {
    const n = await roll(P.overchannelDamage(v.oc), rolls);
    await applyDamageToTarget(actor, { amount: n, attackName: "Overchannel" });
    lines.push(`Overchannel: ${esc(actor.name)} takes ${n} damage.`);
  }
  if (int(v.surge)) {
    const chance = P.enervationChance(v.surge);
    const r = await roll("1d100", rolls);
    if (r <= chance) {
      await applyCondition(actor, "dazed", 1);
      const lost = -(await adjustPP(actor, -wilder.level));
      lines.push(`<strong>Psychic enervation</strong> (${r} on d100, ${chance}%): dazed until the end of your next turn and lose ${lost} PP.`);
    } else {
      lines.push(`No enervation (${r} on d100, ${chance}%).`);
      if (wilder.euphoria) {
        const e = wilder.euphoria;
        lines.push(`Surging euphoria: ${await R.applyBuff(actor, "Surging Euphoria", { changes: ["attack", "damage", "saves"].map((k) => change(k, e, "morale")), rounds: int(v.surge) })}`);
      }
    }
  }
  return card(actor, item.name, lines, rolls);
}

/* ---------- granted weapons ---------- */

export async function grantWeapon(actor, g, buffName) {
  if (!actor.isOwner) return;
  const old = itemsOf(actor).filter((i) => i.flags?.["cts-dnd-35"]?.subGrant?.buff === buffName).map((i) => i.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  await actor.createEmbeddedDocuments("Item", [{
    name: g.name, type: "weapon", img: "icons/svg/combat.svg",
    system: {
      description: `<p>Granted by ${esc(buffName)}.${g.count > 1 ? ` ${g.count} attacks.` : ""}</p>`,
      quantity: 1, weight: 0, price: 0, equipped: true, proficient: true,
      weaponType: g.manufactured ? "martial" : "natural", natural: !g.manufactured, secondary: Boolean(g.secondary),
      weaponSubtype: g.ranged ? "ranged" : g.touch ? "touch" : "melee", spellLike: Boolean(g.spellLike),
      damageFormula: g.damage, damageType: g.type || "", damage: { parts: [[g.damage, g.type || ""]] },
      damageSize: actor.system.traits?.size || "med", weaponSize: actor.system.traits?.size || "med",
      enhancement: int(g.enhancement), critRange: g.crit || 20, critMultiplier: g.mult || 2,
    },
    flags: { "cts-dnd-35": { subGrant: { buff: buffName, count: g.count || 1, extra: g.extra || "", extraType: g.extraType || "" } } },
  }]);
}

/* ---------- special powers ---------- */

const S = R.registerSpecial;
S("bestow", async ({ target, plan }) => {
  if (!P.ppMax(target)) return "has no power point reserve";
  return `gains ${await adjustPP(target, plan.amount)} power points`;
});
S("leech", async ({ caster, target, plan, rolls }) => {
  if (!P.ppNow(target)) {
    if (!plan.fallback) return "no power points to drain";
    await updateAnyActor(target, { [`system.abilities.${plan.fallback}.damage`]: int(target.system.abilities?.[plan.fallback]?.damage) + 2 });
    return `2 ${ABILITY_LABELS[plan.fallback]} damage`;
  }
  const n = -(await adjustPP(target, -(await roll(plan.amount, rolls))));
  const gain = plan.gain ? await adjustPP(caster, plan.gain) : 0;
  return `loses ${n} power points${gain ? `, ${esc(caster.name)} gains ${gain}` : ""}`;
});
S("purify", async ({ target, plan, ctx }) => {
  const k = ABILITY_LABELS[ctx.choice] ? ctx.choice : "str";
  const d = int(target.system.abilities?.[k]?.damage);
  const n = Math.min(d, plan.amount);
  if (n) await updateAnyActor(target, { [`system.abilities.${k}.damage`]: d - n });
  return n ? `${n} ${ABILITY_LABELS[k]} restored` : `no ${ABILITY_LABELS[k]} damage to restore`;
});
S("check", async ({ caster, plan, ctx, rolls }) => {
  const k = ctx.choice || "kar";
  const r = await rollD20(int(caster.system.skills?.[k]?.total) + plan.bonus);
  rolls.push(r);
  return `${skillLabel(k)} check: <strong>${r.total}</strong>`;
});
S("chance", async ({ plan, rolls }) => {
  const r = await roll("1d100", rolls);
  return `Rolled ${r} (${plan.amount}%): ${r <= plan.amount ? "a useful answer" : "no useful answer"}.`;
});
S("reroll", async ({ rolls }) => {
  const r = await rollD20(0);
  rolls.push(r);
  return `Reroll: d20 shows <strong>${r.total}</strong>.`;
});
S("attack", async ({ caster, targets, rolls }) => {
  if (!targets[0]) return "You gain an extra attack of opportunity.";
  const res = await quickAttack(caster, targets[0].actor, bestAttack(caster, { meleeOnly: true }));
  rolls.push(...res.rolls);
  return res.text;
});
S("selfHarm", async ({ target, rolls }) => {
  const res = await quickAttack(target, target, bestAttack(target, { meleeOnly: true }));
  rolls.push(...res.rolls);
  return res.text;
});
S("maneuver", async ({ targets, plan, rolls }) => {
  const r = await rollD20(plan.amount);
  rolls.push(r);
  const t = targets[0]?.actor;
  if (!t) return `Maneuver check: <strong>${r.total}</strong>.`;
  const o = await rollD20(int(t.system.attributes?.grapple?.total));
  rolls.push(o);
  return `Maneuver check <strong>${r.total}</strong> vs ${esc(t.name)}'s ${o.total}: ${r.total > o.total ? "success" : "failure"}.`;
});
S("transfer", async ({ caster, target, plan, rolls }) => {
  const n = await R.heal(target, await roll(plan.amount, rolls));
  const cost = Math.floor(n / 2);
  if (cost) await applyDamageToTarget(caster, { amount: cost, attackName: "Empathic Transfer" });
  return `healed ${n}; ${esc(caster.name)} takes ${cost}`;
});
async function dropTo(target, hp, caster, label) {
  const h = target.system.attributes?.hp || {};
  const amt = int(h.value) - hp + int(h.temp) + int(h.tempSourcesSum);
  if (amt > 0) await applyDamageToTarget(target, { amount: amt, sourceActorName: caster.name, attackName: label });
}
S("crush", async ({ caster, target }) => { await dropTo(target, -1, caster, "Psychic Crush"); return "collapses at -1 hp"; });
S("breath", async ({ caster, target, ctx, rolls }) => {
  const s = await rollSave(target, "fort", ctx.dc);
  rolls.push(s);
  if (s.success) return `cannot breathe (${s.text})`;
  await dropTo(target, 0, caster, "Crisis of Breath");
  return `${s.text}; drops to 0 hp`;
});
registerGmAction("sub-revive", async ({ uuid }) => {
  const a = await R.actorFromUuid(uuid);
  if (!a) return { ok: false };
  await a.update({ "system.attributes.hp.value": -1, "system.details.status.conditions.dead": false, "system.details.status.conditions.dying": false });
  return { ok: true };
});
S("revive", async ({ target }) => { await runGmAction("sub-revive", { uuid: target.uuid }); return "returns to life at -1 hp"; });

async function dispelOn(target, bonus, rolls, only, tally = null) {
  const buffs = itemsOf(target).filter((i) => i.type === "buff" && i.flags?.["cts-dnd-35"]?.spellAutomation && (!only || new RegExp(only, "i").test(i.name)));
  if (!buffs.length) return "no ongoing effects";
  const r = await rollD20(bonus);
  rolls.push(r);
  const buffer = int(target.system.attributes?.subsystems?.dispelBuffer);
  const ended = [];
  for (const b of buffs) {
    const meta = b.flags["cts-dnd-35"].spellAutomation;
    const src = meta.casterActorUuid ? await R.actorFromUuid(meta.casterActorUuid) : null;
    const cl = int(subState(target).fx?.[slug(b.name)]?.cl) || Math.max(1, ...(src?.system?.spellcasting?.summary || []).map((x) => int(x.casterLevel)), src ? P.manifesters(src)[0]?.level || 0 : 0);
    if (r.total >= 11 + cl + buffer) {
      await R.removeBuff(target, b.name);
      ended.push(b.name);
      if (tally) tally.levels += clamp(int(meta.spellLevel ?? meta.level) || Math.ceil(cl / 2), 1, 9);
    }
  }
  return `dispel check ${r.total}: ${ended.length ? `ended ${esc(ended.join(", "))}` : "nothing dispelled"}`;
}
S("dispel", async ({ caster, target, targets, plan, ctx, rolls }) => {
  if (target) return dispelOn(target, plan.amount, rolls, plan.onlyBuff);
  if (!targets?.length) {
    const r = await rollD20(plan.amount);
    rolls.push(r);
    return `Dispel check: <strong>${r.total}</strong> (DC 11 + manifester level).`;
  }
  const out = [];
  const tally = { levels: 0 };
  for (const t of targets) {
    const before = tally.levels;
    out.push(`<strong>${esc(t.actor.name)}</strong>: ${await dispelOn(t.actor, plan.amount, rolls, null, tally)}`);
    const burn = (tally.levels - before) * int(plan.burn);
    if (burn > 0) out.push(`${esc(t.actor.name)} takes ${(await R.hurt(t.actor, burn, { source: caster, label: ctx.name })).amount} damage.`);
  }
  if (plan.devour && tally.levels) {
    const n = plan.devour * tally.levels;
    await R.giveTempHp(caster, ctx.name, n);
    out.push(`${esc(caster.name)} gains ${n} temporary HP.`);
  }
  return out;
});

S("link", async ({ caster, targets, plan, ctx, rolls }) => {
  const out = [];
  const kept = [];
  for (const t of targets.filter((x) => x.actor.uuid !== caster.uuid)) {
    if (plan.hostile) {
      const r = await R.checkResistance(caster, t.actor, { level: ctx.level, bonus: ctx.srBonus, label: ctx.srLabel, rolls });
      if (r.text) out.push(r.text);
      if (!r.ok) continue;
      const s = await rollSave(t.actor, plan.save.ability || "fort", ctx.dc, 0, ctx.tags);
      rolls.push(s);
      out.push(`<strong>${esc(t.actor.name)}</strong>: ${s.text}`);
      if (s.success) continue;
    }
    kept.push(t.actor);
  }
  const opts = { rounds: plan.rounds, caster, img: ctx.img };
  if (plan.linkMode === "fate") {
    if (kept.length < 2) return [...out, "Both creatures must fail their saves."];
    await R.applyBuff(kept[0], ctx.name, { ...opts, extra: { link: { to: [kept[1].uuid], share: 1 } }, description: `Linked to ${kept[1].name}` });
    await R.applyBuff(kept[1], ctx.name, { ...opts, extra: { link: { to: [kept[0].uuid], share: 1 } }, description: `Linked to ${kept[0].name}` });
    return [...out, `${esc(kept[0].name)} and ${esc(kept[1].name)} share all damage.`];
  }
  if (!kept.length) return [...out, "No creature linked."];
  const share = plan.linkMode === "share";
  await R.applyBuff(caster, ctx.name, { ...opts, extra: { link: { to: kept.map((k) => k.uuid), share: share ? 0.5 : 1, split: share } }, description: `Linked to ${kept.map((k) => k.name).join(", ")}` });
  return [...out, share ? `Half of the damage ${esc(caster.name)} takes goes to ${esc(kept[0].name)}.` : `${kept.length} creature(s) share ${esc(caster.name)}'s damage.`];
});

registerGmAction("sub-move", async ({ moves }) => {
  for (const m of moves) {
    const doc = await fromUuid(m.uuid);
    if (doc) await doc.update({ x: m.x, y: m.y }, { teleport: true, animate: false });
  }
  return { ok: true };
});
S("swap", async ({ caster, targets }) => {
  const toks = targets.map((t) => t.token).filter(Boolean);
  if (toks.length === 1 && R.tokenOf(caster)) toks.unshift(R.tokenOf(caster));
  if (toks.length < 2) return "Target an ally to swap places with.";
  const [a, b] = toks.map((t) => t.document);
  await runGmAction("sub-move", { moves: [{ uuid: a.uuid, x: b.x, y: b.y }, { uuid: b.uuid, x: a.x, y: a.y }] });
  return `${esc(a.name)} and ${esc(b.name)} swap places.`;
});
S("teleport", async ({ caster, ctx }) => {
  const tok = R.tokenOf(caster);
  const ft = parseSpellRangeFt(ctx.range, ctx.level).feet;
  if (!tok || !globalThis.canvas?.ready) return `You teleport up to ${ft} ft.`;
  const A = await import("../hooks/spell-areas.mjs");
  const pick = await A.pickSpellSquare({ spellName: ctx.name, casterToken: tok, rangeFt: Number.isFinite(ft) ? ft : null });
  const sq = pick?.origin ?? pick;
  if (sq?.gx == null) return `You teleport up to ${ft} ft.`;
  const g = canvas.grid.size;
  await runGmAction("sub-move", { moves: [{ uuid: tok.document.uuid, x: sq.gx * g, y: sq.gy * g }] });
  return `${esc(caster.name)} teleports.`;
});

S("construct", async ({ caster, plan, ctx }) => {
  const n = plan.constructLevel;
  const ord = `${n}${["th", "st", "nd", "rd"][n] || "th"}`;
  const data = await monsterData(`${ord}-Level Astral Construct`);
  if (!data) return `A ${ord}-level astral construct appears for ${plan.rounds} rounds.`;
  data.name = `${ord}-Level Astral Construct (${caster.name})`;
  data.system.rules = { ...(data.system.rules || {}), subsystems: { summon: { owner: caster.uuid, rounds: plan.rounds } } };
  if (hasItem(caster, /^boost construct$/i, ["feat"])) data.items = [...(data.items || []), { name: "Boost Construct", type: "feature", system: { changes: [change("str", 2), change("hp", 10)] } }];
  const res = await createActorFor(data, { folder: "Summons" });
  if (!res?.ok) return `Could not create the construct: ${esc(res?.error || "")}`;
  const disp = R.tokenOf(caster)?.document?.disposition;
  if (globalThis.canvas?.scene) await placeTokenNear(res.id, caster, disp != null ? { disposition: disp } : {});
  return `A ${ord}-level astral construct appears for ${plan.rounds} rounds. ${chatButton("sub-dismiss", "Dismiss", { id: res.id })}`;
});
registerGmAction("sub-dismiss", async ({ id }, sender) => {
  const a = game.actors.get(id);
  if (!a || !subState(a).summon) return { ok: false };
  if (!sender.isGM && !a.testUserPermission(sender, "OWNER")) return { ok: false };
  await a.delete();
  return { ok: true };
});
onChatAction("sub-dismiss", async ({ id }) => { await runGmAction("sub-dismiss", { id }); });

S("callWeapon", async ({ caster, plan, ctx }) => {
  const doc = await findCompendiumDoc(ctx.choice || "Longsword", { pack: "cts-dnd-35.srd-equipment" });
  if (!doc) return "A weapon appears in your hand.";
  const data = doc.toObject();
  delete data._id;
  data.name = `${data.name} (called)`;
  data.system.enhancement = Math.max(int(data.system.enhancement), plan.amount);
  data.system.weight = 0;
  data.system.price = 0;
  data.system.equipped = true;
  data.flags = { "cts-dnd-35": { subGrant: { buff: ctx.name } } };
  await R.applyBuff(caster, ctx.name, { rounds: plan.rounds, description: `Holding a called ${doc.name}` });
  await caster.createEmbeddedDocuments("Item", [data]);
  return `${plan.amount ? `+${plan.amount} ` : ""}${esc(doc.name)} appears in hand.`;
});

/* ---------- mind blade ---------- */

export async function formBlade(actor, cfg = P.psiState(actor).blade || {}) {
  const level = P.soulknifeLevel(actor);
  const old = itemsOf(actor).filter((i) => i.flags?.["cts-dnd-35"]?.mindBlade).map((i) => i.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  await actor.createEmbeddedDocuments("Item", P.mindBladeItems(level, cfg, actor.system.traits?.size || "med"));
}

async function configureBlade(actor) {
  const cfg = P.psiState(actor).blade || {};
  const b = P.mindBlade(P.soulknifeLevel(actor), cfg);
  const fields = [];
  if (b.canShape) fields.push({ name: "shape", label: "Shape", type: "select", value: b.shapeKey, options: Object.entries(P.BLADE_SHAPES).map(([value, s]) => ({ value, label: `${s.label} (${s.damage})` })) });
  const keys = Object.keys(P.BLADE_ABILITIES).filter((k) => P.BLADE_ABILITIES[k] <= b.budget);
  for (const k of keys) fields.push({ name: `a_${slug(k)}`, label: `${k} (+${P.BLADE_ABILITIES[k]})`, type: "checkbox", value: b.abilities.includes(k) });
  const v = await promptFields("Mind Blade", fields, { intro: b.budget ? `Choose abilities worth up to +${b.budget}.` : "" });
  if (!v) return;
  const abilities = keys.filter((k) => v[`a_${slug(k)}`]);
  const cost = abilities.reduce((s, k) => s + P.BLADE_ABILITIES[k], 0);
  if (cost > b.budget) return warn(`Those abilities cost +${cost}; your limit is +${b.budget}.`);
  const next = { ...cfg, shape: v.shape || "short", abilities };
  await setPsi(actor, "blade", next);
  await formBlade(actor, next);
}

async function chargeStrike(actor) {
  const cfg = P.psiState(actor).blade || {};
  const b = P.mindBlade(P.soulknifeLevel(actor), cfg);
  let next = { ...cfg, charged: true, convert: 0 };
  if (b.knifeToSoul) {
    const v = await promptFields("Psychic Strike", [
      { name: "convert", label: `Dice converted to ability damage (0-${b.strike})`, type: "number", value: int(cfg.convert) },
      { name: "ability", label: "Ability", type: "select", value: cfg.ability || "wis", options: ["int", "wis", "cha"].map((value) => ({ value, label: ABILITY_LABELS[value] })) },
    ], { okLabel: "Charge" });
    if (!v) return;
    next = { ...next, convert: clamp(int(v.convert), 0, b.strike), ability: v.ability };
  }
  await setPsi(actor, "blade", next);
  await card(actor, "Psychic Strike", [`Mind blade charged with ${b.strike - next.convert}d8${next.convert ? ` and ${next.convert} ${ABILITY_LABELS[next.ability]} damage` : ""}.`]);
}

async function bladewind(actor) {
  const attack = usableAttacks(actor, { meleeOnly: true }).find((a) => /^mind blade/i.test(a.name));
  if (!attack) return warn("Form your mind blade first.");
  let list = R.targetList();
  if (!list.length) list = R.nearby(actor, int(actor.system.traits?.reachFt) || 5, "enemies");
  if (!list.length) return warn("No opponents within reach.");
  const lines = [];
  const rolls = [];
  for (const t of list) {
    const res = await quickAttack(actor, t.actor, attack);
    lines.push(res.text);
    rolls.push(...res.rolls);
  }
  await card(actor, "Bladewind", lines, rolls);
}

/* ---------- psicrystal ---------- */

export const crystalOf = (actor) => globalThis.game?.actors?.get(P.psiState(actor).crystal?.id) || null;

function crystalPatch(owner) {
  const st = P.psicrystalStats(owner);
  const pers = (P.psiState(owner).crystal?.personalities || []).join(", ");
  const patch = {
    "system.abilities.int.value": st.int,
    "system.attributes.hp.max": st.hp,
    "system.attributes.hp.value": st.hp,
    "system.attributes.ac.normal": 16 + st.naturalArmor,
    "system.attributes.ac.touch": 16,
    "system.attributes.ac.flatFooted": 14 + st.naturalArmor,
    "system.attributes.ac.naturalArmor": st.naturalArmor,
    "system.attributes.sr.value": st.sr,
    "system.attributes.speed.fly.base": st.fly,
    "system.attributes.speed.fly.maneuverability": "poor",
    "system.details.alignment": owner.system.details?.alignment || "",
    "system.details.notes": `Psicrystal of ${owner.name} (${pers}). ${st.abilities.join("; ")}.`,
    [`${SUB}.crystal`]: { owner: owner.uuid, level: st.level, saves: st.saves },
  };
  for (const [k, r] of Object.entries(st.ranks)) {
    patch[`system.skills.${k}.ranks`] = r;
    if (["lis", "spt", "mov", "src"].includes(k)) patch[`system.skills.${k}.misc`] = 0;
  }
  patch["system.skills.clm.misc"] = 15;
  return { st, patch };
}

async function chooseCrystal(actor) {
  const cur = P.psiState(actor).crystal || {};
  const slots = Math.max(1, P.crystalSlots(actor));
  const options = Object.entries(P.PERSONALITIES).map(([k, [key, n]]) => ({ value: k, label: `${k} (${key === "knowledge" ? "+3 one Knowledge" : describeChange(change(key, n))})` }));
  const fields = Array.from({ length: slots }, (_, i) => ({ name: `p${i}`, label: i ? "Additional personality" : "Personality", type: "select", value: cur.personalities?.[i] || "Hero", options }));
  fields.push({ name: "knowledge", label: "Knowledge (Sage only)", type: "select", value: cur.knowledge || "kps", options: SKILL_OPTIONS.filter((o) => o.label.startsWith("Knowledge")) });
  const v = await promptFields("Psicrystal", fields);
  if (!v) return;
  const personalities = [...new Set(Array.from({ length: slots }, (_, i) => v[`p${i}`]))];
  await setPsi(actor, "crystal", { ...cur, personalities, knowledge: v.knowledge, near: cur.near ?? true });
  await syncCrystal(actor);
}

async function syncCrystal(actor) {
  let c = crystalOf(actor);
  const { st, patch } = crystalPatch(actor);
  if (!c) {
    const data = (await monsterData("Psicrystal")) || { type: "npc", system: { traits: { size: "dim", type: "Construct" }, abilities: { str: { value: 1 }, dex: { value: 15 } } } };
    data.name = `${actor.name}'s Psicrystal`;
    data.prototypeToken = { ...(data.prototypeToken || {}), actorLink: true, disposition: 1 };
    const res = await createActorFor(data, { folder: "Companions" });
    if (!res?.ok) return warn(res?.error || "Could not create the psicrystal.");
    await setPsi(actor, "crystal.id", res.id);
    c = game.actors.get(res.id);
    if (globalThis.canvas?.scene) await placeTokenNear(res.id, actor);
  }
  if (c) await c.update(patch);
  await card(actor, "Psicrystal", [`Level ${st.level}: ${st.hp} hp, natural armor +${st.naturalArmor}, Int ${st.int}${st.sr ? `, power resistance ${st.sr}` : ""}.`, esc(st.abilities.join("; "))]);
}

/* ---------- panel ---------- */

export function renderPsionicsPanel(actor, root) {
  const sk = P.soulknifeLevel(actor);
  if (!P.isPsionicActor(actor)) return;
  const st = P.psiState(actor);
  const buttons = [];
  const info = [];
  const max = P.ppMax(actor);
  const m = P.manifesterFor(actor);
  if (max) info.push(`Power points <strong>${P.ppNow(actor)}</strong>/${max}. Manifester level ${m.level} (${ABILITY_LABELS[m.ability]}), base DC ${m.dc - m.powerLevel} + power level.`);
  info.push(st.focused ? "<strong>Psionically focused.</strong>" : "Not focused.");
  if (st.focused) buttons.push({ label: "Expend focus", active: true, onClick: () => expendFocus(actor) });
  else {
    buttons.push({ label: "Gain focus", title: `Concentration DC 20, ${P.focusAction(actor)}`, onClick: () => gainFocus(actor) });
    if (P.focusCheckBonus(actor) >= 10) buttons.push({ label: "Take 10", title: "Gain focus by taking 10", onClick: () => gainFocus(actor, { take10: true }) });
  }
  for (const f of P.focusFeats(actor)) buttons.push({ label: `${f.feat}${f.dice ? ` +${f.dice}` : ""}`, disabled: !st.focused, title: "Expend focus", onClick: () => useFocusFeat(actor, f) });
  if (hasItem(actor, /^reckless offense$/i, ["feat"])) buttons.push({ label: "Reckless Offense", onClick: () => R.applyBuff(actor, "Reckless Offense", { changes: [change("meleeAttack", 2), change("ac", -4)], rounds: 1 }) });
  if (hasItem(actor, /^body fuel$/i, ["feat"])) buttons.push({
    label: "Body Fuel", title: "Burn 1 Str, Dex, and Con for 2 PP",
    onClick: async () => {
      const patch = {};
      for (const k of ["str", "dex", "con"]) patch[`system.abilities.${k}.damage`] = int(actor.system.abilities[k].damage) + 1;
      await actor.update(patch);
      await card(actor, "Body Fuel", [`Recovered ${await adjustPP(actor, 2)} power points.`]);
    },
  });
  const w = P.wilderOf(actor);
  if (w.level) info.push(`Wild surge up to +${w.surge}${w.euphoria ? `, euphoria +${w.euphoria}` : ""}${w.volatile ? `, volatile mind ${w.volatile} PP` : ""}. Choose a surge when manifesting.`);

  if (P.crystalSlots(actor) || st.crystal?.personalities) {
    const c = crystalOf(actor);
    if (st.crystal?.personalities) info.push(`Psicrystal: ${esc(st.crystal.personalities.join(", "))}.`);
    buttons.push({ label: c ? "Psicrystal personality" : "Create psicrystal", onClick: () => chooseCrystal(actor) });
    if (c) {
      buttons.push({ label: "Open psicrystal", onClick: () => c.sheet.render(true) });
      buttons.push({ label: "Update psicrystal", title: "Rescale to your level", onClick: () => syncCrystal(actor) });
      buttons.push({ label: "Within reach", active: st.crystal.near !== false, title: "Alertness applies while adjacent", onClick: () => setPsi(actor, "crystal.near", st.crystal.near === false) });
    }
  }
  const powers = max ? itemsOf(actor).filter(isPower).sort((a, b) => int(a.system.spellLevel) - int(b.system.spellLevel) || a.name.localeCompare(b.name)) : [];
  if (powers.length) buttons.push({ label: st.manual ? "Manual manifesting on" : "Manual", active: Boolean(st.manual), title: "Skip the manifesting dialog when using powers from the sheet", onClick: () => setPsi(actor, "manual", !st.manual) });
  const panel = addSheetPanel(root, R.classTab(actor, /psion|wilder|psychic warrior|war ?mind|ardent|lurk|erudite|divine mind|soulknife/i), "sub-psi", "Psionics", buttons, `<p>${info.join(" ")}</p>`, { top: true });
  R.panelRows(panel, powers.map((p) => {
    const pi = powerInfo(p);
    const pm = P.manifesterFor(actor, pi);
    const desc = describePlan(powerPlan(p, planOpts(actor, pm)));
    return { html: `<strong>${esc(p.name)}</strong> <small>${powerCost(pm.powerLevel)} PP${desc ? ` · ${esc(desc)}` : ""}</small>`, actions: [{ label: "Manifest", onClick: () => manifestPower(actor, p) }] };
  }));

  if (sk) {
    const cfg = st.blade || {};
    const b = P.mindBlade(sk, cfg);
    const formed = itemsOf(actor).filter((i) => i.flags?.["cts-dnd-35"]?.mindBlade);
    const bb = [formed.length
      ? { label: "Dismiss blade", onClick: () => actor.deleteEmbeddedDocuments("Item", formed.map((i) => i.id)) }
      : { label: `Form blade (${b.draw})`, onClick: () => formBlade(actor) }];
    if (b.canShape) bb.push({ label: "Shape and enhance", onClick: () => configureBlade(actor) });
    if (b.strike) bb.push(cfg.charged ? { label: "Strike charged", active: true, title: "Click to release", onClick: () => setPsi(actor, "blade.charged", false) } : { label: `Charge psychic strike (${b.strike}d8)`, onClick: () => chargeStrike(actor) });
    if (b.bladewind) bb.push({ label: "Bladewind", onClick: () => bladewind(actor) });
    addSheetPanel(root, R.classTab(actor, /soulknife/i, "combat"), "sub-blade", "Mind Blade", bb,
      `<p>${b.enhancement ? `+${b.enhancement} ` : ""}${b.shape.label} (${b.shape.damage}, 19-20/x2)${b.canThrow ? ", thrown 30 ft" : ""}${b.budget ? `. Abilities ${b.used}/${b.budget}${b.abilities.length ? `: ${esc(b.abilities.join(", "))}` : ""}` : ""}.</p>`, { top: true });
  }
}
