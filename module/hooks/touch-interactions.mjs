/**
 * Touch-friendly canvas interactions and explicit Target Mode:
 * - Single-tap an unowned dead/lootable token on touch to open LootApp
 *   (merchants continue to be handled by merchant.mjs with touch-aware threshold)
 * - Single-tap an unowned living enemy/NPC token on touch to toggle targeting
 * - Explicit Target Mode (toggled from the Combat Bar) so players & GMs can tap/click
 *   any visible token to target/untarget without losing control of their attacker
 * - Multi-touch guard so pinch-zoom and two-finger pan gestures never trigger taps
 */

import { LootApp } from "../apps/loot-app.mjs";
import {
  classifyUnownedTokenTap,
  createMultiTouchGuard,
  detectTouchEnvironment,
  findTopmostTokenAt,
  isTouchModeActive,
  isTouchPointer,
  isWithinTapThreshold,
} from "../helpers/touch.mjs";

const BANNER_ID = "cts-target-mode-hud";

let _registered = false;
let _targetMode = false;
let _targetModeListeners = new Set();
let _bannerEl = null;
let _prevCursor = "";

let _canvasEl = null;
let _unownedDown = null;
let _targetDown = null;
let _sawTouchRecently = false;
const _multiTouch = createMultiTouchGuard();

function _getTouchSetting() {
  try {
    return String(game.settings.get("cts-dnd-35", "touchMode") || "auto");
  } catch {
    return "auto";
  }
}

/**
 * Return true if touch-mode conveniences should currently be active.
 * @returns {boolean}
 */
export function isTouchModeEnabled() {
  const env = detectTouchEnvironment();
  if (_sawTouchRecently) env.pointerType = "touch";
  return isTouchModeActive(_getTouchSetting(), env);
}

/**
 * Keep `body.cts-touch-mode` in sync with the client Touch Mode setting / pointer capability.
 */
export function syncTouchBodyClass() {
  if (typeof document === "undefined" || !document.body) return;
  document.body.classList.toggle("cts-touch-mode", isTouchModeEnabled());
}

/**
 * Return true when explicit Target Mode is armed.
 * @returns {boolean}
 */
export function isTargetModeActive() {
  return _targetMode;
}

/**
 * Subscribe to Target Mode state changes. Returns an unsubscribe function.
 * @param {(active: boolean) => void} listener
 * @returns {() => void}
 */
export function onTargetModeChange(listener) {
  if (typeof listener !== "function") return () => {};
  _targetModeListeners.add(listener);
  return () => _targetModeListeners.delete(listener);
}

function _getCanvasView() {
  return canvas?.app?.canvas ?? canvas?.app?.view ?? null;
}

function _canvasPointFromEvent(ev) {
  if (typeof canvas?.canvasCoordinatesFromClient === "function") {
    return canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  }
  return canvas?.mousePosition ?? null;
}

function _hasModifierKey(ev) {
  return Boolean(ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey);
}

function _isPlayerTokenSelectReady() {
  if (game.user?.isGM) return false;
  if (!canvas?.ready || canvas.activeLayer?.name !== "TokenLayer") return false;
  if (canvas.controls?.ruler?.active) return false;
  const tool = game.activeTool;
  if (tool && tool !== "select") return false;
  return true;
}

function _localize(key, fallback) {
  const val = game.i18n?.localize?.(key);
  return val && val !== key ? val : fallback;
}

function _updateBanner() {
  if (typeof document === "undefined") return;
  const view = _getCanvasView();
  if (!_targetMode) {
    _bannerEl?.remove();
    _bannerEl = null;
    if (view && _prevCursor !== null && view.style.cursor === "crosshair") {
      view.style.cursor = _prevCursor;
    }
    _prevCursor = "";
    return;
  }

  if (view && view.style.cursor !== "crosshair") {
    _prevCursor = view.style.cursor || "";
    view.style.cursor = "crosshair";
  }

  if (!_bannerEl) {
    const el = document.createElement("div");
    el.id = BANNER_ID;
    el.className = "cts-token-picker-hud cts-target-mode-hud";
    el.innerHTML = `
      <i class="fas fa-crosshairs"></i>
      <span></span>
      <button type="button"></button>
    `;
    el.querySelector("span").textContent = _localize(
      "CTSDND35.Touch.TargetModeBanner",
      "Tap a token to target",
    );
    const btn = el.querySelector("button");
    btn.textContent = _localize("CTSDND35.CombatBar.Cancel", "Cancel");
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      setTargetMode(false);
    });
    document.body.appendChild(el);
    _bannerEl = el;
  }
}

