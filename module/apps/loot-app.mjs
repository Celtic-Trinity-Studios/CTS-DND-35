/**
 * CTS 3.5e SRD — Loot Container UI
 * Displays a dead NPC or Character's physical equipment and coins so any player
 * or GM can transfer items into an owned actor's inventory.
 */

import { isActorDead, isActorLootable } from "../helpers/loot.mjs";
import { requestLootAction, requestLootInspect } from "../utils/loot-transactions.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

function _resolveDefaultLooter(excludeUuid) {
  const controlled = canvas?.tokens?.controlled ?? [];
  const ownedToken = controlled.find(
    (t) => t?.actor && t.actor.uuid !== excludeUuid && (t.actor.isOwner || game.user?.isGM) && !isActorDead(t.actor),
  );
  if (ownedToken?.actor) return ownedToken.actor;

  if (game.user?.character && game.user.character.uuid !== excludeUuid) {
    return game.user.character;
  }

  const anyOwned = (game.actors ?? []).find(
    (a) => a.type === "character" && a.uuid !== excludeUuid && a.isOwner && !isActorDead(a),
  );
  if (anyOwned) return anyOwned;

  return (
    (game.actors ?? []).find(
      (a) => (a.type === "character" || a.type === "npc") && a.uuid !== excludeUuid && a.isOwner,
    ) ?? null
  );
}

function _getLooterChoices(excludeUuid) {
  const seen = new Set();
  const choices = [];
  const push = (actor, labelPrefix = "") => {
    if (!actor || actor.uuid === excludeUuid || seen.has(actor.uuid)) return;
    if (!actor.isOwner && !game.user?.isGM) return;
    if (isActorDead(actor)) return;
    seen.add(actor.uuid);
    const name = actor.token?.name || actor.name;
    choices.push({
      uuid: actor.uuid,
      label: labelPrefix ? `${labelPrefix}${name}` : name,
    });
  };

  for (const token of canvas?.tokens?.controlled ?? []) {
    if (token?.actor) push(token.actor);
  }
  if (game.user?.character) push(game.user.character);
  for (const actor of game.actors ?? []) {
    if (actor.type === "character") push(actor);
  }
  return choices;
}

function _formatCoins(c) {
  if (!c) return "";
  const parts = [];
  if (c.pp) parts.push(`${c.pp} pp`);
  if (c.gp) parts.push(`${c.gp} gp`);
  if (c.sp) parts.push(`${c.sp} sp`);
  if (c.cp) parts.push(`${c.cp} cp`);
  return parts.join(", ");
}

export class LootApp extends BaseApplication {
  /** @type {Map<string, LootApp>} */
  static _instances = new Map();

