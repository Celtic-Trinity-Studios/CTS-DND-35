/**
 * Faction relations: how members of one faction price goods for members of another.
 * Stored on the world Faction item at flags["cts-dnd-35"].factionRelations:
 *   { enabled: true, samePct: -10, relations: [{ name, uuid, pct }] }
 * Negative percentages are discounts, positive percentages are markups.
 */

import { findWorldMasterFaction, normalizeFactionName } from "./faction-groups.mjs";

export const FACTION_RELATIONS_SCOPE = "cts-dnd-35";
export const FACTION_RELATIONS_FLAG = "factionRelations";
export const FACTION_RELATIONS_PATH = `flags.${FACTION_RELATIONS_SCOPE}.${FACTION_RELATIONS_FLAG}`;
/** Marks per-actor race rows that only stood in for faction relations on older versions. */
export const LEGACY_RELATION_ROW_NOTE = "Racial faction relation";

const _num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function normalizeFactionRelations(raw) {
  const seen = new Set();
  const relations = [];
  const list = Array.isArray(raw?.relations) ? raw.relations : Object.values(raw?.relations ?? {});
  for (const row of list) {
    const name = String(row?.name ?? "").trim();
    const uuid = String(row?.uuid ?? "").trim();
    const key = normalizeFactionName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    relations.push({ name, uuid, pct: _num(row?.pct) });
  }
  return { enabled: raw?.enabled === true, samePct: _num(raw?.samePct), relations };
}

export function readFactionRelations(item) {
  return normalizeFactionRelations(item?.flags?.[FACTION_RELATIONS_SCOPE]?.[FACTION_RELATIONS_FLAG]);
}

export function hasFactionRelations(item) {
  return item?.flags?.[FACTION_RELATIONS_SCOPE]?.[FACTION_RELATIONS_FLAG]?.enabled === true;
}

export function isLegacyRelationRow(row) {
  return String(row?.notes ?? "").trim() === LEGACY_RELATION_ROW_NOTE;
}

export function describeRelationPct(pct) {
  const n = _num(pct);
  if (n <= -10) return "Own people";
  if (n <= -7) return "Close kin";
  if (n <= -4) return "Friendly";
  if (n < 0) return "Cordial";
  if (n === 0) return "Neutral";
  if (n < 10) return "Wary";
  if (n < 15) return "Distrustful";
  if (n < 20) return "Hostile";
  return "Hated";
}

function _worldFactions(worldItems) {
  const out = [];
  for (const w of worldItems ?? []) if (w?.type === "faction") out.push(w);
  return out;
}

function _entry(item, worldFactions) {
  const src = findWorldMasterFaction(item, worldFactions) ?? item;
  return {
    name: String(src?.name ?? item?.name ?? ""),
    uuid: String(src?.uuid ?? ""),
    data: readFactionRelations(src),
  };
}

/**
 * Factions that count for an actor in relation pricing.
 * An actor with no relational faction falls back to the world faction named after its Race field.
 */
export function actorRelationFactions(actor, worldItems = globalThis.game?.items) {
  if (!actor) return [];
  const worldFactions = _worldFactions(worldItems);
  const out = [];
  const seen = new Set();
  for (const item of actor.items ?? []) {
    if (item?.type !== "faction") continue;
    const entry = _entry(item, worldFactions);
    const key = normalizeFactionName(entry.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  if (!out.some((e) => e.data.enabled)) {
    const race = normalizeFactionName(actor.system?.details?.race);
    const match = race && worldFactions.find((w) => hasFactionRelations(w) && normalizeFactionName(w.name) === race);
    if (match) out.push(_entry(match, worldFactions));
  }
  return out;
}

function _same(a, b) {
  if (a.uuid && b.uuid && a.uuid === b.uuid) return true;
  const key = normalizeFactionName(a.name);
  return Boolean(key) && key === normalizeFactionName(b.name);
}

function _findRelation(relations, target) {
  return (
    (target.uuid && relations.find((r) => r.uuid && r.uuid === target.uuid)) ||
    relations.find((r) => normalizeFactionName(r.name) === normalizeFactionName(target.name)) ||
    null
  );
}

/** Price % that `merchant`'s relational factions apply to `customer`. */
export function computeFactionRelationPct(customer, merchant, worldItems = globalThis.game?.items) {
  if (!customer || !merchant) return 0;
  const worldFactions = _worldFactions(worldItems);
  const hosts = actorRelationFactions(merchant, worldFactions).filter((e) => e.data.enabled);
  if (!hosts.length) return 0;
  const guests = actorRelationFactions(customer, worldFactions);
  let total = 0;
  for (const host of hosts) {
    for (const guest of guests) {
      if (_same(host, guest)) total += host.data.samePct;
      else total += _findRelation(host.data.relations, guest)?.pct ?? 0;
    }
  }
  return total;
}

export function actorHasRelationFaction(actor, worldItems = globalThis.game?.items) {
  return actorRelationFactions(actor, worldItems).some((e) => e.data.enabled);
}
