/**
 * Push one faction item's trade fields to every matching embedded copy on all world actors
 * and unlinked synthetic scene token actors, then sync actor group strings.
 * Matching uses compendium/source UUIDs when present, then same name (case-insensitive).
 */

import {
  findWorldMasterFaction,
  getFactionSourceUuids,
  normalizeFactionName,
  syncActorGroupsFromFactionItems,
} from "./faction-groups.mjs";
import { refreshActorDirectoryFactionFilters } from "../hooks/actor-faction-groups.mjs";
import { beginFactionBulkPush, endFactionBulkPush } from "./faction-bulk-push-guard.mjs";

function _mergeSystem(baseSystem, patch) {
  const cloneFn = globalThis.foundry?.utils?.deepClone;
  const mergeFn = globalThis.foundry?.utils?.mergeObject;
  const base = cloneFn ? cloneFn(baseSystem ?? {}) : { ...(baseSystem ?? {}) };
  return mergeFn ? mergeFn(base, patch) : { ...base, ...patch };
}

/**
 * Collect every world actor plus every unlinked synthetic token actor across all scenes (and canvas),
 * deduplicated by UUID (falling back to object identity).
 */
export function collectAllWorldAndTokenActors({
  actors = globalThis.game?.actors,
  scenes = globalThis.game?.scenes,
  canvasTokens = globalThis.canvas?.tokens?.placeables,
} = {}) {
  const seenUuids = new Set();
  const seenObjs = new Set();
  const out = [];
  const add = (actor) => {
    if (!actor || seenObjs.has(actor)) return;
    if (actor.uuid && seenUuids.has(actor.uuid)) return;
    seenObjs.add(actor);
    if (actor.uuid) seenUuids.add(actor.uuid);
    out.push(actor);
  };

  for (const actor of actors ?? []) add(actor);
  for (const scene of scenes ?? []) {
    for (const tokenDoc of scene?.tokens ?? []) {
      if (tokenDoc && !tokenDoc.actorLink && tokenDoc.actor) add(tokenDoc.actor);
    }
  }
  for (const placeable of canvasTokens ?? []) {
    const doc = placeable?.document ?? placeable;
    const actor = placeable?.actor ?? doc?.actor;
    if (doc && !doc.actorLink && actor) add(actor);
  }
  return out;
}

/**
 * @param {foundry.documents.Item} embed
 * @param {foundry.documents.Item} masterDoc
 * @param {string} [snapshotName] name from the sheet form (may differ from saved doc)
 * @param {string} [previousName] name prior to the update (for matching renamed factions without sourceId)
 */
export function embeddedFactionMatchesMaster(embed, masterDoc, snapshotName, previousName) {
  if (!embed || embed.type !== "faction" || !masterDoc || masterDoc.type !== "faction") return false;
  if (embed.uuid && masterDoc.uuid && embed.uuid === masterDoc.uuid) return false;
  const mu = masterDoc.uuid;
  const embedSources = getFactionSourceUuids(embed);
  if (mu && embedSources.includes(mu)) return true;

  const masterSources = getFactionSourceUuids(masterDoc);
  if (embed.uuid && masterSources.includes(embed.uuid)) return true;
  if (masterSources.length && embedSources.some((s) => masterSources.includes(s))) return true;

  const en = normalizeFactionName(embed.name);
  if (!en) return false;
  const candidates = [snapshotName, masterDoc.name, previousName];
  return candidates.some((c) => c && normalizeFactionName(c) === en);
}

function _factionFieldsMatch(item, { name, img, gearPct, description }) {
  if ((item?.name ?? "") !== name) return false;
  if ((item?.img ?? "") !== img) return false;
  const curPct = Number(item?.system?.gearPct);
  if ((Number.isFinite(curPct) ? curPct : 0) !== gearPct) return false;
  if ((item?.system?.description ?? "") !== description) return false;
  return true;
}

/**
 * Check whether an actor already carries an embedded copy of `masterDoc` (or its canonical world faction).
 */
