/** Foundry hooks for monsters. See ../rules-hooks.mjs. */

import { redirectSlaUpdate, slaRestHook } from "../../helpers/monster-combat.mjs";
import { addGmTool, onRulesEvent, registerItemUseHandler, registerRestHook } from "../../helpers/rules-shared.mjs";
import { toughnessHpFromItems } from "../../helpers/table-combat.mjs";
import { TOUGHNESS_HP_FLAG } from "../../helpers/toughness-hp.mjs";
import { monsterSpecials, onAttackResolved, releaseFromCard, specialFromCard, swallowTurn, swarmAttack, useSpecial } from "../../utils/monster-actions.mjs";
import { rebuildAllDialog, renderMonsterPanels } from "../../utils/monster-ui.mjs";
import { onActorSheet, onChatAction, onTurnStart, targetedActors } from "../../utils/rules-actions.mjs";

async function useMonsterItem(item, actor) {
  const d = item.system?.derived;
  if (item.type === "spell" && d?.sla?.max && d.sla.value <= 0) {
    ui.notifications?.warn(`${item.name} has no uses left this ${d.sla.per}.`);
    return true;
  }
  if (item.type === "weapon" && d?.autoHit) return swarmAttack(actor, item);
  if (actor.type === "npc" && (item.type === "feature" || item.type === "attack") && /^(frightful presence|crush)$/i.test(item.name)) {
    const s = monsterSpecials(actor).find((x) => x.kind === (/crush/i.test(item.name) ? "crush" : "frightful"));
    if (s && targetedActors().length) { await useSpecial(actor, s.id); return true; }
  }
  return false;
}

export function register() {
  onRulesEvent("attackResolved", onAttackResolved);
  registerItemUseHandler(useMonsterItem);
  registerRestHook(slaRestHook);
  onChatAction("monster-special", specialFromCard);
  onChatAction("monster-release", releaseFromCard);
  onTurnStart(swallowTurn);
  onActorSheet(renderMonsterPanels);
  addGmTool("Build attacks from stat blocks", () => rebuildAllDialog(), "Create attacks and fill missing statistics for NPCs that have none");

  // Casting paths spend a "prepared" copy; record it as a spent use.
  Hooks.on("preUpdateItem", (item, changed) => {
    const sla = item.type === "spell" ? item.system?.derived?.sla : null;
    if (!sla?.max || !foundry.utils.hasProperty(changed, "system.prepared") || foundry.utils.hasProperty(changed, "system.uses")) return;
    const patch = redirectSlaUpdate(sla, foundry.utils.getProperty(changed, "system.prepared"));
    foundry.utils.mergeObject(changed, foundry.utils.expandObject(patch));
  });

  // Printed hit points already include Toughness.
  Hooks.on("preCreateActor", (doc) => {
    if (doc.type !== "npc" || !doc._source?.system?.rules?.monsters?.built) return;
    if (doc._source.flags?.["cts-dnd-35"]?.[TOUGHNESS_HP_FLAG] != null) return;
    const total = toughnessHpFromItems(doc._source.items || [], 0).total;
    if (total) doc.updateSource({ [`flags.cts-dnd-35.${TOUGHNESS_HP_FLAG}`]: total });
  });
}
