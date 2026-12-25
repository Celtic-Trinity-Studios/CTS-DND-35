/**
 * Drag/drop helpers for Compendium Search → actor sheets.
 * Kept free of Foundry globals so Node tests can cover the payload rules.
 */

export const ACTOR_SHEET_ITEM_TYPES = Object.freeze([
  "weapon",
  "armor",
  "equipment",
  "consumable",
  "feat",
  "feature",
  "spell",
  "class",
  "race",
  "template",
  "buff",
  "attack",
  "faction",
  "aura",
  "enhancement",
  "material",
]);

const ITEM_TYPE_SET = new Set(ACTOR_SHEET_ITEM_TYPES);

/**
 * Build Foundry-compatible drag data for a compendium search row.
 * @param {{ uuid?: string, documentName?: string }} entry
 * @returns {{ type: string, uuid: string } | null}
 */
export function buildCompendiumDragData(entry = {}) {
  const uuid = String(entry.uuid || "").trim();
  if (!uuid) return null;
  const documentName = String(entry.documentName || "").trim();
  const type = documentName === "Actor" || uuid.includes(".Actor.") ? "Actor" : "Item";
  return { type, uuid };
}

/**
 * Normalize drop payloads so ActorSheet `_onDrop` can route them.
 * Compendium Search, the Items sidebar, and world actors all end up as Item/Actor.
 * @param {object | null | undefined} data
 * @returns {object | null | undefined}
 */
export function normalizeActorSheetDropData(data) {
  if (!data || typeof data !== "object") return data;
  const next = { ...data };
  const uuid = String(next.uuid || "").trim();
  let type = String(next.type || "").trim();

  if (!type && uuid) {
    type = uuid.includes(".Actor.") && !uuid.includes(".Item.") ? "Actor" : "Item";
  }

  const lowered = type.toLowerCase();
  if (lowered === "item" || ITEM_TYPE_SET.has(lowered)) type = "Item";
  else if (lowered === "actor") type = "Actor";

  next.type = type;
  if (uuid) next.uuid = uuid;
  return next;
}
