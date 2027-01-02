/**
 * Warlock in play: blast shape and essence selection, invocations.
 */

import { esc, rollD20, promptFields, addSheetPanel, runGmAction } from "./rules-actions.mjs";
import { int, change, describePlan, hasEffect, subState } from "../helpers/subsystems-effects.mjs";
import * as W from "../helpers/warlock-essences.mjs";
import { warlockBlastSetup, warlockIsDivine } from "../helpers/warlock-blast.mjs";
import * as R from "./subsystems-runtime.mjs";

const setW = (actor, key, value) => R.setSub(actor, `warlock.${key}`, value);

/** Spell resistance check for a blast rolled in the Combat Window. */
export async function blastWindowCheck(target, blast) {
  const sr = int(target?.system?.attributes?.sr?.value);
  if (!sr || blast.srCheck == null) return null;
  const r = await rollD20(int(blast.srCheck) + int(blast.srBonus));
  const ok = r.total >= sr;
  await R.card(target, "Eldritch Blast", [`Spell resistance check <strong>${r.total}</strong> vs ${sr}: ${ok ? "overcome" : "<strong>resisted</strong>"}.`], [r]);
  return ok ? null : { missReason: "incorporeal", note: `Resisted (${r.total} vs SR ${sr})` };
}

R.registerSpecial("push", async ({ caster, target, plan, rolls }) => {
  const feet = (await R.roll(plan.push.dice, rolls)) * plan.push.per;
  const a = R.tokenOf(caster)?.document;
  const b = R.tokenOf(target)?.document;
  if (a && b && globalThis.canvas?.grid) {
    const g = canvas.grid.size;
    const steps = Math.floor(feet / (canvas.scene?.grid?.distance || 5));
    const dx = Math.sign(Math.round((b.x - a.x) / g));
    const dy = Math.sign(Math.round((b.y - a.y) / g));
    await runGmAction("sub-move", { moves: [{ uuid: b.uuid, x: Math.max(0, b.x + dx * steps * g), y: Math.max(0, b.y + dy * steps * g) }] });
  }
  return `hurled ${feet} ft`;
});

export async function fiendishResilience(actor) {
  const w = actor.system.specialClasses?.warlock;
  if (!w?.resilience || w.resilienceUsed) return;
  await actor.update({ "system.spellcasting.warlock.resilienceUsed": true });
  const text = await R.applyBuff(actor, "Fiendish Resilience", { changes: [change("fastHealing", w.resilience)], rounds: 20 });
  await R.card(actor, "Fiendish Resilience", [esc(text)]);
}

async function fireBlast(actor) {
  const { resolveWarlockBlastCast, postWarlockBlastChat } = await import("../hooks/warlock-combat.mjs");
  const setup = warlockBlastSetup(actor);
  const result = await resolveWarlockBlastCast({ caster: actor, kind: "blast" });
  if (!result.ok && !result.lines.length) return;
  await postWarlockBlastChat({ caster: actor, casterToken: R.tokenOf(actor), title: setup.label || "Eldritch Blast", result });
}

/** Whether using this item should go through the invocation flow. */
export function handlesInvocation(actor, item) {
  if (!actor || !W.isInvocation(item) || !W.warlockLevel(actor) || subState(actor).warlock?.manual) return false;
  if (W.invocationInfo(item).kind !== "invocation") return false;
  const custom = item.system?.automation;
  if (custom && typeof custom === "object" && Object.keys(custom).length) return false;
  const plan = W.invocationPlan(actor, W.invocationInfo(item));
  return hasEffect(plan) || Boolean(plan.alias);
}

export const windowInvocation = (actor, item) => (handlesInvocation(actor, item) ? useInvocation : null);

