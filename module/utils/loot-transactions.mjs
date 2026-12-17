/**
 * GM-side loot container inspection and transfer execution (used locally or via socket).
 * Uses `fromUuid` + `actorForPersist` so unlinked NPC tokens, linked NPCs, and player
 * characters all work seamlessly.
 */

import {
  addCurrencyToWallet,
  buildTransferredItemData,
  clampTransferQuantity,
  computeCurrencyTransfer,
  findStackableTargetItem,
  getLootableCurrency,
  getLootableItems,
  isActorDead,
  isActorLootable,
  isItemLootable,
  isLootEmpty,
} from "../helpers/loot.mjs";
import { actorForPersist } from "./persist-actor.mjs";

/** @type {Map<string, (result: object) => void>} */
export const pendingLootRequests = new Map();

async function _resolveActor(uuid) {
  if (!uuid || typeof uuid !== "string") return null;
  try {
    const doc = await fromUuid(uuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor || actor.documentName !== "Actor") return null;
    return actorForPersist(actor) ?? actor;
  } catch {
    return null;
  }
}

function _userMayControl(user, actor) {
  if (!user || !actor) return false;
  if (user.isGM) return true;
  if (actor.isOwner && user.id === game.user?.id) return true;
  const owner = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  return Boolean(actor.testUserPermission?.(user, owner));
}

function _getActiveGm() {
  if (game.users?.activeGM) return game.users.activeGM;
  return game.users?.find?.((u) => u.isGM && u.active) ?? null;
}

function _emitLootUpdated(sourceActorUuid, targetActorUuid = null) {
  try {
    game.socket?.emit?.("system.cts-dnd-35", {
      type: "lootUpdated",
      sourceActorUuid,
      targetActorUuid,
    });
  } catch {
    // Ignore socket emit errors during offline/test execution.
  }
}

function _snapshotSource(source) {
  return {
    ok: true,
    sourceActorUuid: source.uuid,
    sourceName: source.token?.name || source.name,
    sourceImg: source.token?.texture?.src || source.img || "icons/svg/mystery-man.svg",
    sourceType: source.type,
    isDead: isActorDead(source),
    isLootable: isActorLootable(source),
    items: getLootableItems(source),
    currency: getLootableCurrency(source),
    empty: isLootEmpty(source),
  };
}

/**
 * Inspect a lootable actor and return its sanitized loot snapshot.
 */
export async function executeLootInspect({ sourceActorUuid }) {
  const source = await _resolveActor(sourceActorUuid);
  if (!source) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
  return _snapshotSource(source);
}

/**
 * Transfer an item (or partial stack) from a lootable actor to a receiving actor.
 */
