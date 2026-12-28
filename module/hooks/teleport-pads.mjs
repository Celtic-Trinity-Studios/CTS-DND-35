/**
 * Teleport Pads for CTS 3.5e SRD (Foundry VTT v14).
 *
 * Inspired by Stairways (Teleporter), Multilevel Tokens, and Foundry's native
 * Teleport Token behavior, without requiring players to hold TOKEN_CREATE or
 * TOKEN_DELETE permissions when crossing between scenes:
 *
 * - Pads are stored on each Scene at `flags["cts-dnd-35"].teleportPads`.
 * - Two-draw pairing works within the same scene or across different scenes
 *   (drag Pad A, switch scenes if desired, drag Pad B).
 * - Supports `auto` (step-on), `click` (click badge), and `both` activation modes,
 *   plus optional confirmation prompt, one-way links, lock/hide toggles,
 *   drawable rectangular pads (1x1 up to 20x20, including 1x3 and 2x2),
 *   grid snapping, and automatic player scene pull.
 * - Same-size linked pads keep the token's entry square on arrival; mismatched
 *   sizes still land at the destination center.
 * - Cross-scene teleportation runs on the active GM client (directly on
 *   `updateToken` or via the `system.cts-dnd-35` socket bridge for click/confirm)
 *   and updates any active Combatant pointing at the moved token.
 * - PIXI rendering supports both PIXI v8 (Foundry v14) and PIXI v7.
 */

import {
  TELEPORT_COOLDOWN_MS,
  TELEPORT_FLAG_KEY,
  TELEPORT_FLAG_SCOPE,
  TELEPORT_SOCKET_NAME,
  buildTransferredTokenData,
  computeDestinationTokenPosition,
  getPadBoundsPx,
  getPadCenterPx,
  getPadDisplayLabel,
  getPadGridSize,
  getPadStatusColor,
  getTeleportCooldownKey,
  hexCssToNumber,
  isCooldownActive,
  isPadOnLevel,
  isPointInPad,
  isTokenCenterOnPad,
  normalizeTeleportPad,
  normalizeTeleportPadList,
  padRectFromSquares,
  pairPadsPatch,
  recordCooldown,
  resolveDestinationElevation,
  resolveLocalFocusAction,
  resolveOwningPlayerIds,
  resolvePadDestination,
  resolveSceneLevel,
  unlinkReferencesToPad,
  validatePadTriggerForUser,
} from "../helpers/teleport-pads.mjs";

const CONTAINER_NAME = "cts-teleport-pads";
const PREVIEW_NAME = "cts-teleport-pad-preview";

const recentTeleports = new Map();
const pendingRequests = new Map();

/** @type {{ sceneId: string, padId: string, sceneName: string, padName: string, gw?: number, gh?: number } | null} */
let pendingPair = null;

/** @type {"pair" | "single" | null} */
let activePlacementMode = null;

/** @type {(() => void) | null} */
let detachPickerListeners = null;

/** @type {HTMLElement | null} */
let pickerHudEl = null;

/** @type {(() => void) | null} */
let detachCanvasInteraction = null;

/** @type {{ sceneId: string, levelId?: string, tokenId?: string, x: number, y: number, expiresAt: number } | null} */
let pendingFocus = null;

function isEnabled() {
  try {
    return game.settings.get(TELEPORT_FLAG_SCOPE, "enableTeleportPads") !== false;
  } catch {
    return true;
  }
}

