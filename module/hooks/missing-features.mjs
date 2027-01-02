/**
 * Runtime wiring for CTS features that close the remaining 3.5e table gaps:
 * charges, identification, containers, auras, detection, AoO prompts, poison,
 * ammo recovery, shared vision, deck casting, trap/object defaults, and GM tools.
 */

import { GmToolsApp } from "../apps/gm-tools-app.mjs";
import { PartyHudApp, PartyWindow } from "../apps/party-hud.mjs";
import { ammoExpendedAfter, recoverableAmmo, isAmmoItem } from "../helpers/ammo-recovery.mjs";
import { movementIgnoresAoo } from "../helpers/aoo-provoke.mjs";
import {
  canPlaceInContainer,
  containerContents,
  containerCreatePatch,
  isContainerItem,
  organizeContainerInventory,
  unpackItemPatch,
} from "../helpers/containers.mjs";
import { tokenVisionPatch } from "../helpers/detection-modes.mjs";
import { displayItemName, identifyItemPatch, isItemIdentified } from "../helpers/item-identify.mjs";
import { itemUsesCharges, spendCharge } from "../helpers/item-charges.mjs";
import { parsePoisonText } from "../helpers/poison-track.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { registerChatCardActionHooks } from "./chat-card-actions.mjs";

const FLAG_SCOPE = "cts-dnd-35";

function userAnswersForAoo(token) {
  const actor = token?.actor;
  if (!game.user) return false;
  if (!actor) return Boolean(game.user.isGM);
  const playerOwnerActive = [...(game.users ?? [])].some((user) => (
    !user.isGM && user.active && actor.testUserPermission?.(user, "OWNER")
  ));
  if (game.user.isGM) return !playerOwnerActive;
  return Boolean(actor.testUserPermission?.(game.user, "OWNER"));
}

async function applyDetectionToActorTokens(actor) {
  if (!actor) return;
  const patch = tokenVisionPatch(actor);
  const tokens = actor.getActiveTokens?.() ?? [];
  for (const token of tokens) {
    if (!token.document?.isOwner && !game.user?.isGM) continue;
    await token.document.update(patch);
  }
}

async function syncSharedVision() {
  if (!game.settings.get("cts-dnd-35", "sharedPartyVision")) return;
  const party = [...(game.actors ?? [])].filter((actor) => actor.type === "character" && actor.hasPlayerOwner);
  const observerIds = party.flatMap((actor) => game.users.filter((user) => actor.testUserPermission(user, "OWNER")).map((user) => user.id));
  for (const actor of party) {
    for (const token of actor.getActiveTokens?.() ?? []) {
      const observers = [...new Set([...(token.document.observerIds ?? []), ...observerIds])];
      if (game.user?.isGM) await token.document.update({ observerIds: observers });
    }
  }
}

async function handleConsumableUse(item) {
  if (item?.actor) {
    const { handleGearUse } = await import("../utils/gear-use.mjs");
    if (await handleGearUse(item, item.actor)) return;
  }
  if (!item || item.type !== "consumable") return;
  if (itemUsesCharges(item)) {
    const spent = spendCharge(item.system, 1);
    if (!spent.ok) {
      ui.notifications?.warn(`${item.name} has no charges left.`);
      return;
    }
    await item.update({ "system.charges": spent.charges });
    return;
  }
  const qty = Math.max(0, Math.floor(Number(item.system?.quantity) || 0));
  if (qty > 0) await item.update({ "system.quantity": qty - 1 });
}

async function recoverAmmoAfterCombat() {
  if (!game.user?.isGM || (game.users?.activeGM && game.users.activeGM.id !== game.user.id)) return;
  for (const actor of game.actors ?? []) {
    for (const item of actor.items ?? []) {
      if (!isAmmoItem(item) && !(item.type === "weapon" && item.system?.consumeAmmo)) continue;
      const expended = Math.max(0, Math.floor(Number(item.getFlag?.(FLAG_SCOPE, "ammoExpended")) || 0));
      if (!expended) continue;
      const recover = recoverableAmmo(expended);
      if (recover) {
        const qty = Math.max(0, Math.floor(Number(item.system?.quantity) || 0));
        await item.update({ "system.quantity": qty + recover });
      }
      await item.unsetFlag(FLAG_SCOPE, "ammoExpended");
    }
  }
}

