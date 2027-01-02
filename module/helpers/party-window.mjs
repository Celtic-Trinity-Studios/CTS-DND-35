/**
 * Party window membership and row data.
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

import { describeDamageEstimate } from "./damage-estimate.mjs";
import { actorFactionFilterTokens, normalizeFactionName } from "../utils/faction-groups.mjs";

export const PARTY_WINDOW_HIDDEN_KEY = "cts-dnd-35.partyWindowHidden";
export const PARTY_WINDOW_COLLAPSED_KEY = "cts-dnd-35.partyWindowCollapsed";
export const PARTY_WINDOW_LAYOUT_KEY = "cts-dnd-35.partyWindowLayout";
export const PARTY_WINDOW_MIN_WIDTH = 220;
export const PARTY_WINDOW_MIN_HEIGHT = 96;
export const PARTY_FACTION_NAME = "party";
export const PARTY_WINDOW_FLAG_SCOPE = "cts-dnd-35";
export const PARTY_WINDOW_MEMBER_FLAG = "partyWindow";

const PARTY_WINDOW_TYPES = new Set(["character", "npc"]);

/**
 * @param {object | null | undefined} actor
 * @returns {string}
 */
export function partyActorFolderName(actor) {
  return String(actor?.folder?.name ?? actor?.folderName ?? "").trim();
}

/**
 * True when the actor belongs to the Party faction.
 * @param {object | null | undefined} actor
 * @returns {boolean}
 */
export function actorHasPartyFaction(actor) {
  return actorFactionFilterTokens(actor).some((name) => normalizeFactionName(name) === PARTY_FACTION_NAME);
}

/**
 * True when the actor is explicitly listed in the party window.
 * Party faction membership is for prices and reactions, not window listing.
 * @param {object | null | undefined} actor
 * @returns {boolean}
 */
export function actorHasPartyWindowFlag(actor) {
  const flags = actor?.flags?.[PARTY_WINDOW_FLAG_SCOPE];
  return flags?.[PARTY_WINDOW_MEMBER_FLAG] === true;
}

/**
 * Party window members: world characters and NPCs with the party-window flag.
 * @param {object | null | undefined} actor
 * @returns {boolean}
 */
export function actorIsPartyWindowMember(actor) {
  if (!actor || actor.pack || actor.isToken) return false;
  if (!PARTY_WINDOW_TYPES.has(String(actor.type ?? ""))) return false;
  return actorHasPartyWindowFlag(actor);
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
  const health = describeDamageEstimate({ value, max: max || 1, nonlethal });
  const hpPct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  const hpLabel = max > 0 ? `${value}/${max}${temp > 0 ? ` +${temp}` : ""}` : `${value}`;
  const damageEstimate = health.label;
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
    damageEstimate,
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

/**
 * @param {Storage | { getItem?: Function } | null | undefined} storage
 * @returns {{ left: number, top: number, width: number, height: number } | null}
 */
export function readPartyWindowLayout(storage) {
  try {
    const raw = storage?.getItem?.(PARTY_WINDOW_LAYOUT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const layout = {
      left: Number(parsed?.left),
      top: Number(parsed?.top),
      width: Number(parsed?.width),
      height: Number(parsed?.height),
    };
    if (![layout.left, layout.top, layout.width, layout.height].every(Number.isFinite)) return null;
    return layout;
  } catch {
    return null;
  }
}

/**
 * @param {Storage | { setItem?: Function, removeItem?: Function } | null | undefined} storage
 * @param {{ left: number, top: number, width: number, height: number } | null} layout
 */
export function writePartyWindowLayout(storage, layout) {
  try {
    if (!layout) {
      storage?.removeItem?.(PARTY_WINDOW_LAYOUT_KEY);
      return;
    }
    storage?.setItem?.(PARTY_WINDOW_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
}

/**
 * Keep a party window layout inside the viewport.
 * @param {{ left: number, top: number, width: number, height: number }} layout
 * @param {{ width?: number, height?: number }} [viewport]
 * @returns {{ left: number, top: number, width: number, height: number }}
 */
export function clampPartyWindowLayout(layout, viewport = {}) {
  const pad = 8;
  const vw = Math.max(PARTY_WINDOW_MIN_WIDTH + pad * 2, Math.floor(Number(viewport.width) || 0) || PARTY_WINDOW_MIN_WIDTH + pad * 2);
  const vh = Math.max(PARTY_WINDOW_MIN_HEIGHT + pad * 2, Math.floor(Number(viewport.height) || 0) || PARTY_WINDOW_MIN_HEIGHT + pad * 2);
  const width = Math.max(PARTY_WINDOW_MIN_WIDTH, Math.min(Math.floor(Number(layout?.width) || PARTY_WINDOW_MIN_WIDTH), vw - pad * 2));
  const height = Math.max(PARTY_WINDOW_MIN_HEIGHT, Math.min(Math.floor(Number(layout?.height) || PARTY_WINDOW_MIN_HEIGHT), vh - pad * 2));
  const left = Math.max(pad, Math.min(Math.floor(Number(layout?.left) || pad), vw - width - pad));
  const top = Math.max(pad, Math.min(Math.floor(Number(layout?.top) || pad), vh - height - pad));
  return { left, top, width, height };
}