function isActiveGm() {
  if (!game.user?.isGM) return false;
  const active = game.users?.activeGM;
  return Boolean(active && active.id === game.user.id);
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

function getOrCreateContainer(name) {
  const parent = getOverlayParent();
  if (!parent || typeof PIXI === "undefined") return null;
  let container = parent.children?.find?.((c) => c?.name === name);
  if (!container) {
    container = new PIXI.Container();
    container.name = name;
    makeNonInteractive(container);
    if (typeof parent.addChildAt === "function") {
      parent.addChildAt(container, 0);
    } else {
      parent.addChild(container);
    }
  }
  return container;
}

function clearContainer(container) {
  if (!container) return;
  const removed = container.removeChildren?.() ?? [];
  for (const child of removed) {
    child?.destroy?.({ children: true });
  }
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

function escapeHtml(value) {
  const raw = String(value ?? "");
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function notifyChanged() {
  Hooks.callAll("ctsTeleportPadsChanged");
  ui.controls?.render?.();
}

/* -------------------------------------------- */
/*  Data Access & CRUD                          */
/* -------------------------------------------- */

/**
 * Return normalized teleport pads stored on `scene`.
 * @param {Scene | null} [scene]
 * @returns {Array<object>}
 */
export function getTeleportPads(scene = canvas?.scene) {
  if (!scene) return [];
  const raw = scene.getFlag?.(TELEPORT_FLAG_SCOPE, TELEPORT_FLAG_KEY)
    ?? scene.flags?.[TELEPORT_FLAG_SCOPE]?.[TELEPORT_FLAG_KEY];
  return normalizeTeleportPadList(raw);
}

/**
 * Return all teleport pads across every scene as `{ scene, pad }[]`.
 */
export function getAllTeleportPads() {
  const out = [];
  for (const scene of game.scenes ?? []) {
    for (const pad of getTeleportPads(scene)) {
      out.push({ scene, pad });
    }
  }
  return out;
}

/**
 * Persist a scene's teleport pad array (GM only).
 */
export async function saveTeleportPads(scene, pads) {
  if (!scene || !game.user?.isGM) return false;
  const normalized = normalizeTeleportPadList(pads);
  await scene.setFlag(TELEPORT_FLAG_SCOPE, TELEPORT_FLAG_KEY, normalized);
  return true;
}

/**
 * Create a new teleport pad on `scene` and return the saved record.
 */
export async function createTeleportPad(scene, padData = {}) {
  if (!scene || !game.user?.isGM) return null;
  const existing = getTeleportPads(scene);
  const id = String(padData.id || foundry.utils.randomID());
  const defaultName = `Pad ${existing.length + 1}`;
  const defaultLevelId = canvas?.scene?.id === scene.id ? (canvas?.level?.id || "") : resolveSceneLevel(scene).id;
  const pad = normalizeTeleportPad({ name: defaultName, levelId: defaultLevelId, ...padData, id });
  await saveTeleportPads(scene, [...existing, pad]);
  return pad;
}

/**
 * Update a pad on `scene` by ID.
 * If `linkBack` is true and a destination is set, links the destination pad back to this one.
 */
export async function updateTeleportPad(scene, padId, patch = {}, { linkBack = false } = {}) {
  if (!scene || !padId || !game.user?.isGM) return null;
  const existing = getTeleportPads(scene);
  const idx = existing.findIndex((p) => p.id === padId);
  if (idx === -1) return null;
  const updated = normalizeTeleportPad({ ...existing[idx], ...patch, id: padId });
  const next = existing.map((p, i) => (i === idx ? updated : p));
  await saveTeleportPads(scene, next);

  if (linkBack && updated.targetSceneId && updated.targetPadId) {
    await pairTeleportPads(scene.id, padId, updated.targetSceneId, updated.targetPadId, { oneWay: false });
  }
  return updated;
}

/**
 * Link two pads (same scene or cross-scene). When `oneWay` is false, links both ways.
 */
export async function pairTeleportPads(sourceSceneId, sourcePadId, targetSceneId, targetPadId, { oneWay = false } = {}) {
  if (!game.user?.isGM) return false;
  const sourceScene = game.scenes?.get?.(sourceSceneId);
  const targetScene = game.scenes?.get?.(targetSceneId);
  if (!sourceScene || !targetScene) return false;

  const result = pairPadsPatch(
    getTeleportPads(sourceScene),
    sourceSceneId,
    sourcePadId,
    getTeleportPads(targetScene),
    targetSceneId,
    targetPadId,
    { oneWay },
  );
  if (!result) return false;

  if (result.sameScene) {
    await saveTeleportPads(sourceScene, result.sourcePads);
  } else {
    await saveTeleportPads(sourceScene, result.sourcePads);
    await saveTeleportPads(targetScene, result.targetPads);
  }
  return true;
}

/**
 * Delete a pad from `scene` and clear any dangling links pointing to it across all scenes.
 */
export async function deleteTeleportPad(scene, padId) {
  if (!scene || !padId || !game.user?.isGM) return false;
  const existing = getTeleportPads(scene);
  const filtered = existing.filter((p) => p.id !== padId);
  if (filtered.length === existing.length) return false;

  const selfUnlinked = unlinkReferencesToPad(filtered, scene.id, padId);
  await saveTeleportPads(scene, selfUnlinked.pads);

  for (const other of game.scenes ?? []) {
    if (other.id === scene.id) continue;
    const res = unlinkReferencesToPad(getTeleportPads(other), scene.id, padId);
    if (res.changed) await saveTeleportPads(other, res.pads);
  }

  if (pendingPair && pendingPair.sceneId === scene.id && pendingPair.padId === padId) {
    cancelTeleportPadPlacement();
  }
  return true;
}

/**
 * Return the currently pending pairing source, if any.
 */
export function getPendingTeleportPair() {
  return pendingPair ? { ...pendingPair } : null;
}

/**
 * Switch view (if needed) and smoothly pan the camera to a pad.
 */
export async function jumpToTeleportPad(sceneId, padId) {
  const scene = game.scenes?.get?.(sceneId);
  if (!scene) return false;
  const pad = getTeleportPads(scene).find((p) => p.id === padId);
  if (!pad) return false;
  const center = getPadCenterPx(pad, getGridSize(scene));
  const destLevel = resolveSceneLevel(scene, pad.levelId);
  const viewOptions = destLevel.id ? { level: destLevel.id } : {};

  if (canvas?.scene?.id === scene.id && (!destLevel.id || canvas?.level?.id === destLevel.id)) {
    if (!canvas?.loading) {
      await canvas.animatePan?.({ x: center.x, y: center.y, duration: 250 });
    }
    return true;
  }

  pendingFocus = {
    sceneId: scene.id,
    levelId: canvas?.loading ? destLevel.id : "",
    x: center.x,
    y: center.y,
    expiresAt: Date.now() + 15000,
  };
  if (!canvas?.loading) await scene.view(viewOptions);
  return true;
}

/* -------------------------------------------- */
/*  Teleport Execution & Socket Bridge          */
/* -------------------------------------------- */

function emitGmRequest(payload, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const activeGM = game.users?.activeGM;
    if (!activeGM) {
      resolve({ ok: false, error: game.i18n.localize("CTSDND35.TeleportPads.ErrorNoGm") });
      return;
    }
    const requestId = foundry.utils.randomID();
    const timer = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({ ok: false, error: game.i18n.localize("CTSDND35.TeleportPads.ErrorTimeout") });
    }, timeoutMs);
    pendingRequests.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
    game.socket.emit(TELEPORT_SOCKET_NAME, {
      ...payload,
      requestId,
      userId: game.user?.id,
      gmUserId: activeGM.id,
    });
  });
}

async function promptTeleportConfirm(pad, dest) {
  const DialogV2 = foundry?.applications?.api?.DialogV2;
  const destText = dest
    ? `${dest.scene.name}${dest.pad.name ? ` — ${dest.pad.name}` : ""}`
    : pad.name;
  const prompt = game.i18n.format("CTSDND35.TeleportPads.ConfirmPrompt", {
    pad: pad.name,
    destination: destText,
  });
  if (DialogV2?.confirm) {
    return Boolean(
      await DialogV2.confirm({
        window: { title: game.i18n.localize("CTSDND35.TeleportPads.ConfirmTitle") },
        content: `<p>${escapeHtml(prompt)}</p>`,
        rejectClose: false,
      }),
    );
  }
  return true;
}

async function syncCombatantsAfterTransfer(sourceSceneId, oldTokenId, destSceneId, newTokenId) {
  const combats = Array.from(game.combats ?? []);
  for (const combat of combats) {
    const updates = [];
    for (const c of combat.combatants ?? []) {
      if (c.sceneId === sourceSceneId && c.tokenId === oldTokenId) {
        updates.push({ _id: c.id, sceneId: destSceneId, tokenId: newTokenId });
      }
    }
    if (updates.length) {
      try {
        await combat.updateEmbeddedDocuments("Combatant", updates);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Failed to update combatant after teleport.", err);
      }
    }
  }
}

function sendFocusToUsers(userIds, { sceneId, levelId = "", tokenId, x, y, pullScene }) {
  const destScene = pullScene ? game.scenes?.get?.(sceneId) : null;
  const remoteIds = [];
  for (const uid of userIds) {
    if (uid === game.user?.id) {
      applyLocalFocus({ sceneId, levelId, tokenId, x, y, pullScene });
      continue;
    }
    remoteIds.push(uid);
  }

  if (remoteIds.length && pullScene && destScene) {
    const viewOptions = {};
    if (levelId) viewOptions.level = levelId;
    if (tokenId) viewOptions.controlledTokens = [tokenId];
    if (typeof destScene.pullUsers === "function") {
      destScene.pullUsers(remoteIds, viewOptions);
    } else {
      for (const uid of remoteIds) {
        game.socket.emit("pullToScene", sceneId, uid);
      }
    }
  }

  for (const uid of remoteIds) {
    game.socket.emit(TELEPORT_SOCKET_NAME, {
      type: "teleportFocus",
      targetUserId: uid,
      sceneId,
      levelId,
      tokenId,
      x,
      y,
      pullScene,
    });
  }
}