async function promptAooForMove(tokenDoc, movement, operation) {
  if (!game.settings.get("cts-dnd-35", "promptAoo")) return;
  if (!tokenDoc || !canvas?.ready) return;
  if (canvas.scene && tokenDoc.parent?.id && tokenDoc.parent.id !== canvas.scene.id) return;
  if (movementIgnoresAoo(movement, operation, tokenDoc.actor)) return;

  const origin = movement?.origin;
  if (!origin) return;
  const destination = movement?.destination ?? {
    x: tokenDoc.x,
    y: tokenDoc.y,
    width: tokenDoc.width,
    height: tokenDoc.height,
  };
  if (origin.x === destination.x && origin.y === destination.y) return;

  if (movement?.method === "undo" || movement?.autoRotate) return;
  const { handleAooMove } = await import("../utils/combat-aoo.mjs");
  await handleAooMove(tokenDoc, movement, origin, destination, userAnswersForAoo);
}

async function applyAuras() {
  const { scheduleAuras } = await import("../utils/world-auras.mjs");
  scheduleAuras();
}

function injectItemExtras(app, html) {
  const item = app?.item ?? app?.document;
  if (!item) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const details = root?.querySelector?.('.tab[data-tab="details"], .sheet-body');
  if (!details || details.querySelector(".cts-item-gear-extras")) return;
  if (!["weapon", "armor", "equipment", "consumable", "buff", "feat", "feature"].includes(item.type)) return;
  const identified = isItemIdentified(item, { gmSeesAll: true, isGM: game.user?.isGM });
  const charges = item.system?.charges ?? { value: 0, max: 0 };
  const wrap = document.createElement("div");
  wrap.className = "cts-item-gear-extras";
  wrap.innerHTML = `
    <h4>Identification, charges, and container</h4>
    <div class="flexrow" style="gap:8px;flex-wrap:wrap;">
      <label><input type="checkbox" name="system.identified" ${identified ? "checked" : ""} /> Identified</label>
      <label>Charges <input type="number" name="system.charges.value" value="${charges.value ?? 0}" min="0" /></label>
      <label>Max <input type="number" name="system.charges.max" value="${charges.max ?? 0}" min="0" /></label>
      <label><input type="checkbox" name="system.container" ${item.system?.container ? "checked" : ""} /> Container</label>
      <label>Capacity (lb) <input type="number" name="system.containerCapacity" value="${item.system?.containerCapacity ?? 0}" min="0" /></label>
    </div>
  `;
  details.appendChild(wrap);
}

function injectActorInventoryExtras(app, html) {
  const actor = app?.actor;
  if (!actor) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const inventory = root?.querySelector?.(".cts-inventory-tab");
  if (!inventory) return;
  root.querySelectorAll(".cts-inventory-row .item-name").forEach((el) => {
    const id = el.closest("[data-item-id]")?.dataset?.itemId;
    const item = actor.items.get(id);
    if (!item) return;
    el.textContent = displayItemName(item, { gmSeesAll: true, isGM: game.user?.isGM });
  });
}

function injectTrapObjectFields(app, html) {
  const actor = app?.actor;
  if (!actor || (actor.type !== "trap" && actor.type !== "object")) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const header = root?.querySelector?.(".cts-card-header, .sheet-header");
  if (!header || root.querySelector(".cts-trap-object-fields")) return;
  const box = document.createElement("div");
  box.className = "cts-trap-object-fields";
  if (actor.type === "trap") {
    const trap = actor.system?.details?.trap ?? {};
    box.innerHTML = `
      <h3>Trap</h3>
      <label>Search DC <input type="number" name="system.details.trap.searchDc" value="${trap.searchDc ?? 20}" /></label>
      <label>Disable DC <input type="number" name="system.details.trap.disableDc" value="${trap.disableDc ?? 20}" /></label>
      <label>Attack <input type="number" name="system.details.trap.attackBonus" value="${trap.attackBonus ?? 0}" /></label>
      <label>Damage <input type="text" name="system.details.trap.damage" value="${trap.damage ?? "1d6"}" /></label>
    `;
  } else {
    const obj = actor.system?.details?.object ?? {};
    box.innerHTML = `
      <h3>Object</h3>
      <label>Hardness <input type="number" name="system.details.object.hardness" value="${obj.hardness ?? 5}" /></label>
      <label>Break DC <input type="number" name="system.details.object.breakDc" value="${obj.breakDc ?? 15}" /></label>
    `;
  }
  header.insertAdjacentElement("afterend", box);
}

