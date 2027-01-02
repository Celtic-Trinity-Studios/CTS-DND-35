/**
 * Registers the Foundry hooks for each rules area.
 * Each module may export `register()` (called during init) and `ready()`.
 */

import * as monsters from "./ext/monsters-hooks.mjs";
import * as combat from "./ext/combat-hooks.mjs";
import * as classes from "./ext/classes-hooks.mjs";
import * as magic from "./ext/magic-hooks.mjs";
import * as gear from "./ext/gear-hooks.mjs";
import * as progression from "./ext/progression-hooks.mjs";
import * as subsystems from "./ext/subsystems-hooks.mjs";
import * as world from "./ext/world-hooks.mjs";
import { addSheetPanel, esc, onActorSheet, registerChatActions, registerRulesSocket } from "../utils/rules-actions.mjs";
import { hpAdjustmentPatch } from "../helpers/rules-apply.mjs";
import { toughnessHpBatchActive } from "../helpers/toughness-hp.mjs";
import { CHANGE_TARGETS } from "../helpers/item-changes.mjs";

const AREAS = { monsters, progression, gear, classes, combat, magic, subsystems, world };
const syncing = new Set();

async function syncHpAdjustments(actor, userId) {
  if (!actor || userId !== game.user?.id || actor.pack || toughnessHpBatchActive()) return;
  if (actor.type !== "character" && actor.type !== "npc") return;
  if (syncing.has(actor.uuid)) return;
  const patch = hpAdjustmentPatch(actor.system, actor.getFlag?.("cts-dnd-35", "hpAdjustApplied"));
  if (!patch) return;
  syncing.add(actor.uuid);
  try {
    await actor.update(patch, { ctsHpAdjust: true });
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not adjust hit points", err);
  } finally {
    syncing.delete(actor.uuid);
  }
}

function registerSharedHooks() {
  registerChatActions();
  Hooks.on("updateActor", (actor, _c, _o, userId) => syncHpAdjustments(actor, userId));
  Hooks.on("createItem", (item, _o, userId) => syncHpAdjustments(item.parent, userId));
  Hooks.on("updateItem", (item, _c, _o, userId) => syncHpAdjustments(item.parent, userId));
  Hooks.on("deleteItem", (item, _o, userId) => syncHpAdjustments(item.parent, userId));

  onActorSheet((actor, root) => {
    const attrs = actor.system?.attributes || {};
    const toggles = attrs.changeToggles || [];
    const rows = attrs.situational || [];
    if (!toggles.length && !rows.length) return;
    const label = (key) => CHANGE_TARGETS.find((t) => t.key === key)?.label || key;
    const list = rows.length
      ? `<ul>${rows.map((r) => `<li>${r.value > 0 ? "+" : ""}${r.value} ${esc(label(r.key))} ${esc(String(r.condition).replace(/^vs:/i, "vs "))}${r.source ? ` <em>(${esc(r.source)})</em>` : ""}</li>`).join("")}</ul>`
      : "";
    const on = attrs.combat?.toggles || {};
    addSheetPanel(root, "combat", "modifiers", "Conditional modifiers", toggles.map((t) => ({
      label: `${on[t.key] ? "On" : "Off"}: ${t.label}`,
      active: Boolean(on[t.key]),
      onClick: () => actor.update({ [`system.attributes.combat.toggles.${t.key}`]: !on[t.key] }),
    })), list);
  });
}

export function registerRulesHooks() {
  registerSharedHooks();
  for (const [name, mod] of Object.entries(AREAS)) {
    try {
      mod.register?.();
    } catch (err) {
      console.error(`CTS 3.5e SRD | ${name} hooks failed to register`, err);
    }
  }
}

export async function readyRulesHooks() {
  registerRulesSocket();
  for (const [name, mod] of Object.entries(AREAS)) {
    try {
      await mod.ready?.();
    } catch (err) {
      console.error(`CTS 3.5e SRD | ${name} hooks failed on ready`, err);
    }
  }
}