async function applyLocalFocus({ sceneId, levelId = "", tokenId, x, y, pullScene }) {
  const action = resolveLocalFocusAction({
    currentSceneId: canvas?.scene?.id || "",
    currentLevelId: canvas?.level?.id || "",
    targetSceneId: sceneId || "",
    targetLevelId: levelId || "",
    pullScene: Boolean(pullScene),
    isGM: Boolean(game.user?.isGM),
    canvasLoading: Boolean(canvas?.loading),
  });
  if (action === "ignore") return;
  if (action === "pan") {
    await canvas.animatePan?.({ x, y, duration: 250 });
    if (tokenId) {
      const tokenObj = canvas.tokens?.get?.(tokenId);
      if (tokenObj?.isOwner) tokenObj.control({ releaseOthers: true });
    }
    return;
  }

  pendingFocus = {
    sceneId,
    levelId: action === "view" ? "" : (levelId || ""),
    tokenId,
    x,
    y,
    expiresAt: Date.now() + 15000,
  };
  if (action === "view") {
    const scene = game.scenes?.get?.(sceneId);
    if (scene && !canvas?.loading) {
      const viewOptions = levelId ? { level: levelId } : {};
      await scene.view(viewOptions);
    }
  }
}

function findLinkedSourcePad(sourceScene, tokenDoc, destScene, destPad) {
  if (!sourceScene || !tokenDoc || !destScene || !destPad) return null;
  const gridSize = getGridSize(sourceScene);
  return getTeleportPads(sourceScene).find((pad) => (
    pad.targetSceneId === destScene.id
    && pad.targetPadId === destPad.id
    && isTokenCenterOnPad(tokenDoc, pad, gridSize)
  )) || null;
}

