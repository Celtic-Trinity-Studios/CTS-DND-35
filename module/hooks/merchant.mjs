/**
 * Hooks connecting merchant NPC tokens to the Merchant Shop UI:
 * - Single-clicking or double-clicking an unowned merchant token on the canvas as a player
 * - Double-clicking a merchant token when the user lacks ownership (e.g. Observer permission)
 * - Token HUD "Open shop" button for GM / owners on merchant tokens
 */

import { MerchantApp, resolveDefaultMerchantBuyer } from "../apps/merchant-app.mjs";
import { isActorLootable, isWithinClickDragThreshold } from "../helpers/loot.mjs";
import { tapThresholdForEvent } from "../helpers/touch.mjs";
import { isTargetModeActive } from "./touch-interactions.mjs";
import {
  findUnownedMerchantTokenAt,
  isActorMerchant,
  shouldOpenMerchantOnTokenDblClick,
} from "../utils/merchant-trade.mjs";

let _canvasEl = null;
let _canvasDblClickHandler = null;
let _windowPointerDownHandler = null;
let _windowPointerUpHandler = null;
let _windowPointerCancelHandler = null;
let _leftDown = null;
let _tokenClickWrapped = false;

function _canvasPointFromEvent(ev) {
  if (typeof canvas?.canvasCoordinatesFromClient === "function") {
    return canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  }
  return canvas?.mousePosition ?? null;
}

function _isPlayerTokenSelectReady() {
  if (game.user?.isGM) return false;
  if (!canvas?.ready || canvas.activeLayer?.name !== "TokenLayer") return false;
  if (canvas.controls?.ruler?.active) return false;
  const tool = game.activeTool;
  if (tool && tool !== "select") return false;
  return true;
}

function _hasModifierKey(ev) {
  return Boolean(ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey);
}

function _wrapTokenDoubleClick() {
  if (_tokenClickWrapped) return;
  const TokenCls =
    globalThis.CONFIG?.Token?.objectClass ??
    globalThis.foundry?.canvas?.placeables?.Token ??
    globalThis.Token;
  const proto = TokenCls?.prototype;
  if (!proto || typeof proto._onClickLeft2 !== "function") return;
  const original = proto._onClickLeft2;
  proto._onClickLeft2 = function ctsMerchantOnClickLeft2(event) {
    try {
      const nativeEvent = event?.data?.originalEvent ?? event?.nativeEvent ?? event;
      if (shouldOpenMerchantOnTokenDblClick(this, nativeEvent, { isGM: Boolean(game.user?.isGM) })) {
        event?.stopPropagation?.();
        MerchantApp.open(this.actor);
        return;
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Merchant token double-click check failed:", err);
    }
    return original.call(this, event);
  };
  _tokenClickWrapped = true;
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
  _leftDown = null;

  _canvasDblClickHandler = (ev) => {
    if (ev.button !== 0 || ev.shiftKey) return;
    if (!canvas?.ready || canvas.activeLayer?.name !== "TokenLayer") return;
    if (game.user?.isGM) return;

    const token = findUnownedMerchantTokenAt(canvas.tokens?.placeables, _canvasPointFromEvent(ev));
    if (!token) return;
    ev.preventDefault();
    ev.stopPropagation();
    MerchantApp.open(token.actor);
  };
  view.addEventListener("dblclick", _canvasDblClickHandler);

  // Track left-click on window so players can click an unowned merchant token to open the shop.
  // Capture the currently selected buyer on pointerdown in case Foundry clears token selection.
  _windowPointerDownHandler = (ev) => {
    if (_leftDown && _leftDown.pointerId !== ev.pointerId) {
      // Cancel pending tap when a second finger touches down (pinch-zoom / two-finger pan).
      _leftDown = null;
      return;
    }
    if (isTargetModeActive() || ev.target !== view || ev.button !== 0 || _hasModifierKey(ev)) {
      _leftDown = null;
      return;
    }
    if (typeof ev.buttons === "number" && ev.buttons !== 1) {
      _leftDown = null;
      return;
    }
    if (!_isPlayerTokenSelectReady()) {
      _leftDown = null;
      return;
    }
    const token = findUnownedMerchantTokenAt(canvas.tokens?.placeables, _canvasPointFromEvent(ev));
    if (!token) {
      _leftDown = null;
      return;
    }
    _leftDown = {
      x: ev.clientX,
      y: ev.clientY,
      pointerId: ev.pointerId,
      buyer: resolveDefaultMerchantBuyer(token.actor?.uuid),
    };
  };

  _windowPointerUpHandler = (ev) => {
    const down = _leftDown;
    if (!down || down.pointerId !== ev.pointerId) return;
    _leftDown = null;

    if (isTargetModeActive() || ev.button !== 0 || ev.target !== view || _hasModifierKey(ev)) return;
    if (!isWithinClickDragThreshold(down, { x: ev.clientX, y: ev.clientY }, tapThresholdForEvent(ev))) return;
    if (!_isPlayerTokenSelectReady()) return;

    const token = findUnownedMerchantTokenAt(canvas.tokens?.placeables, _canvasPointFromEvent(ev));
    if (!token) return;

    ev.preventDefault();
    ev.stopPropagation();
    MerchantApp.open(token.actor, down.buyer);
  };

  _windowPointerCancelHandler = (ev) => {
    if (_leftDown && _leftDown.pointerId === ev.pointerId) {
      _leftDown = null;
    }
  };

  window.addEventListener("pointerdown", _windowPointerDownHandler);
  window.addEventListener("pointerup", _windowPointerUpHandler);
  window.addEventListener("pointercancel", _windowPointerCancelHandler);
}

export function registerMerchantHooks() {
  _wrapTokenDoubleClick();

  Hooks.on("canvasReady", () => {
    _leftDown = null;
    _wrapTokenDoubleClick();
    _bindUnownedCanvasInteractions();
  });

  // Token HUD button for GM / owners on any active, living merchant token.
  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    if (!token?.actor || !isActorMerchant(token.actor) || isActorLootable(token.actor)) return;
    if (!token.actor.isOwner && !game.user?.isGM) return;

    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-merchant")) return;

    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control-icon cts-hud-merchant";
    btn.title = game.i18n.localize("CTSDND35.MerchantOpenShop");
    btn.setAttribute("data-tooltip", btn.title);
    btn.innerHTML = `<i class="fas fa-store"></i>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      MerchantApp.open(token.actor);
    });
    col.appendChild(btn);
  });
}