function injectSidebarButtons() {
  if (document.querySelector("#cts-dnd-35-gm-tools-sidebar")) return;
  const importBtn = document.querySelector("#cts-dnd-35-import-data-sidebar");
  const houseBtn = document.querySelector("#cts-dnd-35-house-rules-sidebar");
  const anchor = importBtn || houseBtn;
  if (!anchor?.insertAdjacentElement) return;
  if (game.user?.isGM) {
    const gmBtn = document.createElement("button");
    gmBtn.type = "button";
    gmBtn.id = "cts-dnd-35-gm-tools-sidebar";
    gmBtn.className = anchor.className || "button";
    gmBtn.innerHTML = `<i class="fas fa-hat-wizard"></i> <span>GM Tools</span>`;
    gmBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      GmToolsApp.open();
    });
    anchor.insertAdjacentElement("afterend", gmBtn);
    if (game.ctsdnd35?.openPlayerSettings && !document.querySelector("#cts-dnd-35-player-settings-sidebar")) {
      const pushBtn = document.createElement("button");
      pushBtn.type = "button";
      pushBtn.id = "cts-dnd-35-player-settings-sidebar";
      pushBtn.className = anchor.className || "button";
      pushBtn.innerHTML = `<i class="fa-solid fa-sliders"></i> <span>Player Settings</span>`;
      pushBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        game.ctsdnd35.openPlayerSettings();
      });
      gmBtn.insertAdjacentElement("afterend", pushBtn);
    }
  }
  if (!document.querySelector("#cts-dnd-35-party-hud-sidebar")) {
    const partyBtn = document.createElement("button");
    partyBtn.type = "button";
    partyBtn.id = "cts-dnd-35-party-hud-sidebar";
    partyBtn.className = anchor.className || "button";
    partyBtn.innerHTML = `<i class="fas fa-users"></i> <span>Party</span>`;
    partyBtn.title = game.i18n?.localize?.("CTSDND35.PartyHud.ToggleHint") || "Show or hide the party window";
    partyBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      if (PartyWindow.hidden || PartyWindow.collapsed) PartyWindow.show();
      else PartyWindow.hide();
    });
    (document.querySelector("#cts-dnd-35-gm-tools-sidebar") || anchor).insertAdjacentElement("afterend", partyBtn);
  }
}