async function executeTeleportAsGm({
  sourceScene,
  tokenDocs,
  destScene,
  destPad,
  sourcePad = null,
  positionOverrides = null,
  pullUsers = true,
  triggeringUserId = "",
  followGm = false,
  bypassCooldown = false,
}) {
  if (!sourceScene || !destScene || !destPad || !tokenDocs?.length) {
    return { ok: false, error: "Invalid teleport request." };
  }

  const now = Date.now();
  const destGridSize = getGridSize(destScene);
  const sourceGridSize = getGridSize(sourceScene);
  const destLevel = resolveSceneLevel(destScene, destPad.levelId);
  const sameScene = sourceScene.id === destScene.id;
  const eligible = [];

  for (const doc of tokenDocs) {
    if (!doc) continue;
    const key = getTeleportCooldownKey(doc);
    if (!bypassCooldown && isCooldownActive(recentTeleports, key, now, TELEPORT_COOLDOWN_MS)) {
      continue;
    }
    eligible.push(doc);
  }
  if (!eligible.length) return { ok: true, moved: 0 };

  const movedTokens = [];
  for (let i = 0; i < eligible.length; i++) {
    const tokenDoc = eligible[i];
    const override = positionOverrides?.[tokenDoc.id] || {};
    const tokenForPad = {
      x: override.x !== undefined ? override.x : tokenDoc.x,
      y: override.y !== undefined ? override.y : tokenDoc.y,
      width: tokenDoc.width,
      height: tokenDoc.height,
    };
    const tokenSourcePad = sourcePad || findLinkedSourcePad(sourceScene, tokenForPad, destScene, destPad);
    const destPos = computeDestinationTokenPosition(tokenDoc, destPad, destGridSize, {
      snap: destPad.snap !== false,
      slotIndex: i,
      sourcePad: tokenSourcePad,
      sourceGridSize,
      xOverride: override.x,
      yOverride: override.y,
    });
    const destElevation = destLevel.level
      ? resolveDestinationElevation(tokenDoc.elevation, destLevel.level)
      : undefined;
    const oldKey = getTeleportCooldownKey(tokenDoc);
    recordCooldown(recentTeleports, oldKey, Date.now(), TELEPORT_COOLDOWN_MS);

    try {
      if (sameScene) {
        const updateData = { x: destPos.x, y: destPos.y };
        if (destLevel.id && tokenDoc.level && destLevel.id !== tokenDoc.level) {
          updateData.level = destLevel.id;
          if (destElevation !== undefined) updateData.elevation = destElevation;
        }
        await tokenDoc.update(updateData, { teleport: true, animate: false, ctsTeleport: true });
        movedTokens.push({ tokenDoc, newTokenId: tokenDoc.id, destPos });
      } else {
        const payload = buildTransferredTokenData(tokenDoc.toObject(), destPos, {
          levelId: destLevel.id,
          elevation: destElevation,
        });
        const created = await destScene.createEmbeddedDocuments("Token", [payload], {
          ctsTeleport: true,
        });
        const newToken = created?.[0];
        const verified = newToken?.id ? (destScene.tokens?.get?.(newToken.id) ?? newToken) : null;
        if (!verified?.id) {
          console.warn("CTS 3.5e SRD | Teleport aborted: destination token could not be created.", {
            sourceScene: sourceScene.name,
            destScene: destScene.name,
            token: tokenDoc.name,
            destLevelId: destLevel.id,
          });
          continue;
        }

        recordCooldown(recentTeleports, getTeleportCooldownKey(verified), Date.now(), TELEPORT_COOLDOWN_MS);
        await syncCombatantsAfterTransfer(sourceScene.id, tokenDoc.id, destScene.id, verified.id);
        await sourceScene.deleteEmbeddedDocuments("Token", [tokenDoc.id], { ctsTeleport: true });
        movedTokens.push({ tokenDoc, newTokenId: verified.id, destPos });
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Failed to teleport token.", err);
    }
  }

  if (!movedTokens.length) return { ok: false, error: "Could not teleport token." };

  const focusCenter = getPadCenterPx(destPad, destGridSize);
  const usersToFocus = new Set();

  if (pullUsers) {
    for (const { tokenDoc } of movedTokens) {
      for (const uid of resolveOwningPlayerIds(tokenDoc, game.users, { triggeringUserId })) {
        usersToFocus.add(uid);
      }
    }
  }
  if (followGm && game.user?.isGM && (!triggeringUserId || triggeringUserId === game.user.id)) {
    usersToFocus.add(game.user.id);
  }

  if (usersToFocus.size) {
    const last = movedTokens[movedTokens.length - 1];
    sendFocusToUsers(Array.from(usersToFocus), {
      sceneId: destScene.id,
      levelId: destLevel.id,
      tokenId: movedTokens.length === 1 ? last.newTokenId : undefined,
      x: focusCenter.x,
      y: focusCenter.y,
      pullScene: !sameScene,
    });
  }

  return { ok: true, moved: movedTokens.length };
}

/**
 * Public API: teleport a Token or TokenDocument (or array of them) directly to a pad.
 */
export async function teleportTokenToPad(tokens, targetSceneId, targetPadId, options = {}) {
  const list = (Array.isArray(tokens) ? tokens : [tokens])
    .map((t) => t?.document ?? t)
    .filter(Boolean);
  if (!list.length) return { ok: false, error: "No token provided." };

  const sourceScene = list[0].parent ?? canvas?.scene;
  const destScene = game.scenes?.get?.(targetSceneId);
  if (!sourceScene || !destScene) return { ok: false, error: "Scene not found." };
  const destPad = getTeleportPads(destScene).find((p) => p.id === targetPadId);
  if (!destPad) return { ok: false, error: "Destination pad not found." };

  if (game.user?.isGM) {
    const sourcePad = options.sourcePadId
      ? getTeleportPads(sourceScene).find((p) => p.id === options.sourcePadId) || null
      : null;
    return executeTeleportAsGm({
      sourceScene,
      tokenDocs: list,
      destScene,
      destPad,
      sourcePad,
      pullUsers: options.pullUsers !== undefined ? Boolean(options.pullUsers) : true,
      triggeringUserId: options.triggeringUserId || game.user.id,
      followGm: Boolean(options.followGm),
      bypassCooldown: Boolean(options.bypassCooldown),
    });
  }

  return emitGmRequest({
    action: "teleportExecute",
    sourceSceneId: sourceScene.id,
    targetSceneId,
    targetPadId,
    tokenIds: list.map((t) => t.id),
    mode: options.mode || "click",
    sourcePadId: options.sourcePadId || "",
  });
}

async function activatePadClick(scene, pad) {
  if (!isEnabled() || !scene || !pad) return;
  const dest = resolvePadDestination(pad, game.scenes, getTeleportPads);
  const check = validatePadTriggerForUser(pad, game.user, {
    mode: "click",
    hasDestination: Boolean(dest),
  });
  if (!check.allowed) {
    if (check.reason) ui.notifications?.warn(check.reason);
    return;
  }

  let controlled = Array.from(canvas?.tokens?.controlled ?? [])
    .map((t) => t.document)
    .filter((d) => d && d.parent?.id === scene.id);

  // GM with no token selected follows the pad to the destination scene & pans.
  if (game.user?.isGM && controlled.length === 0) {
    await jumpToTeleportPad(dest.scene.id, dest.pad.id);
    return;
  }

  // Player with no token selected falls back to their assigned character's token on this scene.
  if (!game.user?.isGM && controlled.length === 0 && game.user?.character) {
    const match = scene.tokens?.find?.((t) => t.actorId === game.user.character.id && t.isOwner);
    if (match) controlled = [match];
  }

  if (!controlled.length) {
    ui.notifications?.info(game.i18n.localize("CTSDND35.TeleportPads.SelectTokenHint"));
    return;
  }

  if (pad.confirm) {
    const ok = await promptTeleportConfirm(pad, dest);
    if (!ok) return;
  }

  if (game.user?.isGM) {
    await executeTeleportAsGm({
      sourceScene: scene,
      tokenDocs: controlled,
      destScene: dest.scene,
      destPad: dest.pad,
      sourcePad: pad,
      pullUsers: pad.pullUsers,
      triggeringUserId: game.user.id,
      followGm: true,
      bypassCooldown: true,
    });
    return;
  }

  const res = await emitGmRequest({
    action: "teleportExecute",
    sourceSceneId: scene.id,
    sourcePadId: pad.id,
    tokenIds: controlled.map((t) => t.id),
    mode: "click",
  });
  if (!res?.ok && res?.error) ui.notifications?.warn(res.error);
}

/* -------------------------------------------- */
/*  Socket Registration                         */
/* -------------------------------------------- */

export function registerTeleportPadSockets() {
  game.socket.on(TELEPORT_SOCKET_NAME, async (data) => {
    if (!data) return;

    if (data.type === "teleportResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingRequests.get(data.requestId);
      if (resolve) {
        pendingRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.type === "teleportFocus" && data.targetUserId === game.user?.id) {
      applyLocalFocus(data);
      return;
    }

    if (data.type === "teleportConfirm" && data.targetUserId === game.user?.id) {
      const scene = game.scenes?.get?.(data.sourceSceneId);
      const pad = getTeleportPads(scene).find((p) => p.id === data.sourcePadId);
      const dest = resolvePadDestination(pad, game.scenes, getTeleportPads);
      if (!scene || !pad || !dest) return;
      const accepted = await promptTeleportConfirm(pad, dest);
      if (!accepted) return;
      const res = await emitGmRequest({
        action: "teleportExecute",
        sourceSceneId: scene.id,
        sourcePadId: pad.id,
        tokenIds: [data.tokenId],
        mode: "auto",
      });
      if (!res?.ok && res?.error) ui.notifications?.warn(res.error);
      return;
    }

    if (data.action !== "teleportExecute") return;
    if (!game.user?.isGM) return;
    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const reply = (result) => {
      game.socket.emit(TELEPORT_SOCKET_NAME, {
        type: "teleportResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    };

    const sender = game.users?.get?.(data.userId);
    if (!sender) {
      reply({ ok: false, error: "Unknown user." });
      return;
    }
    if (!isEnabled()) {
      reply({ ok: false, error: "Teleport pads are currently disabled." });
      return;
    }

    const sourceScene = game.scenes?.get?.(data.sourceSceneId);
    if (!sourceScene) {
      reply({ ok: false, error: "Source scene not found." });
      return;
    }

    let dest = null;
    let pad = null;
    if (data.sourcePadId) {
      pad = getTeleportPads(sourceScene).find((p) => p.id === data.sourcePadId);
      dest = resolvePadDestination(pad, game.scenes, getTeleportPads);
      const check = validatePadTriggerForUser(pad, sender, {
        mode: data.mode === "auto" ? "auto" : "click",
        hasDestination: Boolean(dest),
      });
      if (!check.allowed) {
        reply({ ok: false, error: check.reason || "Cannot use this teleport pad." });
        return;
      }
    } else if (sender.isGM && data.targetSceneId && data.targetPadId) {
      const ds = game.scenes?.get?.(data.targetSceneId);
      const dp = getTeleportPads(ds).find((p) => p.id === data.targetPadId);
      if (ds && dp) dest = { scene: ds, pad: dp };
    }

    if (!dest) {
      reply({ ok: false, error: "Destination pad not found." });
      return;
    }

    const ids = Array.isArray(data.tokenIds) ? data.tokenIds.slice(0, 20) : [];
    const tokenDocs = [];
    for (const tid of ids) {
      const doc = sourceScene.tokens?.get?.(tid);
      if (!doc) continue;
      const owns = sender.isGM
        || doc.actor?.testUserPermission?.(sender, "OWNER")
        || doc.testUserPermission?.(sender, "OWNER");
      if (owns) tokenDocs.push(doc);
    }
    if (!tokenDocs.length) {
      reply({ ok: false, error: "You do not own any selected token to teleport." });
      return;
    }

    const result = await executeTeleportAsGm({
      sourceScene,
      tokenDocs,
      destScene: dest.scene,
      destPad: dest.pad,
      sourcePad: pad,
      pullUsers: pad ? pad.pullUsers : true,
      triggeringUserId: sender.id,
      followGm: false,
      bypassCooldown: true,
    });
    reply(result);
  });
}

/* -------------------------------------------- */
/*  Canvas Rendering (PIXI v8 & v7)             */
/* -------------------------------------------- */

function createLabel(text, x, y, gridSize, alpha = 1) {
  if (!text || typeof PIXI === "undefined") return null;
  const fontSize = Math.max(10, Math.min(15, Math.round(gridSize * 0.14)));
  const style = new PIXI.TextStyle({
    fontFamily: "Signika, sans-serif",
    fontSize,
    fontWeight: "bold",
    fill: "#f8fafc",
    stroke: isPixiV8() ? { color: "#0f172a", width: 3.5, join: "round" } : "#0f172a",
    strokeThickness: isPixiV8() ? undefined : 3.5,
    align: "center",
    dropShadow: isPixiV8()
      ? { color: "#000000", alpha: 0.7, blur: 3, distance: 1 }
      : true,
  });
  let label;
  try {
    label = isPixiV8() ? new PIXI.Text({ text, style }) : new PIXI.Text(text, style);
  } catch {
    label = new PIXI.Text(text, style);
  }
  label.anchor?.set?.(0.5, 0);
  label.x = x;
  label.y = y;
  label.alpha = alpha;
  makeNonInteractive(label);
  return label;
}

function drawDashedLine(g, x1, y1, x2, y2, color, alpha = 0.55, width = 2, dash = 10, gap = 7) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return;
  const ux = dx / dist;
  const uy = dy / dist;

  if (typeof g.beginFill === "function" && !isPixiV8()) {
    g.lineStyle(width, color, alpha);
    for (let d = 0; d < dist; d += dash + gap) {
      const end = Math.min(d + dash, dist);
      g.moveTo(x1 + ux * d, y1 + uy * d);
      g.lineTo(x1 + ux * end, y1 + uy * end);
    }
    return;
  }

  for (let d = 0; d < dist; d += dash + gap) {
    const end = Math.min(d + dash, dist);
    g.moveTo(x1 + ux * d, y1 + uy * d);
    g.lineTo(x1 + ux * end, y1 + uy * end);
  }
  g.stroke({ width, color, alpha });
}

function drawPadGraphic(pad, gridSize, { colorHex, alpha = 1, isPending = false, isPreview = false }) {
  const g = new PIXI.Graphics();
  makeNonInteractive(g);
  const b = getPadBoundsPx(pad, gridSize);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const outerR = Math.min(b.width, b.height) * 0.42;
  const innerR = outerR * 0.62;
  const ringColor = isPending ? 0xfef08a : colorHex;
  const fillAlpha = (isPreview ? 0.24 : 0.18) * alpha;
  const strokeAlpha = (isPreview ? 0.9 : 0.88) * alpha;
  const padInset = Math.max(4, Math.min(b.width, b.height) * 0.06);

  if (typeof g.beginFill === "function" && !isPixiV8()) {
    g.lineStyle(isPending ? 3.5 : 2, ringColor, strokeAlpha * 0.65);
    g.beginFill(colorHex, fillAlpha * 0.7);
    g.drawRoundedRect(b.x + padInset, b.y + padInset, b.width - padInset * 2, b.height - padInset * 2, 10);
    g.endFill();

    g.lineStyle(isPending ? 3.5 : 2.5, ringColor, strokeAlpha);
    g.beginFill(colorHex, fillAlpha);
    g.drawCircle(cx, cy, outerR);
    g.endFill();

    g.lineStyle(1.5, 0xffffff, strokeAlpha * 0.8);
    g.drawCircle(cx, cy, innerR);

    // Center diamond glyph
    const dr = innerR * 0.55;
    g.lineStyle(2, 0xffffff, strokeAlpha * 0.9);
    g.beginFill(colorHex, Math.min(0.65, fillAlpha * 2.4));
    g.drawPolygon([cx, cy - dr, cx + dr, cy, cx, cy + dr, cx - dr, cy]);
    g.endFill();
    return g;
  }

  // PIXI v8 (Foundry v14)
  g.roundRect(b.x + padInset, b.y + padInset, b.width - padInset * 2, b.height - padInset * 2, 10)
    .fill({ color: colorHex, alpha: fillAlpha * 0.7 })
    .stroke({ width: isPending ? 3.5 : 2, color: ringColor, alpha: strokeAlpha * 0.65 });

  g.circle(cx, cy, outerR)
    .fill({ color: colorHex, alpha: fillAlpha })
    .stroke({ width: isPending ? 3.5 : 2.5, color: ringColor, alpha: strokeAlpha });

  g.circle(cx, cy, innerR)
    .stroke({ width: 1.5, color: 0xffffff, alpha: strokeAlpha * 0.8 });

  const dr = innerR * 0.55;
  g.poly([cx, cy - dr, cx + dr, cy, cx, cy + dr, cx - dr, cy])
    .fill({ color: colorHex, alpha: Math.min(0.65, fillAlpha * 2.4) })
    .stroke({ width: 2, color: 0xffffff, alpha: strokeAlpha * 0.9 });

  return g;
}

/**
 * Redraw all teleport pads on the active canvas.
 */
export function renderTeleportPads(scene = canvas?.scene) {
  if (!canvas?.ready || typeof PIXI === "undefined") return;
  const targetScene = scene || canvas.scene;
  if (!targetScene || targetScene.id !== canvas.scene?.id) return;

  const container = getOrCreateContainer(CONTAINER_NAME);
  if (!container) return;
  clearContainer(container);

  if (!isEnabled()) return;

  const isGM = Boolean(game.user?.isGM);
  const gridSize = getGridSize(targetScene);
  const activeLevelId = canvas?.level?.id || "";
  const pads = getTeleportPads(targetScene).filter((p) => isPadOnLevel(p, activeLevelId));
  const drawnPairs = new Set();

  // Draw dashed connection lines between same-scene paired pads (GM only).
  if (isGM) {
    const lineG = new PIXI.Graphics();
    makeNonInteractive(lineG);
    for (const pad of pads) {
      if (pad.targetSceneId !== targetScene.id || !pad.targetPadId) continue;
      const partner = pads.find((p) => p.id === pad.targetPadId);
      if (!partner) continue;
      const pairKey = [pad.id, partner.id].sort().join(":");
      if (drawnPairs.has(pairKey)) continue;
      drawnPairs.add(pairKey);
      const a = getPadCenterPx(pad, gridSize);
      const b = getPadCenterPx(partner, gridSize);
      const { hex } = getPadStatusColor(pad, targetScene.id);
      drawDashedLine(lineG, a.x, a.y, b.x, b.y, hex, pad.hidden ? 0.25 : 0.6, 2.5);
    }
    container.addChild(lineG);
  }

  for (const pad of pads) {
    if (pad.hidden && !isGM) continue;
    const { hex } = getPadStatusColor(pad, targetScene.id);
    const isPending = Boolean(pendingPair && pendingPair.sceneId === targetScene.id && pendingPair.padId === pad.id);
    const alpha = pad.hidden ? 0.42 : 1;

    container.addChild(drawPadGraphic(pad, gridSize, { colorHex: hex, alpha, isPending }));

    const dest = resolvePadDestination(pad, game.scenes, getTeleportPads);
    const caption = getPadDisplayLabel(pad, {
      destSceneName: dest?.scene?.name || "",
      destPadName: dest?.pad?.name || "",
      isSameScene: Boolean(dest && dest.scene.id === targetScene.id),
      isGM,
    });
    if (caption) {
      const b = getPadBoundsPx(pad, gridSize);
      const label = createLabel(caption, b.x + b.width / 2, b.y + b.height + 3, gridSize, alpha);
      if (label) container.addChild(label);
    }
  }
}

/* -------------------------------------------- */
/*  Interactive Placement & Cross-Scene Pairing */
/* -------------------------------------------- */

function removePickerHud() {
  if (pickerHudEl) {
    pickerHudEl.remove();
    pickerHudEl = null;
  }
}

function pendingPairSizeLabel() {
  if (!pendingPair) return "";
  const { gw, gh } = getPadGridSize(pendingPair);
  return `${gw}×${gh}`;
}

function updatePickerHud() {
  removePickerHud();
  if (!activePlacementMode && !pendingPair) return;

  const hud = document.createElement("div");
  hud.className = "cts-tp-picker-hud";
  let text = "";
  if (pendingPair) {
    text = `Pairing from <strong>${escapeHtml(pendingPair.sceneName)}: ${escapeHtml(pendingPair.padName)}</strong> (${pendingPairSizeLabel()}) — drag to draw its partner here or on another scene. Matching sizes keep the square you enter.`;
  } else if (activePlacementMode === "pair") {
    text = "Drag to draw the first teleport pad. A click places 1×1.";
  } else {
    text = "Drag to draw a teleport pad. A click places 1×1.";
  }
  hud.innerHTML = `<i class="fa-solid fa-link"></i><span>${text}</span><button type="button">Cancel (Esc)</button>`;
  hud.querySelector("button")?.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    cancelTeleportPadPlacement();
  });
  document.body.appendChild(hud);
  pickerHudEl = hud;
}

function detachCurrentPickerOnly() {
  if (typeof detachPickerListeners === "function") {
    detachPickerListeners();
    detachPickerListeners = null;
  }
  const preview = getOverlayParent()?.children?.find?.((c) => c?.name === PREVIEW_NAME);
  if (preview) {
    clearContainer(preview);
    preview.parent?.removeChild?.(preview);
    preview.destroy?.({ children: true });
  }
}

/**
 * Cancel any active teleport pad placement or pending cross-scene pairing.
 */
export function cancelTeleportPadPlacement() {
  activePlacementMode = null;
  pendingPair = null;
  detachCurrentPickerOnly();
  removePickerHud();
  renderTeleportPads(canvas?.scene);
  notifyChanged();
}

function attachPickerToCanvas() {
  detachCurrentPickerOnly();
  if (!activePlacementMode && !pendingPair) return;

  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!canvas?.ready || !canvas?.scene || !view || typeof PIXI === "undefined") return;

  const scene = canvas.scene;
  const gridSize = getGridSize(scene);
  const preview = getOrCreateContainer(PREVIEW_NAME);
  const prevCursor = view.style.cursor;
  view.style.cursor = "crosshair";

  let lastSq = null;
  let dragStart = null;
  let dragCurrent = null;
  let committing = false;

  const previewColor = () => (
    pendingPair
      ? (pendingPair.sceneId === scene.id ? hexCssToNumber("#a78bfa") : hexCssToNumber("#38bdf8"))
      : hexCssToNumber("#38bdf8")
  );

  const redraw = (rect) => {
    if (!preview || !rect) return;
    clearContainer(preview);
    preview.addChild(drawPadGraphic(rect, gridSize, {
      colorHex: previewColor(),
      alpha: 0.9,
      isPreview: true,
    }));
  };

  const sqFromEvent = (ev) => {
    const pt = clientToCanvas(ev);
    return { gx: Math.floor(pt.x / gridSize), gy: Math.floor(pt.y / gridSize) };
  };

  const currentRect = () => padRectFromSquares(dragStart || lastSq, dragCurrent || lastSq);

  const onMove = (ev) => {
    const sq = sqFromEvent(ev);
    lastSq = sq;
    if (dragStart) dragCurrent = sq;
    redraw(currentRect());
  };

  const suppressNextContextMenu = () => {
    const suppress = (cev) => {
      cev.preventDefault();
      cev.stopPropagation();
    };
    window.addEventListener("contextmenu", suppress, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("contextmenu", suppress, true), 250);
  };

  const commitDrawnPad = async (rect) => {
    if (!rect || committing) return;
    committing = true;
    try {
      if (pendingPair) {
        const source = { ...pendingPair };
        const isCross = source.sceneId !== scene.id;
        const newPad = await createTeleportPad(scene, {
          name: isCross ? `To ${source.sceneName}` : `${source.padName} B`,
          ...rect,
        });
        if (newPad) {
          if (isCross && /^Pad \d+$/i.test(source.padName)) {
            const srcScene = game.scenes?.get?.(source.sceneId);
            if (srcScene) await updateTeleportPad(srcScene, source.padId, { name: `To ${scene.name}` });
          }
          await pairTeleportPads(source.sceneId, source.padId, scene.id, newPad.id, { oneWay: false });
          ui.notifications?.info(
            game.i18n.format("CTSDND35.TeleportPads.PairedNotice", {
              from: `${source.sceneName}: ${source.padName}`,
              to: `${scene.name}: ${newPad.name}`,
            }),
          );
        }
        cancelTeleportPadPlacement();
        return;
      }

      if (activePlacementMode === "single") {
        const pad = await createTeleportPad(scene, rect);
        if (pad) {
          ui.notifications?.info(`Placed teleport pad "${pad.name}" (${pad.gw}×${pad.gh}).`);
        }
        cancelTeleportPadPlacement();
        return;
      }

      const firstPad = await createTeleportPad(scene, rect);
      if (!firstPad) {
        cancelTeleportPadPlacement();
        return;
      }
      pendingPair = {
        sceneId: scene.id,
        padId: firstPad.id,
        sceneName: scene.name,
        padName: firstPad.name,
        gw: firstPad.gw,
        gh: firstPad.gh,
      };
      updatePickerHud();
      renderTeleportPads(scene);
      notifyChanged();
    } finally {
      committing = false;
    }
  };

  const onDown = (ev) => {
    if (ev.button === 2) {
      ev.preventDefault();
      ev.stopPropagation();
      suppressNextContextMenu();
      cancelTeleportPadPlacement();
      return;
    }
    if (ev.button !== 0 || committing) return;
    ev.preventDefault();
    ev.stopPropagation();
    dragStart = sqFromEvent(ev);
    dragCurrent = dragStart;
    lastSq = dragStart;
    redraw(currentRect());
  };

  const onUp = async (ev) => {
    if (ev.button !== 0 || !dragStart || committing) return;
    ev.preventDefault();
    ev.stopPropagation();
    dragCurrent = sqFromEvent(ev);
    const rect = currentRect();
    dragStart = null;
    dragCurrent = null;
    await commitDrawnPad(rect);
  };

  const onKeyDown = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      cancelTeleportPadPlacement();
    }
  };

  view.addEventListener("pointermove", onMove, true);
  view.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("keydown", onKeyDown, true);

  detachPickerListeners = () => {
    view.removeEventListener("pointermove", onMove, true);
    view.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("keydown", onKeyDown, true);
    view.style.cursor = prevCursor;
  };
}

