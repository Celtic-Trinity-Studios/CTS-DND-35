/** Checks and bookkeeping shared by every way of casting a spell. */

import { currentWorldTime } from "../helpers/calendar.mjs";
import { buildSpellDerived } from "../helpers/combat-rules.mjs";
import {
  castBlock, conversionOptions, counterDispelBonus, counterKind, isSpellLike, magicState, preparedCount,
  slotProblem, specialization, spellCost, validateSpecialization,
} from "../helpers/magic-casting.mjs";
import { SPELL_SCHOOLS, spellKey, spellMeta } from "../helpers/magic-meta.mjs";
import { EXTRA_METAMAGIC, magicSpec, spellMetamagic } from "../helpers/magic-resolve.mjs";
import { emitRulesEvent } from "../helpers/rules-shared.mjs";
import { resolveSpellAutomation } from "../helpers/spell-automation.mjs";
import { confirmDialog, esc, postCard, promptFields, registerGmAction, rollD20, runGmAction, spellData } from "./rules-actions.mjs";
import { actorFromUuid, allLiveActors, houseRules, info, warn } from "./world-common.mjs";
import { activeCombat, combatantOf, isTurnOf, spendAction } from "./combat-actions.mjs";
import { subtractCpFromActorCurrency, walletToCp } from "./currency.mjs";
import { breakOnAttack } from "./magic-runtime.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const S = "system.rules.magic";
const opt = (value, label) => ({ value, label });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isGm = () => Boolean(globalThis.game?.user?.isGM);

/** Update that spends one prepared copy and remembers it for the next rest. */
export function spendPreparedPatch(spell, count) {
  const patch = { "system.prepared": Math.max(0, count - 1) };
  if (!isSpellLike(spell)) patch[`${S}.spent`] = int(spell.system?.rules?.magic?.spent) + 1;
  return patch;
}

async function spendSlot(actor, spell) {
  const d = spell.system?.derived || {};
  if (d.preparation === "prepared") {
    const n = preparedCount(spell);
    if (n > 0) await spell.update(spendPreparedPatch(spell, n));
  } else if (d.preparation === "spontaneous" && d.classKey && d.classKey !== "combined") {
    const slot = String(d.slotLevel ?? spell.system.spellLevel ?? 0);
    const stored = foundry.utils.deepClone(actor.system.spellcasting?.classes?.[d.classKey] || {});
    stored.expended = { ...(stored.expended || {}), [slot]: int(stored.expended?.[slot]) + 1 };
    stored.className ||= d.className;
    await actor.update({ [`system.spellcasting.classes.${d.classKey}`]: stored });
  }
}

/* ---------------- Costs ---------------- */

async function xpInfo(actor) {
  const X = await import("./class-xp.mjs");
  const sum = X.getActorClassXpSummary(actor);
  const rows = (sum.classLevelXp ? sum.rows : [sum.characterRow]).filter(Boolean).map((r) => ({ id: r.id, xp: int(r.xp), room: Math.max(0, int(r.xp) - int(r.xpCurrent)) }));
  return { X, sum, rows, pool: int(sum.poolXp), total: int(sum.poolXp) + rows.reduce((s, r) => s + r.room, 0) };
}

async function payXp(actor, amount) {
  const { X, sum, rows, pool } = await xpInfo(actor);
  let left = amount;
  const fromPool = Math.min(pool, left);
  if (fromPool) { await X.setActorSpellCraftingPool(actor, pool - fromPool); left -= fromPool; }
  const ups = [];
  for (const r of rows.sort((a, b) => b.room - a.room)) {
    const take = Math.min(r.room, left);
    if (take > 0) { ups.push({ _id: r.id, "system.xp": r.xp - take }); left -= take; }
  }
  if (ups.length) {
    if (sum.classLevelXp) { await actor.updateEmbeddedDocuments("Item", ups); await X.syncActorTotalXpFromClasses(actor); } else await X.setActorCharacterXp(actor, ups[0]["system.xp"]);
  }
}

