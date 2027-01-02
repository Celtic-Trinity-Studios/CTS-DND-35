/**
 * Player-facing NPC talk. Biography is what the townsperson will say.
 */

import { isActorMerchant } from "./merchant-trade.mjs";
import { isActorQuestGiver, shouldOpenQuestOnTokenClick } from "./quest-giver.mjs";

/**
 * @param {Actor|object|null} actor
 * @returns {string}
 */
export function getNpcTalkHtml(actor) {
  const bio = actor?.system?.details?.biography;
  if (typeof bio === "string") return bio.trim();
  if (bio && typeof bio === "object") return String(bio.value || "").trim();
  return "";
}

/**
 * @param {Actor|object|null} actor
 * @returns {boolean}
 */
export function isActorTalkable(actor) {
  if (!actor || actor.type !== "npc") return false;
  return getNpcTalkHtml(actor).length > 0;
}

/**
 * Players hear an unowned NPC by double-clicking the token, unless a shop or quest already opens.
 * @param {object} token
 * @param {{ isGM?: boolean }} [options]
 * @returns {boolean}
 */
export function shouldOpenTalkOnTokenClick(token, { isGM = false } = {}) {
  if (!token?.actor || isGM) return false;
  if (token.actor.isOwner) return false;
  if (!token.visible) return false;
  if (!isActorTalkable(token.actor)) return false;
  if (isActorMerchant(token.actor)) return false;
  if (shouldOpenQuestOnTokenClick(token, { isGM })) return false;
  if (isActorQuestGiver(token.actor) && token.actor.system?.merchant?.enabled === true) return false;
  return true;
}