/**
 * Begin interactive teleport pad placement on the canvas.
 * @param {object} [opts]
 * @param {"pair" | "single"} [opts.mode="pair"]
 * @param {{ sceneId: string, padId: string, sceneName?: string, padName?: string, gw?: number, gh?: number }} [opts.fromPad]
 */
export function startPlaceTeleportPad({ mode = "pair", fromPad = null } = {}) {
  if (!game.user?.isGM) return;
  if (!canvas?.ready || !canvas?.scene) {
    ui.notifications?.warn("Open a scene before placing a teleport pad.");
    return;
  }
  activePlacementMode = mode === "single" ? "single" : "pair";
  if (fromPad?.sceneId && fromPad?.padId) {
    const srcScene = game.scenes?.get?.(fromPad.sceneId);
    const srcPad = getTeleportPads(srcScene).find((p) => p.id === fromPad.padId);
    const size = getPadGridSize(srcPad || fromPad);
    pendingPair = {
      sceneId: fromPad.sceneId,
      padId: fromPad.padId,
      sceneName: fromPad.sceneName || srcScene?.name || "Scene",
      padName: fromPad.padName || srcPad?.name || "Pad",
      gw: size.gw,
      gh: size.gh,
    };
    activePlacementMode = "pair";
  } else {
    pendingPair = null;
  }
  updatePickerHud();
  attachPickerToCanvas();
  renderTeleportPads(canvas.scene);
  notifyChanged();
}

