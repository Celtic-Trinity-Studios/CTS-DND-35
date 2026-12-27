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
import { containerContents, isContainerItem } from "../helpers/containers.mjs";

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

const _lootActorLocks = new Map();

function _withLootLocks(keys, fn) {
  const unique = [...new Set(keys.filter(Boolean))].sort();
  if (!unique.length) return fn();
  const prev = Promise.all(unique.map((k) => _lootActorLocks.get(k)?.catch(() => {})));
  const run = prev.then(() => fn());
  const settled = run.finally(() => {
    for (const k of unique) {
      if (_lootActorLocks.get(k) === settled) _lootActorLocks.delete(k);
    }
  });
  for (const k of unique) _lootActorLocks.set(k, settled);
  return run;
}

function _resolveRequestingUser(requestingUserId) {
  if (requestingUserId === undefined) return game.user;
  if (!requestingUserId) return null;
  return game.users?.get?.(requestingUserId) ?? null;
}

/**
 * Inspect a lootable actor and return its sanitized loot snapshot.
 */
export async function executeLootInspect({ sourceActorUuid, requestingUserId }) {
  const source = await _resolveActor(sourceActorUuid);
  if (!source) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
  const user = _resolveRequestingUser(requestingUserId);
  if (!isActorLootable(source) && !user?.isGM && !source.testUserPermission?.(user, "OBSERVER")) {
    return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
  }
  return _snapshotSource(source);
}

/**
 * Transfer an item (or partial stack) from a lootable actor to a receiving actor.
 */
