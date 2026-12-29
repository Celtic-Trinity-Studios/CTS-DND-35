/**
 * Open the quest window from a quest-giver token, the way a merchant token opens a shop.
 */

import { QuestApp } from "../apps/quest-app.mjs";
import { isActorQuestGiver, shouldOpenQuestOnTokenClick } from "../utils/quest-giver.mjs";

let _tokenClickWrapped = false;

function _wrapTokenDoubleClick() {
  if (_tokenClickWrapped) return;
  const TokenCls =
    globalThis.CONFIG?.Token?.objectClass ??
    globalThis.foundry?.canvas?.placeables?.Token ??
    globalThis.Token;
  const proto = TokenCls?.prototype;
  if (!proto || typeof proto._onClickLeft2 !== "function") return;
  const original = proto._onClickLeft2;
  proto._onClickLeft2 = function ctsQuestOnClickLeft2(event) {
    try {
      if (shouldOpenQuestOnTokenClick(this, { isGM: Boolean(game.user?.isGM) })) {
        event?.stopPropagation?.();
        QuestApp.open(this.actor);
        return;
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Quest token double-click check failed:", err);
    }
    return original.call(this, event);
  };
  _tokenClickWrapped = true;
}

export function registerQuestHooks() {
  _wrapTokenDoubleClick();
  Hooks.on("canvasReady", () => _wrapTokenDoubleClick());

  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    if (!token?.actor || !isActorQuestGiver(token.actor)) return;
    if (!token.actor.isOwner && !game.user?.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-quest")) return;
    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control-icon cts-hud-quest";
    btn.title = game.i18n.localize("CTSDND35.QuestOpen");
    btn.setAttribute("data-tooltip", btn.title);
    btn.innerHTML = `<i class="fas fa-scroll"></i>`;
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      QuestApp.open(token.actor);
    });
    col.appendChild(btn);
  });

  Hooks.on("updateActor", (actor) => {
    if (actor?.type !== "npc") return;
    for (const app of QuestApp._instances.values()) {
      if (app.giverUuid === actor.uuid) app.render(false);
    }
  });
}
