/**
 * User Configuration customizations & player character creation:
 *  - Removes the "Player Pronouns" field from Foundry's User Configuration sheet.
 *  - Optionally ensures Players & Trusted Players have `ACTOR_CREATE` permission.
 *  - Adds a "Create Character" button inside User Configuration that creates a
 *    `character` Actor, assigns it to the user, updates the form select in place,
 *    and opens the Character Wizard.
 */

const SYSTEM_ID = "cts-dnd-35";
const SOCKET_NAME = `system.${SYSTEM_ID}`;
const SETTING_KEY = "allowPlayerCharacterCreation";
const SOCKET_TIMEOUT_MS = 10000;

/** @type {Map<string, (result: object) => void>} */
const pendingCreateRequests = new Map();

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function format(key, data, fallback) {
  try {
    const v = game.i18n?.format?.(key, data);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function resolveRoot(app, html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  if (app?.element instanceof HTMLElement) return app.element;
  if (app?.element?.[0] instanceof HTMLElement) return app.element[0];
  return null;
}

/**
 * Return true if the rendered application/element corresponds to Foundry's UserConfig.
 * @param {object | null | undefined} app
 * @param {HTMLElement | null | undefined} root
 * @returns {boolean}
 */
export function isUserConfigApp(app, root) {
  const ctorName = app?.constructor?.name ?? "";
  if (ctorName === "UserConfig") return true;
  if (app?.documentName === "User" || app?.document?.documentName === "User") return true;
  const appId = String(app?.id ?? "");
  if (appId === "user-config" || appId.startsWith("UserConfig")) return true;
  if (root?.classList?.contains?.("user-config")) return true;
  const rootId = String(root?.id ?? "");
  if (rootId === "user-config" || rootId.startsWith("UserConfig")) return true;
  return false;
}

/**
 * Remove the "Player Pronouns" form group(s) from a rendered UserConfig root element.
 * @param {ParentNode | null | undefined} root
 * @returns {number} Number of elements removed.
 */
export function removePronounsField(root) {
  if (!root || typeof root.querySelectorAll !== "function") return 0;
  const nodes = root.querySelectorAll('[name="pronouns"], [id$="-pronouns"], label[for$="-pronouns"]');
  const targets = new Set();
  for (const node of nodes) {
    const group = typeof node.closest === "function" ? node.closest(".form-group") : null;
    targets.add(group ?? node);
  }
  for (const target of targets) {
    target.remove?.();
  }
  return targets.size;
}

/**
 * Ensure `playerRole` and `trustedRole` are present in `core.permissions.ACTOR_CREATE`
 * while preserving all existing roles and other permission entries.
 * @param {Record<string, number[]> | null | undefined} currentPermissions
 * @param {object} [roles]
 * @returns {{ changed: boolean, permissions: Record<string, number[]> }}
 */
export function buildPlayerActorCreatePermissions(
  currentPermissions,
  { playerRole = 1, trustedRole = 2, assistantRole = 3, gmRole = 4 } = {},
) {
  const base =
    currentPermissions && typeof currentPermissions === "object"
      ? structuredClone(currentPermissions)
      : {};
  const hasExisting = Array.isArray(base.ACTOR_CREATE);
  const existing = hasExisting ? base.ACTOR_CREATE.map(Number).filter(Number.isFinite) : [assistantRole, gmRole];
  const nextSet = new Set(existing);
  const hadPlayer = nextSet.has(playerRole);
  const hadTrusted = nextSet.has(trustedRole);
  nextSet.add(playerRole);
  nextSet.add(trustedRole);
  if (!hasExisting) {
    nextSet.add(assistantRole);
    nextSet.add(gmRole);
  }
  const changed = !hasExisting || !hadPlayer || !hadTrusted;
  base.ACTOR_CREATE = [...nextSet].sort((a, b) => a - b);
  return { changed, permissions: base };
}

/**
 * Build the `Actor.create` payload for a newly created player character.
 * @param {{ id?: string, name?: string } | null | undefined} targetUser
 * @param {object} [options]
 * @returns {object}
 */
export function buildNewCharacterData(
  targetUser,
  { actingUserIsGM = false, ownerLevel = 3, friendlyDisposition = 1, defaultName = "" } = {},
) {
  const userName = String(targetUser?.name ?? "").trim();
  const name = defaultName || (userName ? `${userName}'s Character` : "New Character");
  const data = {
    name,
    type: "character",
    prototypeToken: {
      actorLink: true,
      disposition: friendlyDisposition,
      bar1: { attribute: "attributes.hp" },
    },
  };
  if (actingUserIsGM && targetUser?.id) {
    data.ownership = { [targetUser.id]: ownerLevel };
  }
  return data;
}

function isPlayerCreationEnabled() {
  try {
    return game.settings?.get?.(SYSTEM_ID, SETTING_KEY) !== false;
  } catch {
    return true;
  }
}

function canUserDirectlyCreateActor(user) {
  try {
    if (typeof Actor?.canUserCreate === "function") return Boolean(Actor.canUserCreate(user));
  } catch {
    /* ignore */
  }
  return Boolean(user?.isGM);
}

/**
 * For GMs, ensure `PLAYER` and `TRUSTED` have `ACTOR_CREATE` permission when the
 * system setting is enabled.
 */
export async function ensurePlayerActorCreatePermission() {
  if (!game.user?.isGM) return false;
  if (!isPlayerCreationEnabled()) return false;
  try {
    const roles = globalThis.CONST?.USER_ROLES ?? {};
    const current = game.settings.get("core", "permissions");
    const { changed, permissions } = buildPlayerActorCreatePermissions(current, {
      playerRole: roles.PLAYER ?? 1,
      trustedRole: roles.TRUSTED ?? 2,
      assistantRole: roles.ASSISTANT ?? 3,
      gmRole: roles.GAMEMASTER ?? 4,
    });
    if (!changed) return false;
    await game.settings.set("core", "permissions", permissions);
    return true;
  } catch (err) {
    console.warn("CTS DND 3.5 | Unable to update core ACTOR_CREATE permissions.", err);
    return false;
  }
}

async function waitForActor(actorId, actorUuid, attempts = 15, delayMs = 100) {
  for (let i = 0; i < attempts; i++) {
    const found = actorId ? game.actors?.get?.(actorId) : null;
    if (found) return found;
    if (actorUuid && typeof globalThis.fromUuid === "function") {
      try {
        const doc = await globalThis.fromUuid(actorUuid);
        if (doc) return doc;
      } catch {
        /* ignore */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return actorId ? game.actors?.get?.(actorId) ?? null : null;
}

function requestGmCreateCharacter(userId) {
  const activeGm = game.users?.activeGM ?? null;
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "CTSDND35.UserConfig.ErrorNoGm" });
  }
  const requestId =
    foundry?.utils?.randomID?.(16) ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingCreateRequests.delete(requestId)) {
        resolve({ ok: false, error: "CTSDND35.UserConfig.ErrorTimeout" });
      }
    }, SOCKET_TIMEOUT_MS);

    pendingCreateRequests.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });

    game.socket.emit(SOCKET_NAME, {
      action: "createPlayerCharacter",
      requestId,
      userId,
      gmUserId: activeGm.id,
    });
  });
}

