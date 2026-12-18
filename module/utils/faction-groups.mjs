/** Shared parsing for system.details.groups (comma / semicolon / newline). */

export function parseGroupTokens(raw) {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeGroupsForSave(tokens) {
  const seen = new Set();
  const out = [];
  for (const t of tokens) {
    const k = t.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(t.trim());
  }
  return out.join(", ");
}

export function normalizeGroupsFromRaw(stringValue) {
  return normalizeGroupsForSave(parseGroupTokens(stringValue));
}

export function normalizeFactionName(s) {
  return String(s ?? "").trim().toLowerCase();
}

/** Source UUIDs linking an embedded faction item back to a world/compendium master. */
export function getFactionSourceUuids(item) {
  const out = [];
  const push = (v) => {
    const s = String(v ?? "").trim();
    if (s && !out.includes(s)) out.push(s);
  };
  push(item?.getFlag?.("core", "sourceId") ?? item?.flags?.core?.sourceId);
  push(item?.getFlag?.("core", "duplicateSource") ?? item?.flags?.core?.duplicateSource);
  push(item?._stats?.compendiumSource);
  return out;
}

/**
 * Find the canonical world Faction item matching an embedded faction copy (or plain `toObject()` snapshot).
 * Matches by source UUID first, then by case-insensitive display name.
 */
export function findWorldMasterFaction(item, worldItems = globalThis.game?.items) {
  if (!item || item.type !== "faction" || !worldItems) return null;
  const worldFactions = [];
  for (const w of worldItems) {
    if (w?.type === "faction") worldFactions.push(w);
  }
  if (!worldFactions.length) return null;

  if (item.uuid) {
    const self = worldFactions.find((w) => w.uuid === item.uuid);
    if (self) return self;
  }

  const sources = getFactionSourceUuids(item);
  if (sources.length) {
    const byUuid = worldFactions.find((w) => w.uuid && sources.includes(w.uuid));
    if (byUuid) return byUuid;
  }

  const norm = normalizeFactionName(item.name);
  if (!norm) return null;
  return worldFactions.find((w) => normalizeFactionName(w.name) === norm) ?? null;
}

/**
 * Resolve live effective faction fields, preferring the matching world Faction item when one exists.
 */
export function resolveEffectiveFaction(item, worldItems = globalThis.game?.items) {
  const master = findWorldMasterFaction(item, worldItems);
  const src = master ?? item;
  const rawPct = Number(src?.system?.gearPct);
  return {
    master,
    name: src?.name ?? item?.name ?? "",
    img: src?.img ?? item?.img ?? "",
    gearPct: Number.isFinite(rawPct) ? rawPct : 0,
    description: src?.system?.description ?? item?.system?.description ?? "",
  };
}

/** Labels used for actor sidebar filters (faction items, legacy string, old affiliation rows). */
export function actorFactionFilterTokens(actor) {
  const set = new Set();
  for (const item of actor?.items ?? []) {
    if (item.type === "faction") {
      const n = String(resolveEffectiveFaction(item).name ?? "").trim();
      if (n) set.add(n);
    }
  }
  for (const t of parseGroupTokens(actor?.system?.details?.groups)) set.add(t);
  for (const row of actor?.system?.details?.factionAffiliations ?? []) {
    const n = String(row?.name ?? "").trim();
    if (n) set.add(n);
  }
  return [...set];
}

/** Keeps `system.details.groups` aligned with embedded faction item names (comma-separated). */
export async function syncActorGroupsFromFactionItems(actor) {
  if (!actor?.id || (!actor.isOwner && !game.user?.isGM)) return;
  const names = actor.items
    .filter((i) => i.type === "faction")
    .map((i) => String(resolveEffectiveFaction(i).name ?? "").trim())
    .filter(Boolean);
  const joined = names.join(", ");
  const cur = actor.system?.details?.groups ?? "";
  if (cur !== joined) await actor.update({ "system.details.groups": joined });
}
