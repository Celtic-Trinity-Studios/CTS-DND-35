/**
 * Place newly created player-character actors into a top-level "Party" Actor folder.
 * Creates the folder when it does not already exist.
 */

import { findActorSceneFolder } from "./actor-srd-folder.mjs";

export const PARTY_ACTOR_FOLDER_NAME = "Party";

/** @type {Promise<object | null> | null} */
let _pendingPartyFolder = null;

/**
 * Find an existing Actor folder named Party (case-insensitive), preferring a top-level folder.
 * @param {Iterable<object>} folders
 * @returns {object | null}
 */
export function findPartyActorFolder(folders) {
  return findActorSceneFolder(folders, PARTY_ACTOR_FOLDER_NAME);
}

/**
 * Return true when this newly created actor should be filed in the Party folder.
 * Actors that already have a folder, belong to a pack, or are token/embedded copies are left alone.
 * @param {object | null | undefined} actor
 * @returns {boolean}
 */
export function shouldPlaceCharacterInPartyFolder(actor) {
  if (!actor || actor.type !== "character") return false;
  if (actor.pack || actor.isEmbedded || actor.isToken) return false;
  if (actor.folder) return false;
  return true;
}

/**
 * Return true when this client is the active GM and should own Party-folder maintenance.
 * @param {{ isGM?: boolean, id?: string } | null | undefined} user
 * @param {{ id?: string } | null | undefined} activeGm
 * @returns {boolean}
 */
export function isPartyFolderMaintainer(user, activeGm = null) {
  if (!user?.isGM) return false;
  if (activeGm?.id && user.id && activeGm.id !== user.id) return false;
  return true;
}

/**
 * Find or create the Party Actor folder, deduplicating concurrent creations.
 * @returns {Promise<object | null>}
 */
export async function ensurePartyActorFolder() {
  const existing = findPartyActorFolder(game.folders ?? []);
  if (existing) return existing;
  if (_pendingPartyFolder) return _pendingPartyFolder;

  const pending = (async () => {
    try {
      const again = findPartyActorFolder(game.folders ?? []);
      if (again) return again;
      return await Folder.create({
        name: PARTY_ACTOR_FOLDER_NAME,
        type: "Actor",
        sorting: "a",
      });
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not create Actor folder "${PARTY_ACTOR_FOLDER_NAME}":`, err);
      return null;
    } finally {
      _pendingPartyFolder = null;
    }
  })();

  _pendingPartyFolder = pending;
  return pending;
}

/**
 * Move a newly created character actor into the Party folder when it has no folder yet.
 * @param {object | null | undefined} actor
 * @returns {Promise<boolean>}
 */
export async function placeCharacterInPartyFolder(actor) {
  if (!shouldPlaceCharacterInPartyFolder(actor)) return false;

  const folder = await ensurePartyActorFolder();
  if (!folder?.id || actor.folder) return false;

  try {
    await actor.update({ folder: folder.id });
    return true;
  } catch (err) {
    console.warn(
      `CTS 3.5e SRD | Could not move "${actor.name}" into folder "${PARTY_ACTOR_FOLDER_NAME}":`,
      err,
    );
    return false;
  }
}

export function registerActorPartyFolderHooks() {
  Hooks.on("createActor", async (actor) => {
    if (!isPartyFolderMaintainer(game.user, game.users?.activeGM ?? null)) return;
    await placeCharacterInPartyFolder(actor);
  });
}