/**
 * Enable or disable explicit Target Mode.
 * @param {boolean} active
 */
export function setTargetMode(active) {
  const next = Boolean(active);
  if (next === _targetMode) return;
  _targetMode = next;
  _targetDown = null;
  _updateBanner();
  for (const fn of _targetModeListeners) {
    try {
      fn(_targetMode);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Target mode listener failed.", err);
    }
  }
}

/**
 * Toggle explicit Target Mode on/off.
 * @returns {boolean} New active state
 */
export function toggleTargetMode() {
  setTargetMode(!_targetMode);
  return _targetMode;
}

/**
 * Toggle targeting on a token for the current user.
 * @param {Token} token
 * @param {{ releaseOthers?: boolean }} [opts]
 * @returns {boolean} True if target state changed
 */
export function toggleTokenTarget(token, { releaseOthers = true } = {}) {
  if (!token || typeof token.setTarget !== "function" || !game.user) return false;
  const wasTargeted = Boolean(game.user.targets?.has?.(token) || token.targeted?.has?.(game.user));
  token.setTarget(!wasTargeted, {
    user: game.user,
    releaseOthers: !wasTargeted ? releaseOthers : false,
    groupSelection: false,
  });
  return true;
}

function _onKeyDown(ev) {
  if (_targetMode && ev.key === "Escape") {
    ev.preventDefault();
    ev.stopPropagation();
    setTargetMode(false);
  }
}

function _onCapturePointerDown(ev) {
  _multiTouch.down(ev.pointerId);
  if (isTouchPointer(ev) && !_sawTouchRecently) {
    _sawTouchRecently = true;
    syncTouchBodyClass();
  }
  if (_multiTouch.isMultiTouch()) {
    _unownedDown = null;
    _targetDown = null;
    return;
  }

  if (!_targetMode) return;
  const view = _getCanvasView();
  if (!view || ev.target !== view) return;
  if (ev.button !== 0) {
    if (ev.button === 2) setTargetMode(false);
    return;
  }
  if (!canvas?.ready) return;

  const pt = _canvasPointFromEvent(ev);
  const hit = findTopmostTokenAt(canvas.tokens?.placeables, pt);
  if (hit) {
    // Prevent Foundry from changing token control while picking a target.
    ev.preventDefault();
    ev.stopPropagation();
    _targetDown = {
      x: ev.clientX,
      y: ev.clientY,
      pointerId: ev.pointerId,
      pointerType: ev.pointerType,
      tokenId: hit.id,
      shiftKey: Boolean(ev.shiftKey),
    };
  } else {
    _targetDown = {
      x: ev.clientX,
      y: ev.clientY,
      pointerId: ev.pointerId,
      pointerType: ev.pointerType,
      tokenId: null,
      shiftKey: Boolean(ev.shiftKey),
    };
  }
}

function _onCapturePointerUp(ev) {
  const singlePointer = _multiTouch.up(ev.pointerId);
  const down = _targetDown;
  if (!down || down.pointerId !== ev.pointerId) return;
  _targetDown = null;

  if (!_targetMode || !singlePointer) return;
  if (!isWithinTapThreshold(down, { x: ev.clientX, y: ev.clientY }, ev)) return;

  if (down.tokenId) {
    const token = canvas?.tokens?.get?.(down.tokenId) ?? null;
    if (token) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleTokenTarget(token, { releaseOthers: !down.shiftKey });
      if (!down.shiftKey) setTargetMode(false);
    }
  } else if (!down.shiftKey) {
    // Tapping empty canvas exits Target Mode.
    setTargetMode(false);
  }
}

