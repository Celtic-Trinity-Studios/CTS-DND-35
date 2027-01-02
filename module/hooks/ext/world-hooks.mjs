/** Foundry hooks for world. See ../rules-hooks.mjs. */

import { addGmTool, onRulesEvent, registerRestHook } from "../../helpers/rules-shared.mjs";
import { turnsPassed, worldRestHook } from "../../helpers/world-health.mjs";
import { afflictionList, cureAffliction, exposeToAffliction, processAfflictions, promptAffliction } from "../../utils/afflictions.mjs";
import { chatButton, esc, isActiveGm, onChatAction, onActorSheet } from "../../utils/rules-actions.mjs";
import { promptAddAura, registerAuraHooks, renderAuraPanel } from "../../utils/world-auras.mjs";
import { actorFromUuid, actorName, allLiveActors, canEdit, chosenActors, info, int, isCreature, isDead, para, serial, warn, worldCard, worldState } from "../../utils/world-common.mjs";
import { createLootContainer, giveTreasure } from "../../utils/world-gm-tools.mjs";
import {
  actorIsDying, applyHazard, breathTick, burnTick, firstAid, gmFall, gmFallingObject, gmHazard, healerForChat,
  isHoldingBreath, rollStabilization, tickRecovery,
} from "../../utils/world-health.mjs";
import { openRulesJournal } from "../../utils/world-reference.mjs";
import { handleSkillRoll, renderSkillPanel } from "../../utils/world-skills.mjs";
import { promptCreateTrap, promptQuickTrap, renderObjectPanel, renderTrapPanel, seedTrapsAndObjects, trapChatAction, trapsUnderMover } from "../../utils/world-traps.mjs";
import { renderRacePanel, renderRecoveryPanel, renderStatusPanel, rollDrainSaves, runWorldProcedure } from "../../utils/world-ui.mjs";

const SETTING = "worldAutoDying";
const log = (what) => (err) => console.warn(`CTS 3.5e SRD | ${what} failed`, err);
const guard = (fn) => { try { fn(); } catch (err) { log("Sheet panel")(err); } };

/** One round for a creature. */
export async function worldTurn(actor) {
  if (!isCreature(actor) || isDead(actor)) return;
  await serial(`turn:${actor.uuid}`, async () => {
    await tickRecovery(actor);
    const suffocating = isHoldingBreath(actor) && int(worldState(actor).breath.stage) > 0;
    if (isHoldingBreath(actor)) await breathTick(actor, { quiet: true });
    if (!suffocating && actorIsDying(actor) && game.settings.get("cts-dnd-35", SETTING)) await rollStabilization(actor);
    if (worldState(actor).burning && !isDead(actor)) await burnTick(actor);
    await processAfflictions(actor);
  });
}

const positions = new Map();
const remember = (c) => positions.set(c.id, { round: c.round || 0, turn: c.turn ?? null });

async function onCombatUpdate(combat, changed, options) {
  if (changed.turn === undefined && changed.round === undefined) return;
  const prev = combat.previous;
  const from = positions.get(combat.id) || (prev ? { round: prev.round, turn: prev.turn } : null);
  remember(combat);
  if (!combat.round || options?.direction < 0 || !isActiveGm()) return;
  const turns = combat.turns || [];
  const start = options?.ctsCombatStart ? null : from;
  for (const i of turnsPassed(turns.length, start, { round: combat.round, turn: combat.turn })) {
    const actor = turns[i]?.actor;
    if (actor) await worldTurn(actor).catch(log("Turn processing"));
  }
}

/** When a fight ends, offer a way to keep resolving dying creatures. */
async function onCombatEnd(combat) {
  if (!isActiveGm()) return;
  for (const c of combat.combatants ?? []) {
    const a = c.actor;
    if (!a || !actorIsDying(a) || !a.hasPlayerOwner) continue;
    await worldCard(a, "Still dying", para([
      `${esc(actorName(a))} is at ${int(a.system.attributes.hp.value)} HP.`,
      `${chatButton("world-first-aid", "First aid (Heal DC 15)", { uuid: a.uuid })} ${chatButton("world-stabilize", "Next round", { uuid: a.uuid })}`,
    ]));
  }
}

function due(actor) {
  const now = Number(game.time?.worldTime) || 0;
  const list = actor.system?.rules?.world?.afflictions;
  return Array.isArray(list) && list.some((a) => a && (a.delayed || a.due <= now));
}

function onChat(action, fn, { owner = true } = {}) {
  onChatAction(action, async (data, message, button) => {
    const actor = await actorFromUuid(data.uuid);
    if (!actor) return warn("That creature no longer exists.");
    if (owner && !canEdit(actor)) return warn(`You do not control ${actorName(actor)}.`);
    return fn(actor, data, message, button);
  });
}

const CURES = [
  [/^neutralize poison$/i, ["poison"]],
  [/^remove disease$/i, ["disease"]],
  [/^(heal|heal, mass|mass heal)$/i, ["poison", "disease"]],
];
async function cureFromSpell(spellName, targets) {
  const name = String(spellName || "").trim();
  const kinds = CURES.find(([re]) => re.test(name))?.[1];
  if (!kinds) return;
  for (const t of targets || []) {
    const actor = t?.system ? t : t?.actor;
    if (!actor || !afflictionList(actor).length) continue;
    let cured = 0;
    for (const kind of kinds) cured += await cureAffliction(actor, { kind });
    if (cured) await worldCard(actor, name, para([`${cured} affliction${cured > 1 ? "s" : ""} cured.`]));
  }
}