export function actorHasFaction(actor, masterDoc, { worldItems = globalThis.game?.items } = {}) {
  if (!actor || !masterDoc || masterDoc.type !== "faction") return false;
  const canonical = masterDoc.parent ? (findWorldMasterFaction(masterDoc, worldItems) ?? masterDoc) : masterDoc;
  for (const it of actor.items ?? []) {
    if (it.type !== "faction") continue;
    if (it.uuid && canonical.uuid && it.uuid === canonical.uuid) return true;
    if (embeddedFactionMatchesMaster(it, canonical)) return true;
    if (canonical !== masterDoc && embeddedFactionMatchesMaster(it, masterDoc)) return true;
  }
  return false;
}

/**
 * Add an actor to a faction by creating an embedded copy linked to the canonical world faction UUID.
 * @returns {Promise<{ added: boolean }>}
 */
export async function addActorToFaction(actor, masterDoc, { worldItems = globalThis.game?.items } = {}) {
  if (!actor || !masterDoc || masterDoc.type !== "faction") return { added: false };
  const canonical = masterDoc.parent ? (findWorldMasterFaction(masterDoc, worldItems) ?? masterDoc) : masterDoc;
  if (actorHasFaction(actor, canonical, { worldItems })) return { added: false };
  const raw = typeof canonical.toObject === "function" ? canonical.toObject() : _mergeSystem(canonical, {});
  delete raw._id;
  delete raw.id;
  delete raw.folder;
  delete raw.sort;
  delete raw.ownership;
  delete raw._stats;
  if (Array.isArray(raw.effects)) {
    raw.effects = raw.effects.map((effect) => {
      const copy = { ...effect };
      delete copy._id;
      delete copy.id;
      return copy;
    });
  }
  if (canonical.uuid) {
    raw.flags = _mergeSystem(raw.flags, {
      core: _mergeSystem(raw.flags?.core, { sourceId: canonical.uuid }),
    });
  }
  await actor.createEmbeddedDocuments("Item", [raw]);
  return { added: true };
}

/**
 * Remove all embedded copies matching `masterDoc` (or its canonical world faction) from an actor.
 * @returns {Promise<{ removed: number }>}
 */
export async function removeActorFromFaction(actor, masterDoc, { worldItems = globalThis.game?.items } = {}) {
  if (!actor || !masterDoc || masterDoc.type !== "faction") return { removed: 0 };
  const canonical = masterDoc.parent ? (findWorldMasterFaction(masterDoc, worldItems) ?? masterDoc) : masterDoc;
  const ids = [];
  for (const it of actor.items ?? []) {
    if (it.type !== "faction") continue;
    const matches =
      (it.uuid && canonical.uuid && it.uuid === canonical.uuid) ||
      embeddedFactionMatchesMaster(it, canonical) ||
      (canonical !== masterDoc && embeddedFactionMatchesMaster(it, masterDoc));
    if (matches && it.id) ids.push(it.id);
  }
  if (!ids.length) return { removed: 0 };
  await actor.deleteEmbeddedDocuments("Item", ids);
  return { removed: ids.length };
}

/**
 * Redraw every open CTS actor sheet (world actors and unlinked token actors), open faction item sheet,
 * and open merchant shop.
 * @returns {Promise<number>} number of actor sheets redrawn
 */