async function askCost(actor, spell) {
  const cost = spellCost(spell);
  if (!cost || magicState(actor).noCosts || (actor.type === "npc" && !actor.hasPlayerOwner)) return { gp: 0, xp: 0 };
  const gold = Math.floor(walletToCp(actor.system?.currency || {}) / 100);
  const xp = cost.xp || cost.variable ? (await xpInfo(actor)).total : 0;
  const fields = [];
  if (cost.gp) fields.push({ name: "gp", label: `Material components (gp, you have ${gold})`, type: "number", value: cost.gp });
  if (cost.xp) fields.push({ name: "xp", label: `XP cost (you can spend ${xp})`, type: "number", value: cost.xp });
  fields.push({ name: "pay", label: "Payment", type: "select", options: [opt("pay", "Pay the cost"), opt("skip", "Already paid or waived")] });
  const r = await promptFields(`Cost of ${spell.name}`, fields, { intro: cost.variable ? "This cost varies. Enter the amount for this casting." : "Casting this spell consumes costly components.", okLabel: "Cast" });
  if (!r) return null;
  if (r.pay === "skip") return { gp: 0, xp: 0 };
  const out = { gp: Math.max(0, int(r.gp)), xp: Math.max(0, int(r.xp)) };
  const short = out.gp > gold ? `${actor.name} does not have ${out.gp} gp.` : out.xp > xp ? `${actor.name} cannot spend ${out.xp} XP without losing a level.` : "";
  if (short) {
    if (!isGm()) { warn(short); return null; }
    if (!(await confirmDialog("Cast anyway?", `<p>${esc(short)} Cast without paying?</p>`))) return null;
    return { gp: 0, xp: 0 };
  }
  return out;
}

/* ---------------- Counterspelling ---------------- */

const counterOf = (actor) => {
  const c = magicState(actor).counter;
  return c?.spell && currentWorldTime() - (Number(c.at) || 0) <= 12 ? c : null;
};
export const readiedCounter = counterOf;

async function setCounter(actor, spell) {
  await actor.update({ [`${S}.counter`]: { spell: spell?.name || "", itemId: spell?.id || "", at: currentWorldTime() } });
}

export async function readyCounterspell(actor) {
  if (counterOf(actor)) return setCounter(actor, null);
  const list = [...actor.items].filter((i) => i.type === "spell" && !isSpellLike(i) && !slotProblem(actor, i) && i.system?.derived?.classKey)
    .sort((a, b) => (counterKind(b.name, "") ? 1 : 0) - (counterKind(a.name, "") ? 1 : 0) || a.name.localeCompare(b.name));
  if (!list.length) return warn(`${actor.name} has no spells available to counter with.`);
  const r = await promptFields("Ready a counterspell", [{ name: "id", label: "Spell", type: "select", options: list.map((i) => opt(i.id, `${i.name} (${i.system.spellLevel})`)) }],
    { intro: "The same spell counters automatically. Dispel Magic counters any spell with a dispel check.", okLabel: "Ready" });
  const spell = r && actor.items.get(r.id);
  if (!spell) return;
  await setCounter(actor, spell);
  await spendAction(actor, "standard");
  await postCard(actor, "Counterspell", `<p>${esc(actor.name)} readies an action to counterspell.</p>`);
}

registerGmAction("magicCounter", async ({ uuid }) => {
  const actor = await actorFromUuid(uuid);
  const c = actor && counterOf(actor);
  if (!c) return { ok: false };
  const spell = actor.items.get(c.itemId);
  await setCounter(actor, null);
  if (!spell) return { ok: false };
  await spendSlot(actor, spell);
  return { ok: true, cl: int(spell.system?.derived?.casterLevel) };
});

const side = (a) => (a.token ?? a.getActiveTokens?.(false, true)?.[0])?.disposition ?? a.prototypeToken?.disposition;

async function tryCounter(caster, spell, cl, lines, rolls) {
  for (const other of allLiveActors()) {
    if (other.uuid === caster.uuid) continue;
    const c = counterOf(other);
    const kind = c && counterKind(c.spell, spell.name);
    if (!kind) continue;
    const a = side(caster);
    const b = side(other);
    if (a && a === b) continue;
    const res = await runGmAction("magicCounter", { uuid: other.uuid });
    if (!res?.ok) continue;
    if (kind === "same") { lines.push(`<strong>Countered</strong> by ${esc(other.name)}'s ${esc(c.spell)}.`); return true; }
    const r = await rollD20(counterDispelBonus(c.spell, res.cl));
    rolls.push(r.roll);
    const ok = r.total >= 11 + cl;
    lines.push(`${esc(other.name)} counters with ${esc(c.spell)}: <strong>${r.total}</strong> vs ${11 + cl} — ${ok ? "<strong>countered</strong>" : "fails"}.`);
    if (ok) return true;
  }
  return false;
}

/* ---------------- Cast flow ---------------- */

async function allow(problem, { strict = false } = {}) {
  if (!problem) return true;
  if (strict && !isGm()) { warn(problem); return false; }
  return confirmDialog("Cast anyway?", `<p>${esc(problem)}</p><p>Cast it anyway?</p>`);
}

