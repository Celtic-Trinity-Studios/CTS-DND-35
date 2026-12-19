/**
 * CTS 3.5e SRD — Merchant shop UI (buy/sell vs NPC inventory + gp pricing).
 */

import { isServiceItem, isUnlimitedService } from "../helpers/npc-services.mjs";
import { walletToCp } from "../utils/currency.mjs";
import {
  computeBuyPriceGp,
  computeSellPriceGp,
  getMerchantSettings,
  isMerchantSellableItem,
  isMerchantTradableItem,
} from "../utils/merchant-trade.mjs";
import { executeMerchantBuy, executeMerchantSell } from "../utils/merchant-transactions.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

function _itemQty(item) {
  const raw = item?.system?.quantity;
  if (raw === undefined || raw === null || raw === "") return 1;
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

async function _resolveActor(ref) {
  if (!ref) return null;
  if (typeof ref === "object") {
    const uuid = ref.uuid;
    if (uuid && typeof fromUuid === "function") {
      try {
        const doc = await fromUuid(uuid);
        const actor = doc?.documentName === "Token" ? doc.actor : doc;
        if (actor?.documentName === "Actor") return actor;
      } catch {
        /* ignore */
      }
    }
    return game.actors?.get?.(ref.id) ?? ref;
  }
  if (typeof ref === "string" && ref.includes(".") && typeof fromUuid === "function") {
    try {
      const doc = await fromUuid(ref);
      const actor = doc?.documentName === "Token" ? doc.actor : doc;
      if (actor?.documentName === "Actor") return actor;
    } catch {
      /* ignore */
    }
  }
  return game.actors?.get?.(ref) ?? null;
}

/**
 * Resolve the default PC buyer actor for a merchant shop:
 * 1. Controlled PC token (owned, or any PC token for GM)
 * 2. User's assigned character
 * 3. First owned PC actor in the world
 * @param {string} [excludeUuid]
 * @returns {Actor | null}
 */
export function resolveDefaultMerchantBuyer(excludeUuid) {
  const controlled = canvas?.tokens?.controlled ?? [];
  const ownedToken = controlled.find(
    (t) =>
      t?.actor &&
      t.actor.type === "character" &&
      t.actor.uuid !== excludeUuid &&
      (t.actor.isOwner || game.user?.isGM),
  );
  if (ownedToken?.actor) return ownedToken.actor;

  const assigned = game.user?.character;
  if (assigned?.type === "character" && assigned.uuid !== excludeUuid) {
    return assigned;
  }

  return (
    (game.actors ?? []).find(
      (a) => a.type === "character" && a.uuid !== excludeUuid && a.isOwner,
    ) ?? null
  );
}

export class MerchantApp extends BaseApplication {
  /** @type {Map<string, (r: object) => void>} */
  static _pending = new Map();
  /** @type {Map<string, MerchantApp>} */
  static _instances = new Map();

  /**
   * @param {Actor} merchant
   * @param {Actor} buyer
   * @param {object} [options]
   */
  constructor(merchant, buyer, options = {}) {
    const title = `${game.i18n.localize("CTSDND35.MerchantShop")}: ${merchant?.name ?? ""}`;
    const safeId = `cts-merchant-${String(merchant?.uuid || merchant?.id || "").replaceAll(".", "-")}-${String(buyer?.uuid || buyer?.id || "").replaceAll(".", "-")}`;
    super(
      foundry.utils.mergeObject(options, {
        id: safeId,
        title,
      }),
    );
    this.merchant = merchant;
    this.buyer = buyer;
    this.merchantUuid = merchant?.uuid || merchant?.id || "";
    this.buyerUuid = buyer?.uuid || buyer?.id || "";
    this._instanceKey = `${this.merchantUuid}:${this.buyerUuid}`;
    this._busy = false;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "merchant-app"],
      template: "systems/cts-dnd-35/templates/merchant-app.hbs",
      width: 580,
      height: 680,
      resizable: true,
      scrollY: [".window-content", ".merchant-list", ".merchant-body"],
    });
  }

  /**
   * @param {string|Actor} merchantRef
   * @param {string|Actor} buyerRef
   */
  static async open(merchantRef, buyerRef) {
    const merchant = typeof merchantRef === "string" ? await _resolveActor(merchantRef) : merchantRef;
    const buyer = buyerRef
      ? (typeof buyerRef === "string" ? await _resolveActor(buyerRef) : buyerRef)
      : resolveDefaultMerchantBuyer(merchant?.uuid);
    const settings = getMerchantSettings(merchant);
    if (!merchant || merchant.type !== "npc" || !settings.enabled) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.MerchantErrorNotEnabled"));
      return null;
    }
    if (!buyer) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.MerchantErrorNoBuyer"));
      return null;
    }
    const key = `${merchant.uuid || merchant.id}:${buyer.uuid || buyer.id}`;
    const existing = this._instances.get(key);
    if (existing) {
      existing.merchant = merchant;
      existing.buyer = buyer;
      existing.render(true, { focus: true });
      return existing;
    }
    const app = new MerchantApp(merchant, buyer);
    this._instances.set(key, app);
    app.render(true);
    return app;
  }

  /** @override */
  async getData(options = {}) {
    const context = await super.getData(options);
    const merchant = await _resolveActor(this.merchantUuid || this.merchant);
    const buyer = await _resolveActor(this.buyerUuid || this.buyer);
    if (!merchant || !buyer) {
      return foundry.utils.mergeObject(context, { invalid: true });
    }
    this.merchant = merchant;
    this.buyer = buyer;

    const settings = getMerchantSettings(merchant);
    const services = [];
    const stock = [];
    for (const item of merchant.items) {
      if (!isMerchantTradableItem(item)) continue;
      const isService = isServiceItem(item);
      const unlimited = isService && isUnlimitedService(item);
      const qty = unlimited ? 99 : _itemQty(item);
      if (qty <= 0) continue;
      const row = {
        id: item.id,
        name: item.name,
        img: item.img || "icons/svg/item-bag.svg",
        type: item.type,
        qty,
        unlimited,
        isService,
        unitBuyGp: computeBuyPriceGp(item, buyer, merchant, settings),
      };
      if (isService) services.push(row);
      else stock.push(row);
    }
    services.sort((a, b) => a.name.localeCompare(b.name));
    stock.sort((a, b) => a.name.localeCompare(b.name));

    const sellRows = [];
    if (!settings.purchaseOnly) {
      for (const item of buyer.items) {
        if (!isMerchantSellableItem(item)) continue;
        const qty = _itemQty(item);
        if (qty <= 0) continue;
        sellRows.push({
          id: item.id,
          name: item.name,
          img: item.img || "icons/svg/item-bag.svg",
          type: item.type,
          qty,
          unitSellGp: computeSellPriceGp(item, buyer, merchant, settings),
        });
      }
      sellRows.sort((a, b) => a.name.localeCompare(b.name));
    }

    const cur = buyer.system?.currency ?? {};
    const walletCp = walletToCp(cur);

    return foundry.utils.mergeObject(context, {
      invalid: false,
      merchantName: merchant.name,
      buyerName: buyer.name,
      purchaseOnly: settings.purchaseOnly,
      services,
      stock,
      sellRows,
      wallet: cur,
      walletCp,
      walletGpEquiv: (walletCp / 100).toFixed(2),
      merchantId: merchant.id,
      buyerId: buyer.id,
    });
  }

  /** @override */
  render(force = false, options = {}) {
    if ((force || this.rendered) && !this._hookBound) {
      const refreshIfMatch = (doc) => {
        if (!doc) return;
        const uuid = doc.uuid ?? doc.actor?.uuid ?? doc.parent?.uuid;
        if (uuid === this.merchantUuid || uuid === this.buyerUuid || doc.id === this.merchant?.id || doc.id === this.buyer?.id) {
          this.render(false);
        }
      };
      this._onActorUpdate = refreshIfMatch;
      this._onItemChange = (item) => {
        if (item?.type === "faction" && !item?.parent) {
          this.render(false);
          return;
        }
        refreshIfMatch(item?.parent ?? item?.actor);
      };
      Hooks.on("updateActor", this._onActorUpdate);
      Hooks.on("createItem", this._onItemChange);
      Hooks.on("updateItem", this._onItemChange);
      Hooks.on("deleteItem", this._onItemChange);
      this._hookBound = true;
    }
    return super.render(force, options);
  }

  /** @override */
  close(options = {}) {
    if (MerchantApp._instances.get(this._instanceKey) === this) {
      MerchantApp._instances.delete(this._instanceKey);
    }
    if (this._hookBound) {
      Hooks.off("updateActor", this._onActorUpdate);
      Hooks.off("createItem", this._onItemChange);
      Hooks.off("updateItem", this._onItemChange);
      Hooks.off("deleteItem", this._onItemChange);
      this._hookBound = false;
    }
    return super.close(options);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    html.on("click", "[data-merchant-buy]", this._onBuy.bind(this, html));
    html.on("click", "[data-merchant-sell]", this._onSell.bind(this, html));
  }

  /**
   * @param {jQuery} html
   */
  async _onBuy(html, ev) {
    ev.preventDefault();
    if (this._busy) return;
    const itemId = ev.currentTarget?.dataset?.itemId;
    if (!itemId) return;
    const row = html.find(`input[data-buy-qty="${itemId}"]`);
    const qty = Math.max(1, Math.floor(Number(row.val()) || 1));
    this._busy = true;
    try {
      const result = await this._requestTrade("merchantBuy", itemId, qty);
      this._notify(result);
      if (result?.ok && this.rendered) this.render(false);
    } finally {
      this._busy = false;
    }
  }

  /**
   * @param {jQuery} html
   */
  async _onSell(html, ev) {
    ev.preventDefault();
    if (this._busy) return;
    const itemId = ev.currentTarget?.dataset?.itemId;
    if (!itemId) return;
    const row = html.find(`input[data-sell-qty="${itemId}"]`);
    const qty = Math.max(1, Math.floor(Number(row.val()) || 1));
    this._busy = true;
    try {
      const result = await this._requestTrade("merchantSell", itemId, qty);
      this._notify(result);
      if (result?.ok && this.rendered) this.render(false);
    } finally {
      this._busy = false;
    }
  }

  _notify(result) {
    if (!result) return;
    if (result.ok) {
      if (result.isService) {
        ui.notifications.info(
          game.i18n.format("CTSDND35.MerchantServiceOk", {
            name: result.serviceName || "Service",
            gp: Number(result.totalGp || 0).toFixed(2),
          }),
        );
      } else {
        ui.notifications.info(
          game.i18n.format("CTSDND35.MerchantTradeOk", { gp: Number(result.totalGp || 0).toFixed(2) }),
        );
      }
    } else {
      const msg = game.i18n.localize(result.error || "CTSDND35.MerchantErrorGeneric");
      ui.notifications.warn(msg);
    }
  }

  /**
   * @param {"merchantBuy"|"merchantSell"} action
   */
  async _requestTrade(action, itemId, quantity) {
    const requestId = foundry.utils.randomID();
    const merchantRef = this.merchantUuid || this.merchant?.uuid || this.merchant?.id;
    const buyerRef = this.buyerUuid || this.buyer?.uuid || this.buyer?.id;

    if (game.user.isGM) {
      if (action === "merchantBuy") {
        return executeMerchantBuy(merchantRef, buyerRef, itemId, quantity, game.user.id);
      }
      return executeMerchantSell(merchantRef, buyerRef, itemId, quantity, game.user.id);
    }

    const activeGm = game.users?.activeGM ?? game.users?.find((u) => u.active && u.isGM);
    if (!activeGm) {
      return { ok: false, error: "CTSDND35.MerchantErrorNoGm" };
    }

    const payload = {
      action,
      requestId,
      userId: game.user.id,
      gmUserId: activeGm.id,
      merchantId: this.merchant?.id,
      buyerId: this.buyer?.id,
      merchantUuid: merchantRef,
      buyerUuid: buyerRef,
      itemId,
      quantity,
    };

    return new Promise((resolve) => {
      MerchantApp._pending.set(requestId, resolve);
      game.socket.emit("system.cts-dnd-35", payload);
      window.setTimeout(() => {
        if (MerchantApp._pending.has(requestId)) {
          MerchantApp._pending.delete(requestId);
          resolve({ ok: false, error: "CTSDND35.MerchantErrorTimeout" });
        }
      }, 15000);
    });
  }
}
