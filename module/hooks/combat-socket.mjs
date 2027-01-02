/**
 * Socket bridge so players can deal (or undo) combat damage against GM-owned targets.
 */

import { executeApplyDamage, executeApplyHealing, executeUndoDamage, pendingCombatRequests } from "../utils/combat-damage.mjs";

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
    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const sender = data.userId ? game.users?.get?.(data.userId) : null;
    if (!sender) {
      game.socket.emit("system.cts-dnd-35", {
        type: "combatDamageResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result: { ok: false, error: "Unauthorized damage request." },
      });
      return;
    }

    if (data.action === "combatApplyDamage") {
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000) {
        game.socket.emit("system.cts-dnd-35", {
          type: "combatDamageResponse",
          requestId: data.requestId,
          targetUserId: data.userId,
          result: { ok: false, error: "Invalid damage amount." },
        });
        return;
      }
      const result = await executeApplyDamage({
        targetActorUuid: data.targetActorUuid,
        amount: Math.floor(amount),
        nonlethal: Boolean(data.nonlethal),
        damageType: String(data.damageType || ""),
      });
      game.socket.emit("system.cts-dnd-35", {
        type: "combatDamageResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
      return;
    }

    if (data.action === "combatApplyHealing") {
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000) {
        game.socket.emit("system.cts-dnd-35", {
          type: "combatDamageResponse",
          requestId: data.requestId,
          targetUserId: data.userId,
          result: { ok: false, error: "Invalid healing amount." },
        });
        return;
      }
      const result = await executeApplyHealing({
        targetActorUuid: data.targetActorUuid,
        amount: Math.floor(amount),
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
