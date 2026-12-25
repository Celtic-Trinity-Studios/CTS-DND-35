/**
 * Runtime wiring for CTS features that close the remaining 3.5e table gaps:
 * charges, identification, containers, auras, detection, AoO prompts, poison,
 * ammo recovery, shared vision, deck casting, trap/object defaults, and GM tools.
 */

import { GmToolsApp } from "../apps/gm-tools-app.mjs";
import { PartyHudApp } from "../apps/party-hud.mjs";
import { recoverableAmmo, isAmmoItem } from "../helpers/ammo-recovery.mjs";
import { movementProvokesAoo, threatenedByTokens } from "../helpers/aoo-provoke.mjs";
import { auraAppliesTo, normalizeAura, tokenInAura } from "../helpers/aura-rules.mjs";
import { canPlaceInContainer, isContainerItem, organizeContainerInventory } from "../helpers/containers.mjs";
import { tokenVisionPatch } from "../helpers/detection-modes.mjs";
import { displayItemName, identifyItemPatch, isItemIdentified } from "../helpers/item-identify.mjs";
import { itemUsesCharges, spendCharge } from "../helpers/item-charges.mjs";
import { parsePoisonText } from "../helpers/poison-track.mjs";
import { registerChatCardActionHooks } from "./chat-card-actions.mjs";

const FLAG_SCOPE = "cts-dnd-35";

function tokenDistanceFt(a, b) {
  if (!a || !b || !canvas?.grid) return 999;
  try {
    return canvas.grid.measurePath([a.center ?? a, b.center ?? b])?.distance ?? 999;
  } catch {
    const dx = (Number(a.x) || 0) - (Number(b.x) || 0);
    const dy = (Number(a.y) || 0) - (Number(b.y) || 0);
    return Math.hypot(dx, dy) / (canvas.grid.size || 1) * (canvas.scene?.grid?.distance || 5);
  }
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
  if (!game.user?.isGM) return;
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

async function promptAoo(mover, origin) {
  if (!game.settings.get("cts-dnd-35", "promptAoo")) return;
  const tokens = canvas.tokens?.placeables ?? [];
  const before = threatenedByTokens({ ...mover, x: origin.x, y: origin.y, center: origin }, tokens, (a, b) => tokenDistanceFt(a, b));
  const after = threatenedByTokens(mover, tokens, (a, b) => tokenDistanceFt(a, b));
  const afterIds = new Set(after.map((token) => token.id));
  const leavers = before.filter((token) => !afterIds.has(token.id));
  if (!leavers.length) return;
  const names = leavers.map((token) => token.name).join(", ");
  const go = await Dialog.confirm({
    title: "Attack of opportunity",
    content: `<p>${mover.name} left a threatened square. ${names} may make an attack of opportunity.</p>`,
  });
  if (!go) return;
  for (const token of leavers) {
    const weapon = token.actor?.items?.find((item) => item.type === "weapon" && item.system?.equipped !== false);
    if (weapon) await weapon.roll();
  }
}

async function applyAuras() {
  const tokens = canvas.tokens?.placeables ?? [];
  for (const source of tokens) {
    const auras = source.actor?.items?.filter((item) => item.type === "aura") ?? [];
    for (const auraItem of auras) {
      const aura = normalizeAura(auraItem.system);
      if (!aura.active) continue;
      for (const target of tokens) {
        if (!tokenInAura(source, target, aura.radiusFt, canvas.scene?.grid?.distance || 5)) continue;
        if (!auraAppliesTo({
          sourceDisposition: source.document?.disposition,
          targetDisposition: target.document?.disposition,
          affects: aura.affects,
        })) continue;
        if (aura.saveAbility && aura.saveDc != null && target.actor?.isOwner) {
          /* Save buttons live on the aura chat card when the GM posts it. */
        }
      }
    }
  }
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
  const changes = Array.isArray(item.system?.changes) ? item.system.changes : [];
  const wrap = document.createElement("div");
  wrap.className = "cts-item-gear-extras";
  wrap.innerHTML = `
    <h4>Identification, charges, container, and changes</h4>
    <div class="flexrow" style="gap:8px;flex-wrap:wrap;">
      <label><input type="checkbox" name="system.identified" ${identified ? "checked" : ""} /> Identified</label>
      <label>Charges <input type="number" name="system.charges.value" value="${charges.value ?? 0}" min="0" /></label>
      <label>Max <input type="number" name="system.charges.max" value="${charges.max ?? 0}" min="0" /></label>
      <label><input type="checkbox" name="system.container" ${item.system?.container ? "checked" : ""} /> Container</label>
      <label>Capacity (lb) <input type="number" name="system.containerCapacity" value="${item.system?.containerCapacity ?? 0}" min="0" /></label>
    </div>
    <p class="notes">Changes use formulas such as +2 or floor(@level/2).</p>
    <div class="cts-item-changes">
      ${(changes.length ? changes : [{ key: "ac", formula: "" }]).map((change, index) => `
        <div class="flexrow" style="gap:6px;">
          <input type="text" name="system.changes.${index}.key" value="${change.key || "ac"}" placeholder="ac" />
          <input type="text" name="system.changes.${index}.formula" value="${change.formula || ""}" placeholder="+1" />
        </div>`).join("")}
    </div>
  `;
  details.appendChild(wrap);
}

function injectActorInventoryExtras(app, html) {
  const actor = app?.actor;
  if (!actor) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const inventory = root?.querySelector?.(".cts-inventory-tab");
  if (!inventory || inventory.querySelector(".cts-container-block")) return;
  const organized = organizeContainerInventory(actor.items);
  if (organized.containers.length) {
    const block = document.createElement("div");
    block.className = "cts-container-block";
    block.innerHTML = `<h3>Containers</h3>` + organized.containers.map((row) => {
      const kids = row.children.map((child) => `<div>${displayItemName(child, { gmSeesAll: true, isGM: game.user?.isGM })}</div>`).join("") || "<p>Empty</p>";
      return `<div class="cts-container-card"><strong>${row.item.name}</strong> <small>${row.weightLb}/${row.capacityLb || "∞"} lb</small>${kids}</div>`;
    }).join("");
    inventory.appendChild(block);
  }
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
  }
  if (!document.querySelector("#cts-dnd-35-party-hud-sidebar")) {
    const partyBtn = document.createElement("button");
    partyBtn.type = "button";
    partyBtn.id = "cts-dnd-35-party-hud-sidebar";
    partyBtn.className = anchor.className || "button";
    partyBtn.innerHTML = `<i class="fas fa-users"></i> <span>Party</span>`;
    partyBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      PartyHudApp.open();
    });
    (document.querySelector("#cts-dnd-35-gm-tools-sidebar") || anchor).insertAdjacentElement("afterend", partyBtn);
  }
}

