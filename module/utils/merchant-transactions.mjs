/**
 * GM-side merchant buy/sell execution (used locally or from socket).
 */

import { findStackableTargetItem } from "../helpers/loot.mjs";
import { addCpToActorCurrency, gpToCp, subtractCpFromActorCurrency } from "./currency.mjs";
import {
  computeBuyPriceGp,
  computeSellPriceGp,
  getMerchantSettings,
  isMerchantTradableItem,
} from "./merchant-trade.mjs";
import { actorForPersist } from "./persist-actor.mjs";

const _merchantLocks = new Map();

function _withMerchantLocks(keys, fn) {
  const unique = [...new Set(keys.filter(Boolean))].sort();
  if (!unique.length) return fn();
  const prev = Promise.all(unique.map((k) => _merchantLocks.get(k)?.catch(() => {})));
  const run = prev.then(() => fn());
  const settled = run.finally(() => {
    for (const k of unique) {
      if (_merchantLocks.get(k) === settled) _merchantLocks.delete(k);
    }
  });
  for (const k of unique) _merchantLocks.set(k, settled);
  return run;
}

async function _resolveActorRef(ref) {
  if (!ref) return null;
  if (typeof ref === "string" && ref.includes(".") && typeof fromUuid === "function") {
    try {
      const doc = await fromUuid(ref);
      const actor = doc?.documentName === "Token" ? doc.actor : doc;
      if (actor?.documentName === "Actor") return actorForPersist(actor) ?? actor;
    } catch {
      /* ignore */
    }
  }
  const byId = game.actors?.get?.(ref) ?? null;
  return byId ? (actorForPersist(byId) ?? byId) : null;
}

function _resolveRequestingUser(requestingUserId) {
  if (requestingUserId === undefined) return game.user;
  if (!requestingUserId) return null;
  return game.users?.get?.(requestingUserId) ?? null;
}

