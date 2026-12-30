/**
 * Token mouseover damage estimate.
 * Hovering a visible token shows the same qualitative estimate used in the party window.
 */

import {
  actorHasDamageEstimate,
  canObserveTokenDamageEstimate,
  describeDamageEstimate,
} from "../helpers/damage-estimate.mjs";
import { getVisibleCreatureName } from "./monster-knowledge.mjs";

const TOOLTIP_ID = "cts-token-damage-estimate";

let hoveredToken = null;
let lastPointerEvent = null;
let pointerBound = false;

function _localize(key, fallback) {
  try {
    const val = game.i18n?.localize?.(key);
    if (val && val !== key) return val;
  } catch {
    /* ignore */
  }
  return fallback;
}

function _ensureTooltip() {
  if (typeof document === "undefined" || !document.body) return null;
  let el = document.getElementById(TOOLTIP_ID);
  if (el) return el;
  el = document.createElement("div");
  el.id = TOOLTIP_ID;
  el.className = "cts-token-damage-estimate";
  el.hidden = true;
  el.setAttribute("role", "tooltip");
  document.body.appendChild(el);
  return el;
}

function _barsVisibleToUser(token) {
  const doc = token?.document ?? token;
  if (typeof token?._canViewMode === "function") {
    return Boolean(token._canViewMode(doc?.displayBars));
  }
  return Boolean(token?.bars?.visible);
}

function _canShow(token) {
  const actor = token?.actor ?? token?.document?.actor ?? null;
  if (!token || !actorHasDamageEstimate(actor)) return false;
  const doc = token.document ?? token;
  return canObserveTokenDamageEstimate({
    isGM: Boolean(game.user?.isGM),
    isOwner: Boolean(actor.isOwner),
    barsVisible: _barsVisibleToUser(token),
    isSecret: Boolean(doc?.isSecret),
  });
}

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _positionTooltip(el, event) {
  const pad = 14;
  const width = el.offsetWidth || 140;
  const height = el.offsetHeight || 48;
  const clientX = Number(event?.clientX);
  const clientY = Number(event?.clientY);
  const x = Number.isFinite(clientX) ? clientX : Math.floor((globalThis.innerWidth || 0) / 2);
  const y = Number.isFinite(clientY) ? clientY : Math.floor((globalThis.innerHeight || 0) / 2);
  const left = Math.max(8, Math.min(x + pad, (globalThis.innerWidth || width) - width - 8));
  const top = Math.max(8, Math.min(y + pad, (globalThis.innerHeight || height) - height - 8));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

function hideTokenDamageEstimate() {
  hoveredToken = null;
  const el = typeof document === "undefined" ? null : document.getElementById(TOOLTIP_ID);
  if (el) el.hidden = true;
}

function showTokenDamageEstimate(token, event) {
  if (!_canShow(token)) {
    hideTokenDamageEstimate();
    return;
  }
  const el = _ensureTooltip();
  if (!el) return;

  const actor = token.actor;
  const estimate = describeDamageEstimate(actor.system?.attributes?.hp ?? {});
  const name = getVisibleCreatureName(actor, { token: token.document ?? token, user: game.user })
    || token.name
    || actor.name
    || "Token";
  const heading = _localize("CTSDND35.DamageEstimate.Title", "Damage estimate");
  el.className = `cts-token-damage-estimate ${estimate.cssClass}`;
  el.innerHTML = `
    <span class="cts-tde-name">${_escapeHtml(name)}</span>
    <span class="cts-tde-kicker">${_escapeHtml(heading)}</span>
    <span class="cts-tde-label">${_escapeHtml(estimate.label)}</span>
  `;
  el.hidden = false;
  hoveredToken = token;
  _positionTooltip(el, event ?? lastPointerEvent);
}

function refreshHoveredEstimate() {
  if (!hoveredToken) return;
  showTokenDamageEstimate(hoveredToken);
}

function _onPointerMove(event) {
  lastPointerEvent = event;
  const el = document.getElementById(TOOLTIP_ID);
  if (!el || el.hidden || !hoveredToken) return;
  _positionTooltip(el, event);
}

export function registerTokenDamageEstimateHooks() {
  if (!pointerBound && typeof document !== "undefined") {
    pointerBound = true;
    document.addEventListener("pointermove", _onPointerMove, { passive: true });
  }

  Hooks.on("hoverToken", (token, hovered) => {
    try {
      if (hovered) showTokenDamageEstimate(token);
      else if (hoveredToken === token || hoveredToken?.id === token?.id) hideTokenDamageEstimate();
    } catch (err) {
      console.warn("CTS 3.5e SRD | Token damage estimate failed.", err);
    }
  });

  Hooks.on("updateActor", (actor, changes) => {
    if (!hoveredToken) return;
    if (hoveredToken.actor?.id !== actor?.id && hoveredToken.actor !== actor) return;
    if (
      foundry.utils.hasProperty(changes, "system.attributes.hp") ||
      changes?.name !== undefined
    ) {
      refreshHoveredEstimate();
    }
  });

  Hooks.on("updateToken", (tokenDoc, changes) => {
    if (!hoveredToken) return;
    if (hoveredToken.document?.id !== tokenDoc?.id && hoveredToken.id !== tokenDoc?.id) return;
    if (
      changes?.displayBars !== undefined ||
      changes?.hidden !== undefined ||
      changes?.name !== undefined ||
      changes?.actorId !== undefined
    ) {
      refreshHoveredEstimate();
    }
  });

  Hooks.on("canvasTearDown", hideTokenDamageEstimate);
  Hooks.on("deleteToken", (tokenDoc) => {
    if (hoveredToken?.document?.id === tokenDoc?.id || hoveredToken?.id === tokenDoc?.id) {
      hideTokenDamageEstimate();
    }
  });
}