  /**
   * @param {string} sourceActorUuid
   * @param {string | null} [targetActorUuid]
   * @param {object} [options]
   */
  constructor(sourceActorUuid, targetActorUuid = null, options = {}) {
    const safeId = String(sourceActorUuid).replace(/[^a-zA-Z0-9_-]/g, "_");
    super(
      foundry.utils.mergeObject(options, {
        id: `cts-loot-${safeId}`,
        title: game.i18n.localize("CTSDND35.Loot.Title"),
      }),
    );
    this.sourceActorUuid = sourceActorUuid;
    this.targetActorUuid = targetActorUuid || _resolveDefaultLooter(sourceActorUuid)?.uuid || null;
    this._snapshot = null;
    this._busy = false;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "cts-loot-app"],
      template: "systems/cts-dnd-35/templates/apps/loot-app.hbs",
      width: 520,
      height: 560,
      resizable: true,
      scrollY: [".window-content", ".cts-loot-list", ".cts-loot-body"],
    });
  }

  /**
   * Open (or focus) the Loot container for a dead actor or UUID.
   * @param {string | Actor | Token | TokenDocument} sourceRef
   * @param {string | Actor | null} [looterRef]
   */
  static async open(sourceRef, looterRef = null) {
    let uuid = null;
    let localActor = null;
    if (typeof sourceRef === "string") {
      uuid = sourceRef;
      try {
        const doc = await fromUuid(uuid);
        localActor = doc?.documentName === "Token" ? doc.actor : doc;
        if (localActor?.uuid) uuid = localActor.uuid;
      } catch {
        // Will inspect via GM socket.
      }
    } else if (sourceRef?.documentName === "Actor") {
      localActor = sourceRef;
      uuid = sourceRef.uuid;
    } else if (sourceRef?.actor) {
      localActor = sourceRef.actor;
      uuid = sourceRef.actor.uuid;
    }

    if (!uuid) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.Loot.ErrorInvalidActor"));
      return null;
    }

    if (localActor && !isActorLootable(localActor) && game.user?.isGM) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.Loot.ErrorNotLootable"));
      return null;
    }

    const looterUuid =
      typeof looterRef === "string"
        ? looterRef
        : looterRef?.uuid ?? _resolveDefaultLooter(uuid)?.uuid ?? null;

    const existing = LootApp._instances.get(uuid);
    if (existing) {
      if (looterUuid) existing.targetActorUuid = looterUuid;
      existing.render(true, { focus: true });
      return existing;
    }

    const app = new LootApp(uuid, looterUuid);
    LootApp._instances.set(uuid, app);
    app.render(true);
    return app;
  }

  /** @override */
  get title() {
    const base = game.i18n.localize("CTSDND35.Loot.Title");
    if (this._snapshot?.sourceName) return `${base}: ${this._snapshot.sourceName}`;
    return base;
  }

  /** @override */
  async getData(options = {}) {
    const context = await super.getData(options);
    const snap = await requestLootInspect(this.sourceActorUuid);
    this._snapshot = snap?.ok ? snap : null;

    if (!snap?.ok) {
      return foundry.utils.mergeObject(context, {
        invalid: true,
        errorMessage: game.i18n.localize(snap?.error || "CTSDND35.Loot.ErrorInvalidActor"),
      });
    }

    if (!snap.isLootable) {
      return foundry.utils.mergeObject(context, {
        invalid: true,
        errorMessage: game.i18n.localize("CTSDND35.Loot.ErrorNotLootable"),
      });
    }

    const looterChoices = _getLooterChoices(this.sourceActorUuid);
    if (this.targetActorUuid && !looterChoices.some((c) => c.uuid === this.targetActorUuid)) {
      this.targetActorUuid = looterChoices[0]?.uuid ?? null;
    }
    if (!this.targetActorUuid && looterChoices.length) {
      this.targetActorUuid = looterChoices[0].uuid;
    }

    let canOpenSheet = Boolean(game.user?.isGM);
    if (!canOpenSheet) {
      try {
        const local = await fromUuid(this.sourceActorUuid);
        const actor = local?.documentName === "Token" ? local.actor : local;
        canOpenSheet = Boolean(actor?.isOwner);
      } catch {
        canOpenSheet = false;
      }
    }

    const currency = snap.currency || { pp: 0, gp: 0, sp: 0, cp: 0, totalCp: 0 };
    const hasCoins = currency.totalCp > 0;
    const hasLooter = Boolean(this.targetActorUuid);

    return foundry.utils.mergeObject(context, {
      invalid: false,
      sourceName: snap.sourceName,
      sourceImg: snap.sourceImg,
      isCharacter: snap.sourceType === "character",
      isDead: snap.isDead,
      items: snap.items || [],
      hasItems: (snap.items || []).length > 0,
      currency,
      hasCoins,
      empty: snap.empty,
      looterChoices,
      targetActorUuid: this.targetActorUuid,
      hasLooter,
      canTake: hasLooter && !this._busy,
      canOpenSheet,
    });
  }

  /** @override */
  render(force = false, options = {}) {
    if ((force || this.rendered) && !this._hooksBound) {
      const refreshIfMatch = (doc) => {
        if (!doc) return;
        const uuid = doc.uuid ?? doc.actor?.uuid ?? doc.parent?.uuid;
        if (uuid === this.sourceActorUuid || uuid === this.targetActorUuid) {
          this.render(false);
        }
      };
      this._onActorUpdate = refreshIfMatch;
      this._onItemChange = (item) => refreshIfMatch(item?.parent ?? item?.actor);
      this._onLootUpdated = (payload) => {
        if (payload?.sourceActorUuid === this.sourceActorUuid) {
          this.render(false);
        }
      };
      Hooks.on("updateActor", this._onActorUpdate);
      Hooks.on("createItem", this._onItemChange);
      Hooks.on("updateItem", this._onItemChange);
      Hooks.on("deleteItem", this._onItemChange);
      Hooks.on("ctsLootUpdated", this._onLootUpdated);
      this._hooksBound = true;
    }
    return super.render(force, options);
  }

  /** @override */
  async close(options = {}) {
    if (this._hooksBound) {
      Hooks.off("updateActor", this._onActorUpdate);
      Hooks.off("createItem", this._onItemChange);
      Hooks.off("updateItem", this._onItemChange);
      Hooks.off("deleteItem", this._onItemChange);
      Hooks.off("ctsLootUpdated", this._onLootUpdated);
      this._hooksBound = false;
    }
    LootApp._instances.delete(this.sourceActorUuid);
    return super.close(options);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.on("change", ".cts-loot-looter-select", (ev) => {
      this.targetActorUuid = ev.currentTarget.value || null;
      this.render(false);
    });

    html.on("click", ".cts-loot-open-sheet", async (ev) => {
      ev.preventDefault();
      try {
        const doc = await fromUuid(this.sourceActorUuid);
        const actor = doc?.documentName === "Token" ? doc.actor : doc;
        actor?.sheet?.render(true);
      } catch {
        // Ignore.
      }
    });

    html.on("click", "[data-loot-take-item]", async (ev) => {
      ev.preventDefault();
      if (this._busy || !this.targetActorUuid) return;
      const itemId = ev.currentTarget.dataset.itemId;
      if (!itemId) return;
      const qtyInput = html.find(`input[data-loot-qty="${itemId}"]`);
      const quantity = qtyInput.length ? Math.max(1, Math.floor(Number(qtyInput.val()) || 1)) : 1;

      this._busy = true;
      try {
        const res = await requestLootAction("lootTakeItem", {
          sourceActorUuid: this.sourceActorUuid,
          targetActorUuid: this.targetActorUuid,
          itemId,
          quantity,
        });
        if (!res?.ok) {
          ui.notifications.warn(game.i18n.localize(res?.error || "CTSDND35.Loot.ErrorGeneric"));
        } else {
          ui.notifications.info(
            game.i18n.format("CTSDND35.Loot.TookItem", {
              qty: res.transferredQty,
              name: res.transferredName,
            }),
          );
        }
      } finally {
        this._busy = false;
        if (this.rendered) this.render(false);
      }
    });

    html.on("click", "[data-loot-take-coins]", async (ev) => {
      ev.preventDefault();
      if (this._busy || !this.targetActorUuid) return;
      this._busy = true;
      try {
        const res = await requestLootAction("lootTakeCurrency", {
          sourceActorUuid: this.sourceActorUuid,
          targetActorUuid: this.targetActorUuid,
        });
        if (!res?.ok) {
          ui.notifications.warn(game.i18n.localize(res?.error || "CTSDND35.Loot.ErrorGeneric"));
        } else {
          ui.notifications.info(
            game.i18n.format("CTSDND35.Loot.TookCoins", {
              coins: _formatCoins(res.transferredCurrency),
            }),
          );
        }
      } finally {
        this._busy = false;
        if (this.rendered) this.render(false);
      }
    });

    html.on("click", "[data-loot-take-all]", async (ev) => {
      ev.preventDefault();
      if (this._busy || !this.targetActorUuid) return;
      this._busy = true;
      try {
        const res = await requestLootAction("lootTakeAll", {
          sourceActorUuid: this.sourceActorUuid,
          targetActorUuid: this.targetActorUuid,
        });
        if (!res?.ok) {
          ui.notifications.warn(game.i18n.localize(res?.error || "CTSDND35.Loot.ErrorGeneric"));
        } else {
          ui.notifications.info(
            game.i18n.format("CTSDND35.Loot.TookAll", {
              count: res.itemsTaken || 0,
            }),
          );
        }
      } finally {
        this._busy = false;
        if (this.rendered) this.render(false);
      }
    });
  }
}