/** Checks before a cast. Returns null to cancel. */
export async function beginCast(actor, spell, { spend = true, cl = 1 } = {}) {
  const cast = { actor, spell, cl, magic: { gate: true }, skipArea: false, cost: { gp: 0, xp: 0 }, spend, lines: [], rolls: [] };
  try {
    const st = magicState(actor);
    const d = spell.system?.derived || {};
    if (!(await allow(castBlock(actor, spell), { strict: true }))) return null;
    if (spend && !spell._converted) {
      if (d.forbiddenSchool && specialization(actor.system) && !(await allow(`${spell.name} belongs to a prohibited school.`, { strict: true }))) return null;
      if (!st.freeCast && !(await allow(slotProblem(actor, spell), { strict: st.strictSlots }))) return null;
    }
    const sp = magicSpec(spellKey(spell.name), Math.max(1, cl))?.special;
    if (sp?.kind === "dispel" && !sp.areaOnly && houseRules().autoApplySpellEffects !== false) {
      const { chooseDispelMode } = await import("./magic-special.mjs");
      const mode = await chooseDispelMode(spell.name);
      if (!mode) return null;
      if (mode === "counter") {
        if (!actor.items.get(spell.id)) { warn("Only spells on the sheet can be readied."); return null; }
        await setCounter(actor, spell);
        await spendAction(actor, "standard");
        await postCard(actor, "Counterspell", `<p>${esc(actor.name)} readies an action to counterspell.</p>`);
        return null;
      }
      cast.magic.dispel = mode;
      cast.skipArea = mode === "target";
    }
    if (spend) {
      cast.cost = await askCost(actor, spell);
      if (!cast.cost) return null;
    }
    cast.auto = houseRules().autoApplySpellEffects !== false && Boolean(resolveSpellAutomation(spell, Math.max(1, cl)));
  } catch (err) {
    console.error("CTS 3.5e SRD | cast checks failed", err);
  }
  return cast;
}

/** After the slot is spent. Returns true when the spell was countered. */
export async function commitCast(cast, lines, rolls, failed = false) {
  const { actor, spell, cost } = cast;
  try {
    const mm = spellMetamagic(spell.system);
    const tags = Object.keys(EXTRA_METAMAGIC).filter((k) => mm[k]).map(cap);
    if (tags.length) lines.push(`Metamagic: ${tags.join(", ")}`);
    if (spell._converted) lines.push(`Converted from ${esc(spell._converted)}.`);
    if (mm.quicken) {
      lines.push("Quickened: cast as a swift action.");
      const combat = activeCombat();
      if (combat && combatantOf(actor, combat) && isTurnOf(actor)) {
        if (actor.system.attributes?.combat?.swiftLeft === false) warn(`${actor.name} has already used a swift action this round.`);
        await actor.update({ "system.attributes.combat.swiftLeft": false });
      }
    }
    if (cost.gp) {
      const wallet = subtractCpFromActorCurrency(actor, cost.gp * 100);
      if (wallet) { await actor.update({ "system.currency": wallet }); lines.push(`Paid ${cost.gp} gp for components.`); }
    }
    if (cost.xp) { await payXp(actor, cost.xp); lines.push(`Spent ${cost.xp} XP.`); }
    if (!failed) return await tryCounter(actor, spell, cast.cl, lines, rolls);
  } catch (err) {
    console.error("CTS 3.5e SRD | cast bookkeeping failed", err);
  }
  return false;
}

export function castOptions(cast, squares) {
  return { ...cast.magic, squares: squares || null };
}

export async function finishCast(cast, { targets = [], res = null, defensive = false } = {}) {
  const { actor, spell } = cast;
  try {
    const meta = spellMeta(spell);
    const plan = resolveSpellAutomation(spell, Math.max(1, cast.cl));
    if (plan ? plan.isHostile && !plan.magic?.self : meta.save && !/harmless/i.test(meta.save) && /fort|ref|will/i.test(meta.save)) await breakOnAttack(actor);
    const mm = spellMetamagic(spell.system);
    const active = Object.fromEntries(Object.entries(mm).filter(([k, v]) => v && k !== "slotIncrease"));
    const sys = typeof spell.system?.toObject === "function" ? spell.system.toObject() : { ...spell.system };
    const view = { id: spell.id, uuid: spell.uuid, name: spell.name, type: "spell", img: spell.img, system: { ...sys, metamagic: active } };
    const hit = res?.affected?.length ? res.affected.map((t) => t.actor) : targets.map((t) => t.actor);
    await emitRulesEvent("spellCast", { caster: actor, spell: view, item: spell, targets: hit, casterLevel: cast.cl, defensive, castDefensively: defensive, provokes: !defensive && !mm.quicken });
  } catch (err) {
    console.error("CTS 3.5e SRD | spellCast event failed", err);
  }
}

/* ---------------- Spontaneous conversion ---------------- */