export async function redrawOpenFactionSheets() {
  const apps = new Set();
  for (const win of Object.values(globalThis.ui?.windows ?? {})) {
    if (win) apps.add(win);
  }
  for (const app of globalThis.foundry?.applications?.instances?.values?.() ?? []) {
    if (app) apps.add(app);
  }

  let sheetsRedrawn = 0;
  for (const app of apps) {
    if (!app?.rendered) continue;
    const ctorName = app.constructor?.name;
    const isActorSheet =
      ctorName === "CTSDND35ActorSheet" ||
      (app.document?.documentName === "Actor" && app.options?.classes?.includes?.("cts-dnd-35"));
    const isFactionItemSheet =
      (ctorName === "CTSDND35ItemSheet" || app.document?.documentName === "Item") &&
      (app.item?.type === "faction" || app.document?.type === "faction");
    const isMerchantApp = ctorName === "MerchantApp";
    if (!isActorSheet && !isFactionItemSheet && !isMerchantApp) continue;
    try {
      await app.render(false);
      if (isActorSheet) sheetsRedrawn++;
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Failed to redraw ${ctorName}:`, err);
    }
  }
  return sheetsRedrawn;
}

/**
 * Persist master item, mirror to all other matching faction items on every world actor and unlinked scene token
 * (plus the linked world faction item if `masterDoc` is embedded), sync `details.groups`, refresh filters.
 * @param {foundry.documents.Item} masterDoc
 * @param {object} [snapshot]
 * @param {{ skipMasterUpdate?: boolean; previousName?: string; worldItems?: Iterable<any>; actors?: Iterable<any>; scenes?: Iterable<any>; canvasTokens?: Iterable<any> }} [options]
 * @returns {Promise<{ embeddedUpdated: number; actorsTotal: number }>}
 */
export async function propagateFactionSnapshotToAllActors(masterDoc, snapshot = {}, options = {}) {
  beginFactionBulkPush();
  try {
    const previousName = options.previousName ?? masterDoc.name;
    const name = snapshot.name ?? masterDoc.name;
    const img = snapshot.img ?? masterDoc.img;
    const gearPct = Number(snapshot.system?.gearPct ?? masterDoc.system?.gearPct ?? 0);
    const safePct = Number.isFinite(gearPct) ? gearPct : 0;
    const description = snapshot.system?.description ?? masterDoc.system?.description ?? "";
    const target = { name, img, gearPct: safePct, description };

    if (!options.skipMasterUpdate && !_factionFieldsMatch(masterDoc, target)) {
      const mergedSystem = _mergeSystem(masterDoc.system, {
        gearPct: safePct,
        description,
      });
      try {
        await masterDoc.update({ name, img, system: mergedSystem });
      } catch (err) {
        console.warn("CTS 3.5e SRD | Faction refresh could not update this faction item document:", err);
      }
    }

    // If an embedded faction copy was edited directly, keep its canonical world faction item in sync.
    const worldItems = options.worldItems ?? globalThis.game?.items;
    if (masterDoc.parent) {
      const worldMaster =
        findWorldMasterFaction(masterDoc, worldItems) ??
        (previousName && previousName !== masterDoc.name
          ? findWorldMasterFaction({ ...masterDoc, type: "faction", name: previousName }, worldItems)
          : null);
      if (worldMaster && worldMaster.uuid !== masterDoc.uuid && !_factionFieldsMatch(worldMaster, target)) {
        try {
          await worldMaster.update({
            name,
            img,
            system: _mergeSystem(worldMaster.system, { gearPct: safePct, description }),
          });
        } catch (err) {
          console.warn(`CTS 3.5e SRD | Faction propagation failed for world item ${worldMaster.name}:`, err);
        }
      }
    }

    const allActors = collectAllWorldAndTokenActors({
      actors: options.actors,
      scenes: options.scenes,
      canvasTokens: options.canvasTokens,
    });

    let embeddedUpdated = 0;
    const touchedActors = [];
    for (const actor of allActors) {
      const batch = [];
      for (const it of actor.items ?? []) {
        if (!embeddedFactionMatchesMaster(it, masterDoc, name, previousName)) continue;
        if (_factionFieldsMatch(it, target)) continue;
        batch.push({
          _id: it.id,
          name,
          img,
          system: _mergeSystem(it.system, {
            gearPct: safePct,
            description,
          }),
        });
      }
      if (batch.length) {
        try {
          await actor.updateEmbeddedDocuments("Item", batch);
          embeddedUpdated += batch.length;
          touchedActors.push(actor);
        } catch (err) {
          console.warn(`CTS 3.5e SRD | Faction propagation failed for actor ${actor.name}:`, err);
        }
      }
    }

    for (const actor of touchedActors) {
      try {
        await syncActorGroupsFromFactionItems(actor);
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Faction group sync failed for actor ${actor.name}:`, err);
      }
    }

    refreshActorDirectoryFactionFilters();

    return { embeddedUpdated, actorsTotal: allActors.length };
  } finally {
    endFactionBulkPush();
  }
}
