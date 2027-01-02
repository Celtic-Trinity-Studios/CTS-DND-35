/** Foundry hooks for gear. */

import { actionLabel, canUse, gearActions } from "../../helpers/gear-actions.mjs";
import { gearEffects, gearSlotLoad } from "../../helpers/gear-effects.mjs";
import { crafterFeats } from "../../helpers/crafting-rules.mjs";
import { autoEffectsOn, collectConditional, gearContext, gearIsBaked, gearState, on } from "../../helpers/gear-runtime.mjs";
import { addGmTool, onRulesEvent, registerItemUseHandler } from "../../helpers/rules-shared.mjs";
import { openCrafting } from "../../utils/gear-craft.mjs";
import { renderGearSheet } from "../../utils/gear-sheet.mjs";
import { chooseGearOption, handleGearUse, onAttackResolved, onDamageApplied, openSpell, registerGearChat, useGear } from "../../utils/gear-use.mjs";
import { addSheetPanel, esc, onActorSheet, sheetRoot } from "../../utils/rules-actions.mjs";

const hidden = (item) => !game.user?.isGM && (item.system?.identified === false || item.system?.identified === "false");
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function slotWarning(overflow) {
  if (!overflow.length) return "";
  return `<div class="cts-gear-warn"><b>Too many items in one body slot</b><ul>${overflow.map((o) => `<li>${esc(cap(o.slot))} (limit ${o.cap}): ${esc(o.items)}</li>`).join("")}</ul></div>`;
}

function inventoryPanel(actor, root) {
  if (actor.type !== "character" && actor.type !== "npc") return;
  const state = gearState(actor.system);
  const ctx = gearContext(actor);
  const uses = [];
  let hasGear = false;
  for (const item of actor.items) {
    if (!["weapon", "armor", "equipment", "consumable"].includes(item.type) || hidden(item)) continue;
    const fx = gearEffects(item, ctx);
    if (fx.known) hasGear = true;
    if ((fx.needsChoice || fx.needsStone) && autoEffectsOn(item)) {
      uses.push({ label: `${item.name}: choose ${fx.needsStone ? "stone" : "energy"}`, onClick: () => chooseGearOption(item) });
    }
    const actions = gearActions(item, actor);
    if (!actions.length) continue;
    const open = actions.filter(canUse);
    const one = actions.length === 1 ? actions[0] : null;
    const charged = actions.find((a) => a.charges?.max > 1);
    let label = item.name;
    if (one) label = one.kind === "use" ? `${item.name}: ${actionLabel(one)}` : `${item.name}${one.max ? ` (${one.left}/${one.max})` : one.left > 1 ? ` ×${one.left}` : ""}`;
    else if (charged) label = `${item.name} (${charged.left}/${charged.charges.max})`;
    else if (actions.every((a) => a.dailyKey)) label = `${item.name} (${open.length}/${actions.length} ready)`;
    uses.push({
      label, disabled: !open.length,
      title: one?.spell ? `Caster level ${one.casterLevel}, save DC ${one.dc}` : actions.map(actionLabel).join(", "),
      onClick: () => useGear(item, actor),
    });
  }
  const baked = gearIsBaked(actor, actor.system);
  const overflow = gearSlotLoad(actor.items).overflow;
  const crafter = crafterFeats(actor).size > 0 || (game.user?.isGM && actor.type === "character");
  const conditional = Boolean(state.noConditional) || collectConditional(actor, actor.system).length > 0;
  if (!uses.length && !hasGear && !overflow.length && !crafter && !conditional && !state.effects) return;
  const buttons = [...uses];
  if (crafter) buttons.push({ label: "Craft item", title: "Spend gold and XP to make a magic item", onClick: () => openCrafting(actor) });
  if (hasGear || state.effects) {
    buttons.push({
      label: `Gear bonuses: ${baked ? "Off" : "On"}`, active: !baked,
      title: "Turn off when this creature's printed statistics already include its gear",
      onClick: () => actor.update({ "system.rules.gear.effects": baked ? "on" : "off" }),
    });
  }
  if (conditional) buttons.push({
    label: `Situational bonuses: ${state.noConditional ? "Off" : "On"}`, active: !state.noConditional,
    title: "Conditional bonuses read from race, feats, and features, such as +2 on saves against poison",
    onClick: () => actor.update({ "system.rules.gear.noConditional": !state.noConditional }),
  });
  const panel = addSheetPanel(root, "inventory", "gear", "Magic items", buttons, slotWarning(overflow));
  const anchor = root.querySelector(".cts-inventory-tab .cts-inventory-load");
  if (panel && anchor) {
    root.querySelectorAll('[data-cts-panel="gear"]').forEach((p) => { if (p !== panel) p.remove(); });
    anchor.after(panel);
  }
}

function warnOnEquip(item, changed, _options, userId) {
  if (userId !== game.user?.id || !on(changed?.system?.equipped)) return;
  const actor = item.parent;
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  const hit = gearSlotLoad(actor.items).overflow.find((o) => `, ${o.items}, `.includes(`, ${item.name}, `));
  if (hit) ui.notifications?.warn(`${actor.name} has ${hit.count} items in the ${hit.slot} slot (limit ${hit.cap}): ${hit.items}.`);
}

export function register() {
  registerItemUseHandler(handleGearUse);
  onRulesEvent("attackResolved", onAttackResolved);
  onRulesEvent("damageApplied", onDamageApplied);
  registerGearChat();
  addGmTool("Craft item", () => openCrafting(), "Craft a magic item for a character, spending gold and XP");
  onActorSheet(inventoryPanel);
  Hooks.on("updateItem", warnOnEquip);
  Hooks.on("renderItemSheet", (app, html) => {
    // Wait for the other sheet extras so these sections land below them.
    queueMicrotask(() => {
      try {
        renderGearSheet(app, sheetRoot(html));
      } catch (err) {
        console.error("CTS 3.5e SRD | item sheet extras failed", err);
      }
    });
  });
  document.addEventListener("click", (ev) => {
    const link = ev.target?.closest?.("[data-gear-spell]");
    if (!link || link.closest("[contenteditable=true]")) return;
    ev.preventDefault();
    ev.stopPropagation();
    openSpell(link.dataset.gearSpell).catch((err) => console.error(err));
  }, true);
}