export async function convertSpell(actor, castFn = null) {
  const list = conversionOptions(actor);
  if (!list.length) return warn(`${actor.name} has no prepared spells to convert.`);
  const r = await promptFields("Spontaneous casting", [{ name: "id", label: "Give up", type: "select", options: list.map((o) => opt(o.id, `${o.from} → ${o.into} (level ${o.level})`)) }], { okLabel: "Cast" });
  const o = list.find((x) => x.id === r?.id);
  if (!o) return;
  const src = actor.items.get(o.id);
  const data = await spellData(o.into);
  if (!data) return warn(`${o.into} was not found in the compendium.`);
  const system = { ...data.system, spellLevel: o.level, casterClass: o.classKey, srdName: data.name, metamagic: {} };
  const derived = buildSpellDerived(system, actor.system.spellcasting?.summary || [], actor.system);
  system.derived = { ...derived, preparation: "prepared", prepared: 1, classKey: o.classKey, className: o.className, slotLevel: o.level };
  const proxy = {
    id: `convert-${o.id}`, uuid: src.uuid, name: data.name, img: data.img, type: "spell", system, actor, parent: actor, _converted: src.name,
    update: () => src.update(spendPreparedPatch(src, preparedCount(src))),
  };
  return castFn ? castFn(proxy) : src._rollSpell.call(proxy, actor, { skipDeck: true });
}

/* ---------------- Metamagic and specialization ---------------- */

const MM = [["empower", "Empower (+2)"], ["maximize", "Maximize (+3)"], ["extend", "Extend (+1)"], ["enlarge", "Enlarge (+1)"], ["widen", "Widen (+3)"], ["still", "Still (+1)"], ["silent", "Silent (+1)"], ["quicken", "Quicken (+4)"]];

export async function editMetamagic(actor, spell = null) {
  if (!spell) {
    const list = [...actor.items].filter((i) => i.type === "spell" && !isSpellLike(i)).sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) return warn("No spells on this sheet.");
    const r = await promptFields("Metamagic", [{ name: "id", label: "Spell", type: "select", options: list.map((i) => opt(i.id, `${i.name} (${i.system.spellLevel})`)) }]);
    spell = r && actor.items.get(r.id);
    if (!spell) return;
  }
  const mm = spellMetamagic(spell.system);
  const r = await promptFields(`Metamagic: ${spell.name}`, [
    ...MM.map(([k, label]) => ({ name: k, label, type: "checkbox", value: mm[k] })),
    { name: "heighten", label: "Heighten (+1 per level)", type: "number", value: mm.heighten },
  ], { okLabel: "Apply" });
  if (!r) return;
  const patch = { "system.metamagic.heighten": Math.max(0, int(r.heighten)) };
  for (const [k] of MM) patch[`system.metamagic.${k}`] = Boolean(r[k]);
  await spell.update(patch);
}

export async function chooseSpecialization(actor) {
  const cur = specialization(actor.system) || { school: "", prohibited: [] };
  const schools = (list) => [opt("", "None"), ...list.map((s) => opt(s, cap(s)))];
  const bans = schools(SPELL_SCHOOLS.filter((s) => s !== "divination"));
  const r = await promptFields("Wizard specialization", [
    { name: "school", label: "Specialist school", type: "select", value: cur.school, options: schools(SPELL_SCHOOLS) },
    { name: "a", label: "Prohibited school", type: "select", value: cur.prohibited[0] || "", options: bans },
    { name: "b", label: "Second prohibited school", type: "select", value: cur.prohibited[1] || "", options: bans },
  ], { intro: "Specialists gain one extra slot per spell level for spells of their school. Diviners prohibit one school; others prohibit two." });
  if (!r) return;
  const prohibited = r.school ? [...new Set([r.a, r.b].filter(Boolean))] : [];
  const err = validateSpecialization(r.school, prohibited);
  if (err) return warn(err);
  await actor.update({ [`${S}.specialization`]: { school: r.school, prohibited } });
  info(r.school ? `${actor.name} specializes in ${cap(r.school)}.` : `${actor.name} is a generalist.`);
}

export async function editCastOptions(actor) {
  const st = magicState(actor);
  const r = await promptFields("Casting options", [
    { name: "slots", label: "Casting without a slot", type: "select", value: st.freeCast ? "free" : st.strictSlots ? "strict" : "ask", options: [opt("ask", "Ask for confirmation"), opt("strict", "Block (GM can override)"), opt("free", "Allow")] },
    { name: "reprep", label: "Rest restores prepared spells", type: "checkbox", value: !st.noReprepare },
    { name: "costs", label: "Charge costly components and XP", type: "checkbox", value: !st.noCosts },
    { name: "conversion", label: "Cleric spontaneous casting", type: "select", value: st.conversion || "", options: [opt("", "By alignment"), opt("cure", "Cure spells"), opt("inflict", "Inflict spells")] },
  ]);
  if (!r) return;
  await actor.update({ [`${S}.freeCast`]: r.slots === "free", [`${S}.strictSlots`]: r.slots === "strict", [`${S}.noReprepare`]: !r.reprep, [`${S}.noCosts`]: !r.costs, [`${S}.conversion`]: r.conversion });
}
