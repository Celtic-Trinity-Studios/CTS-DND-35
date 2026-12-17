/**
 * Hooks connecting dead actors (NPCs & Characters) to the Loot Container UI:
 * - Chat message "Loot" button on death announcements
 * - Token HUD "Loot" button for dead/lootable tokens
 * - Double-clicking a dead token on the canvas (works even for unowned tokens)
 */

import { LootApp } from "../apps/loot-app.mjs";
import { isActorLootable } from "../helpers/loot.mjs";

let _canvasDblClickEl = null;
let _canvasDblClickHandler = null;
let _tokenClickWrapped = false;

function _shouldOpenLootOnTokenDblClick(token, event) {
  const actor = token?.actor;
  if (!actor || !isActorLootable(actor)) return false;
  if (!token.visible && !game.user?.isGM) return false;
  if (event?.shiftKey) return false;

  // Players without ownership on a dead NPC or fallen ally always open Loot.
  if (!actor.isOwner && !game.user?.isGM) return true;

  // For GM/owner: dead NPCs open Loot (with an "Open Sheet" button inside);
  // dead Characters keep their normal sheet (and have a "Loot" button in header/HUD/chat).
  if (actor.type === "npc") return true;

  return false;
}

function _wrapTokenDoubleClick() {
  if (_tokenClickWrapped) return;
  const TokenCls = globalThis.CONFIG?.Token?.objectClass ?? globalThis.foundry?.canvas?.placeables?.Token ?? globalThis.Token;
  const proto = TokenCls?.prototype;
  if (!proto || typeof proto._onClickLeft2 !== "function") return;
  const original = proto._onClickLeft2;
  proto._onClickLeft2 = function ctsLootOnClickLeft2(event) {
    try {
      const nativeEvent = event?.data?.originalEvent ?? event?.nativeEvent ?? event;
      if (_shouldOpenLootOnTokenDblClick(this, nativeEvent)) {
        event?.stopPropagation?.();
        LootApp.open(this.actor);
        return;
      }
    } catch (err) {
      console.warn("CTS DND 3.5 | Loot token double-click check failed:", err);
    }
    return original.call(this, event);
  };
  _tokenClickWrapped = true;
}

function _bindUnownedCanvasDoubleClick() {
  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!view || view === _canvasDblClickEl) return;

  if (_canvasDblClickEl && _canvasDblClickHandler) {
    _canvasDblClickEl.removeEventListener("dblclick", _canvasDblClickHandler);
  }

  _canvasDblClickEl = view;
  _canvasDblClickHandler = (ev) => {
    if (ev.button !== 0 || ev.shiftKey) return;
    if (!canvas?.ready || canvas.activeLayer?.name !== "TokenLayer") return;
    if (game.user?.isGM) return; // GM is handled cleanly by _onClickLeft2 wrapper.

    const pos = canvas.mousePosition;
    if (!pos) return;
    const placeables = canvas.tokens?.placeables ?? [];
    for (let i = placeables.length - 1; i >= 0; i--) {
      const token = placeables[i];
      if (!token?.visible || !token.actor) continue;
      if (token.actor.isOwner) continue; // Owners are handled by _onClickLeft2 wrapper.
      if (!isActorLootable(token.actor)) continue;
      const b = token.bounds;
      if (!b) continue;
      if (pos.x >= b.x && pos.x <= b.x + b.width && pos.y >= b.y && pos.y <= b.y + b.height) {
        ev.preventDefault();
        ev.stopPropagation();
        LootApp.open(token.actor);
        return;
      }
    }
  };
  view.addEventListener("dblclick", _canvasDblClickHandler);
}

export function registerLootHooks() {
  _wrapTokenDoubleClick();

  Hooks.on("canvasReady", () => {
    _wrapTokenDoubleClick();
    _bindUnownedCanvasDoubleClick();
  });

  // Token HUD button for GM / owners on any lootable (dead) token.
  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    if (!token?.actor || !isActorLootable(token.actor)) return;
    if (!token.actor.isOwner && !game.user?.isGM) return;

    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-loot")) return;

    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control-icon cts-hud-loot";
    btn.title = game.i18n.localize("CTSDND35.Loot.OpenHud");
    btn.setAttribute("data-tooltip", btn.title);
    btn.innerHTML = `<i class="fas fa-box-open"></i>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      LootApp.open(token.actor);
    });
    col.appendChild(btn);
  });

  // Wire "Loot" button on death chat messages (Foundry v14 renderChatMessageHTML).
  Hooks.on("renderChatMessageHTML", (_message, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    for (const btn of root.querySelectorAll(".cts-chat-loot-btn")) {
      if (btn.dataset.ctsLootBound) continue;
      btn.dataset.ctsLootBound = "1";
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const uuid = btn.dataset.actorUuid;
        if (uuid) LootApp.open(uuid);
      });
    }
  });
}