/* -------------------------------------------- */
/*  Canvas Click / Double-Click / Right-Click   */
/* -------------------------------------------- */

function findVisiblePadAtClientPoint(ev) {
  const scene = canvas?.scene;
  if (!scene || !isEnabled()) return null;
  const pt = clientToCanvas(ev);
  const gridSize = getGridSize(scene);
  const isGM = Boolean(game.user?.isGM);
  const activeLevelId = canvas?.level?.id || "";
  const pads = getTeleportPads(scene);
  for (let i = pads.length - 1; i >= 0; i--) {
    const pad = pads[i];
    if (pad.hidden && !isGM) continue;
    if (!isPadOnLevel(pad, activeLevelId)) continue;
    if (isPointInPad(pt.x, pt.y, pad, gridSize)) return pad;
  }
  return null;
}

function hasTokenUnderClientPoint(ev) {
  if (canvas?.tokens?.hover) return true;
  const pt = clientToCanvas(ev);
  for (const token of canvas?.tokens?.placeables ?? []) {
    if (!token?.visible) continue;
    const x = token.x ?? 0;
    const y = token.y ?? 0;
    const w = token.w ?? (token.document?.width || 1) * getGridSize();
    const h = token.h ?? (token.document?.height || 1) * getGridSize();
    if (pt.x >= x && pt.x < x + w && pt.y >= y && pt.y < y + h) return true;
  }
  return false;
}

