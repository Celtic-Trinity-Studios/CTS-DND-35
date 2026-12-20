/**
 * Token HUD light toggle. Uses the actor's strongest equipped light source.
 */

import {
  CARRIED_LIGHT_FLAG,
  actorHasCarriedLightOn,
  carriedLightSources,
  equippedLightSources,
  offTokenLight,
  strongestLightSource,
  tokenLightFromSource,
  tokenLightMatches,
} from "../helpers/light-sources.mjs";

const pendingLightRequests = new Map();

function notify(kind, key, data = {}) {
  const text = data && Object.keys(data).length
    ? (game.i18n?.format?.(key, data) || game.i18n?.localize?.(key) || key)
    : (game.i18n?.localize?.(key) || key);
  ui.notifications?.[kind]?.(text);
}

function actorTokens(actor) {
  if (!actor) return [];
  if (actor.isToken && actor.token) return [actor.token];
  const tokens = [];
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) {
      if (token.actorLink && token.actorId === actor.id) tokens.push(token);
    }
  }
  return tokens;
}

function desiredLightForActor(actor) {
  if (!actorHasCarriedLightOn(actor)) return offTokenLight();
  const source = strongestLightSource(equippedLightSources(actor));
  return source ? tokenLightFromSource(source) : offTokenLight();
}

