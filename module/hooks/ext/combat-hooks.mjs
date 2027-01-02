/** Foundry hooks for combat. */
import { addGmTool, onRulesEvent, registerItemUseHandler } from "../../helpers/rules-shared.mjs";
import { SPLASH_WEAPONS, castsProvoking, offTurnRounds, splashHarms, splashWeaponFor } from "../../helpers/combat-flow.mjs";
import { isGrappling, maneuverActionsFor, postManeuverChat } from "../../helpers/combat-maneuvers.mjs";
import { describeProficiency } from "../../helpers/combat-proficiency.mjs";
import { combatState, truthy } from "../../helpers/combat-traits.mjs";
import { addSheetPanel, applyCondition, esc, isActiveGm, onActorSheet, onChatAction, postCard, promptFields, rollSave, runGmAction, targetedActors } from "../../utils/rules-actions.mjs";
import * as act from "../../utils/combat-actions.mjs";
import { actNow, onCombatEnd, startSurpriseRound, triggerReady } from "../../utils/combat-initiative.mjs";
import { counterManeuver } from "../../utils/combat-maneuver-actions.mjs";
import { combatMenu } from "../../utils/combat-menu.mjs";
import { bestAttack, dealDamage } from "../../utils/quick-attack.mjs";

const SETTINGS = [
  ["autoSpendActions", "Track actions in combat", "Attacks and maneuvers spend standard and full-round actions. Running out only shows a warning."],
  ["autoFlatFooted", "Flat-footed at combat start", "Combatants are flat-footed until their first turn."],
  ["promptActionAoo", "Offer attacks of opportunity for provoking actions", "Ranged attacks, unarmed strikes, spellcasting, and maneuvers in combat offer attacks of opportunity."],
  ["autoShootIntoMelee", "Detect shooting into melee", "In combat, ranged attacks take −4 without Precise Shot when an ally threatens the target."],
];

const used = new Set();
/** Chat button handler that runs once per message for the owner of data.a. */
function once(action, fn, { group = "" } = {}) {
  onChatAction(action, async (data, message, button) => {
    const actor = await act.actorFrom(data.a);
    if (!act.requireOwner(actor)) return;
    const key = `${message?.id}:${action}:${group ? data[group] : ""}`;
    if (used.has(key)) return act.warn("That was already used.");
    used.add(key);
    button.disabled = true;
    const ok = await fn(actor, data);
    if (ok === false) { used.delete(key); button.disabled = false; }
  });
}

function sheetPanels(actor, root) {
  if (actor.type !== "character" && actor.type !== "npc") return;
  const st = combatState(actor);
  const buttons = combatMenu(actor).map((b) => ({ label: b.label, title: b.title, active: b.active, disabled: b.disabled, onClick: b.run }));
  if (isGrappling(actor)) {
    buttons.unshift(...maneuverActionsFor(actor).map((m) => ({
      label: m.label, title: m.hint,
      onClick: () => { const t = [...(game.user?.targets ?? [])][0] ?? null; return postManeuverChat(m.kind, actor, { targetToken: t, targetActor: t?.actor ?? null }); },
    })));
  }
  const cb = actor.system.attributes?.combat || {};
  const notes = [];
  if (act.activeCombat() && act.combatantOf(actor)) notes.push(`Actions left: ${[cb.standardLeft !== false && "standard", cb.moveLeft !== false && "move", cb.swiftLeft !== false && "swift"].filter(Boolean).join(", ") || "none"}.`);
  if (st.readyText) notes.push(`Readied: ${esc(st.readyText)}`);
  if (st.feintedBy) notes.push(`Feinted by ${esc(st.feintedName)}.`);
  const panel = addSheetPanel(root, "combat", "combat-actions", "Combat actions", buttons, notes.map((n) => `<p>${n}</p>`).join(""));
  const anchor = root.querySelector('.cts-maneuver[data-maneuver="trip"]')?.parentElement;
  if (panel && anchor) anchor.insertAdjacentElement("afterend", panel);

  const p = actor.system.attributes?.proficiency;
  if (!p || (actor.type === "npc" && !p.known)) return;
  const lines = [];
  if (!p.known) lines.push(p.unknown.length ? `Proficiencies for ${esc(p.unknown.join(", "))} are unknown, so no penalties apply.` : "No class proficiencies found, so no penalties apply.");
  else {
    lines.push(`Proficient with ${esc(describeProficiency(p))}.`);
    if (p.missing.length) lines.push(`<strong>Not proficient:</strong> ${esc(p.missing.join(", "))}${p.armorPenalty ? ` (−${p.armorPenalty} on attacks from armor)` : ""}.`);
    if (!p.active) lines.push("Nonproficiency penalties are off for this character.");
  }
  const pb = [];
  if (p.known) {
    if (actor.type === "npc") pb.push({ label: truthy(st.proficiencyForNpc) ? "Turn penalties off" : "Turn penalties on", onClick: () => act.setState(actor, { proficiencyForNpc: !truthy(st.proficiencyForNpc), noProficiency: false }) });
    else pb.push({ label: p.off ? "Turn penalties on" : "Turn penalties off", onClick: () => act.setState(actor, { noProficiency: !p.off }) });
    pb.push({
      label: "Extra proficiencies", title: "Add weapons or categories this character is proficient with",
      onClick: async () => {
        const r = await promptFields("Extra proficiencies", [{ name: "v", label: "Proficiencies", value: st.extraProficiencies || "" }], { intro: "Separate with semicolons: longsword; martial; heavy; shield; tower" });
        if (r) await act.setState(actor, { extraProficiencies: r.v });
      },
    });
  }
  if (p.known || p.unknown.length) addSheetPanel(root, "combat", "combat-proficiency", "Proficiencies", pb, lines.map((l) => `<p>${l}</p>`).join(""));
}