function attachCanvasInteraction() {
  if (typeof detachCanvasInteraction === "function") {
    detachCanvasInteraction();
    detachCanvasInteraction = null;
  }
  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!view) return;

  let downInfo = null;
  let lastClickTime = 0;
  let lastClickPadId = "";
  let pendingFollowTimer = null;

  const clearPendingFollow = () => {
    if (pendingFollowTimer !== null) {
      clearTimeout(pendingFollowTimer);
      pendingFollowTimer = null;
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

  const isTokenLayerActive = () => {
    const layer = canvas?.activeLayer;
    if (!layer) return true;
    return layer === canvas?.tokens || layer.options?.name === "tokens";
  };

  const onPointerDown = (ev) => {
    if (activePlacementMode || pendingPair) return;
    downInfo = { button: ev.button, x: ev.clientX, y: ev.clientY, time: Date.now() };
  };

  const onPointerUp = async (ev) => {
    if (activePlacementMode || pendingPair || !downInfo) return;
    const dist = Math.hypot(ev.clientX - downInfo.x, ev.clientY - downInfo.y);
    const btn = downInfo.button;
    downInfo = null;
    if (dist > 6 || !isTokenLayerActive()) return;

    const scene = canvas?.scene;
    const pad = findVisiblePadAtClientPoint(ev);
    if (!scene || !pad) return;

    // GM right-click quick toggles (only when no token is directly under cursor).
    if (btn === 2 && game.user?.isGM && !hasTokenUnderClientPoint(ev)) {
      suppressNextContextMenu();
      if (ev.altKey) {
        const updated = await updateTeleportPad(scene, pad.id, { hidden: !pad.hidden });
        if (updated) ui.notifications?.info(`${updated.name}: ${updated.hidden ? "Hidden from players" : "Visible to players"}.`);
      } else {
        const updated = await updateTeleportPad(scene, pad.id, { locked: !pad.locked });
        if (updated) ui.notifications?.info(`${updated.name}: ${updated.locked ? "Locked" : "Unlocked"}.`);
      }
      return;
    }

    if (btn !== 0) return;

    // Double-click by GM opens the edit dialog (when not clicking a token).
    const now = Date.now();
    if (game.user?.isGM && lastClickPadId === pad.id && now - lastClickTime < 350 && !hasTokenUnderClientPoint(ev)) {
      clearPendingFollow();
      lastClickTime = 0;
      lastClickPadId = "";
      const { openTeleportPadEditDialog } = await import("../apps/teleport-pads-app.mjs");
      openTeleportPadEditDialog(scene.id, pad.id);
      return;
    }
    lastClickTime = now;
    lastClickPadId = pad.id;

    // Do not hijack token selection clicks unless Shift is held.
    if (hasTokenUnderClientPoint(ev) && !ev.shiftKey) return;

    const isGmFollow = game.user?.isGM && (canvas?.tokens?.controlled?.length ?? 0) === 0;
    if (isGmFollow) {
      // Delay briefly so a GM double-click opens Edit instead of jumping scenes.
      clearPendingFollow();
      pendingFollowTimer = setTimeout(() => {
        pendingFollowTimer = null;
        activatePadClick(scene, pad);
      }, 240);
      return;
    }

    if (pad.trigger === "click" || pad.trigger === "both") {
      await activatePadClick(scene, pad);
    }
  };

  view.addEventListener("pointerdown", onPointerDown, false);
  view.addEventListener("pointerup", onPointerUp, false);

  detachCanvasInteraction = () => {
    clearPendingFollow();
    view.removeEventListener("pointerdown", onPointerDown, false);
    view.removeEventListener("pointerup", onPointerUp, false);
  };
}

/* -------------------------------------------- */
/*  Auto-Trigger on Token Movement              */
/* -------------------------------------------- */

async function handleTokenUpdate(tokenDoc, changes, options, userId) {
  if (!isActiveGm() || !isEnabled()) return;
  if (changes?.x === undefined && changes?.y === undefined) return;
  if (options?.ctsTeleport || options?.teleport) return;

  const scene = tokenDoc?.parent;
  if (!scene) return;
  const pads = getTeleportPads(scene);
  if (!pads.length) return;

  const gridSize = getGridSize(scene);
  const tokenLevelId = String(changes?.level ?? tokenDoc?.level ?? "");
  const triggeringUser = game.users?.get?.(userId) ?? null;

  for (const pad of pads) {
    if (pad.trigger !== "auto" && pad.trigger !== "both") continue;
    if (!pad.targetSceneId || !pad.targetPadId) continue;
    if (!isPadOnLevel(pad, tokenLevelId)) continue;
    if (!isTokenCenterOnPad(tokenDoc, pad, gridSize, { xOverride: changes.x, yOverride: changes.y })) {
      continue;
    }

    const dest = resolvePadDestination(pad, game.scenes, getTeleportPads);
    const check = validatePadTriggerForUser(pad, triggeringUser, {
      mode: "auto",
      hasDestination: Boolean(dest),
    });
    if (!check.allowed) continue;

    const key = getTeleportCooldownKey(tokenDoc);
    if (isCooldownActive(recentTeleports, key, Date.now(), TELEPORT_COOLDOWN_MS)) continue;

    if (pad.confirm) {
      recordCooldown(recentTeleports, key, Date.now(), TELEPORT_COOLDOWN_MS);
      if (triggeringUser && !triggeringUser.isGM && triggeringUser.active) {
        game.socket.emit(TELEPORT_SOCKET_NAME, {
          type: "teleportConfirm",
          targetUserId: triggeringUser.id,
          sourceSceneId: scene.id,
          sourcePadId: pad.id,
          tokenId: tokenDoc.id,
        });
      } else {
        const ok = await promptTeleportConfirm(pad, dest);
        if (ok) {
          await executeTeleportAsGm({
            sourceScene: scene,
            tokenDocs: [tokenDoc],
            destScene: dest.scene,
            destPad: dest.pad,
            sourcePad: pad,
            positionOverrides: {
              [tokenDoc.id]: {
                x: changes.x !== undefined ? changes.x : tokenDoc.x,
                y: changes.y !== undefined ? changes.y : tokenDoc.y,
              },
            },
            pullUsers: pad.pullUsers,
            triggeringUserId: userId || game.user.id,
            followGm: false,
            bypassCooldown: true,
          });
        }
      }
      return;
    }

    await executeTeleportAsGm({
      sourceScene: scene,
      tokenDocs: [tokenDoc],
      destScene: dest.scene,
      destPad: dest.pad,
      sourcePad: pad,
      positionOverrides: {
        [tokenDoc.id]: {
          x: changes.x !== undefined ? changes.x : tokenDoc.x,
          y: changes.y !== undefined ? changes.y : tokenDoc.y,
        },
      },
      pullUsers: pad.pullUsers,
      triggeringUserId: userId || "",
      followGm: false,
    });
    return;
  }
}

/* -------------------------------------------- */
/*  Hook & Scene Control Registration           */
/* -------------------------------------------- */

export function registerTeleportPadHooks() {
  const safeRender = (scene) => {
    try {
      renderTeleportPads(scene);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Teleport pad render failed.", err);
    }
  };

  Hooks.on("getSceneControlButtons", (controls) => {
    if (!game.user?.isGM || !controls || Array.isArray(controls)) return;
    const tools = {
      placePair: {
        name: "placePair",
        title: "Draw & Pair Teleport Pad (drag Pad A, then drag Pad B on this or another scene)",
        icon: "fa-solid fa-link",
        button: true,
        order: 0,
        onChange: () => startPlaceTeleportPad({ mode: "pair" }),
      },
      placeSingle: {
        name: "placeSingle",
        title: "Draw Single Teleport Pad",
        icon: "fa-solid fa-plus",
        button: true,
        order: 1,
        onChange: () => startPlaceTeleportPad({ mode: "single" }),
      },
      manage: {
        name: "manage",
        title: "Manage Teleport Pads",
        icon: "fa-solid fa-list",
        button: true,
        order: 2,
        onChange: async () => {
          const { TeleportPadsApp } = await import("../apps/teleport-pads-app.mjs");
          TeleportPadsApp.open();
        },
      },
    };
    if (pendingPair || activePlacementMode) {
      tools.cancelPair = {
        name: "cancelPair",
        title: "Cancel Pending Teleport Pad Placement / Pairing",
        icon: "fa-solid fa-xmark",
        button: true,
        order: 3,
        onChange: () => cancelTeleportPadPlacement(),
      };
    }

    controls.ctsTeleport = {
      name: "ctsTeleport",
      title: pendingPair ? `Teleport Pads — Pairing ${pendingPair.padName}` : "Teleport Pads",
      icon: "fa-solid fa-stairs",
      order: 21,
      visible: true,
      tools,
    };
  });

  Hooks.on("canvasReady", async () => {
    safeRender(canvas?.scene);
    attachCanvasInteraction();

    if (pendingPair || activePlacementMode) {
      updatePickerHud();
      attachPickerToCanvas();
    }

    if (pendingFocus) {
      const focus = pendingFocus;
      if (Date.now() > focus.expiresAt) {
        pendingFocus = null;
      } else if (canvas?.scene?.id === focus.sceneId) {
        pendingFocus = null;
        await applyLocalFocus({ ...focus, pullScene: false });
      }
    }

    Hooks.callAll("ctsTeleportPadsChanged");
  });

  Hooks.on("canvasTearDown", () => {
    detachCurrentPickerOnly();
    if (typeof detachCanvasInteraction === "function") {
      detachCanvasInteraction();
      detachCanvasInteraction = null;
    }
  });

  Hooks.on("updateScene", (scene, changes) => {
    if (!scene) return;
    const flagChanges = changes?.flags?.[TELEPORT_FLAG_SCOPE];
    const hasFlagKey = flagChanges && (
      Object.prototype.hasOwnProperty.call(flagChanges, TELEPORT_FLAG_KEY) ||
      Object.prototype.hasOwnProperty.call(flagChanges, `-=${TELEPORT_FLAG_KEY}`)
    );
    const hasGridChange = Boolean(changes?.grid);
    if (!hasFlagKey && !hasGridChange && !changes?.flags?.[`-=${TELEPORT_FLAG_SCOPE}`]) return;

    if (scene.id === canvas?.scene?.id) safeRender(scene);
    Hooks.callAll("ctsTeleportPadsChanged");
  });

  Hooks.on("deleteScene", async (scene) => {
    if (!isActiveGm() || !scene?.id) return;
    // Clear dangling links pointing into the deleted scene.
    for (const other of game.scenes ?? []) {
      if (other.id === scene.id) continue;
      const pads = getTeleportPads(other);
      let changed = false;
      const next = pads.map((p) => {
        if (p.targetSceneId === scene.id) {
          changed = true;
          return { ...p, targetSceneId: "", targetPadId: "" };
        }
        return p;
      });
      if (changed) await saveTeleportPads(other, next);
    }
  });

  Hooks.on("updateToken", (tokenDoc, changes, options, userId) => {
    handleTokenUpdate(tokenDoc, changes, options, userId).catch((err) => {
      console.warn("CTS 3.5e SRD | Auto-teleport handler failed.", err);
    });
  });
}
