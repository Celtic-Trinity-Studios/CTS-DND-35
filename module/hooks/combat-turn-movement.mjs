/**
 * Enforce the optional combat-turn movement lock for player token moves.
 */

import {
  canUserMoveToken,
  isCombatTurnMovementRestricted,
  updateMovesToken,
} from "../helpers/combat-turn-movement.mjs";

let lastBlockedNotifyAt = 0;
let dragPatched = false;

function localize(key, fallback) {
  try {
    const value = game.i18n?.localize?.(key);
    if (value && value !== key) return value;
  } catch {
    /* ignore */
  }
  return fallback;
}

function notifyBlocked() {
  const now = Date.now();
  if (now - lastBlockedNotifyAt < 2000) return;
  lastBlockedNotifyAt = now;
  ui.notifications?.warn(
    localize(
      "CTSDND35.CombatTurnMovement.Blocked",
      "You can only move your token on your turn during combat.",
    ),
  );
}

function currentUser() {
  return globalThis.game?.user ?? null;
}

function userFromId(userId) {
  if (userId && globalThis.game?.users?.get) {
    return game.users.get(userId) ?? currentUser();
  }
  return currentUser();
}

function movementAllowed(tokenDoc, user = currentUser()) {
  return canUserMoveToken({
    user,
    tokenDoc,
    combats: globalThis.game?.combats ?? null,
    combat: globalThis.game?.combat ?? null,
    settingEnabled: isCombatTurnMovementRestricted(),
  });
}

function tokenDocumentFromPlaceable(token) {
  return token?.document ?? token ?? null;
}

function blockIfNeeded(tokenDoc, user, { notify = true } = {}) {
  if (movementAllowed(tokenDoc, user)) return false;
  if (notify) notifyBlocked();
  return true;
}

function patchTokenDrag() {
  if (dragPatched) return;
  const TokenClass =
    globalThis.foundry?.canvas?.placeables?.Token
    ?? globalThis.CONFIG?.Token?.objectClass
    ?? globalThis.Token
    ?? null;
  const proto = TokenClass?.prototype;
  if (!proto || typeof proto._canDrag !== "function") return;

  const original = proto._canDrag;
  proto._canDrag = function ctsCombatTurnCanDrag(user, event) {
    if (!original.call(this, user, event)) return false;
    if (blockIfNeeded(tokenDocumentFromPlaceable(this), user ?? currentUser())) return false;
    return true;
  };
  dragPatched = true;
}

export function registerCombatTurnMovementHooks() {
  patchTokenDrag();
  Hooks.once("canvasInit", () => patchTokenDrag());
  Hooks.once("ready", () => patchTokenDrag());

  Hooks.on("preMoveToken", (tokenDoc) => {
    if (blockIfNeeded(tokenDoc, currentUser())) return false;
  });

  Hooks.on("preUpdateToken", (tokenDoc, changes, _options, userId) => {
    if (!updateMovesToken(changes)) return;
    if (blockIfNeeded(tokenDoc, userFromId(userId))) return false;
  });
}