export async function useInvocation(actor, item, opts = {}) {
  const info = W.invocationInfo(item);
  const level = W.warlockLevel(actor) + int(opts.mlBonus);
  const dc = W.invocationDc(actor, info.level) + int(opts.dcBonus);
  const lines = [];
  const rolls = [];
  const asf = int(actor.system.spellcasting?.arcaneSpellFailureTotal);
  if (asf > 0 && !warlockIsDivine(actor)) {
    const r = await R.roll("1d100", rolls);
    lines.push(`Failure chance ${asf}%: rolled ${r}.`);
    if (r <= asf) return R.card(actor, info.name, [...lines, "The invocation fails."], rolls);
  }
  const def = actor.system.attributes?.combat?.castDefensively;
  if (def === true || def === "true") {
    const r = await rollD20(int(actor.system.skills?.con?.total));
    rolls.push(r);
    lines.push(`Defensive casting: ${r.total} vs DC ${15 + info.level}.`);
    if (r.total < 15 + info.level) return R.card(actor, info.name, [...lines, "The invocation is lost."], rolls);
  }
  const res = await R.activateAbility(actor, item, {
    name: info.name, level, dc, sr: true, tags: ["spell"], text: info.text, viaSpell: true, targets: opts.targets, square: opts.square, wrap: opts.wrap,
    build: (choice) => W.invocationPlan(actor, info, choice),
  });
  if (!res) return null;
  return R.card(actor, info.name, [`Caster level ${level}, save DC ${dc}.`, ...lines, ...res.lines], [...rolls, ...res.rolls]);
}

export function renderWarlockPanel(actor, root) {
  const level = W.warlockLevel(actor);
  if (!level) return;
  const setup = warlockBlastSetup(actor);
  const st = subState(actor).warlock || {};
  const buttons = [];
  if (!warlockIsDivine(actor)) {
    buttons.push({ label: `Fire ${setup.label || "Eldritch Blast"} (${setup.blast.damage})`, onClick: () => fireBlast(actor) });
    if (setup.shapes.length) {
      buttons.push({ label: "Plain blast", active: !setup.shape, onClick: () => setW(actor, "shape", "") });
      for (const s of setup.shapes) {
        const p = W.parseBlastShape(s, level);
        buttons.push({ label: s.name, title: W.describeShape(p), active: setup.shape?.key === s.key, onClick: () => setW(actor, "shape", s.key) });
      }
    }
    for (const e of setup.essences) {
      const p = W.parseEssence(e, level, st.bane);
      const on = setup.essence?.key === e.key;
      buttons.push({
        label: e.name, title: W.describeEssence(p) || e.text.slice(0, 200), active: on,
        onClick: async () => {
          if (on) return setW(actor, "essence", "");
          if (p.choices.length) {
            const v = await promptFields(e.name, [{ name: "bane", label: "Creature type", type: "select", value: st.bane || "undead", options: p.choices }]);
            if (!v) return;
            await setW(actor, "bane", v.bane);
          }
          return setW(actor, "essence", e.key);
        },
      });
    }
  }
  const invs = W.invocationsOf(actor).filter((i) => i.kind === "invocation").sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  if (invs.length) buttons.push({ label: st.manual ? "Built-in casting on" : "Built-in casting", active: Boolean(st.manual), title: "Use the standard spell flow when casting invocations from the spell list", onClick: () => setW(actor, "manual", !st.manual) });
  const info = [setup.shape && `${esc(setup.shape.name)} (${esc(W.describeShape(setup.shape))})`, setup.essence && `${esc(setup.essence.name)}: ${esc(W.describeEssence(setup.essence))}${setup.essence.rider?.save?.ability ? `, DC ${setup.dc}` : ""}`].filter(Boolean).join(". ");
  const panel = addSheetPanel(root, R.classTab(actor, /^warlock/i, "combat"), "sub-warlock", "Blast and Invocations", buttons, info ? `<p>${info}.</p>` : "", { top: true });
  R.panelRows(panel, invs.map((i) => {
    const p = W.invocationPlan(actor, i);
    const d = [p.alias && `as ${p.alias}`, describePlan(p)].filter(Boolean).join(", ");
    return { html: `<strong>${esc(i.name)}</strong> <small>DC ${W.invocationDc(actor, i.level)}${d ? ` · ${esc(d)}` : ""}</small>`, actions: [{ label: "Use", onClick: () => useInvocation(actor, i.item) }] };
  }));
}
