/**
 * Quest-giver data helpers. Quest text lives on the NPC; status is shared at the table.
 */

export const QUEST_STATUSES = Object.freeze(["available", "accepted", "completed"]);

/**
 * @param {unknown} value
 * @returns {"available"|"accepted"|"completed"}
 */
export function normalizeQuestStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  return QUEST_STATUSES.includes(status) ? status : "available";
}

/**
 * @param {object} [raw]
 * @param {number} [index]
 * @returns {object}
 */
export function normalizeQuest(raw = {}, index = 0) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rewardGp = Math.max(0, Math.floor(Number(source.rewardGp) || 0));
  const id = String(source.id || "").trim() || `quest-${index + 1}`;
  return {
    id,
    title: String(source.title || "").trim() || `Quest ${index + 1}`,
    summary: String(source.summary || "").trim(),
    details: String(source.details || "").trim(),
    rewardGp,
    rewardText: String(source.rewardText || "").trim(),
    status: normalizeQuestStatus(source.status),
    acceptedBy: String(source.acceptedBy || "").trim(),
  };
}

/**
 * Foundry form submits often turn arrays into objects keyed by index.
 * @param {unknown} raw
 * @returns {object[]}
 */
export function normalizeQuestList(raw) {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object"
      ? Object.keys(raw)
          .sort((a, b) => Number(a) - Number(b))
          .map((key) => raw[key])
      : [];
  return rows.filter((row) => row && typeof row === "object").map((row, index) => normalizeQuest(row, index));
}

/**
 * @param {Actor|object|null} actor
 * @returns {{ enabled: boolean, quests: object[] }}
 */
export function getQuestGiverSettings(actor) {
  const stored = actor?.system?.questGiver ?? actor?.questGiver ?? {};
  return {
    enabled: stored.enabled === true || stored.enabled === "true",
    quests: normalizeQuestList(stored.quests),
  };
}

/**
 * @param {Actor|object|null} actor
 * @returns {boolean}
 */
export function isActorQuestGiver(actor) {
  if (!actor || actor.type !== "npc") return false;
  const settings = getQuestGiverSettings(actor);
  return settings.enabled && settings.quests.length > 0;
}

/**
 * Players open the quest window from the token. GMs and owners use the sheet or HUD.
 * @param {object} token
 * @param {{ isGM?: boolean }} [options]
 * @returns {boolean}
 */
export function shouldOpenQuestOnTokenClick(token, { isGM = false } = {}) {
  if (!token?.actor || isGM) return false;
  if (token.actor.isOwner) return false;
  if (!isActorQuestGiver(token.actor)) return false;
  if (token.actor.system?.merchant?.enabled === true) return false;
  return true;
}

/**
 * @param {object} quest
 * @param {"available"|"accepted"|"completed"} status
 * @param {string} [acceptedBy]
 * @returns {object}
 */
export function questWithStatus(quest, status, acceptedBy = "") {
  const next = normalizeQuest(quest);
  next.status = normalizeQuestStatus(status);
  next.acceptedBy = next.status === "available" ? "" : String(acceptedBy || next.acceptedBy || "").trim();
  return next;
}