function _itemQuantity(item) {
  const raw = item?.system?.quantity;
  if (raw === undefined || raw === null || raw === "") return 1;
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * @param {User} user
 * @param {Actor} actor
 */
function userMayTradeFor(user, actor) {
  if (!user || !actor) return false;
  if (user.isGM) return true;
  return actor.testUserPermission(user, "OWNER");
}

function clampQty(n, min, max) {
  const q = Math.floor(Number(n) || 1);
  return Math.min(Math.max(q, min), max);
}

/**
 * @param {string} merchantId
 * @param {string} buyerId
 * @param {string} itemId
 * @param {number} quantity
 * @param {string} [requestingUserId]
 */
export function executeMerchantBuy(merchantId, buyerId, itemId, quantity, requestingUserId) {
  return _withMerchantLocks([merchantId, buyerId], async () => {
    const merchant = await _resolveActorRef(merchantId);
    const buyer = await _resolveActorRef(buyerId);
    const user = _resolveRequestingUser(requestingUserId);

    if (!merchant || merchant.type !== "npc" || !buyer || merchant.uuid === buyer.uuid) {
      return { ok: false, error: "CTSDND35.MerchantErrorInvalidActor" };
    }
    const settings = getMerchantSettings(merchant);
    if (!settings.enabled) return { ok: false, error: "CTSDND35.MerchantErrorNotEnabled" };
    if (!userMayTradeFor(user, buyer)) return { ok: false, error: "CTSDND35.MerchantErrorNoPermission" };

    const item = merchant.items.get(itemId);
    if (!item || !isMerchantTradableItem(item)) {
      return { ok: false, error: "CTSDND35.MerchantErrorBadItem" };
    }

    const maxQty = _itemQuantity(item);
    if (maxQty <= 0) return { ok: false, error: "CTSDND35.MerchantErrorBadItem" };
    const qty = clampQty(quantity, 1, maxQty);

    const unitPrice = computeBuyPriceGp(item, buyer, merchant, settings);
    const totalGp = unitPrice * qty;
    const totalCp = gpToCp(totalGp);
    if (totalCp <= 0) return { ok: false, error: "CTSDND35.MerchantErrorZeroPrice" };

    const newBuyerWallet = subtractCpFromActorCurrency(buyer, totalCp);
    if (newBuyerWallet === false) {
      return { ok: false, error: "CTSDND35.MerchantErrorCannotAfford" };
    }

    const newMerchantWallet = addCpToActorCurrency(merchant, totalCp);

    const itemData = item.toObject();
    itemData.system = foundry.utils.deepClone(itemData.system ?? {});
    itemData.system.quantity = qty;
    if ("equipped" in itemData.system) itemData.system.equipped = false;
    delete itemData._id;
    if (itemData.effects) itemData.effects = [];

    const nextStock = maxQty - qty;

    try {
      await buyer.update({ "system.currency": newBuyerWallet });
      if (nextStock <= 0) {
        await merchant.deleteEmbeddedDocuments("Item", [itemId]);
      } else {
        await item.update({ "system.quantity": nextStock });
      }
      await merchant.update({ "system.currency": newMerchantWallet });
      await buyer.createEmbeddedDocuments("Item", [itemData]);
    } catch (err) {
      console.error("CTS 3.5e SRD | Merchant buy failed", err);
      return { ok: false, error: "CTSDND35.MerchantErrorGeneric" };
    }

    return { ok: true, totalGp, qty };
  });
}

/**
 * @param {string} merchantId
 * @param {string} buyerId
 * @param {string} itemId
 * @param {number} quantity
 * @param {string} [requestingUserId]
 */
export function executeMerchantSell(merchantId, buyerId, itemId, quantity, requestingUserId) {
  return _withMerchantLocks([merchantId, buyerId], async () => {
    const merchant = await _resolveActorRef(merchantId);
    const buyer = await _resolveActorRef(buyerId);
    const user = _resolveRequestingUser(requestingUserId);

    if (!merchant || merchant.type !== "npc" || !buyer || merchant.uuid === buyer.uuid) {
      return { ok: false, error: "CTSDND35.MerchantErrorInvalidActor" };
    }
    const settings = getMerchantSettings(merchant);
    if (!settings.enabled) return { ok: false, error: "CTSDND35.MerchantErrorNotEnabled" };
    if (settings.purchaseOnly) return { ok: false, error: "CTSDND35.MerchantErrorPurchaseOnly" };
    if (!userMayTradeFor(user, buyer)) return { ok: false, error: "CTSDND35.MerchantErrorNoPermission" };

    const item = buyer.items.get(itemId);
    if (!item || !isMerchantTradableItem(item)) {
      return { ok: false, error: "CTSDND35.MerchantErrorBadItem" };
    }

    const maxQty = _itemQuantity(item);
    if (maxQty <= 0) return { ok: false, error: "CTSDND35.MerchantErrorBadItem" };
    const qty = clampQty(quantity, 1, maxQty);

    const unitPrice = computeSellPriceGp(item, buyer, merchant, settings);
    const totalGp = unitPrice * qty;
    const totalCp = gpToCp(totalGp);

    let newBuyerWallet = null;
    let newMerchantWallet = null;
    if (totalCp > 0) {
      newMerchantWallet = subtractCpFromActorCurrency(merchant, totalCp);
      if (newMerchantWallet === false) {
        return { ok: false, error: "CTSDND35.MerchantErrorMerchantFunds" };
      }
      newBuyerWallet = addCpToActorCurrency(buyer, totalCp);
    }

    const itemData = item.toObject();
    itemData.system = foundry.utils.deepClone(itemData.system ?? {});
    itemData.system.quantity = qty;
    if ("equipped" in itemData.system) itemData.system.equipped = false;
    delete itemData._id;
    if (itemData.effects) itemData.effects = [];

    const nextStock = maxQty - qty;

    try {
      // Debit buyer's item and merchant's coins before crediting destinations.
      if (nextStock <= 0) {
        await buyer.deleteEmbeddedDocuments("Item", [itemId]);
      } else {
        await item.update({ "system.quantity": nextStock });
      }
      if (totalCp > 0 && newMerchantWallet && newBuyerWallet) {
        await merchant.update({ "system.currency": newMerchantWallet });
        await buyer.update({ "system.currency": newBuyerWallet });
      }

      const existing = findStackableTargetItem(merchant.items, itemData);
      if (existing) {
        const n = _itemQuantity(existing);
        await existing.update({ "system.quantity": n + qty });
      } else {
        await merchant.createEmbeddedDocuments("Item", [itemData]);
      }
    } catch (err) {
      console.error("CTS 3.5e SRD | Merchant sell failed", err);
      return { ok: false, error: "CTSDND35.MerchantErrorGeneric" };
    }

    return { ok: true, totalGp, qty };
  });
}