export async function syncActorTokenLights(actor) {
  if (!actor) return { ok: false, error: "CTSDND35.TokenLight.NoActor" };
  if (actorHasCarriedLightOn(actor) && !equippedLightSources(actor).length) {
    try {
      await actor.update({ [`flags.cts-dnd-35.${CARRIED_LIGHT_FLAG}`]: false });
    } catch {
      /* flag clear is best-effort */
    }
  }
  const next = desiredLightForActor(actor);
  const managed = actor.getFlag?.("cts-dnd-35", "carriedLightApplied") === true;
  for (const token of actorTokens(actor)) {
    const current = token.light ?? {};
    const currentlyLit = Number(current.dim) > 0 || Number(current.bright) > 0;
    const turningOff = !(Number(next.dim) > 0 || Number(next.bright) > 0);
    if (turningOff && !managed && currentlyLit) continue;
    if (tokenLightMatches(current, next)) continue;
    try {
      await token.update({ light: next });
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not update light on token "${token.name}".`, err);
    }
  }
  const lit = Number(next.dim) > 0 || Number(next.bright) > 0;
  try {
    if (lit && !managed) await actor.update({ "flags.cts-dnd-35.carriedLightApplied": true });
    if (!lit && managed) await actor.update({ "flags.cts-dnd-35.-=carriedLightApplied": null });
  } catch {
    /* ignore flag bookkeeping failures */
  }
  return { ok: true, lit };
}

async function applyLocalToggle(actor, on) {
  await actor.update({ [`flags.cts-dnd-35.${CARRIED_LIGHT_FLAG}`]: Boolean(on) });
  return syncActorTokenLights(actor);
}

function emitLightRequest(payload) {
  return new Promise((resolve) => {
    const requestId = foundry.utils.randomID();
    pendingLightRequests.set(requestId, resolve);
    game.socket.emit("system.cts-dnd-35", {
      ...payload,
      requestId,
      userId: game.user.id,
      gmUserId: game.users?.activeGM?.id,
    });
    setTimeout(() => {
      if (!pendingLightRequests.has(requestId)) return;
      pendingLightRequests.delete(requestId);
      resolve({ ok: false, error: "CTSDND35.TokenLight.Timeout" });
    }, 8000);
  });
}

export async function setActorCarriedLight(actor, on) {
  if (!actor) return { ok: false, error: "CTSDND35.TokenLight.NoActor" };
  if (!actor.isOwner && !game.user?.isGM) {
    return { ok: false, error: "CTSDND35.TokenLight.NoPermission" };
  }
  if (on) {
    const equipped = equippedLightSources(actor);
    if (!equipped.length) {
      const carried = carriedLightSources(actor);
      return {
        ok: false,
        error: carried.length ? "CTSDND35.TokenLight.NeedEquip" : "CTSDND35.TokenLight.NoSource",
      };
    }
  }

  if (game.user?.isGM) return applyLocalToggle(actor, on);

  const gm = game.users?.activeGM;
  if (gm) {
    const result = await emitLightRequest({
      action: "tokenLightSet",
      actorUuid: actor.uuid,
      on: Boolean(on),
    });
    return result;
  }

  try {
    return await applyLocalToggle(actor, on);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not toggle carried light.", err);
    return { ok: false, error: "CTSDND35.TokenLight.Failed" };
  }
}

export async function toggleActorCarriedLight(actor) {
  const next = !actorHasCarriedLightOn(actor);
  const result = await setActorCarriedLight(actor, next);
  if (!result?.ok) {
    notify("warn", result?.error || "CTSDND35.TokenLight.Failed");
    return result;
  }
  const source = strongestLightSource(equippedLightSources(actor));
  if (next && source) {
    notify("info", "CTSDND35.TokenLight.TurnedOn", { name: source.name, bright: source.bright, dim: source.dim });
  } else if (!next) {
    notify("info", "CTSDND35.TokenLight.TurnedOff");
  }
  ui.controls?.render?.({ reset: false });
  return result;
}

async function requestActorLightSync(actor) {
  if (!actor) return;
  if (game.user?.isGM) {
    await syncActorTokenLights(actor);
    return;
  }
  if (!actor.isOwner) return;
  if (!actorHasCarriedLightOn(actor) && actor.getFlag?.("cts-dnd-35", "carriedLightApplied") !== true) return;
  const gm = game.users?.activeGM;
  if (gm) {
    await emitLightRequest({ action: "tokenLightSync", actorUuid: actor.uuid });
    return;
  }
  try {
    await syncActorTokenLights(actor);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not refresh carried light.", err);
  }
}

function hudRoot(html) {
  return html instanceof HTMLElement ? html : html?.[0] ?? null;
}

function lightButtonTitle(actor) {
  const on = actorHasCarriedLightOn(actor);
  const source = strongestLightSource(equippedLightSources(actor));
  if (on && source) {
    return game.i18n.format("CTSDND35.TokenLight.HudOn", {
      name: source.name,
      bright: source.bright,
      dim: source.dim,
    });
  }
  if (source) {
    return game.i18n.format("CTSDND35.TokenLight.HudReady", { name: source.name });
  }
  if (carriedLightSources(actor).length) return game.i18n.localize("CTSDND35.TokenLight.NeedEquip");
  return game.i18n.localize("CTSDND35.TokenLight.HudNone");
}

export function registerTokenLightSockets() {
  game.socket.on("system.cts-dnd-35", async (data) => {
    if (!data) return;

    if (data.type === "tokenLightResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingLightRequests.get(data.requestId);
      if (resolve) {
        pendingLightRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.action !== "tokenLightSet" && data.action !== "tokenLightSync") return;
    if (!game.user?.isGM) return;
    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const sender = data.userId ? game.users?.get?.(data.userId) : null;
    const actor = data.actorUuid ? await fromUuid(data.actorUuid) : null;
    const reply = (result) => {
      game.socket.emit("system.cts-dnd-35", {
        type: "tokenLightResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    };

    if (!sender || !actor || (!actor.testUserPermission?.(sender, "OWNER") && !sender.isGM)) {
      reply({ ok: false, error: "CTSDND35.TokenLight.NoPermission" });
      return;
    }

    try {
      if (data.action === "tokenLightSet") {
        if (data.on) {
          const equipped = equippedLightSources(actor);
          if (!equipped.length) {
            const carried = carriedLightSources(actor);
            reply({
              ok: false,
              error: carried.length ? "CTSDND35.TokenLight.NeedEquip" : "CTSDND35.TokenLight.NoSource",
            });
            return;
          }
        }
        reply(await applyLocalToggle(actor, data.on));
        return;
      }
      reply(await syncActorTokenLights(actor));
    } catch (err) {
      console.warn("CTS 3.5e SRD | Carried light socket failed.", err);
      reply({ ok: false, error: "CTSDND35.TokenLight.Failed" });
    }
  });
}

export function registerTokenLightHooks() {
  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    const actor = token?.actor;
    if (!actor) return;
    if (!actor.isOwner && !game.user?.isGM) return;

    const root = hudRoot(html);
    if (!root || root.querySelector(".cts-hud-token-light")) return;

    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `control-icon cts-hud-token-light${actorHasCarriedLightOn(actor) ? " active" : ""}`;
    btn.title = lightButtonTitle(actor);
    btn.setAttribute("data-tooltip", btn.title);
    btn.setAttribute("aria-label", btn.title);
    btn.innerHTML = `<i class="fas fa-lightbulb"></i>`;
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      await toggleActorCarriedLight(actor);
      hud.render?.();
    });
    col.appendChild(btn);
  });

  const refreshFromItem = (item) => {
    const actor = item?.actor ?? item?.parent;
    if (!actor || (actor.documentName && actor.documentName !== "Actor")) return;
    requestActorLightSync(actor);
  };

  Hooks.on("createItem", refreshFromItem);
  Hooks.on("deleteItem", refreshFromItem);
  Hooks.on("updateItem", (item, changes) => {
    if (
      foundry.utils.hasProperty(changes, "system.equipped")
      || foundry.utils.hasProperty(changes, "system.lightSource")
      || foundry.utils.hasProperty(changes, "name")
    ) {
      refreshFromItem(item);
    }
  });

  Hooks.on("updateActor", (actor, changes) => {
    const flags = changes?.flags?.["cts-dnd-35"];
    if (!flags) return;
    if (
      Object.prototype.hasOwnProperty.call(flags, CARRIED_LIGHT_FLAG)
      || Object.prototype.hasOwnProperty.call(flags, "carriedLightApplied")
    ) {
      if (game.user?.isGM) syncActorTokenLights(actor);
    }
  });

  Hooks.on("createToken", (tokenDoc, _options, userId) => {
    if (!game.user?.isGM) return;
    if (userId && userId !== game.user.id) return;
    const actor = tokenDoc.actor;
    if (actorHasCarriedLightOn(actor)) syncActorTokenLights(actor);
  });

  Hooks.on("canvasReady", () => {
    if (!game.user?.isGM || !canvas?.scene) return;
    const seen = new Set();
    for (const token of canvas.scene.tokens ?? []) {
      const actor = token.actor;
      if (!actor || seen.has(actor.uuid)) continue;
      seen.add(actor.uuid);
      if (actorHasCarriedLightOn(actor) || actor.getFlag?.("cts-dnd-35", "carriedLightApplied")) {
        syncActorTokenLights(actor);
      }
    }
  });
}
