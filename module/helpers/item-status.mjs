/**
 * Status effects stored on gear items.
 * Infusions, broken, rusted, and similar conditions live on the item, not the character.
 */

export const ITEM_STATUS_PRESETS = [
  { key: "broken", label: "Broken" },
  { key: "rusted", label: "Rusted" },
  { key: "damaged", label: "Damaged" },
  { key: "custom", label: "Custom" },
];

const GEAR_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

export function itemCanHaveStatuses(type) {
  return GEAR_TYPES.has(String(type || ""));
}

function slug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * @param {unknown} raw
 * @returns {Array<object>}
 */
export function normalizeItemStatuses(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const key = slug(entry.key || entry.label) || "custom";
    const label = String(entry.label || entry.key || "Status").trim() || "Status";
    const id = String(entry.id || `${key}-${out.length + 1}`);
    const rounds = entry.roundsRemaining;
    out.push({
      id,
      key,
      label,
      source: String(entry.source || ""),
      spellName: String(entry.spellName || ""),
      choice: String(entry.choice || ""),
      enhancement: entry.enhancement == null || entry.enhancement === ""
        ? null
        : Math.max(0, Math.floor(Number(entry.enhancement) || 0)),
      roundsRemaining: rounds == null || rounds === ""
        ? null
        : Math.max(0, Math.floor(Number(rounds) || 0)),
      durationLabel: String(entry.durationLabel || ""),
      casterActorId: entry.casterActorId ?? null,
      casterActorUuid: entry.casterActorUuid ?? null,
      casterTokenId: entry.casterTokenId ?? null,
      createdRound: entry.createdRound ?? null,
      appliedAtWorldTime: entry.appliedAtWorldTime == null || entry.appliedAtWorldTime === ""
        ? null
        : Math.max(0, Math.floor(Number(entry.appliedAtWorldTime) || 0)),
      durationSeconds: entry.durationSeconds == null || entry.durationSeconds === ""
        ? null
        : Math.max(0, Math.floor(Number(entry.durationSeconds) || 0)),
      expiresAtWorldTime: entry.expiresAtWorldTime == null || entry.expiresAtWorldTime === ""
        ? null
        : Math.max(0, Math.floor(Number(entry.expiresAtWorldTime) || 0)),
    });
  }
  return out;
}

export function itemHasStatus(system, key) {
  const want = slug(key);
  return normalizeItemStatuses(system?.statuses).some((status) => status.key === want);
}

export function itemHasInfusionChoice(system, choice) {
  const want = String(choice || "").trim().toLowerCase();
  if (!want) return false;
  return normalizeItemStatuses(system?.statuses).some((status) => String(status.choice || "").trim().toLowerCase() === want);
}

/**
 * Highest enhancement from the item itself or an active infusion status.
 * Enhancement bonuses do not stack.
 */
export function effectiveItemEnhancement(system = {}) {
  let best = Math.max(0, Math.floor(Number(system.enhancement) || 0));
  for (const status of normalizeItemStatuses(system.statuses)) {
    const bonus = status.enhancement == null ? 0 : Math.max(0, Math.floor(Number(status.enhancement) || 0));
    if (bonus > best) best = bonus;
  }
  return best;
}

/**
 * Armor or shield bonus to AC, including enhancement and the broken penalty.
 */
export function armorPieceAcBonus(system = {}) {
  const bonus = Math.max(0, Math.floor(Number(system.acBonus) || 0)) + effectiveItemEnhancement(system);
  if (!itemHasStatus(system, "broken")) return bonus;
  return Math.floor(bonus / 2);
}

function numericOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Read ACP from `checkPenalty`, falling back to pack `acp` when the sheet value is missing or wiped to 0. */
export function armorCheckPenaltyRaw(system = {}) {
  const check = numericOrNull(system.checkPenalty);
  const acp = numericOrNull(system.acp);
  if (check != null && check !== 0) return check;
  if (acp != null && acp !== 0) return acp;
  if (check != null) return check;
  return acp ?? 0;
}

export function armorCheckPenaltyBaseMagnitude(system = {}) {
  const raw = armorCheckPenaltyRaw(system);
  if (!Number.isFinite(raw) || raw === 0) return 0;
  return Math.abs(raw);
}

export function armorSpellFailurePercent(system = {}) {
  const asf = numericOrNull(system.arcaneSpellFailure);
  const legacy = numericOrNull(system.spellFailure);
  let raw = 0;
  if (asf != null && asf !== 0) raw = asf;
  else if (legacy != null && legacy !== 0) raw = legacy;
  else if (asf != null) raw = asf;
  else raw = legacy ?? 0;
  return Math.max(0, Math.min(100, Math.floor(raw) || 0));
}

export function armorCheckPenaltyMagnitude(system = {}) {
  const mag = armorCheckPenaltyBaseMagnitude(system);
  if (!mag) return 0;
  return itemHasStatus(system, "broken") ? mag * 2 : mag;
}

export function makeItemStatusId() {
  const random = globalThis.foundry?.utils?.randomID;
  if (typeof random === "function") return random();
  return `st${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Add or replace a status. Manual conditions are unique by key.
 * An infusion replaces an earlier status from the same spell.
 */
export function upsertItemStatus(statuses, status) {
  const current = normalizeItemStatuses(statuses);
  const next = normalizeItemStatuses([status])[0];
  if (!next) return current;
  if (!status?.id) next.id = makeItemStatusId();
  const filtered = current.filter((entry) => {
    if (next.key === "infusion" && next.spellName) {
      return !(entry.key === "infusion" && entry.spellName.toLowerCase() === next.spellName.toLowerCase());
    }
    if (next.key !== "infusion" && next.key !== "custom") return entry.key !== next.key;
    return entry.id !== next.id;
  });
  filtered.push(next);
  return filtered;
}

export function removeItemStatus(statuses, statusId) {
  const id = String(statusId || "");
  return normalizeItemStatuses(statuses).filter((entry) => entry.id !== id);
}

export function statusSummary(system) {
  return normalizeItemStatuses(system?.statuses).map((status) => {
    if (status.roundsRemaining != null) return `${status.label} (${status.roundsRemaining} rd)`;
    return status.label;
  });
}
