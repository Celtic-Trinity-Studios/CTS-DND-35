/**
 * Open the talk window from an NPC token so players can hear what that person will say.
 */

import { TalkApp } from "../apps/talk-app.mjs";
import { isActorTalkable, shouldOpenTalkOnTokenClick } from "../utils/npc-talk.mjs";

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
  proto._onClickLeft2 = function ctsTalkOnClickLeft2(event) {
    try {
      if (shouldOpenTalkOnTokenClick(this, { isGM: Boolean(game.user?.isGM) })) {
        event?.stopPropagation?.();
        TalkApp.open(this.actor);
        return;
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Talk token double-click check failed:", err);
    }
    return original.call(this, event);
  };
  _tokenClickWrapped = true;
}

export function registerTalkHooks() {
  _wrapTokenDoubleClick();
  Hooks.on("canvasReady", () => _wrapTokenDoubleClick());

  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    if (!token?.actor || !isActorTalkable(token.actor)) return;
    if (!token.visible && !game.user?.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-talk")) return;
    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control-icon cts-hud-talk";
    btn.title = game.i18n.localize("CTSDND35.TalkOpen");
    btn.setAttribute("data-tooltip", btn.title);
    btn.innerHTML = `<i class="fas fa-comments"></i>`;
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      TalkApp.open(token.actor);
    });
    col.appendChild(btn);
  });

  Hooks.on("updateActor", (actor) => {
    if (actor?.type !== "npc") return;
    for (const app of TalkApp._instances.values()) {
      if (app.speakerUuid === actor.uuid) app.render(false);
    }
  });
}
