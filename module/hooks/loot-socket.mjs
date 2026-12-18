/**
 * Socket bridge so players can inspect and loot dead NPCs and characters
 * even when they do not own the dead actor.
 */

import {
  executeLootInspect,
  executeLootTakeAll,
  executeLootTakeCurrency,
  executeLootTakeItem,
  pendingLootRequests,
} from "../utils/loot-transactions.mjs";

const LOOT_ACTIONS = Object.freeze({
  lootInspect: executeLootInspect,
  lootTakeItem: executeLootTakeItem,
  lootTakeCurrency: executeLootTakeCurrency,
  lootTakeAll: executeLootTakeAll,
});

export function registerLootSockets() {
  game.socket.on("system.cts-dnd-35", async (data) => {
    if (!data) return;

    if (data.type === "lootResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingLootRequests.get(data.requestId);
      if (resolve) {
        pendingLootRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.type === "lootUpdated") {
      Hooks.callAll("ctsLootUpdated", data);
      return;
    }

    if (!Object.hasOwn(LOOT_ACTIONS, data.action)) return;
    const handler = LOOT_ACTIONS[data.action];

    if (!game.user?.isGM) return;
    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    if (!data.userId || !game.users?.get?.(data.userId)) {
      game.socket.emit("system.cts-dnd-35", {
        type: "lootResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result: { ok: false, error: "CTSDND35.Loot.ErrorNoPermission" },
      });
      return;
    }

    const result = await handler({
      sourceActorUuid: data.sourceActorUuid,
      targetActorUuid: data.targetActorUuid,
      itemId: data.itemId,
      quantity: data.quantity,
      currency: data.currency,
      requestingUserId: data.userId,
    });

    game.socket.emit("system.cts-dnd-35", {
      type: "lootResponse",
      requestId: data.requestId,
      targetUserId: data.userId,
      result,
    });
  });
}
