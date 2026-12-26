/**
 * Player character token placement for CTS 3.5e SRD (Foundry VTT v14).
 *
 * By default in Foundry VTT, Players do not hold `TOKEN_CREATE` permission,
 * so even with full scene visibility enabled they cannot drop a newly created
 * character onto the map. This module provides:
 *
 *  - A "Place on Map" interactive click-to-place workflow (from the character
 *    sheet header or the left-hand Token scene controls for a player's assigned
 *    character).
 *  - Seamless drag-and-drop interception (`dropCanvasData`) when a player
 *    without `TOKEN_CREATE` drags their own character from the Actors sidebar.
 *  - Direct token creation for GMs and users who already hold `TOKEN_CREATE`,
 *    and an active-GM socket bridge (`system.cts-dnd-35`) for players without it.
 *  - Strict GM-side validation: setting enabled, sender matches user, user owns
 *    the `character` actor, scene is active/viewed by the player, and at most
 *    one token per character on a scene for non-GM players (no token spam).
 */

import { resolveDestinationElevation, resolveSceneLevel } from "../helpers/teleport-pads.mjs";

const SYSTEM_ID = "cts-dnd-35";
const SOCKET_NAME = `system.${SYSTEM_ID}`;
const SETTING_KEY = "allowPlayerTokenPlacement";
const SOCKET_TIMEOUT_MS = 10000;
const PREVIEW_NAME = "cts-token-placement-preview";

/** @type {Map<string, (result: object) => void>} */
const pendingRequests = new Map();

/** @type {{ actorId: string, actorName: string, minimizeSheet: object | null } | null} */
let activePlacement = null;

/** @type {(() => void) | null} */
let detachPickerListeners = null;

