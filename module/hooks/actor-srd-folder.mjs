/**
 * Place newly imported SRD NPC actors into an Actor directory folder named after the current scene.
 */

const SRD_ACTOR_SOURCE_RE = /^Compendium\.cts-dnd-35\.srd-/i;

/** @type {Map<string, Promise<object | null>>} */
const _pendingSceneFolders = new Map();

/**
 * Return true if the compendium UUID points to one of this system's SRD compendiums.
 * @param {string | null | undefined} sourceUuid
 * @returns {boolean}
 */
export function isSrdCompendiumActorSource(sourceUuid) {
  return SRD_ACTOR_SOURCE_RE.test(String(sourceUuid ?? "").trim());
}

/**
 * Find an existing Actor folder matching `sceneName` (case-insensitive), preferring top-level folders.
 * @param {Iterable<object>} folders
 * @param {string} sceneName
 * @returns {object | null}
 */
export function findActorSceneFolder(folders, sceneName) {
  const want = String(sceneName ?? "").trim().toLowerCase();
  if (!want || !folders) return null;
  const list = [...folders];
  return (
    list.find((f) => f?.type === "Actor" && !f.folder && String(f.name ?? "").trim().toLowerCase() === want) ??
    list.find((f) => f?.type === "Actor" && String(f.name ?? "").trim().toLowerCase() === want) ??
    null
  );
}

/**
 * Find or create the Actor folder for `sceneName`, deduplicating concurrent creations.
 * @param {string} sceneName
 * @returns {Promise<object | null>}
 */
async function _ensureSceneActorFolder(sceneName) {
  const clean = String(sceneName ?? "").trim();
  if (!clean) return null;

  const existing = findActorSceneFolder(game.folders ?? [], clean);
  if (existing) return existing;

  const key = clean.toLowerCase();
  if (_pendingSceneFolders.has(key)) return _pendingSceneFolders.get(key);

  const pending = (async () => {
    try {
      const again = findActorSceneFolder(game.folders ?? [], clean);
      if (again) return again;
      return await Folder.create({
        name: clean,
        type: "Actor",
        sorting: "a",
      });
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not create Actor folder for scene "${clean}":`, err);
      return null;
    } finally {
      _pendingSceneFolders.delete(key);
    }
  })();

  _pendingSceneFolders.set(key, pending);
  return pending;
}

export function registerActorSrdFolderHooks() {
  Hooks.on("createActor", async (actor, _options, userId) => {
    if (userId !== game.user?.id) return;
    if (!game.user?.isGM) return;
    if (!actor || actor.type !== "npc") return;
    if (actor.pack || actor.isEmbedded || actor.isToken) return;
    if (actor.folder) return;

    let enabled = true;
    try {
      enabled = game.settings.get("cts-dnd-35", "organizeSrdNpcsByScene") !== false;
    } catch {
      enabled = true;
    }
    if (!enabled) return;

    const source = actor._stats?.compendiumSource ?? actor.flags?.core?.sourceId ?? "";
    if (!isSrdCompendiumActorSource(source)) return;

    const scene = canvas?.scene ?? game.scenes?.active ?? null;
    const sceneName = String(scene?.name ?? "").trim();
    if (!sceneName) return;

    const folder = await _ensureSceneActorFolder(sceneName);
    if (!folder?.id || actor.folder) return;

    try {
      await actor.update({ folder: folder.id });
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not move "${actor.name}" into folder "${sceneName}":`, err);
    }
  });
}
