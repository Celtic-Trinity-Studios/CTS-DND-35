/**
 * Socket bridge so players can deal (or undo) combat damage against GM-owned targets.
 */

import { executeApplyDamage, executeUndoDamage, pendingCombatRequests } from "../utils/combat-damage.mjs";

export function registerCombatSockets() {
  game.socket.on("system.cts-dnd-35", async (data) => {
    if (!data) return;

    if (data.type === "combatDamageResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingCombatRequests.get(data.requestId);
      if (resolve) {
        pendingCombatRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (!game.user?.isGM) return;
    if (data.gmUserId && data.gmUserId !== game.user.id) return;

    if (data.action === "combatApplyDamage") {
      const result = await executeApplyDamage({
        targetActorUuid: data.targetActorUuid,
        amount: data.amount,
        nonlethal: Boolean(data.nonlethal),
      });
      game.socket.emit("system.cts-dnd-35", {
        type: "combatDamageResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
      return;
    }

    if (data.action === "combatUndoDamage") {
      const result = await executeUndoDamage({
        targetActorUuid: data.targetActorUuid,
        undoState: data.undoState,
      });
      game.socket.emit("system.cts-dnd-35", {
        type: "combatDamageResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    }
  });
}