export function registerMissingFeatureSettings() {
  game.settings.register("cts-dnd-35", "promptAoo", {
    name: "Prompt attacks of opportunity",
    hint: "When a token leaves an opponent's threatened square, ask that opponent's owner or the GM whether to take an attack of opportunity.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.register("cts-dnd-35", "sharedPartyVision", {
    name: "Shared party vision",
    hint: "Player characters share token vision with each other.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
  game.settings.register("cts-dnd-35", "deckCasting", {
    name: "Deck casting",
    hint: "Prepared casters draw a random prepared spell from those still available instead of picking from the list.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
  game.settings.register("cts-dnd-35", "identifyMagicItems", {
    name: "Hide unidentified magic items",
    hint: "Magic items start unidentified. Players see a generic name until a GM identifies the item.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
}

export function registerMissingFeatureHooks() {
  registerChatCardActionHooks();

  Hooks.on("renderItemSheet", (app, html) => injectItemExtras(app, html));
  Hooks.on("renderActorSheet", (app, html) => {
    injectActorInventoryExtras(app, html);
    injectTrapObjectFields(app, html);
  });
  Hooks.on("renderSidebarTab", () => queueMicrotask(injectSidebarButtons));
  Hooks.on("ready", () => {
    injectSidebarButtons();
    window.setTimeout(injectSidebarButtons, 800);
  });

  Hooks.on("createItem", async (item) => {
    const patch = containerCreatePatch(item);
    if (!patch) return;
    if (item.isOwner === false && !game.user?.isGM) return;
    await item.update(patch);
  });

  Hooks.on("preDeleteItem", async (item) => {
    if (!item?.actor || !isContainerItem(item)) return;
    const children = containerContents(item.actor.items, item.id);
    if (!children.length) return;
    await item.actor.updateEmbeddedDocuments(
      "Item",
      children.map((child) => ({ _id: child.id, ...unpackItemPatch() })),
    );
  });

  Hooks.on("preCreateItem", (item, data) => {
    if (!game.settings.get("cts-dnd-35", "identifyMagicItems")) return;
    if (!["weapon", "armor", "equipment", "consumable"].includes(data.type || item.type)) return;
    if (foundry.utils.getProperty(data, "system.identified") === undefined) {
      item.updateSource({ "system.identified": false });
    }
  });

  // preUpdateItem still holds the old quantity.
  Hooks.on("preUpdateItem", (item, changed) => {
    if (!game.combat?.started || !item.actor) return;
    if (foundry.utils.hasProperty(changed, "system.quantity") && (isAmmoItem(item) || item.system?.consumeAmmo)) {
      const expended = ammoExpendedAfter(item.system?.quantity, foundry.utils.getProperty(changed, "system.quantity"), item.getFlag(FLAG_SCOPE, "ammoExpended"));
      if (expended != null) foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.ammoExpended`, expended);
    }
  });

  Hooks.on("updateCombat", async (combat, changed) => {
    if (changed.round === 0 || combat.started === false) await recoverAmmoAfterCombat();
  });
  Hooks.on("deleteCombat", async () => recoverAmmoAfterCombat());

  Hooks.on("moveToken", (tokenDoc, movement, operation) => {
    void promptAooForMove(tokenDoc, movement, operation).catch((err) => {
      console.warn("CTS 3.5e SRD | Attack of opportunity prompt failed.", err);
    });
  });

  Hooks.on("updateActor", async (actor, changed) => {
    if (foundry.utils.hasProperty(changed, "system.traits.senses")) await applyDetectionToActorTokens(actor);
  });
  Hooks.on("canvasReady", async () => {
    for (const token of canvas.tokens?.placeables ?? []) {
      if (token.actor) await applyDetectionToActorTokens(token.actor);
    }
    await applyAuras();
    await syncSharedVision();
  });

  Hooks.on("dropActorSheetData", async (actor, sheet, data) => {
    if (data?.type !== "Item" || !data.containerId) return;
  });

  game.ctsdnd35.openGmTools = () => GmToolsApp.open();
  game.ctsdnd35.openPartyHud = () => PartyHudApp.open();
  game.ctsdnd35.identifyItem = async (item, identified = true) => item?.update?.(identifyItemPatch(identified));
  game.ctsdnd35.useConsumable = (item) => handleConsumableUse(item);
  game.ctsdnd35.placeInContainer = async (item, container) => {
    const weightPercent = getHouseRules().itemWeightPercent;
    const organized = organizeContainerInventory(item.actor?.items ?? [], weightPercent);
    const row = organized.containers.find((entry) => entry.id === container.id);
    const check = canPlaceInContainer(item, container, row?.weightLb ?? 0, weightPercent);
    if (!check.ok) {
      ui.notifications?.warn(check.reason);
      return false;
    }
    await item.update({ "system.containerId": container.id });
    return true;
  };
  game.ctsdnd35.parsePoisonText = parsePoisonText;
  game.ctsdnd35.isContainerItem = isContainerItem;
}

export async function maybeDeckCast(actor, spell) {
  if (!game.settings.get("cts-dnd-35", "deckCasting")) return spell;
  if (!actor || !spell) return spell;
  const prepared = actor.items.filter((item) => item.type === "spell" && Math.floor(Number(item.system?.prepared) || 0) > 0);
  if (!prepared.length) return spell;
  return prepared[Math.floor(Math.random() * prepared.length)];
}
