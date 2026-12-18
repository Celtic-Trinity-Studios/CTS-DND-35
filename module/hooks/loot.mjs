/**
 * Hooks connecting dead actors (NPCs & Characters) to the Loot Container UI:
 * - Chat message "Loot" button on death announcements
 * - Token HUD "Loot" button for dead/lootable tokens
 * - Double-clicking a dead token on the canvas (works even for unowned tokens)
 * - Right-clicking an unowned dead/lootable token on the canvas as a player
 */

import { LootApp } from "../apps/loot-app.mjs";
import {
  findUnownedLootableTokenAt,
  isActorLootable,
  isWithinClickDragThreshold,
} from "../helpers/loot.mjs";

let _canvasEl = null;
let _canvasDblClickHandler = null;
let _windowPointerDownHandler = null;
let _windowPointerUpHandler = null;
let _windowPointerCancelHandler = null;
let _rightDown = null;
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
      console.warn("CTS 3.5e SRD | Loot token double-click check failed:", err);
    }
    return original.call(this, event);
  };
  _tokenClickWrapped = true;
}

function _canvasPointFromEvent(ev) {
  if (typeof canvas?.canvasCoordinatesFromClient === "function") {
    return canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  }
  return canvas?.mousePosition ?? null;
}

function _isPlayerTokenLayerReady() {
  if (game.user?.isGM) return false;
  if (!canvas?.ready || canvas.activeLayer?.name !== "TokenLayer") return false;
  if (canvas.controls?.ruler?.active) return false;
  return true;
}

function _hasModifierKey(ev) {
  return Boolean(ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey);
}

function _suppressNextContextMenu() {
  const suppressContext = (cev) => {
    cev.preventDefault();
    cev.stopPropagation();
  };
  window.addEventListener("contextmenu", suppressContext, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("contextmenu", suppressContext, true), 250);
}

function _bindUnownedCanvasInteractions() {
  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!view || view === _canvasEl) return;

  if (_canvasEl && _canvasDblClickHandler) {
    _canvasEl.removeEventListener("dblclick", _canvasDblClickHandler);
  }
  if (_windowPointerDownHandler) {
    window.removeEventListener("pointerdown", _windowPointerDownHandler);
  }
  if (_windowPointerUpHandler) {
    window.removeEventListener("pointerup", _windowPointerUpHandler);
  }
  if (_windowPointerCancelHandler) {
    window.removeEventListener("pointercancel", _windowPointerCancelHandler);
  }

  _canvasEl = view;
  _rightDown = null;

  _canvasDblClickHandler = (ev) => {
    if (ev.button !== 0 || ev.shiftKey) return;
    if (!canvas?.ready || canvas.activeLayer?.name !== "TokenLayer") return;
    if (game.user?.isGM) return; // GM is handled cleanly by _onClickLeft2 wrapper.

    const token = findUnownedLootableTokenAt(canvas.tokens?.placeables, _canvasPointFromEvent(ev));
    if (!token) return;
    ev.preventDefault();
    ev.stopPropagation();
    LootApp.open(token.actor);
  };
  view.addEventListener("dblclick", _canvasDblClickHandler);

  // Track right-click on window (bubble phase) so capture-phase cancellations on the
  // canvas (e.g. spell area picker calling stopPropagation) are naturally respected,
  // and distinguish clicks from right-click canvas drags.
  _windowPointerDownHandler = (ev) => {
    if (ev.target !== view || ev.button !== 2 || _hasModifierKey(ev)) {
      _rightDown = null;
      return;
    }
    if (typeof ev.buttons === "number" && ev.buttons !== 2) {
      _rightDown = null;
      return;
    }
    if (!_isPlayerTokenLayerReady()) {
      _rightDown = null;
      return;
    }
    _rightDown = { x: ev.clientX, y: ev.clientY, pointerId: ev.pointerId };
  };

  _windowPointerUpHandler = (ev) => {
    const down = _rightDown;
    if (!down || down.pointerId !== ev.pointerId) return;
    _rightDown = null;

    if (ev.button !== 2 || ev.target !== view || _hasModifierKey(ev)) return;
    if (!isWithinClickDragThreshold(down, { x: ev.clientX, y: ev.clientY })) return;
    if (!_isPlayerTokenLayerReady()) return;

    const token = findUnownedLootableTokenAt(canvas.tokens?.placeables, _canvasPointFromEvent(ev));
    if (!token) return;

    _suppressNextContextMenu();
    ev.preventDefault();
    ev.stopPropagation();
    LootApp.open(token.actor);
  };

  _windowPointerCancelHandler = (ev) => {
    if (_rightDown && _rightDown.pointerId === ev.pointerId) {
      _rightDown = null;
    }
  };

  window.addEventListener("pointerdown", _windowPointerDownHandler);
  window.addEventListener("pointerup", _windowPointerUpHandler);
  window.addEventListener("pointercancel", _windowPointerCancelHandler);
}

export function registerLootHooks() {
  _wrapTokenDoubleClick();

  Hooks.on("canvasReady", () => {
    _rightDown = null;
    _wrapTokenDoubleClick();
    _bindUnownedCanvasInteractions();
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