export function register() {
  registerRestHook(worldRestHook);
  game.settings.register("cts-dnd-35", SETTING, {
    name: "Automatic dying rolls",
    hint: "Each combat round, dying creatures roll a 10% chance to stabilize and otherwise lose 1 HP.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  Object.assign(game.ctsdnd35 ??= {}, {
    handleSkillRoll, runWorldProcedure, exposeToAffliction, cureAffliction, openRulesJournal,
  });

  onActorSheet((actor, root) => {
    if (actor.type === "trap" || actor.type === "object") {
      guard(() => (actor.type === "trap" ? renderTrapPanel : renderObjectPanel)(actor, root));
      return;
    }
    if (!isCreature(actor) || actor.flags?.["cts-dnd-35"]?.worldLoot) return;
    for (const fn of [renderSkillPanel, renderRecoveryPanel, renderStatusPanel, renderAuraPanel, renderRacePanel]) guard(() => fn(actor, root));
  });

  Hooks.on("updateCombat", (c, ch, o) => onCombatUpdate(c, ch, o).catch(log("Combat update")));
  Hooks.on("createCombat", remember);
  Hooks.on("deleteCombat", (c) => { positions.delete(c.id); onCombatEnd(c).catch(log("Combat end")); });

  Hooks.on("updateWorldTime", (_t, delta) => {
    if (delta <= 0 || !isActiveGm()) return;
    for (const a of allLiveActors()) if (due(a)) processAfflictions(a).catch(log("Affliction update"));
  });
  Hooks.on("ctsRest", (actor, plan) => {
    if (plan?.worldClockAdvances || !afflictionList(actor).length) return;
    processAfflictions(actor, { advanceBy: Math.round((Number(plan?.hours) || 0) * 3600) }).catch(log("Affliction update"));
  });

  Hooks.on("moveToken", (tok, movement) => {
    if (!isActiveGm() || movement?.method === "undo") return;
    trapsUnderMover(tok, movement?.origin, movement?.destination).catch(log("Trap trigger"));
  });

  // Keep the locked share of nonlethal damage in step when it is cleared by hand.
  Hooks.on("preUpdateActor", (actor, changed) => {
    const next = changed.system?.attributes?.hp?.nonlethal;
    const locked = int(worldState(actor).lockedNonlethal);
    if (next === undefined || !locked || int(next) >= locked) return;
    if (changed.system.rules?.world?.lockedNonlethal === undefined) foundry.utils.setProperty(changed, "system.rules.world.lockedNonlethal", Math.max(0, int(next)));
  });

  for (const h of ["createItem", "deleteItem", "updateItem"]) {
    Hooks.on(h, (item, ...rest) => {
      const actor = item.parent;
      if (item.type !== "buff" || !actor || rest.at(-1) !== game.user?.id) return;
      if (h === "createItem") cureFromSpell(item.name, [actor]).catch(log("Cure"));
      else if (/delay poison/i.test(item.name) && afflictionList(actor).some((a) => a.delayed)) processAfflictions(actor).catch(log("Delayed poison"));
    });
  }
  onRulesEvent("spellCast", ({ spell, targets }) => cureFromSpell(typeof spell === "string" ? spell : spell?.name, [...(targets || [])]));

  onChat("world-afflict-now", (a, d) => processAfflictions(a, { only: d.id }));
  onChat("world-first-aid", (a) => firstAid(healerForChat(), a), { owner: false });
  onChat("world-stabilize", async (a) => {
    const step = await rollStabilization(a);
    if (!step) return warn(`${actorName(a)} is not dying.`);
  });
  onChat("world-hazard-again", (a, d) => applyHazard(a, d.key, { bonus: d.bonus, depth: d.depth }));
  onChat("world-burn", (a, d) => (worldState(a).burning ? burnTick(a, { bonus: d.bonus }) : warn("The flames are already out.")));
  onChat("world-breath", (a, d) => (isHoldingBreath(a) ? breathTick(a, { skip: Boolean(d.skip) }) : warn(`${actorName(a)} is breathing normally.`)));
  onChat("world-drain-save", (a) => rollDrainSaves(a));
  onChat("world-trap", (a, d) => trapChatAction(a, d.a));
  onChatAction("world-loot", async ({ result, uuid }, _m, button) => {
    if (!game.user.isGM || !result) return;
    button.disabled = true;
    try {
      if (uuid) {
        const a = await actorFromUuid(uuid);
        if (!a) return warn("That creature no longer exists.");
        await giveTreasure(a, result);
        info(`Treasure given to ${a.name}.`);
      } else info(`${(await createLootContainer(result)).name} created.`);
    } catch (err) { button.disabled = false; throw err; }
  });

  addGmTool("Rules reference", () => openRulesJournal(), "Open the 3.5e rules reference journal");
  addGmTool("Poison / disease", () => promptAffliction(chosenActors().filter(isCreature)), "Expose targeted or selected creatures");
  addGmTool("Hazard", () => gmHazard(), "Apply an environmental hazard to targeted or selected creatures");
  addGmTool("Falling", () => gmFall(), "Falling damage for targeted or selected creatures");
  addGmTool("Falling object", () => gmFallingObject(), "Drop an object on targeted or selected creatures");
  addGmTool("Spring a trap", () => promptQuickTrap(chosenActors()), "Trigger a sample trap on targeted or selected creatures");
  addGmTool("Create trap / object", () => promptCreateTrap(), "Create and place a sample trap or breakable object");
  addGmTool("Add all traps & objects", async () => info(`${await seedTrapsAndObjects()} traps and objects added.`), "Add every SRD sample trap and object to the Actors directory");
  addGmTool("Add aura", () => promptAddAura(), "Give the selected creature an aura");
}

export function ready() {
  for (const c of game.combats ?? []) remember(c);
  registerAuraHooks();
}