export function registerMissingFeatureSettings() {
  game.settings.register("cts-dnd-35", "promptAoo", {
    name: "Prompt attacks of opportunity",
    hint: "When a token leaves a threatened square, ask whether threatened creatures take an attack of opportunity.",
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

  Hooks.on("renderChatMessage", () => {});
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

  Hooks.on("preCreateItem", (item, data) => {
    if (!game.settings.get("cts-dnd-35", "identifyMagicItems")) return;
    if (!["weapon", "armor", "equipment", "consumable"].includes(data.type || item.type)) return;
    if (foundry.utils.getProperty(data, "system.identified") === undefined) {
      item.updateSource({ "system.identified": false });
    }
  });

  Hooks.on("updateItem", async (item, changed) => {
    if (foundry.utils.hasProperty(changed, "system.quantity") && (isAmmoItem(item) || item.system?.consumeAmmo)) {
      const before = Math.floor(Number(item.system?.quantity) || 0);
      const after = Math.floor(Number(foundry.utils.getProperty(changed, "system.quantity")) || 0);
      if (after < before) {
        const expended = Math.max(0, Math.floor(Number(item.getFlag(FLAG_SCOPE, "ammoExpended")) || 0)) + (before - after);
        await item.setFlag(FLAG_SCOPE, "ammoExpended", expended);
      }
    }
  });

  Hooks.on("updateCombat", async (combat, changed) => {
    if (changed.round === 0 || combat.started === false) await recoverAmmoAfterCombat();
  });
  Hooks.on("deleteCombat", async () => recoverAmmoAfterCombat());

  Hooks.on("preUpdateToken", (token, change) => {
    if (change.x == null && change.y == null) return;
    token._ctsMoveOrigin = { x: token.x, y: token.y };
  });
  Hooks.on("updateToken", async (token, change) => {
    if (change.x == null && change.y == null) return;
    const origin = token._ctsMoveOrigin;
    if (!origin) return;
    const placeable = token.object;
    if (placeable) await promptAoo(placeable, origin);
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
    const organized = organizeContainerInventory(item.actor?.items ?? []);
    const row = organized.containers.find((entry) => entry.id === container.id);
    const check = canPlaceInContainer(item, container, row?.weightLb ?? 0);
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