/**
 * Create a new `character` actor for `targetUser` and assign it as their primary character.
 * @param {User} [targetUser]
 * @returns {Promise<Actor | null>}
 */
export async function createCharacterForUser(targetUser = game.user) {
  const user = targetUser ?? game.user;
  if (!user?.id) return null;

  const isGM = Boolean(game.user?.isGM);
  const isSelf = user.id === game.user?.id;
  if (!isGM && !isSelf) {
    ui.notifications?.warn(localize("CTSDND35.UserConfig.ErrorNoPermission", "You do not have permission to create a character."));
    return null;
  }

  const userName = String(user.name ?? "").trim();
  const defaultName = userName
    ? format("CTSDND35.UserConfig.DefaultCharacterName", { name: userName }, `${userName}'s Character`)
    : "New Character";

  let actor = null;

  if (isGM || canUserDirectlyCreateActor(game.user)) {
    const payload = buildNewCharacterData(user, {
      actingUserIsGM: isGM,
      ownerLevel: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3,
      friendlyDisposition: globalThis.CONST?.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1,
      defaultName,
    });
    actor = await Actor.create(payload);
  } else {
    if (!isPlayerCreationEnabled()) {
      ui.notifications?.warn(localize("CTSDND35.UserConfig.ErrorDisabled", "Player character creation is disabled by the GM."));
      return null;
    }
    const result = await requestGmCreateCharacter(user.id);
    if (!result?.ok) {
      const msgKey = result?.error || "CTSDND35.UserConfig.ErrorGeneric";
      ui.notifications?.warn(localize(msgKey, "Could not create character."));
      return null;
    }
    actor = await waitForActor(result.actorId, result.actorUuid);
  }

  if (!actor?.id) {
    ui.notifications?.error(localize("CTSDND35.UserConfig.ErrorGeneric", "Could not create character."));
    return null;
  }

  if (user.character?.id !== actor.id) {
    try {
      await user.update({ character: actor.id });
    } catch (err) {
      console.warn("CTS DND 3.5 | Created character but could not assign it to user.", err);
    }
  }

  return actor;
}

function syncCharacterSelect(root, actor) {
  if (!root?.isConnected || !actor?.id) return;
  const select = root.querySelector('select[name="character"]');
  if (!(select instanceof HTMLSelectElement)) return;
  let option = Array.from(select.options).find((o) => o.value === actor.id);
  if (!option) {
    option = document.createElement("option");
    option.value = actor.id;
    option.textContent = actor.name || "New Character";
    select.appendChild(option);
  }
  select.value = actor.id;
}