/** @type {HTMLElement | null} */
let pickerHudEl = null;

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function format(key, data, fallback) {
  try {
    const v = game.i18n?.format?.(key, data);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isPixiV8() {
  const major = Number(String(globalThis.PIXI?.VERSION ?? "").split(".")[0]);
  return Number.isFinite(major) && major >= 8;
}

function makeNonInteractive(displayObject) {
  if (!displayObject) return;
  if ("eventMode" in displayObject) displayObject.eventMode = "none";
  if ("interactive" in displayObject) displayObject.interactive = false;
  if ("interactiveChildren" in displayObject) displayObject.interactiveChildren = false;
}

function getOverlayParent() {
  return canvas?.interface ?? canvas?.effects ?? canvas?.stage ?? null;
}

function getGridSize(scene = canvas?.scene) {
  return Math.max(10, Number(scene?.grid?.size ?? canvas?.grid?.size) || 100);
}

function clientToCanvas(ev) {
  if (typeof canvas?.canvasCoordinatesFromClient === "function") {
    return canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  }
  if (canvas?.mousePosition) {
    return { x: canvas.mousePosition.x, y: canvas.mousePosition.y };
  }
  const t = canvas?.stage?.worldTransform;
  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  const rect = view?.getBoundingClientRect?.();
  if (t && rect) {
    return t.applyInverse({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
  }
  return { x: 0, y: 0 };
}

function formatError(errorKey) {
  const fallbacks = {
    "CTSDND35.TokenPlacement.ErrorDisabled": "Players are not permitted to place tokens on the map.",
    "CTSDND35.TokenPlacement.ErrorNoPermission": "You do not have permission to place this character on the map.",
    "CTSDND35.TokenPlacement.ErrorNotCharacter": "Only player characters can be placed this way.",
    "CTSDND35.TokenPlacement.ErrorNoScene": "Open a scene before placing your character on the map.",
    "CTSDND35.TokenPlacement.ErrorSceneUnavailable": "You can only place your character on the active or currently viewed scene.",
    "CTSDND35.TokenPlacement.ErrorAlreadyOnScene": "That character is already on this map.",
    "CTSDND35.TokenPlacement.ErrorNoGm": "An active GM is required to place your character on the map right now.",
    "CTSDND35.TokenPlacement.ErrorTimeout": "Timed out waiting for the GM to place your character on the map.",
    "CTSDND35.TokenPlacement.ErrorInvalidPosition": "Invalid map position for token placement.",
    "CTSDND35.TokenPlacement.ErrorGeneric": "Could not place character on the map.",
  };
  return localize(errorKey, fallbacks[errorKey] ?? fallbacks["CTSDND35.TokenPlacement.ErrorGeneric"]);
}

/* -------------------------------------------- */
/*  Pure Validation & Geometry Helpers          */
/* -------------------------------------------- */

/**
 * Return true if the world setting allowing player token placement is enabled.
 * @returns {boolean}
 */
export function isPlayerTokenPlacementEnabled() {
  try {
    return game.settings?.get?.(SYSTEM_ID, SETTING_KEY) !== false;
  } catch {
    return true;
  }
}

/**
 * Return true if `user` can directly create Token documents in Foundry.
 * @param {object | null | undefined} user
 * @returns {boolean}
 */
export function canUserDirectlyCreateToken(user) {
  if (!user) return false;
  try {
    if (typeof globalThis.TokenDocument?.canUserCreate === "function") {
      return Boolean(globalThis.TokenDocument.canUserCreate(user));
    }
  } catch {
    /* ignore */
  }
  return Boolean(user.isGM);
}

/**
 * Return true if `user` owns `actor` (or is a GM).
 * @param {object | null | undefined} actor
 * @param {object | null | undefined} user
 * @param {number} [ownerLevel=3]
 * @returns {boolean}
 */
export function userOwnsActor(
  actor,
  user,
  ownerLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3,
) {
  if (!actor || !user) return false;
  if (user.isGM) return true;
  if (typeof actor.testUserPermission === "function") {
    try {
      return Boolean(actor.testUserPermission(user, ownerLevel));
    } catch {
      /* ignore */
    }
  }
  const ownership = actor.ownership;
  if (ownership && typeof ownership === "object") {
    if (user.id && Number(ownership[user.id]) >= ownerLevel) return true;
    if (Number(ownership.default) >= ownerLevel) return true;
  }
  return Boolean(actor.isOwner && user.id && user.id === globalThis.game?.user?.id);
}

/**
 * Return true if `scene` already contains a token linked to `actorId`.
 * @param {string | null | undefined} actorId
 * @param {object | null | undefined} scene
 * @returns {boolean}
 */
export function actorHasTokenOnScene(actorId, scene) {
  const cleanId = String(actorId ?? "").trim();
  if (!cleanId || !scene?.tokens) return false;
  const tokens = scene.tokens;
  const list = Array.isArray(tokens)
    ? tokens
    : Array.isArray(tokens.contents)
      ? tokens.contents
      : typeof tokens.values === "function"
        ? Array.from(tokens.values())
        : [];
  for (const tok of list) {
    if (!tok) continue;
    const tokActorId = tok.actorId ?? tok.actor?.id ?? tok.baseActor?.id ?? "";
    if (tokActorId === cleanId) return true;
  }
  return false;
}

/**
 * Snap a canvas `(x, y)` point to the grid top-left coordinate for a token of
 * size `width` × `height` grid squares.
 * @param {number} x
 * @param {number} y
 * @param {number} gridSize
 * @param {number} [width=1]
 * @param {number} [height=1]
 * @returns {{ x: number, y: number }}
 */
export function snapPlacementToGrid(x, y, gridSize, width = 1, height = 1) {
  const g = Math.max(10, Number(gridSize) || 100);
  const w = Math.max(0.5, Number(width) || 1);
  const h = Math.max(0.5, Number(height) || 1);
  const nx = Number(x) || 0;
  const ny = Number(y) || 0;
  const snappedX = w <= 1 ? Math.floor(nx / g) * g : Math.round((nx - (w * g) / 2) / g) * g;
  const snappedY = h <= 1 ? Math.floor(ny / g) * g : Math.round((ny - (h * g) / 2) / g) * g;
  return { x: snappedX, y: snappedY };
}

/**
 * Validate whether `user` is allowed to place `actor` onto `scene`.
 * @param {object} params
 * @param {object | null | undefined} params.actor
 * @param {object | null | undefined} params.scene
 * @param {object | null | undefined} params.user
 * @param {string} [params.senderUserId]
 * @param {boolean} [params.enabled=true]
 * @param {boolean} [params.directCreate=false]
 * @param {number} [params.ownerLevel=3]
 * @param {number} [params.noneRole=0]
 * @returns {{ ok: boolean, error?: string }}
 */
export function validateTokenPlacementRequest({
  actor,
  scene,
  user,
  senderUserId = "",
  enabled = true,
  directCreate = false,
  ownerLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3,
  noneRole = globalThis.CONST?.USER_ROLES?.NONE ?? 0,
}) {
  if (!user?.id || Number(user.role) === noneRole) {
    return { ok: false, error: "CTSDND35.TokenPlacement.ErrorNoPermission" };
  }
  if (typeof senderUserId === "string" && senderUserId && senderUserId !== user.id) {
    return { ok: false, error: "CTSDND35.TokenPlacement.ErrorNoPermission" };
  }
  const privileged = Boolean(user.isGM || directCreate);
  if (!privileged && !enabled) {
    return { ok: false, error: "CTSDND35.TokenPlacement.ErrorDisabled" };
  }
  if (!actor?.id || !userOwnsActor(actor, user, ownerLevel)) {
    return { ok: false, error: "CTSDND35.TokenPlacement.ErrorNoPermission" };
  }
  if (!privileged && actor.type !== "character") {
    return { ok: false, error: "CTSDND35.TokenPlacement.ErrorNotCharacter" };
  }
  if (!scene?.id) {
    return { ok: false, error: "CTSDND35.TokenPlacement.ErrorNoScene" };
  }
  if (!privileged) {
    const canSeeScene = Boolean(scene.active || user.viewedScene === scene.id);
    if (!canSeeScene) {
      return { ok: false, error: "CTSDND35.TokenPlacement.ErrorSceneUnavailable" };
    }
    if (actorHasTokenOnScene(actor.id, scene)) {
      return { ok: false, error: "CTSDND35.TokenPlacement.ErrorAlreadyOnScene" };
    }
  }
  return { ok: true };
}

/**
 * Return true if the "Place on Map" button should be shown for `actor` on `scene`.
 * @param {object} [params]
 * @param {object | null | undefined} [params.actor]
 * @param {object | null | undefined} [params.scene]
 * @param {object | null | undefined} [params.user]
 * @param {boolean} [params.enabled]
 * @param {boolean} [params.directCreate]
 * @returns {boolean}
 */
export function canOfferPlaceOnMap({
  actor,
  scene = globalThis.canvas?.ready ? globalThis.canvas?.scene : null,
  user = globalThis.game?.user,
  enabled = isPlayerTokenPlacementEnabled(),
  directCreate = canUserDirectlyCreateToken(user),
} = {}) {
  if (!actor?.id || actor.type !== "character" || actor.isToken) return false;
  if (!scene?.id || !user?.id) return false;
  const res = validateTokenPlacementRequest({ actor, scene, user, enabled, directCreate });
  if (!res.ok) return false;
  if (actorHasTokenOnScene(actor.id, scene)) return false;
  return true;
}

/**
 * Build the embedded `Token` creation payload for `actor` on `scene` at `(x, y)`,
 * including Foundry v14 Scene Level assignment when present.
 * @param {object} actor
 * @param {object} scene
 * @param {{ x: number, y: number, levelId?: string }} position
 * @returns {Promise<object>}
 */
export async function buildTokenPlacementData(actor, scene, { x, y, levelId = "" }) {
  const resolvedLevel = resolveSceneLevel(scene, levelId);
  const overrides = { x, y };
  if (resolvedLevel.id) {
    overrides.level = resolvedLevel.id;
    overrides.elevation = resolveDestinationElevation(actor.prototypeToken?.elevation ?? 0, resolvedLevel.level);
  }
  const proto = actor.prototypeToken ?? {};
  const protoSight = typeof proto.sight?.toObject === "function" ? proto.sight.toObject() : proto.sight;
  if (actor.type === "character" && !protoSight?.enabled) {
    overrides.sight = { ...(protoSight ?? {}), enabled: true };
  }
  const protoBar1 = typeof proto.bar1?.toObject === "function" ? proto.bar1.toObject() : proto.bar1;
  if (!protoBar1?.attribute) {
    overrides.bar1 = { ...(protoBar1 ?? {}), attribute: "attributes.hp" };
  }
  const noneMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.NONE ?? 0;
  const alwaysMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;
  if (proto.displayBars === undefined || proto.displayBars === null || Number(proto.displayBars) === noneMode) {
    overrides.displayBars = alwaysMode;
  }
  if (proto.displayName === undefined || proto.displayName === null || Number(proto.displayName) === noneMode) {
    overrides.displayName = alwaysMode;
  }
  if (typeof actor.getTokenDocument === "function") {
    const tokenDoc = await actor.getTokenDocument(overrides);
    return typeof tokenDoc?.toObject === "function" ? tokenDoc.toObject() : tokenDoc;
  }
  return {
    name: proto.name || actor.name || "Character",
    actorId: actor.id,
    actorLink: proto.actorLink ?? actor.type === "character",
    width: Number(proto.width) || 1,
    height: Number(proto.height) || 1,
    disposition: proto.disposition ?? (globalThis.CONST?.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1),
    texture: proto.texture ? { ...proto.texture } : { src: actor.img || "icons/svg/mystery-man.svg" },
    ...overrides,
  };
}

/* -------------------------------------------- */
/*  Direct & GM Socket Placement                */
/* -------------------------------------------- */

function requestGmPlaceToken({ userId, actorId, sceneId, x, y, levelId = "" }) {
  const activeGm = game.users?.activeGM ?? null;
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "CTSDND35.TokenPlacement.ErrorNoGm" });
  }
  const requestId =
    foundry?.utils?.randomID?.(16) ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingRequests.delete(requestId)) {
        resolve({ ok: false, error: "CTSDND35.TokenPlacement.ErrorTimeout" });
      }
    }, SOCKET_TIMEOUT_MS);

    pendingRequests.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });

    game.socket.emit(SOCKET_NAME, {
      action: "placePlayerToken",
      requestId,
      userId,
      actorId,
      sceneId,
      x,
      y,
      ...(levelId ? { levelId } : {}),
      gmUserId: activeGm.id,
    });
  });
}

