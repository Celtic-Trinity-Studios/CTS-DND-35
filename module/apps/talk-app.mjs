/**
 * CTS 3.5e SRD — NPC talk window for players.
 */

import { getNpcTalkHtml, isActorTalkable } from "../utils/npc-talk.mjs";
import { isActorMerchant } from "../utils/merchant-trade.mjs";
import { isActorQuestGiver } from "../utils/quest-giver.mjs";
import { MerchantApp } from "./merchant-app.mjs";
import { QuestApp } from "./quest-app.mjs";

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

export class TalkApp extends BaseApplication {
  /** @type {Map<string, TalkApp>} */
  static _instances = new Map();

  constructor(speaker, options = {}) {
    const title = `${game.i18n.localize("CTSDND35.TalkTitle")}: ${speaker?.name ?? ""}`;
    const safeId = `cts-talk-${String(speaker?.uuid || speaker?.id || "").replaceAll(".", "-")}`;
    super(foundry.utils.mergeObject(options, { id: safeId, title }));
    this.speaker = speaker;
    this.speakerUuid = speaker?.uuid || speaker?.id || "";
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "talk-app"],
      template: "systems/cts-dnd-35/templates/talk-app.hbs",
      width: 480,
      height: 420,
      resizable: true,
      scrollY: [".window-content", ".cts-talk-body"],
    });
  }

  static async open(speakerRef) {
    const speaker = await _resolveActor(speakerRef);
    if (!speaker || !isActorTalkable(speaker)) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.TalkErrorEmpty"));
      return null;
    }
    const key = speaker.uuid || speaker.id;
    const existing = this._instances.get(key);
    if (existing) {
      existing.speaker = speaker;
      existing.render(true, { focus: true });
      return existing;
    }
    const app = new TalkApp(speaker);
    this._instances.set(key, app);
    app.render(true);
    return app;
  }

  /** @override */
  async getData() {
    const speaker = this.speaker;
    const raw = getNpcTalkHtml(speaker);
    const enrich = foundry.applications?.ux?.TextEditor?.implementation?.enrichHTML
      ?? TextEditor.enrichHTML;
    const biography = raw ? await enrich(raw, { async: true, secrets: false }) : "";
    return {
      speaker,
      biography,
      isMerchant: isActorMerchant(speaker),
      isQuestGiver: isActorQuestGiver(speaker),
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    html.find(".cts-talk-shop").on("click", (event) => {
      event.preventDefault();
      MerchantApp.open(this.speaker);
    });
    html.find(".cts-talk-quests").on("click", (event) => {
      event.preventDefault();
      QuestApp.open(this.speaker);
    });
  }

  /** @override */
  async close(options) {
    TalkApp._instances.delete(this.speakerUuid);
    return super.close(options);
  }
}