export function executeLootTakeItem({
  sourceActorUuid,
  targetActorUuid,
  itemId,
  quantity = 1,
  requestingUserId,
}) {
  return _withLootLocks([sourceActorUuid, targetActorUuid], async () => {
    const source = await _resolveActor(sourceActorUuid);
    const target = await _resolveActor(targetActorUuid);
    const user = _resolveRequestingUser(requestingUserId);

    if (!source || !target) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
    if (source.uuid === target.uuid) return { ok: false, error: "CTSDND35.Loot.ErrorSameActor" };
    if (!isActorLootable(source)) return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
    if (!_userMayControl(user, target)) return { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" };

    const item = source.items?.get?.(itemId);
    if (!item || !isItemLootable(item)) return { ok: false, error: "CTSDND35.Loot.ErrorBadItem" };

    const rawAvail = item.system?.quantity;
    const available = rawAvail === undefined || rawAvail === null || rawAvail === "" ? 1 : Math.floor(Number(rawAvail));
    if (!Number.isFinite(available) || available <= 0) return { ok: false, error: "CTSDND35.Loot.ErrorBadItem" };
    const qty = clampTransferQuantity(quantity, available);
    if (qty <= 0) return { ok: false, error: "CTSDND35.Loot.ErrorBadItem" };
    const itemData = buildTransferredItemData(item.toObject(), qty);
    const packedContents = isContainerItem(item) && qty >= available
      ? containerContents(source.items, item.id)
      : [];

    try {
      // Debit source before crediting target to prevent duplication on failure.
      const remaining = available - qty;
      if (remaining <= 0) {
        await source.deleteEmbeddedDocuments("Item", [itemId, ...packedContents.map((child) => child.id)]);
      } else {
        await item.update({ "system.quantity": remaining });
      }

      const stackTarget = findStackableTargetItem(target.items, itemData);
      let packedContainerId = "";
      if (stackTarget) {
        const curQty = Math.max(0, Math.floor(Number(stackTarget.system?.quantity) || 0));
        await stackTarget.update({ "system.quantity": curQty + qty });
        packedContainerId = stackTarget.id;
      } else {
        const created = await target.createEmbeddedDocuments("Item", [itemData]);
        packedContainerId = created?.[0]?.id || "";
      }
      if (packedContents.length && packedContainerId) {
        const contentData = packedContents.map((child) => {
          const raw = child.system?.quantity;
          const childQty = raw === undefined || raw === null || raw === "" ? 1 : Math.floor(Number(raw));
          const data = buildTransferredItemData(child.toObject(), childQty);
          data.system.containerId = packedContainerId;
          return data;
        });
        await target.createEmbeddedDocuments("Item", contentData);
      }
    } catch (err) {
      console.error("CTS 3.5e SRD | Loot take item failed:", err);
      return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
    }

    _emitLootUpdated(source.uuid, target.uuid);
    return {
      ..._snapshotSource(source),
      transferredName: item.name,
      transferredQty: qty,
    };
  });
}

/**
 * Transfer coins (pp/gp/sp/cp) from a lootable actor to a receiving actor.
 */
export function executeLootTakeCurrency({
  sourceActorUuid,
  targetActorUuid,
  currency,
  requestingUserId,
}) {
  return _withLootLocks([sourceActorUuid, targetActorUuid], async () => {
    const source = await _resolveActor(sourceActorUuid);
    const target = await _resolveActor(targetActorUuid);
    const user = _resolveRequestingUser(requestingUserId);

    if (!source || !target) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
    if (source.uuid === target.uuid) return { ok: false, error: "CTSDND35.Loot.ErrorSameActor" };
    if (!isActorLootable(source)) return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
    if (!_userMayControl(user, target)) return { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" };

    const requested = currency ?? getLootableCurrency(source);
    const { transfer, nextSource, any } = computeCurrencyTransfer(source.system?.currency, requested);
    if (!any) return { ok: false, error: "CTSDND35.Loot.ErrorNoCoins" };

    const nextTarget = addCurrencyToWallet(target.system?.currency, transfer);

    try {
      await source.update({ "system.currency": nextSource });
      await target.update({ "system.currency": nextTarget });
    } catch (err) {
      console.error("CTS 3.5e SRD | Loot take currency failed:", err);
      return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
    }

    _emitLootUpdated(source.uuid, target.uuid);
    return {
      ..._snapshotSource(source),
      transferredCurrency: transfer,
    };
  });
}

/**
 * Transfer all lootable items and all coins from a lootable actor to a receiving actor.
 */
export function executeLootTakeAll({
  sourceActorUuid,
  targetActorUuid,
  requestingUserId,
}) {
  return _withLootLocks([sourceActorUuid, targetActorUuid], async () => {
    const source = await _resolveActor(sourceActorUuid);
    const target = await _resolveActor(targetActorUuid);
    const user = _resolveRequestingUser(requestingUserId);

    if (!source || !target) return { ok: false, error: "CTSDND35.Loot.ErrorInvalidActor" };
    if (source.uuid === target.uuid) return { ok: false, error: "CTSDND35.Loot.ErrorSameActor" };
    if (!isActorLootable(source)) return { ok: false, error: "CTSDND35.Loot.ErrorNotLootable" };
    if (!_userMayControl(user, target)) return { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" };

    const lootable = [...(source.items ?? [])].filter((item) => {
      if (!isItemLootable(item)) return false;
      const raw = item.system?.quantity;
      const q = raw === undefined || raw === null || raw === "" ? 1 : Math.floor(Number(raw));
      return Number.isFinite(q) && q > 0;
    });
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
        const raw = item.system?.quantity;
        const qty = raw === undefined || raw === null || raw === "" ? 1 : Math.floor(Number(raw));
        const originalContainerId = String(item.system?.containerId || "").trim();
        const itemData = buildTransferredItemData(item.toObject(), qty);
        itemData.flags = itemData.flags && typeof itemData.flags === "object" ? itemData.flags : {};
        itemData.flags["cts-dnd-35"] = {
          ...(itemData.flags["cts-dnd-35"] || {}),
          lootSourceId: item.id,
          lootContainerId: originalContainerId,
        };
        const existing = findStackableTargetItem(target.items, itemData);
        if (existing) {
          const prev = pendingStacks.get(existing.id) ?? Math.max(0, Math.floor(Number(existing.system?.quantity) || 0));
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

      if (toDelete.length) {
        await source.deleteEmbeddedDocuments("Item", toDelete);
      }
      if (stackUpdates.length) {
        await target.updateEmbeddedDocuments("Item", stackUpdates);
      }
      if (toCreate.length) {
        const created = await target.createEmbeddedDocuments("Item", toCreate);
        const idMap = new Map();
        for (const doc of created ?? []) {
          const sourceId = doc.getFlag?.("cts-dnd-35", "lootSourceId") || doc.flags?.["cts-dnd-35"]?.lootSourceId;
          if (sourceId) idMap.set(String(sourceId), doc.id);
        }
        for (const doc of created ?? []) {
          const oldContainer = doc.getFlag?.("cts-dnd-35", "lootContainerId") || doc.flags?.["cts-dnd-35"]?.lootContainerId;
          const nextContainer = oldContainer ? idMap.get(String(oldContainer)) || "" : "";
          await doc.update({ "system.containerId": nextContainer });
          await doc.unsetFlag("cts-dnd-35", "lootSourceId");
          await doc.unsetFlag("cts-dnd-35", "lootContainerId");
        }
      }
      if (hasCoins) {
        const nextTarget = addCurrencyToWallet(target.system?.currency, transfer);
        await source.update({ "system.currency": nextSource });
        await target.update({ "system.currency": nextTarget });
      }
    } catch (err) {
      console.error("CTS 3.5e SRD | Loot take all failed:", err);
      return { ok: false, error: "CTSDND35.Loot.ErrorGeneric" };
    }

    _emitLootUpdated(source.uuid, target.uuid);
    return {
      ..._snapshotSource(source),
      itemsTaken,
      transferredCurrency: hasCoins ? transfer : null,
    };
  });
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
      ...payload,
      action,
      requestId,
      userId: game.user?.id,
      gmUserId: activeGm.id,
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
