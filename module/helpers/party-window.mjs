/**
 * Party window membership and row data.
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

import { describeHealthState } from "./combat-resolution.mjs";

export const PARTY_WINDOW_HIDDEN_KEY = "cts-dnd-35.partyWindowHidden";
export const PARTY_WINDOW_COLLAPSED_KEY = "cts-dnd-35.partyWindowCollapsed";

const PARTY_FOLDER_TYPES = new Set(["character", "npc"]);

/**
 * @param {object | null | undefined} actor
 * @returns {string}
 */
export function partyActorFolderName(actor) {
  return String(actor?.folder?.name ?? actor?.folderName ?? "").trim();
}

/**
 * Party window members: anyone in the Party folder, plus player-owned characters.
 * @param {object | null | undefined} actor
 * @returns {boolean}
 */
export function actorIsPartyWindowMember(actor) {
  if (!actor || actor.pack || actor.isToken) return false;
  const type = String(actor.type ?? "");
  if (partyActorFolderName(actor).toLowerCase() === "party") {
    return PARTY_FOLDER_TYPES.has(type);
  }
  return type === "character" && Boolean(actor.hasPlayerOwner);
}

/**
 * @param {Iterable<object> | null | undefined} actors
 * @returns {object[]}
 */
export function collectPartyWindowActors(actors) {
  return [...(actors ?? [])]
    .filter((actor) => actorIsPartyWindowMember(actor))
    .sort((a, b) => String(a?.name ?? "").localeCompare(String(b?.name ?? ""), undefined, { sensitivity: "base" }));
}

/**
 * @param {unknown} value
 * @param {number} [fallback=0]
 * @returns {number}
 */
function _int(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * @param {object} actor
 * @param {{ img?: string, tokenId?: string | null, conditions?: Array<{ id: string, label: string, img: string }> }} [opts]
 * @returns {object}
 */
export function buildPartyMemberView(actor, opts = {}) {
  const hp = actor?.system?.attributes?.hp ?? {};
  const value = _int(hp.value);
  const max = Math.max(0, _int(hp.max));
  const temp = Math.max(0, _int(hp.temp)) + Math.max(0, _int(hp.tempSourcesSum));
  const nonlethal = Math.max(0, _int(hp.nonlethal));
  const health = describeHealthState(value, max || 1, nonlethal);
  const hpPct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  const hpLabel = max > 0 ? `${value}/${max}${temp > 0 ? ` +${temp}` : ""}` : `${value}`;
  const conditions = Array.isArray(opts.conditions) ? opts.conditions.slice(0, 4) : [];

  return {
    id: actor?.id ?? "",
    uuid: actor?.uuid ?? "",
    name: actor?.name || "Character",
    img: opts.img || actor?.img || "icons/svg/mystery-man.svg",
    hp: value,
    hpMax: max,
    hpTemp: temp,
    hpPct,
    hpLabel,
    hpLow: max > 0 && hpPct <= 25,
    healthClass: health.cssClass,
    healthLabel: health.label,
    ac: _int(actor?.system?.attributes?.ac?.normal, 10),
    tokenId: opts.tokenId ?? null,
    hasToken: Boolean(opts.tokenId),
    conditions,
    hasConditions: conditions.length > 0,
  };
}

/**
 * @param {Storage | { getItem?: Function } | null | undefined} storage
 * @param {string} key
 * @returns {boolean}
 */
export function readPartyWindowFlag(storage, key) {
  try {
    return storage?.getItem?.(key) === "1";
  } catch {
    return false;
  }
}

/**
 * @param {Storage | { setItem?: Function } | null | undefined} storage
 * @param {string} key
 * @param {boolean} value
 */
export function writePartyWindowFlag(storage, key, value) {
  try {
    storage?.setItem?.(key, value ? "1" : "0");
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
}
