/**
 * Merchant shop rules for CTS 3.5e SRD — mirrors Item Piles-style merchants using actor inventory + gp pricing.
 */

import { isActorLootable } from "../helpers/loot.mjs";
import { isServiceItem } from "../helpers/npc-services.mjs";
import { adjustedGearPrice } from "./trade-modifiers.mjs";

/** Item types that appear in merchant stock / sell-back lists (loot-grade gear). */
export const MERCHANT_ITEM_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

/**
 * @param {Item} item
 */
export function isMerchantTradableItem(item) {
  return item && MERCHANT_ITEM_TYPES.has(item.type);
}

/**
 * Return true if an item can be sold back to a merchant by a buyer (excludes services).
 * @param {Item} item
 */
export function isMerchantSellableItem(item) {
  return isMerchantTradableItem(item) && !isServiceItem(item);
}

function _parseMultiplier(raw, fallback) {
  if (raw === null || raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

/**
 * Buyer purchases listed goods from NPC merchant (seller).
 */
export function computeBuyPriceGp(item, buyerActor, merchantActor, merchantSettings) {
  const base = Number(item?.system?.price) || 0;
  const mult = _parseMultiplier(merchantSettings?.buyMultiplier, 1);
  const adjustedBase = base * mult;
  return adjustedGearPrice(adjustedBase, buyerActor, merchantActor);
}

/**
 * Buyer sells goods to NPC merchant (merchant pays using trade modifiers).
 */
export function computeSellPriceGp(item, buyerActor, merchantActor, merchantSettings) {
  const base = Number(item?.system?.price) || 0;
  const mult = _parseMultiplier(merchantSettings?.sellMultiplier, 0.5);
  const adjustedBase = base * mult;
  return adjustedGearPrice(adjustedBase, merchantActor, buyerActor, { buyback: true });
}

/**
 * @param {Actor} actor
 */
export function getMerchantSettings(actor) {
  const m = actor?.system?.merchant;
  if (!m) {
    return {
      enabled: false,
      purchaseOnly: false,
      buyMultiplier: 1,
      sellMultiplier: 0.5,
    };
  }
  return {
    enabled: m.enabled === true || m.enabled === "true",
    purchaseOnly: m.purchaseOnly === true || m.purchaseOnly === "true",
    buyMultiplier: _parseMultiplier(m.buyMultiplier, 1),
    sellMultiplier: _parseMultiplier(m.sellMultiplier, 0.5),
  };
}

/**
 * Return true if the actor is an NPC configured as an active merchant.
 * @param {object} actor
 * @returns {boolean}
 */
export function isActorMerchant(actor) {
  if (!actor || actor.type !== "npc") return false;
  return getMerchantSettings(actor).enabled;
}

/**
 * Return true if double-clicking a token should open the Merchant shop instead of the actor sheet.
 * Players without ownership on a living merchant open the shop; GMs and owners open the NPC sheet
 * (and can use the Token HUD button or sheet's "Open shop" button instead).
 * @param {object} token
 * @param {object} [event]
 * @param {{ isGM?: boolean }} [options]
 * @returns {boolean}
 */
export function shouldOpenMerchantOnTokenDblClick(token, event, { isGM = false } = {}) {
  const actor = token?.actor;
  if (!actor || !isActorMerchant(actor) || isActorLootable(actor)) return false;
  if (!token.visible && !isGM) return false;
  if (event?.shiftKey) return false;
  if (!actor.isOwner && !isGM) return true;
  return false;
}

/**
 * Find the topmost visible, unowned, living merchant token at a canvas-space point.
 * Returns `null` if an owned token covers the point above any merchant so normal owner
 * interactions are not shadowed.
 * @param {Array<object>} [tokens]
 * @param {{ x: number, y: number } | null} point
 * @returns {object | null}
 */
export function findUnownedMerchantTokenAt(tokens, point) {
  if (!Array.isArray(tokens) || !point) return null;
  const x = Number(point.x);
  const y = Number(point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i];
    if (!token?.visible) continue;
    const b = token.bounds;
    if (!b) continue;
    if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) continue;
    const actor = token.actor;
    if (token.isOwner || actor?.isOwner) return null;
    if (actor && isActorMerchant(actor) && !isActorLootable(actor)) return token;
  }
  return null;
}