async function focusPlacedToken(tokenId, scene) {
  if (!tokenId || !scene || canvas?.scene?.id !== scene.id || !canvas?.tokens) return;
  for (let i = 0; i < 12; i++) {
    const tokenObj = canvas.tokens.get?.(tokenId) ?? null;
    if (tokenObj) {
      try {
        tokenObj.control?.({ releaseOthers: true });
      } catch {
        /* ignore */
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
}

/**
 * Place `actor` onto `scene` at `(x, y)` (directly if permitted, or via the active GM socket).
 * @param {Actor} actor
 * @param {{ scene?: Scene, x: number, y: number, levelId?: string, snap?: boolean, notify?: boolean }} options
 * @returns {Promise<{ ok: boolean, tokenId?: string, error?: string }>}
 */
export async function placeActorTokenOnScene(
  actor,
  { scene = canvas?.scene, x, y, levelId = canvas?.level?.id ?? "", snap = true, notify = true } = {},
) {
  const user = game.user;
  const directCreate = canUserDirectlyCreateToken(user);
  const enabled = isPlayerTokenPlacementEnabled();
  const validation = validateTokenPlacementRequest({ actor, scene, user, enabled, directCreate });
  if (!validation.ok) {
    if (notify) ui.notifications?.warn(formatError(validation.error));
    return validation;
  }

  const rawX = Number(x);
  const rawY = Number(y);
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
    const err = { ok: false, error: "CTSDND35.TokenPlacement.ErrorInvalidPosition" };
    if (notify) ui.notifications?.warn(formatError(err.error));
    return err;
  }

  const pos = snap
    ? snapPlacementToGrid(rawX, rawY, getGridSize(scene), actor.prototypeToken?.width, actor.prototypeToken?.height)
    : { x: rawX, y: rawY };

  let result;
  if (user.isGM || directCreate) {
    try {
      const payload = await buildTokenPlacementData(actor, scene, { x: pos.x, y: pos.y, levelId });
      const created = await scene.createEmbeddedDocuments("Token", [payload]);
      const tokenId = created?.[0]?.id;
      if (!tokenId) {
        result = { ok: false, error: "CTSDND35.TokenPlacement.ErrorGeneric" };
      } else {
        result = { ok: true, tokenId };
      }
    } catch (err) {
      console.error("CTS 3.5e SRD | Failed to place character token:", err);
      result = { ok: false, error: "CTSDND35.TokenPlacement.ErrorGeneric" };
    }
  } else {
    result = await requestGmPlaceToken({
      userId: user.id,
      actorId: actor.id,
      sceneId: scene.id,
      x: pos.x,
      y: pos.y,
      levelId,
    });
  }

  if (!result?.ok) {
    if (notify) ui.notifications?.warn(formatError(result?.error));
    return result;
  }

  if (notify) {
    ui.notifications?.info(
      format(
        "CTSDND35.TokenPlacement.PlacedNotice",
        { name: actor.name || "Character" },
        `Placed ${actor.name || "Character"} on the map.`,
      ),
    );
  }
  void focusPlacedToken(result.tokenId, scene);
  return result;
}

/* -------------------------------------------- */
/*  Interactive Click-to-Place Canvas Picker    */
/* -------------------------------------------- */

function removePickerHud() {
  if (pickerHudEl) {
    pickerHudEl.remove();
    pickerHudEl = null;
  }
}

function detachPicker() {
  if (typeof detachPickerListeners === "function") {
    detachPickerListeners();
    detachPickerListeners = null;
  }
  const preview = getOverlayParent()?.children?.find?.((c) => c?.name === PREVIEW_NAME);
  if (preview) {
    preview.parent?.removeChild?.(preview);
    preview.destroy?.({ children: true });
  }
}

function drawPreviewFootprint(container, x, y, widthPx, heightPx) {
  if (!container || typeof PIXI === "undefined") return;
  const removed = container.removeChildren?.() ?? [];
  for (const child of removed) child?.destroy?.({ children: true });

  const g = new PIXI.Graphics();
  const color = 0x34d399;
  if (isPixiV8()) {
    g.rect(x + 2, y + 2, Math.max(4, widthPx - 4), Math.max(4, heightPx - 4))
      .fill({ color, alpha: 0.28 })
      .stroke({ width: 2.5, color, alpha: 0.95 });
  } else {
    g.beginFill(color, 0.28);
    g.lineStyle(2.5, color, 0.95);
    g.drawRect(x + 2, y + 2, Math.max(4, widthPx - 4), Math.max(4, heightPx - 4));
    g.endFill();
  }
  makeNonInteractive(g);
  container.addChild(g);
}

/**
 * Cancel any active interactive character token placement.
 * @param {{ restoreSheet?: boolean }} [options]
 */
export function cancelPlaceActorOnMap({ restoreSheet = true } = {}) {
  const sheetToRestore = restoreSheet ? activePlacement?.minimizeSheet : null;
  activePlacement = null;
  detachPicker();
  removePickerHud();
  if (sheetToRestore && typeof sheetToRestore.maximize === "function" && sheetToRestore._minimized) {
    try {
      void sheetToRestore.maximize();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Begin interactive click-to-place mode for `actor` on the currently viewed scene.
 * @param {Actor} actor
 * @param {{ minimizeSheet?: object | null }} [options]
 * @returns {boolean} True if placement mode started.
 */
export function startPlaceActorOnMap(actor, { minimizeSheet = null } = {}) {
  cancelPlaceActorOnMap({ restoreSheet: false });

  const worldActor = actor?.isToken && actor.actorId ? game.actors?.get?.(actor.actorId) : actor;
  const scene = canvas?.ready ? canvas?.scene : null;
  const directCreate = canUserDirectlyCreateToken(game.user);
  const validation = validateTokenPlacementRequest({
    actor: worldActor,
    scene,
    user: game.user,
    enabled: isPlayerTokenPlacementEnabled(),
    directCreate,
  });
  if (!validation.ok) {
    ui.notifications?.warn(formatError(validation.error));
    return false;
  }

  if (!game.user?.isGM && !directCreate && !game.users?.activeGM) {
    ui.notifications?.warn(formatError("CTSDND35.TokenPlacement.ErrorNoGm"));
    return false;
  }

  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!view) {
    ui.notifications?.warn(formatError("CTSDND35.TokenPlacement.ErrorNoScene"));
    return false;
  }

  activePlacement = {
    actorId: worldActor.id,
    actorName: worldActor.name || "Character",
    minimizeSheet,
  };

  if (minimizeSheet && typeof minimizeSheet.minimize === "function" && !minimizeSheet._minimized) {
    try {
      void minimizeSheet.minimize();
    } catch {
      /* ignore */
    }
  }

  const hud = document.createElement("div");
  hud.className = "cts-token-picker-hud";
  const prompt = format(
    "CTSDND35.TokenPlacement.PickerPrompt",
    { name: activePlacement.actorName },
    `Click a square on the map to place ${activePlacement.actorName}.`,
  );
  const cancelLabel = localize("CTSDND35.TokenPlacement.Cancel", "Cancel (Esc)");
  hud.innerHTML = `<i class="fa-solid fa-location-dot" aria-hidden="true"></i><span>${escapeHtml(prompt)}</span><button type="button">${escapeHtml(cancelLabel)}</button>`;
  hud.querySelector("button")?.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    cancelPlaceActorOnMap({ restoreSheet: true });
  });
  document.body.appendChild(hud);
  pickerHudEl = hud;

  const gridSize = getGridSize(scene);
  const tokenW = Math.max(0.5, Number(worldActor.prototypeToken?.width) || 1);
  const tokenH = Math.max(0.5, Number(worldActor.prototypeToken?.height) || 1);

  let preview = null;
  const parent = getOverlayParent();
  if (parent && typeof PIXI !== "undefined") {
    preview = new PIXI.Container();
    preview.name = PREVIEW_NAME;
    makeNonInteractive(preview);
    parent.addChild(preview);
  }

  const prevCursor = view.style.cursor;
  view.style.cursor = "crosshair";

  let lastPos = null;
  const onMove = (ev) => {
    const pt = clientToCanvas(ev);
    const pos = snapPlacementToGrid(pt.x, pt.y, gridSize, tokenW, tokenH);
    if (!lastPos || lastPos.x !== pos.x || lastPos.y !== pos.y) {
      lastPos = pos;
      drawPreviewFootprint(preview, pos.x, pos.y, tokenW * gridSize, tokenH * gridSize);
    }
  };

  const suppressNextContextMenu = () => {
    const suppress = (cev) => {
      cev.preventDefault();
      cev.stopPropagation();
    };
    window.addEventListener("contextmenu", suppress, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("contextmenu", suppress, true), 250);
  };

  let submitting = false;
  const onDown = async (ev) => {
    if (ev.button === 2) {
      ev.preventDefault();
      ev.stopPropagation();
      suppressNextContextMenu();
      cancelPlaceActorOnMap({ restoreSheet: true });
      return;
    }
    if (ev.button !== 0 || submitting) return;
    submitting = true;
    ev.preventDefault();
    ev.stopPropagation();
    const pt = clientToCanvas(ev);
    const currentActor = game.actors?.get?.(activePlacement?.actorId) ?? worldActor;
    const result = await placeActorTokenOnScene(currentActor, {
      scene,
      x: pt.x,
      y: pt.y,
      levelId: canvas?.level?.id ?? "",
      snap: true,
      notify: true,
    });
    cancelPlaceActorOnMap({ restoreSheet: !result?.ok });
  };

  const onKeyDown = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      cancelPlaceActorOnMap({ restoreSheet: true });
    }
  };

  view.addEventListener("pointermove", onMove, true);
  view.addEventListener("pointerdown", onDown, true);
  window.addEventListener("keydown", onKeyDown, true);

  detachPickerListeners = () => {
    view.removeEventListener("pointermove", onMove, true);
    view.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("keydown", onKeyDown, true);
    view.style.cursor = prevCursor;
  };

  return true;
}