function _onBubblePointerDown(ev) {
  if (_targetMode || _multiTouch.isMultiTouch()) {
    _unownedDown = null;
    return;
  }
  const view = _canvasEl;
  if (!view || ev.target !== view || ev.button !== 0 || _hasModifierKey(ev)) {
    _unownedDown = null;
    return;
  }
  if (typeof ev.buttons === "number" && ev.buttons !== 1) {
    _unownedDown = null;
    return;
  }
  if (!_isPlayerTokenSelectReady()) {
    _unownedDown = null;
    return;
  }
  // Only handle unowned-token tap convenience on touch input or when Touch Mode is explicitly enabled.
  const touchActive = isTouchPointer(ev) || isTouchModeEnabled();
  if (!touchActive) {
    _unownedDown = null;
    return;
  }

  const pt = _canvasPointFromEvent(ev);
  const classified = classifyUnownedTokenTap(canvas.tokens?.placeables, pt, {
    isGM: Boolean(game.user?.isGM),
    allowTarget: true,
  });
  // Merchants are already opened by merchant.mjs on pointerup (preserving buyer selection).
  if (!classified || classified.action === "merchant") {
    _unownedDown = null;
    return;
  }

  _unownedDown = {
    x: ev.clientX,
    y: ev.clientY,
    pointerId: ev.pointerId,
    pointerType: ev.pointerType,
    tokenId: classified.token.id,
  };
}

function _onBubblePointerUp(ev) {
  const down = _unownedDown;
  if (!down || down.pointerId !== ev.pointerId) return;
  _unownedDown = null;

  if (_targetMode || _multiTouch.isMultiTouch()) return;
  const view = _canvasEl;
  if (!view || ev.button !== 0 || ev.target !== view || _hasModifierKey(ev)) return;
  if (!isWithinTapThreshold(down, { x: ev.clientX, y: ev.clientY }, ev)) return;
  if (!_isPlayerTokenSelectReady()) return;

  const pt = _canvasPointFromEvent(ev);
  const classified = classifyUnownedTokenTap(canvas.tokens?.placeables, pt, {
    isGM: Boolean(game.user?.isGM),
    allowTarget: isTouchPointer(ev) || isTouchModeEnabled(),
  });
  if (!classified || classified.token.id !== down.tokenId) return;

  if (classified.action === "loot") {
    ev.preventDefault();
    ev.stopPropagation();
    LootApp.open(classified.token.actor);
  } else if (classified.action === "target") {
    ev.preventDefault();
    ev.stopPropagation();
    toggleTokenTarget(classified.token, { releaseOthers: true });
  }
}

function _onPointerCancel(ev) {
  _multiTouch.up(ev.pointerId);
  if (_unownedDown?.pointerId === ev.pointerId) _unownedDown = null;
  if (_targetDown?.pointerId === ev.pointerId) _targetDown = null;
}

function _bindCanvas() {
  _canvasEl = _getCanvasView();
  _unownedDown = null;
  _targetDown = null;
  _multiTouch.reset();
}

/**
 * Register global touch-interaction and Target Mode hooks.
 */
export function registerTouchInteractionHooks() {
  if (_registered) return;
  _registered = true;

  if (typeof window !== "undefined") {
    window.addEventListener("pointerdown", _onCapturePointerDown, true);
    window.addEventListener("pointerup", _onCapturePointerUp, true);
    window.addEventListener("pointercancel", _onPointerCancel, true);
    window.addEventListener("pointerdown", _onBubblePointerDown, false);
    window.addEventListener("pointerup", _onBubblePointerUp, false);
    window.addEventListener("keydown", _onKeyDown, true);
    try {
      window.matchMedia?.("(pointer: coarse)")?.addEventListener?.("change", syncTouchBodyClass);
    } catch {
      // Ignore environments without MediaQueryList.addEventListener.
    }
  }

  Hooks.on("canvasReady", _bindCanvas);
  Hooks.on("canvasTearDown", () => {
    setTargetMode(false);
    _canvasEl = null;
    _unownedDown = null;
    _targetDown = null;
    _multiTouch.reset();
  });
}
