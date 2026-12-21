/**
 * Combat-turn movement lock: when enabled, players in a started combat
 * may move tokens only while they own the current combatant.
 * Pure helpers stay free of Foundry globals so they can be unit-tested.
 */

export const COMBAT_TURN_MOVEMENT_SETTING = "restrictMovementToCombatTurn";

const OWNER_LEVEL = 3;
const POSITION_KEYS = Object.freeze(["x", "y", "elevation", "level"]);

function userIdOf(value) {
  if (!value) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  return String(value.id ?? "");
}

function asList(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (Array.isArray(collection.contents)) return collection.contents;
  if (typeof collection[Symbol.iterator] === "function") return Array.from(collection);
  if (typeof collection.values === "function") return Array.from(collection.values());
  return [];
}

/**
 * @param {Combat | object | null | undefined} combat
 * @returns {string | null}
 */
export function combatSceneId(combat) {
  const scene = combat?.scene;
  if (!scene) {
    const raw = combat?.sceneId;
    return raw ? String(raw) : null;
  }
  if (typeof scene === "string") return scene;
  return scene.id ? String(scene.id) : null;
}

/**
 * @param {TokenDocument | object | null | undefined} tokenDoc
 * @returns {string | null}
 */
export function tokenSceneId(tokenDoc) {
  const parentId = tokenDoc?.parent?.id ?? tokenDoc?.scene?.id ?? tokenDoc?.sceneId;
  return parentId ? String(parentId) : null;
}

/**
 * @param {Combat | object | null | undefined} combat
 * @param {string | null | undefined} sceneId
 * @returns {boolean}
 */
export function combatAppliesToScene(combat, sceneId) {
  if (!combat?.started) return false;
  const combatScene = combatSceneId(combat);
  if (!combatScene || !sceneId) return true;
  return combatScene === String(sceneId);
}

/**
 * Prefer a started combat on the token's scene. Falls back to `game.combat`.
 * @param {Iterable<Combat> | Combat[] | object | null | undefined} combats
 * @param {string | null | undefined} sceneId
 * @param {Combat | object | null | undefined} [fallbackCombat]
 * @returns {Combat | object | null}
 */
export function findActiveCombatForScene(combats, sceneId, fallbackCombat = null) {
  const started = asList(combats).filter((combat) => combatAppliesToScene(combat, sceneId));
  const active = started.find((combat) => combat.active) ?? started[0] ?? null;
  if (active) return active;
  if (fallbackCombat && combatAppliesToScene(fallbackCombat, sceneId)) return fallbackCombat;
  return null;
}

/**
 * @param {User | object | null | undefined} user
 * @param {Combatant | object | null | undefined} combatant
 * @returns {boolean}
 */
export function playerControlsCombatant(user, combatant) {
  if (!user?.id || !combatant) return false;
  const players = asList(combatant.players);
  if (players.some((player) => userIdOf(player) === user.id)) return true;

  const actor = combatant.actor;
  if (typeof actor?.testUserPermission === "function") {
    try {
      if (actor.testUserPermission(user, "OWNER") || actor.testUserPermission(user, OWNER_LEVEL)) {
        return true;
      }
    } catch {
      /* ignore permission probe failures in tests / partial mocks */
    }
  }

  const ownership = actor?.ownership ?? combatant.actorOwnership;
  if (ownership && typeof ownership === "object") {
    const specific = Number(ownership[user.id]);
    if (Number.isFinite(specific)) return specific >= OWNER_LEVEL;
    return Number(ownership.default) >= OWNER_LEVEL;
  }
  return false;
}

/**
 * @param {User | object | null | undefined} user
 * @param {Combat | object | null | undefined} combat
 * @returns {boolean}
 */
export function playerIsInCombat(user, combat) {
  return asList(combat?.combatants).some((combatant) => playerControlsCombatant(user, combatant));
}

/**
 * Whether a user may change a token's position right now.
 * GMs are never restricted. Players outside the encounter stay free.
 *
 * @param {object} [opts]
 * @param {User | object | null} [opts.user]
 * @param {TokenDocument | object | null} [opts.tokenDoc]
 * @param {Iterable<Combat> | Combat[] | object | null} [opts.combats]
 * @param {Combat | object | null} [opts.combat]
 * @param {boolean} [opts.settingEnabled]
 * @returns {boolean}
 */
export function canUserMoveToken({
  user = null,
  tokenDoc = null,
  combats = null,
  combat = null,
  settingEnabled = true,
} = {}) {
  if (settingEnabled === false) return true;
  if (!user || user.isGM) return true;
  if (!tokenDoc) return true;

  const active = findActiveCombatForScene(combats, tokenSceneId(tokenDoc), combat);
  if (!active) return true;
  if (!playerIsInCombat(user, active)) return true;
  return playerControlsCombatant(user, active.combatant);
}

/**
 * True when a TokenDocument update would change map position, elevation, or level.
 * @param {object | null | undefined} changes
 * @returns {boolean}
 */
export function updateMovesToken(changes) {
  if (!changes || typeof changes !== "object") return false;
  return POSITION_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key));
}

/**
 * @param {() => boolean} [readSetting]
 * @returns {boolean}
 */
export function isCombatTurnMovementRestricted(readSetting) {
  try {
    if (typeof readSetting === "function") return readSetting() !== false;
    return globalThis.game?.settings?.get?.("cts-dnd-35", COMBAT_TURN_MOVEMENT_SETTING) !== false;
  } catch {
    return true;
  }
}