/* -------------------------------------------- */
/*  Socket & Hook Registration                  */
/* -------------------------------------------- */

let _socketsRegistered = false;

export function registerTokenPlacementSockets() {
  if (_socketsRegistered) return;
  _socketsRegistered = true;

  game.socket?.on?.(SOCKET_NAME, async (data, senderUserId) => {
    if (!data) return;

    if (data.type === "placePlayerTokenResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingRequests.get(data.requestId);
      if (resolve) {
        pendingRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.action !== "placePlayerToken") return;
    if (!game.user?.isGM) return;

    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const sendResponse = (result) => {
      game.socket.emit(SOCKET_NAME, {
        type: "placePlayerTokenResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    };

    const requestingUser = data.userId ? game.users?.get?.(data.userId) : null;
    const actor = data.actorId ? game.actors?.get?.(data.actorId) : null;
    const scene = data.sceneId ? game.scenes?.get?.(data.sceneId) : null;

    const validation = validateTokenPlacementRequest({
      actor,
      scene,
      user: requestingUser,
      senderUserId: typeof senderUserId === "string" ? senderUserId : "",
      enabled: isPlayerTokenPlacementEnabled(),
      directCreate: false,
    });
    if (!validation.ok) {
      sendResponse(validation);
      return;
    }

    const rawX = Number(data.x);
    const rawY = Number(data.y);
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
      sendResponse({ ok: false, error: "CTSDND35.TokenPlacement.ErrorInvalidPosition" });
      return;
    }

    try {
      const pos = snapPlacementToGrid(
        rawX,
        rawY,
        getGridSize(scene),
        actor.prototypeToken?.width,
        actor.prototypeToken?.height,
      );
      const payload = await buildTokenPlacementData(actor, scene, {
        x: pos.x,
        y: pos.y,
        levelId: typeof data.levelId === "string" ? data.levelId : "",
      });
      const created = await scene.createEmbeddedDocuments("Token", [payload]);
      const tokenId = created?.[0]?.id;
      if (!tokenId) {
        sendResponse({ ok: false, error: "CTSDND35.TokenPlacement.ErrorGeneric" });
        return;
      }
      sendResponse({ ok: true, tokenId });
    } catch (err) {
      console.error("CTS 3.5e SRD | GM socket failed to place player token:", err);
      sendResponse({ ok: false, error: "CTSDND35.TokenPlacement.ErrorGeneric" });
    }
  });
}

function renderedActorSheet(actor) {
  const sheet = actor?._sheet;
  return sheet?.rendered ? sheet : null;
}

function refreshOpenCharacterSheetAndControls(actorId) {
  if (actorId) {
    const actor = game.actors?.get?.(actorId);
    const sheet = renderedActorSheet(actor);
    if (actor?.type === "character" && sheet) {
      queueMicrotask(() => sheet.render?.(false));
    }
    const assignedId = game.user?.character?.id ?? (typeof game.user?.character === "string" ? game.user.character : null);
    if (assignedId && assignedId === actorId) {
      queueMicrotask(() => ui.controls?.render?.());
    }
    return;
  }
  for (const actor of game.actors ?? []) {
    const sheet = renderedActorSheet(actor);
    if (actor?.type === "character" && sheet) {
      queueMicrotask(() => sheet.render?.(false));
    }
  }
  queueMicrotask(() => ui.controls?.render?.());
}

let _hooksRegistered = false;

export function registerTokenPlacementHooks() {
  if (_hooksRegistered) return;
  _hooksRegistered = true;

  Hooks.on("getSceneControlButtons", (controls) => {
    if (game.user?.isGM || !controls || Array.isArray(controls)) return;
    const assigned = game.user?.character;
    if (!canOfferPlaceOnMap({ actor: assigned })) return;
    const tokenControls = controls.tokens ?? controls.token;
    if (!tokenControls?.tools) return;
    const tool = {
      name: "ctsPlaceCharacter",
      title: localize(
        "CTSDND35.TokenPlacement.ToolTitle",
        "Place Your Character on the Map",
      ),
      icon: "fa-solid fa-location-dot",
      button: true,
      order: 99,
      visible: true,
      onChange: () => startPlaceActorOnMap(assigned),
    };
    if (Array.isArray(tokenControls.tools)) {
      if (!tokenControls.tools.some((t) => t?.name === "ctsPlaceCharacter")) {
        tokenControls.tools.push(tool);
      }
    } else if (typeof tokenControls.tools === "object") {
      tokenControls.tools.ctsPlaceCharacter = tool;
    }
  });

  Hooks.on("dropCanvasData", (canvasInstance, data) => {
    if (!data || data.type !== "Actor" || !data.uuid) return;
    if (game.user?.isGM || canUserDirectlyCreateToken(game.user)) return;
    if (!isPlayerTokenPlacementEnabled()) return;
    if (typeof globalThis.fromUuidSync !== "function") return;
    let doc = null;
    try {
      doc = globalThis.fromUuidSync(data.uuid);
    } catch {
      return;
    }
    if (!doc?.id || doc.pack || doc.type !== "character" || doc.isToken) return;
    if (!userOwnsActor(doc, game.user)) return;
    const scene = canvasInstance?.scene ?? canvas?.scene;
    if (!scene?.id) return;
    void placeActorTokenOnScene(doc, {
      scene,
      x: data.x,
      y: data.y,
      levelId: canvasInstance?.level?.id ?? canvas?.level?.id ?? "",
      snap: true,
      notify: true,
    });
    return false;
  });

  Hooks.on("createToken", (tokenDoc) => {
    if (tokenDoc?.parent?.id !== canvas?.scene?.id) return;
    refreshOpenCharacterSheetAndControls(tokenDoc.actorId ?? tokenDoc.actor?.id ?? null);
  });

  Hooks.on("deleteToken", (tokenDoc) => {
    if (tokenDoc?.parent?.id !== canvas?.scene?.id) return;
    refreshOpenCharacterSheetAndControls(tokenDoc.actorId ?? tokenDoc.actor?.id ?? null);
  });

  Hooks.on("updateUser", (user, changes) => {
    if (user?.id !== game.user?.id) return;
    if (!changes || !Object.prototype.hasOwnProperty.call(changes, "character")) return;
    queueMicrotask(() => ui.controls?.render?.());
  });

  Hooks.on("canvasReady", () => {
    cancelPlaceActorOnMap({ restoreSheet: false });
    refreshOpenCharacterSheetAndControls(null);
  });

  Hooks.on("canvasTearDown", () => {
    cancelPlaceActorOnMap({ restoreSheet: false });
  });
}