export async function executeLootTakeItem({
  sourceActorUuid,
  targetActorUuid,
  itemId,
  quantity = 1,
  requestingUserId,
}) {
  const source = await _resolveActor(sourceActorUuid);
  const target = await _resolveActor(targetActorUuid);
  const user = requestingUserId ? game.users?.get?.(requestingUserId) : game.user;

  if (!source || !target) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
  if (source.uuid === target.uuid) return { ok: false, error: "CTSDND35.Loot.ErrorSameActor" };
  if (!isActorLootable(source)) return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
  if (!_userMayControl(user, target)) return { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" };

  const item = source.items?.get?.(itemId);
  if (!item || !isItemLootable(item)) return { ok: false, error: "CTSDND35.Loot.ErrorBadItem" };

  const available = Math.max(1, Math.floor(Number(item.system?.quantity) || 1));
  const qty = clampTransferQuantity(quantity, available);
  const itemData = buildTransferredItemData(item.toObject(), qty);

  try {
    const stackTarget = findStackableTargetItem(target.items, itemData);
    if (stackTarget) {
      const curQty = Math.max(1, Math.floor(Number(stackTarget.system?.quantity) || 1));
      await stackTarget.update({ "system.quantity": curQty + qty });
    } else {
      await target.createEmbeddedDocuments("Item", [itemData]);
    }

    const remaining = available - qty;
    if (remaining <= 0) {
      await source.deleteEmbeddedDocuments("Item", [itemId]);
    } else {
      await item.update({ "system.quantity": remaining });
    }
  } catch (err) {
    console.error("CTS DND 3.5 | Loot take item failed:", err);
    return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
  }

  _emitLootUpdated(source.uuid, target.uuid);
  return {
    ..._snapshotSource(source),
    transferredName: item.name,
    transferredQty: qty,
  };
}

/**
 * Transfer coins (pp/gp/sp/cp) from a lootable actor to a receiving actor.
 */
export async function executeLootTakeCurrency({
  sourceActorUuid,
  targetActorUuid,
  currency,
  requestingUserId,
}) {
  const source = await _resolveActor(sourceActorUuid);
  const target = await _resolveActor(targetActorUuid);
  const user = requestingUserId ? game.users?.get?.(requestingUserId) : game.user;

  if (!source || !target) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
  if (source.uuid === target.uuid) return { ok: false, error: "CTSDND35.Loot.ErrorSameActor" };
  if (!isActorLootable(source)) return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
  if (!_userMayControl(user, target)) return { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" };

  const requested = currency ?? getLootableCurrency(source);
  const { transfer, nextSource, any } = computeCurrencyTransfer(source.system?.currency, requested);
  if (!any) return { ok: false, error: "CTSDND35.Loot.ErrorNoCoins" };

  const nextTarget = addCurrencyToWallet(target.system?.currency, transfer);

  try {
    await target.update({ "system.currency": nextTarget });
    await source.update({ "system.currency": nextSource });
  } catch (err) {
    console.error("CTS DND 3.5 | Loot take currency failed:", err);
    return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
  }

  _emitLootUpdated(source.uuid, target.uuid);
  return {
    ..._snapshotSource(source),
    transferredCurrency: transfer,
  };
}

/**
 * Transfer all lootable items and all coins from a lootable actor to a receiving actor.
 */
export async function executeLootTakeAll({
  sourceActorUuid,
  targetActorUuid,
  requestingUserId,
}) {
  const source = await _resolveActor(sourceActorUuid);
  const target = await _resolveActor(targetActorUuid);
  const user = requestingUserId ? game.users?.get?.(requestingUserId) : game.user;

  if (!source || !target) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
  if (source.uuid === target.uuid) return { ok: false, error: "CTSDND35.Loot.ErrorSameActor" };
  if (!isActorLootable(source)) return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
  if (!_userMayControl(user, target)) return { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" };

  const lootable = [...(source.items ?? [])].filter((item) => isItemLootable(item));
  const { transfer, nextSource, any: hasCoins } = computeCurrencyTransfer(
    source.system?.currency,
    getLootableCurrency(source),
  );

  if (!lootable.length && !hasCoins) {
    return { ok: false, error: "CTSDND35.Loot.Empty" };
  }

  let itemsTaken = 0;
  try {
    const toCreate = [];
    const stackUpdates = [];
    const toDelete = [];
    const pendingStacks = new Map();

    for (const item of lootable) {
      const qty = Math.max(1, Math.floor(Number(item.system?.quantity) || 1));
      const itemData = buildTransferredItemData(item.toObject(), qty);
      const existing = findStackableTargetItem(target.items, itemData);
      if (existing) {
        const prev = pendingStacks.get(existing.id) ?? Math.max(1, Math.floor(Number(existing.system?.quantity) || 1));
        pendingStacks.set(existing.id, prev + qty);
      } else {
        toCreate.push(itemData);
      }
      toDelete.push(item.id);
      itemsTaken += 1;
    }

    for (const [_id, quantity] of pendingStacks.entries()) {
      stackUpdates.push({ _id, "system.quantity": quantity });
    }

    if (stackUpdates.length) {
      await target.updateEmbeddedDocuments("Item", stackUpdates);
    }
    if (toCreate.length) {
      await target.createEmbeddedDocuments("Item", toCreate);
    }
    if (toDelete.length) {
      await source.deleteEmbeddedDocuments("Item", toDelete);
    }
    if (hasCoins) {
      const nextTarget = addCurrencyToWallet(target.system?.currency, transfer);
      await target.update({ "system.currency": nextTarget });
      await source.update({ "system.currency": nextSource });
    }
  } catch (err) {
    console.error("CTS DND 3.5 | Loot take all failed:", err);
    return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
  }

  _emitLootUpdated(source.uuid, target.uuid);
  return {
    ..._snapshotSource(source),
    itemsTaken,
    transferredCurrency: hasCoins ? transfer : null,
  };
}

function _sendLootSocket(action, payload) {
  const activeGm = _getActiveGm();
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "CTSDND35.Loot.ErrorNoGm" });
  }
  const requestId = foundry.utils.randomID();
  return new Promise((resolve) => {
    pendingLootRequests.set(requestId, resolve);
    game.socket.emit("system.cts-dnd-35", {
      action,
      requestId,
      userId: game.user?.id,
      gmUserId: activeGm.id,
      ...payload,
    });
    window.setTimeout(() => {
      if (pendingLootRequests.has(requestId)) {
        pendingLootRequests.delete(requestId);
        resolve({ ok: false, error: "CTSDND35.Loot.ErrorTimeout" });
      }
    }, 10000);
  });
}

/**
 * Inspect a loot container (locally when GM/owner, or via GM socket otherwise).
 */
export async function requestLootInspect(sourceActorUuid) {
  const local = await _resolveActor(sourceActorUuid);
  if (local && (game.user?.isGM || local.isOwner)) {
    return _snapshotSource(local);
  }
  if (_getActiveGm()) {
    return _sendLootSocket("lootInspect", { sourceActorUuid });
  }
  if (local) return _snapshotSource(local);
  return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
}

/**
 * Dispatch a loot mutation locally if the current user can write both actors,
 * otherwise route through the active GM via socket.
 */
export async function requestLootAction(action, payload) {
  const withUser = { ...payload, requestingUserId: game.user?.id };
  const canRunLocally =
    Boolean(game.user?.isGM) ||
    (async () => {
      const src = await _resolveActor(payload.sourceActorUuid);
      const tgt = await _resolveActor(payload.targetActorUuid);
      return Boolean(src?.isOwner && tgt?.isOwner);
    })();

  if (canRunLocally === true || (canRunLocally instanceof Promise && (await canRunLocally))) {
    if (action === "lootTakeItem") return executeLootTakeItem(withUser);
    if (action === "lootTakeCurrency") return executeLootTakeCurrency(withUser);
    if (action === "lootTakeAll") return executeLootTakeAll(withUser);
    if (action === "lootInspect") return executeLootInspect(withUser);
    return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
  }

  return _sendLootSocket(action, payload);
}