function injectCreateCharacterButton(app, root) {
  if (!(root instanceof HTMLElement)) return;
  if (root.querySelector(".cts-user-create-character")) return;

  const targetUser = app?.document ?? app?.object ?? game.user;
  if (!targetUser?.id) return;

  const isGM = Boolean(game.user?.isGM);
  const isSelf = targetUser.id === game.user?.id;
  if (!isGM && !isSelf) return;
  if (!isGM && !canUserDirectlyCreateActor(game.user) && !isPlayerCreationEnabled()) return;

  const charSelect = root.querySelector('select[name="character"]');
  if (!charSelect) return;

  const formGroup = charSelect.closest(".form-group");
  const fieldset = charSelect.closest("fieldset");
  const anchor = formGroup ?? charSelect;

  const row = document.createElement("div");
  row.className = "cts-user-create-character-row";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cts-user-create-character";
  const label = localize("CTSDND35.UserConfig.CreateCharacter", "Create Character");
  const busyLabel = localize("CTSDND35.UserConfig.CreatingCharacter", "Creating Character...");
  btn.title = localize(
    "CTSDND35.UserConfig.CreateCharacterHint",
    "Create a new character, assign it to this player, and open the Character Wizard.",
  );
  btn.innerHTML = `<i class="fas fa-user-plus" aria-hidden="true"></i> <span>${label}</span>`;

  btn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (btn.disabled) return;
    btn.disabled = true;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> <span>${busyLabel}</span>`;
    try {
      const actor = await createCharacterForUser(targetUser);
      if (actor) {
        syncCharacterSelect(root, actor);
        const { CharacterWizard } = await import("../apps/character-wizard.mjs");
        new CharacterWizard(actor).render(true);
      }
    } catch (err) {
      console.error("CTS DND 3.5 | Failed to create player character:", err);
      ui.notifications?.error(localize("CTSDND35.UserConfig.ErrorGeneric", "Could not create character."));
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.innerHTML = `<i class="fas fa-user-plus" aria-hidden="true"></i> <span>${label}</span>`;
      }
    }
  });

  row.appendChild(btn);
  if (fieldset && formGroup && formGroup.parentElement === fieldset) {
    formGroup.insertAdjacentElement("afterend", row);
  } else {
    anchor.insertAdjacentElement("afterend", row);
  }
}

function enhanceUserConfig(app, html) {
  const root = resolveRoot(app, html);
  if (!root || !isUserConfigApp(app, root)) return;
  removePronounsField(root);
  injectCreateCharacterButton(app, root);
}

let _socketsRegistered = false;

export function registerUserConfigSockets() {
  if (_socketsRegistered) return;
  _socketsRegistered = true;

  game.socket?.on?.(SOCKET_NAME, async (data) => {
    if (!data) return;

    if (data.type === "createPlayerCharacterResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingCreateRequests.get(data.requestId);
      if (resolve) {
        pendingCreateRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.action !== "createPlayerCharacter") return;
    if (!game.user?.isGM) return;

    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const sendResponse = (result) => {
      game.socket.emit(SOCKET_NAME, {
        type: "createPlayerCharacterResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    };

    if (!isPlayerCreationEnabled()) {
      sendResponse({ ok: false, error: "CTSDND35.UserConfig.ErrorDisabled" });
      return;
    }

    const requestingUser = data.userId ? game.users?.get?.(data.userId) : null;
    if (!requestingUser) {
      sendResponse({ ok: false, error: "CTSDND35.UserConfig.ErrorNoPermission" });
      return;
    }

    try {
      const userName = String(requestingUser.name ?? "").trim();
      const defaultName = userName
        ? format("CTSDND35.UserConfig.DefaultCharacterName", { name: userName }, `${userName}'s Character`)
        : "New Character";
      const payload = buildNewCharacterData(requestingUser, {
        actingUserIsGM: true,
        ownerLevel: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3,
        friendlyDisposition: globalThis.CONST?.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1,
        defaultName,
      });
      const actor = await Actor.create(payload);
      if (!actor?.id) {
        sendResponse({ ok: false, error: "CTSDND35.UserConfig.ErrorGeneric" });
        return;
      }
      await requestingUser.update({ character: actor.id });
      sendResponse({ ok: true, actorId: actor.id, actorUuid: actor.uuid });
    } catch (err) {
      console.error("CTS DND 3.5 | GM socket failed to create player character:", err);
      sendResponse({ ok: false, error: "CTSDND35.UserConfig.ErrorGeneric" });
    }
  });
}

let _hooksRegistered = false;

export function registerUserConfigHooks() {
  if (_hooksRegistered) return;
  _hooksRegistered = true;

  Hooks.on("renderUserConfig", (app, html) => {
    enhanceUserConfig(app, html);
    queueMicrotask(() => enhanceUserConfig(app, html));
  });

  Hooks.on("renderApplicationV2", (app, element) => {
    if (!isUserConfigApp(app, element)) return;
    enhanceUserConfig(app, element);
    queueMicrotask(() => enhanceUserConfig(app, element));
  });
}
