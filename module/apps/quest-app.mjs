/**
 * CTS 3.5e SRD — Quest giver window, similar to the merchant shop.
 */

import { walletToCp } from "../utils/currency.mjs";
import {
  getQuestGiverSettings,
  isActorQuestGiver,
  normalizeQuestList,
  questWithStatus,
} from "../utils/quest-giver.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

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

function _defaultAdventurer(excludeUuid) {
  const controlled = canvas?.tokens?.controlled ?? [];
  const owned = controlled.find(
    (token) =>
      token?.actor?.type === "character" &&
      token.actor.uuid !== excludeUuid &&
      (token.actor.isOwner || game.user?.isGM),
  );
  if (owned?.actor) return owned.actor;
  const assigned = game.user?.character;
  if (assigned?.type === "character" && assigned.uuid !== excludeUuid) return assigned;
  return (game.actors ?? []).find((actor) => actor.type === "character" && actor.isOwner) ?? null;
}

function _coinFromGp(gp) {
  return { cp: 0, sp: 0, gp: Math.max(0, Math.floor(Number(gp) || 0)), pp: 0 };
}

/**
 * Apply a quest status change on the giver, and pay a completed reward when asked.
 * Runs on the GM client when a player cannot edit the NPC.
 * @param {object} payload
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function executeQuestAction(payload = {}) {
  const giver = await _resolveActor(payload.giverUuid || payload.giverId);
  if (!giver || !isActorQuestGiver(giver)) return { ok: false, error: "CTSDND35.QuestErrorNotEnabled" };

  const quests = normalizeQuestList(giver.system?.questGiver?.quests);
  const index = quests.findIndex((quest) => quest.id === payload.questId);
  if (index < 0) return { ok: false, error: "CTSDND35.QuestErrorMissing" };

  const action = String(payload.action || "");
  const adventurer = await _resolveActor(payload.adventurerUuid || payload.adventurerId);
  const current = quests[index];

  if (action === "accept") {
    if (current.status !== "available") return { ok: false, error: "CTSDND35.QuestErrorNotAvailable" };
    if (!adventurer || adventurer.type !== "character") return { ok: false, error: "CTSDND35.QuestErrorNoAdventurer" };
    quests[index] = questWithStatus(current, "accepted", adventurer.name);
  } else if (action === "complete") {
    if (!game.user?.isGM) return { ok: false, error: "CTSDND35.QuestErrorGmOnly" };
    if (current.status === "completed") return { ok: false, error: "CTSDND35.QuestErrorAlreadyDone" };
    if (payload.payReward && current.rewardGp > 0) {
      if (!adventurer || adventurer.type !== "character") return { ok: false, error: "CTSDND35.QuestErrorNoAdventurer" };
      const costCp = walletToCp(_coinFromGp(current.rewardGp));
      const giverCp = walletToCp(giver.system?.currency || {});
      if (giverCp < costCp) return { ok: false, error: "CTSDND35.QuestErrorFunds" };
      const nextGiver = _subtractGp(giver.system?.currency || {}, current.rewardGp);
      const nextPc = _addGp(adventurer.system?.currency || {}, current.rewardGp);
      await giver.update({ "system.currency": nextGiver });
      await adventurer.update({ "system.currency": nextPc });
    }
    quests[index] = questWithStatus(current, "completed", current.acceptedBy || adventurer?.name || "");
  } else if (action === "reopen") {
    if (!game.user?.isGM) return { ok: false, error: "CTSDND35.QuestErrorGmOnly" };
    quests[index] = questWithStatus(current, "available");
  } else {
    return { ok: false, error: "CTSDND35.QuestErrorMissing" };
  }

  await giver.update({ "system.questGiver.quests": quests });
  return { ok: true };
}

function _addGp(currency, gp) {
  return {
    cp: Math.max(0, Math.floor(Number(currency.cp) || 0)),
    sp: Math.max(0, Math.floor(Number(currency.sp) || 0)),
    gp: Math.max(0, Math.floor(Number(currency.gp) || 0)) + Math.max(0, Math.floor(Number(gp) || 0)),
    pp: Math.max(0, Math.floor(Number(currency.pp) || 0)),
  };
}

function _subtractGp(currency, gp) {
  let cp = walletToCp(currency) - walletToCp(_coinFromGp(gp));
  const pp = Math.floor(cp / 1000);
  cp -= pp * 1000;
  const gold = Math.floor(cp / 100);
  cp -= gold * 100;
  const sp = Math.floor(cp / 10);
  cp -= sp * 10;
  return { pp, gp: gold, sp, cp };
}

export class QuestApp extends BaseApplication {
  /** @type {Map<string, (result: object) => void>} */
  static _pending = new Map();
  /** @type {Map<string, QuestApp>} */
  static _instances = new Map();

  constructor(giver, adventurer, options = {}) {
    const title = `${game.i18n.localize("CTSDND35.QuestBoard")}: ${giver?.name ?? ""}`;
    const safeId = `cts-quest-${String(giver?.uuid || giver?.id || "").replaceAll(".", "-")}`;
    super(foundry.utils.mergeObject(options, { id: safeId, title }));
    this.giver = giver;
    this.adventurer = adventurer;
    this.giverUuid = giver?.uuid || giver?.id || "";
    this.adventurerUuid = adventurer?.uuid || adventurer?.id || "";
    this._busy = false;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "quest-app"],
      template: "systems/cts-dnd-35/templates/quest-app.hbs",
      width: 560,
      height: 640,
      resizable: true,
      scrollY: [".window-content", ".cts-quest-list"],
    });
  }

  static async open(giverRef, adventurerRef) {
    const giver = await _resolveActor(giverRef);
    if (!giver || !isActorQuestGiver(giver)) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.QuestErrorNotEnabled"));
      return null;
    }
    const adventurer = adventurerRef ? await _resolveActor(adventurerRef) : _defaultAdventurer(giver.uuid);
    const key = giver.uuid || giver.id;
    const existing = this._instances.get(key);
    if (existing) {
      existing.giver = giver;
      existing.adventurer = adventurer;
      existing.render(true, { focus: true });
      return existing;
    }
    const app = new QuestApp(giver, adventurer);
    this._instances.set(key, app);
    app.render(true);
    return app;
  }

  /** @override */
  async getData() {
    const giver = await _resolveActor(this.giverUuid || this.giver);
    const adventurer = this.adventurerUuid ? await _resolveActor(this.adventurerUuid) : null;
    if (!giver) return { invalid: true };
    this.giver = giver;
    this.adventurer = adventurer;
    const settings = getQuestGiverSettings(giver);
    return {
      invalid: false,
      giverName: giver.name,
      adventurerName: adventurer?.name || game.i18n.localize("CTSDND35.QuestNoAdventurer"),
      isGM: Boolean(game.user?.isGM),
      quests: settings.quests.map((quest) => ({
        ...quest,
        statusLabel: game.i18n.localize(`CTSDND35.QuestStatus.${quest.status}`),
        canAccept: quest.status === "available",
        canComplete: Boolean(game.user?.isGM) && quest.status !== "completed",
        canReopen: Boolean(game.user?.isGM) && quest.status !== "available",
        rewardLabel: quest.rewardText || (quest.rewardGp ? `${quest.rewardGp} gp` : game.i18n.localize("CTSDND35.QuestNoReward")),
      })),
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    html.find("[data-quest-action]").on("click", (event) => this._onAction(event));
  }

  async _onAction(event) {
    event.preventDefault();
    if (this._busy) return;
    const button = event.currentTarget;
    const action = button.dataset.questAction;
    const questId = button.dataset.questId;
    this._busy = true;
    try {
      const result = await this._request({
        action,
        questId,
        payReward: action === "complete",
      });
      if (!result?.ok) {
        const key = result?.error || "CTSDND35.QuestErrorMissing";
        ui.notifications.warn(game.i18n.localize(key));
        return;
      }
      ui.notifications.info(game.i18n.localize("CTSDND35.QuestUpdated"));
      this.render(false);
    } finally {
      this._busy = false;
    }
  }

  async _request(payload) {
    const body = {
      ...payload,
      giverUuid: this.giverUuid,
      adventurerUuid: this.adventurer?.uuid || this.adventurerUuid || "",
    };
    if (game.user?.isGM || this.giver?.isOwner) return executeQuestAction(body);

    const gm = game.users?.activeGM;
    if (!gm) return { ok: false, error: "CTSDND35.QuestErrorNoGm" };
    const requestId = foundry.utils.randomID();
    const result = await new Promise((resolve) => {
      QuestApp._pending.set(requestId, resolve);
      game.socket.emit("system.cts-dnd-35", {
        action: "questAction",
        requestId,
        userId: game.user.id,
        gmUserId: gm.id,
        payload: body,
      });
      setTimeout(() => {
        if (QuestApp._pending.has(requestId)) {
          QuestApp._pending.delete(requestId);
          resolve({ ok: false, error: "CTSDND35.QuestErrorNoGm" });
        }
      }, 8000);
    });
    return result;
  }

  /** @override */
  async close(options) {
    QuestApp._instances.delete(this.giverUuid);
    return super.close(options);
  }
}
