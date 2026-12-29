/**
 * Socket bridge so players can accept quests on a GM-owned NPC.
 */

import { QuestApp, executeQuestAction } from "../apps/quest-app.mjs";

export function registerQuestSockets() {
  game.socket.on("system.cts-dnd-35", async (data) => {
    if (!data) return;

    if (data.type === "questResponse" && data.targetUserId === game.user?.id) {
      const resolve = QuestApp._pending.get(data.requestId);
      if (resolve) {
        QuestApp._pending.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (!game.user?.isGM) return;
    if (data.action !== "questAction") return;
    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const requester = game.users?.get?.(data.userId);
    let result = { ok: false, error: "CTSDND35.QuestErrorNoPermission" };
    if (requester) {
      const payload = { ...(data.payload || {}) };
      if (payload.action === "complete" || payload.action === "reopen") {
        result = { ok: false, error: "CTSDND35.QuestErrorGmOnly" };
      } else {
        const adventurer = payload.adventurerUuid ? await fromUuid(payload.adventurerUuid).catch(() => null) : null;
        const actor = adventurer?.documentName === "Token" ? adventurer.actor : adventurer;
        if (actor?.type === "character" && (actor.testUserPermission?.(requester, "OWNER") || requester.isGM)) {
          result = await executeQuestAction(payload);
        }
      }
    }

    game.socket.emit("system.cts-dnd-35", {
      type: "questResponse",
      requestId: data.requestId,
      result,
      targetUserId: data.userId,
    });
  });
}