export function register() {
  for (const [key, name, hint] of SETTINGS) game.settings.register(act.SCOPE, key, { name, hint, scope: "world", config: true, type: Boolean, default: true });

  onRulesEvent("attackResolved", act.onAttackResolved);
  onRulesEvent("damageApplied", act.onDamageApplied);
  onRulesEvent("spellCast", async ({ caster, spell, defensive, castDefensively, provokes }) => {
    if (!caster || defensive || castDefensively || provokes === false || !castsProvoking(spell)) return;
    if (truthy(caster.system?.attributes?.combat?.castDefensively)) return;
    await act.offerAoo(caster, `casts ${spell?.name || "a spell"}`);
  });
  registerItemUseHandler(async (item, actor) => {
    if (!splashWeaponFor(item) || !targetedActors().some((t) => t.uuid !== actor.uuid)) return false;
    await act.throwSplash(actor, item);
    return true;
  });
  addGmTool("Surprise round", () => startSurpriseRound(game.combat), "Start the current combat with a surprise round");

  Hooks.on("deleteCombat", (combat) => { if (isActiveGm()) onCombatEnd(combat).catch(console.error); });
  Hooks.on("updateCombat", (combat, changed) => {
    if (changed.turn === undefined && changed.round === undefined) return;
    for (const app of Object.values(ui.windows ?? {})) {
      const root = app?.rendered && app.actor ? app.element?.[0] ?? app.element : null;
      if (root?.querySelector?.('[data-cts-panel="combat-actions"]') && act.combatantOf(app.actor, combat)) {
        try { sheetPanels(app.actor, root); } catch (err) { console.warn(err); }
      }
    }
  });
  onActorSheet(sheetPanels);

  once("combat-aoo", async (a, d) => {
    const t = await act.actorFrom(d.t);
    if (!t) return act.warn("That creature is no longer available.");
    if (a.system.attributes?.aoo?.remaining <= 0) return act.warn(`${a.name} has no attacks of opportunity left.`);
    await act.takeAoo(a, t);
  }, { group: "a" });
  once("combat-cleave", (_a, d) => act.runCleave(d));
  once("combat-confused", async (a, d) => {
    const t = await act.actorFrom(d.t);
    const attack = bestAttack(a, { meleeOnly: true });
    if (!t || !attack) return;
    const r = await act.singleAttack(a, t, attack, "confused");
    await postCard(a, "Confused attack", `<p>${r.text}</p>`, r.rolls);
  });
  once("combat-counter-trip", async (a, d) => { const t = await act.actorFrom(d.t); if (t) await counterManeuver(d.k || "trip", a, t); });
  once("combat-counter-disarm", async (a, d) => { const t = await act.actorFrom(d.t); if (t) await counterManeuver("disarm", a, t); });
  once("combat-push", async (_a, d) => { const r = await runGmAction("combatPush", d); if (!r?.ok) act.warn(r?.error || "Could not move that token."); });
  once("combat-act-now", (a) => actNow(a));
  once("combat-trigger", (a) => triggerReady(a));
  onChatAction("combat-splash", async (d) => {
    const a = await act.actorFrom(d.a);
    if (!act.requireOwner(a)) return;
    const w = SPLASH_WEAPONS.find((x) => x.key === d.k);
    const targets = targetedActors();
    if (!w || !targets.length) return act.warn("Target the affected creatures first.");
    const lines = [];
    const rolls = [];
    for (const t of targets) {
      if (w.burst) {
        const s = await rollSave(t, "fort", 15, 0, ["sonic"]);
        rolls.push(s);
        if (!s.success) await applyCondition(t, "deafened", offTurnRounds(600, true));
        lines.push(`${esc(t.name)}: ${s.text}${s.success ? "." : ". Deafened for 1 hour."}`);
      } else if (!splashHarms(w, t)) lines.push(`${esc(t.name)} is unaffected.`);
      else lines.push(`${esc(t.name)} takes ${(await dealDamage(t, w.splash, { damageType: w.type, derived: { ignoreDr: true }, source: a, label: w.label })).finalAmount} ${w.type} damage.`);
    }
    await postCard(a, w.label, lines.map((l) => `<p>${l}</p>`).join(""), rolls);
  });
}
