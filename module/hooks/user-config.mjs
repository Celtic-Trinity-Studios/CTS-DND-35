/**
 * User Configuration customizations & player character creation:
 *  - Removes the "Player Pronouns" field from Foundry's User Configuration sheet.
 *  - Enables editing the "Player Name" field (which is also the Foundry login name)
 *    directly for GMs or via the active GM socket bridge for players.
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

/** @type {Map<string, (result: object) => void>} */
const pendingRenameRequests = new Map();

/** @type {WeakSet<object>} */
const wrappedSubmitApps = new WeakSet();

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
      displayBars: globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50,
      displayName: globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50,
      sight: { enabled: true },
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
    console.warn("CTS 3.5e SRD | Unable to update core ACTOR_CREATE permissions.", err);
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

function requestGmCreateCharacter(userId, playerName = "") {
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
      ...(playerName ? { playerName } : {}),
      gmUserId: activeGm.id,
    });
  });
}

/**
 * Create a new `character` actor for `targetUser` and assign it as their primary character.
 * @param {User} [targetUser]
 * @param {{ playerName?: string }} [options]
 * @returns {Promise<Actor | null>}
 */
export async function createCharacterForUser(targetUser = game.user, { playerName } = {}) {
  const user = targetUser ?? game.user;
  if (!user?.id) return null;

  const isGM = Boolean(game.user?.isGM);
  const isSelf = user.id === game.user?.id;
  if (!isGM && !isSelf) {
    ui.notifications?.warn(localize("CTSDND35.UserConfig.ErrorNoPermission", "You do not have permission to create a character."));
    return null;
  }

  const explicitName = typeof playerName === "string" ? playerName.trim() : "";
  const userName = explicitName || String(user.name ?? "").trim();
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
    const result = await requestGmCreateCharacter(user.id, explicitName);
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
      console.warn("CTS 3.5e SRD | Created character but could not assign it to user.", err);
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
      const nameInput = root.querySelector('input[name="name"]');
      let playerName;
      if (nameInput && !nameInput.disabled && canEditUserName(game.user, targetUser)) {
        const renameResult = await applyPendingPlayerName(targetUser, nameInput.value);
        if (!renameResult.ok) {
          ui.notifications?.warn(formatRenameError(renameResult));
          return;
        }
        playerName = renameResult.name;
        if (renameResult.changed && nameInput.isConnected) {
          nameInput.value = renameResult.name;
        }
      }

      const actor = await createCharacterForUser(targetUser, { playerName });
      if (actor) {
        const liveRoot = root.isConnected ? root : resolveRoot(app, null);
        syncCharacterSelect(liveRoot, actor);
        const { CharacterWizard } = await import("../apps/character-wizard.mjs");
        new CharacterWizard(actor).render(true);
      }
    } catch (err) {
      console.error("CTS 3.5e SRD | Failed to create player character:", err);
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

function formatRenameError(result) {
  const key = result?.error || "CTSDND35.UserConfig.ErrorNameGeneric";
  if (key === "CTSDND35.UserConfig.ErrorNameTaken") {
    const name = String(result?.name ?? "");
    return format(key, { name }, `The player name "${name}" is already in use.`);
  }
  const fallbacks = {
    "CTSDND35.UserConfig.ErrorNameEmpty": "Player name cannot be blank.",
    "CTSDND35.UserConfig.ErrorNameNoPermission": "You do not have permission to change this player's name.",
    "CTSDND35.UserConfig.ErrorNameNoGm": "An active GM is required to change your player name right now.",
    "CTSDND35.UserConfig.ErrorNameTimeout": "Timed out waiting for the GM to update your player name.",
    "CTSDND35.UserConfig.ErrorNameGeneric": "Could not update player name.",
  };
  return result?.message && key === "CTSDND35.UserConfig.ErrorNameGeneric"
    ? result.message
    : localize(key, fallbacks[key] ?? "Could not update player name.");
}

/**
 * Return true if `actingUser` is permitted by Foundry's server `BaseUser.#canUpdate`
 * rules to directly update `targetUser.name`.
 * @param {object | null | undefined} actingUser
 * @param {object | null | undefined} targetUser
 * @param {object} [roles]
 * @returns {boolean}
 */
export function canDirectlyRenameUser(actingUser, targetUser, roles = globalThis.CONST?.USER_ROLES) {
  if (!actingUser?.id || !targetUser?.id) return false;
  const noneRole = roles?.NONE ?? 0;
  const assistantRole = roles?.ASSISTANT ?? 3;
  const gmRole = roles?.GAMEMASTER ?? 4;
  const actingRole = Number(actingUser.role ?? (actingUser.isGM ? gmRole : 0));
  const targetRole = Number(targetUser.role ?? (targetUser.isGM ? assistantRole : 0));
  if (actingRole === noneRole) return false;
  if (actingRole >= gmRole) return true;
  if (actingRole >= assistantRole) {
    return actingUser.id === targetUser.id || targetRole < assistantRole;
  }
  return false;
}

/**
 * Return true if `actingUser` should be allowed to edit `targetUser`'s name in UserConfig
 * (either directly as a GM/Assistant GM, or via the active GM socket bridge for self).
 * @param {object | null | undefined} actingUser
 * @param {object | null | undefined} targetUser
 * @param {object} [roles]
 * @returns {boolean}
 */
export function canEditUserName(actingUser, targetUser, roles = globalThis.CONST?.USER_ROLES) {
  if (!actingUser?.id || !targetUser?.id) return false;
  const noneRole = roles?.NONE ?? 0;
  const actingRole = Number(actingUser.role ?? (actingUser.isGM ? (roles?.GAMEMASTER ?? 4) : 1));
  if (actingRole === noneRole) return false;
  if (canDirectlyRenameUser(actingUser, targetUser, roles)) return true;
  return actingUser.id === targetUser.id;
}

/**
 * Validate a requested user name change against non-blank and uniqueness rules.
 * @param {unknown} rawName
 * @param {{ id?: string, name?: string } | null | undefined} targetUser
 * @param {Iterable<{ id?: string, name?: string }> | null | undefined} [existingUsers]
 * @returns {{ ok: boolean, changed: boolean, name: string, error?: string }}
 */
export function validateUserNameChange(rawName, targetUser, existingUsers = []) {
  const name = String(rawName ?? "").trim();
  if (!name) {
    return { ok: false, changed: false, name: "", error: "CTSDND35.UserConfig.ErrorNameEmpty" };
  }
  const currentName = String(targetUser?.name ?? "").trim();
  if (name === currentName) {
    return { ok: true, changed: false, name };
  }
  const targetId = targetUser?.id ?? null;
  if (existingUsers && typeof existingUsers[Symbol.iterator] === "function") {
    for (const user of existingUsers) {
      if (!user || (targetId && user.id === targetId)) continue;
      if (String(user.name ?? "").trim() === name) {
        return { ok: false, changed: false, name, error: "CTSDND35.UserConfig.ErrorNameTaken" };
      }
    }
  }
  return { ok: true, changed: true, name };
}

/**
 * Return true if `characterName` is an auto-generated placeholder name that should not
 * overwrite a player's login name (e.g. "New Character" or "{User}'s Character").
 * @param {unknown} characterName
 * @param {{ name?: string } | null | undefined} [user]
 * @returns {boolean}
 */
export function isPlaceholderCharacterName(characterName, user = null) {
  const name = String(characterName ?? "").trim();
  if (!name) return true;
  const lower = name.toLowerCase();
  if (lower === "new character") return true;
  const userName = String(user?.name ?? "").trim();
  if (userName) {
    const localizedDefault = format(
      "CTSDND35.UserConfig.DefaultCharacterName",
      { name: userName },
      `${userName}'s Character`,
    ).trim();
    if (lower === localizedDefault.toLowerCase()) return true;
    if (lower === `${userName}'s character`.toLowerCase()) return true;
  }
  return false;
}

function isActiveGm() {
  if (!game.user?.isGM) return false;
  const activeGm = game.users?.activeGM ?? null;
  return Boolean(activeGm && activeGm.id === game.user.id);
}

/**
 * Sync a non-GM user's login name (`user.name`) to their character's name when called on
 * a client permitted to update that user directly (normally the active GM).
 * Skips GM accounts, banned users, blank/placeholder character names, and taken names.
 * @param {User | null | undefined} user
 * @param {unknown} characterName
 * @returns {Promise<boolean>} True if `user.name` was updated.
 */
export async function syncUserNameToCharacter(user, characterName) {
  if (!user?.id || user.isGM) return false;
  const noneRole = globalThis.CONST?.USER_ROLES?.NONE ?? 0;
  if (Number(user.role) === noneRole) return false;
  if (!canDirectlyRenameUser(game.user, user)) return false;
  if (isPlaceholderCharacterName(characterName, user)) return false;

  const validation = validateUserNameChange(characterName, user, game.users);
  if (!validation.ok || !validation.changed) return false;

  try {
    await user.update({ name: validation.name });
    return true;
  } catch (err) {
    console.warn(`CTS 3.5e SRD | Could not sync user ${user.id} login name to "${validation.name}":`, err);
    return false;
  }
}

function requestGmRenameUser(userId, name) {
  const activeGm = game.users?.activeGM ?? null;
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "CTSDND35.UserConfig.ErrorNameNoGm" });
  }
  const requestId =
    foundry?.utils?.randomID?.(16) ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingRenameRequests.delete(requestId)) {
        resolve({ ok: false, error: "CTSDND35.UserConfig.ErrorNameTimeout" });
      }
    }, SOCKET_TIMEOUT_MS);

    pendingRenameRequests.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });

    game.socket.emit(SOCKET_NAME, {
      action: "renamePlayerUser",
      requestId,
      userId,
      name,
      gmUserId: activeGm.id,
    });
  });
}

/**
 * Validate and persist an edited player name before running an action that may
 * update and re-render UserConfig (such as creating a character).
 * @param {User | null | undefined} targetUser
 * @param {unknown} rawName
 * @returns {Promise<{ ok: boolean, changed: boolean, name: string, error?: string, message?: string }>}
 */
export async function applyPendingPlayerName(targetUser, rawName) {
  if (!targetUser?.id) {
    return { ok: false, changed: false, name: "", error: "CTSDND35.UserConfig.ErrorNameGeneric" };
  }
  const validation = validateUserNameChange(rawName, targetUser, game.users);
  if (!validation.ok || !validation.changed) {
    return validation;
  }

  if (canDirectlyRenameUser(game.user, targetUser)) {
    try {
      await targetUser.update({ name: validation.name });
    } catch (err) {
      console.error("CTS 3.5e SRD | Failed to update player name:", err);
      return {
        ok: false,
        changed: false,
        name: validation.name,
        error: "CTSDND35.UserConfig.ErrorNameGeneric",
        message: err?.message,
      };
    }
    ui.notifications?.info(
      format(
        "CTSDND35.UserConfig.NameUpdated",
        { name: validation.name },
        `Player name updated to ${validation.name}. Use this name the next time you log in.`,
      ),
    );
    return { ok: true, changed: true, name: validation.name };
  }

  if (!canEditUserName(game.user, targetUser)) {
    return { ok: false, changed: false, name: validation.name, error: "CTSDND35.UserConfig.ErrorNameNoPermission" };
  }

  if (!game.users?.activeGM) {
    return { ok: false, changed: false, name: validation.name, error: "CTSDND35.UserConfig.ErrorNameNoGm" };
  }

  const renameResult = await requestGmRenameUser(targetUser.id, validation.name);
  if (!renameResult?.ok) {
    return {
      ok: false,
      changed: false,
      name: renameResult?.name ?? validation.name,
      error: renameResult?.error || "CTSDND35.UserConfig.ErrorNameGeneric",
      message: renameResult?.message,
    };
  }

  const appliedName = renameResult.name || validation.name;
  ui.notifications?.info(
    format(
      "CTSDND35.UserConfig.NameUpdated",
      { name: appliedName },
      `Player name updated to ${appliedName}. Use this name the next time you log in.`,
    ),
  );
  return { ok: true, changed: true, name: appliedName };
}

function wrapUserConfigSubmit(app) {
  if (!app || wrappedSubmitApps.has(app) || typeof app._processSubmitData !== "function") return;
  wrappedSubmitApps.add(app);

  const originalProcessSubmitData = app._processSubmitData;
  app._processSubmitData = async function wrappedProcessSubmitData(event, form, submitData, options = {}) {
    const targetUser = this.document ?? this.object ?? game.user;
    const hasName = submitData && Object.prototype.hasOwnProperty.call(submitData, "name");
    if (!hasName || !targetUser?.id) {
      return originalProcessSubmitData.call(this, event, form, submitData, options);
    }

    const validation = validateUserNameChange(submitData.name, targetUser, game.users);
    if (!validation.ok) {
      throw new Error(formatRenameError(validation));
    }

    if (!validation.changed) {
      delete submitData.name;
      return originalProcessSubmitData.call(this, event, form, submitData, options);
    }

    if (canDirectlyRenameUser(game.user, targetUser)) {
      submitData.name = validation.name;
      const result = await originalProcessSubmitData.call(this, event, form, submitData, options);
      ui.notifications?.info(
        format(
          "CTSDND35.UserConfig.NameUpdated",
          { name: validation.name },
          `Player name updated to ${validation.name}. Use this name the next time you log in.`,
        ),
      );
      return result;
    }

    if (!canEditUserName(game.user, targetUser)) {
      delete submitData.name;
      throw new Error(formatRenameError({ error: "CTSDND35.UserConfig.ErrorNameNoPermission" }));
    }

    // Fail fast before updating other fields if no GM is online to apply the rename.
    if (!game.users?.activeGM) {
      throw new Error(formatRenameError({ error: "CTSDND35.UserConfig.ErrorNameNoGm" }));
    }

    // Foundry's server rejects `name` updates from non-GM users; save other fields first.
    delete submitData.name;
    const submitResult = await originalProcessSubmitData.call(this, event, form, submitData, options);

    const renameResult = await requestGmRenameUser(targetUser.id, validation.name);
    if (!renameResult?.ok) {
      throw new Error(formatRenameError(renameResult));
    }

    ui.notifications?.info(
      format(
        "CTSDND35.UserConfig.NameUpdated",
        { name: renameResult.name || validation.name },
        `Player name updated to ${renameResult.name || validation.name}. Use this name the next time you log in.`,
      ),
    );
    return submitResult;
  };
}

/**
 * Enable the disabled "Player Name" input in UserConfig for users permitted to edit it,
 * update its helper hint, and wrap form submission so non-GM renames route via the GM socket.
 * @param {object | null | undefined} app
 * @param {ParentNode | null | undefined} root
 * @returns {boolean} True if the input was enabled.
 */
export function enablePlayerNameField(app, root) {
  if (!root || typeof root.querySelector !== "function") return false;
  const input = root.querySelector('input[name="name"]');
  if (!input) return false;

  const targetUser = app?.document ?? app?.object ?? game.user;
  if (!canEditUserName(game.user, targetUser)) return false;

  input.disabled = false;
  input.removeAttribute?.("disabled");
  input.required = true;
  if (input.dataset) input.dataset.ctsNameEditable = "true";

  const canDirect = canDirectlyRenameUser(game.user, targetUser);
  const hasActiveGm = Boolean(game.users?.activeGM);
  const desiredHint =
    !canDirect && !hasActiveGm
      ? localize(
          "CTSDND35.UserConfig.NameHintNoGm",
          "Changing your player name also updates the name you use to log in to this world. Selecting or renaming your character syncs this automatically when a GM is online.",
        )
      : localize(
          "CTSDND35.UserConfig.NameHint",
          "Changing your player name also updates the name you use to log in to this world. Selecting or renaming your character updates this automatically.",
        );

  const group = typeof input.closest === "function" ? input.closest(".form-group") : null;
  const hint = group?.querySelector?.(".hint, p.notes");
  if (hint && hint.textContent !== desiredHint) {
    hint.textContent = desiredHint;
  }

  if (typeof input.addEventListener === "function" && input.dataset?.ctsNameInputBound !== "true") {
    if (input.dataset) input.dataset.ctsNameInputBound = "true";
    input.addEventListener("input", () => {
      if (input.dataset) input.dataset.ctsNameManuallyEdited = "true";
    });
  }

  const charSelect = root.querySelector('select[name="character"]');
  if (
    charSelect &&
    !targetUser?.isGM &&
    typeof charSelect.addEventListener === "function" &&
    charSelect.dataset?.ctsNameSyncBound !== "true"
  ) {
    if (charSelect.dataset) charSelect.dataset.ctsNameSyncBound = "true";
    charSelect.addEventListener("change", () => {
      if (input.dataset?.ctsNameManuallyEdited === "true") return;
      if (!canDirectlyRenameUser(game.user, targetUser) && !game.users?.activeGM) return;
      const actorId = String(charSelect.value ?? "").trim();
      if (!actorId) return;
      const actor = game.actors?.get?.(actorId);
      const actorName = actor?.name ?? charSelect.selectedOptions?.[0]?.textContent ?? "";
      if (isPlaceholderCharacterName(actorName, targetUser)) return;
      const validation = validateUserNameChange(actorName, targetUser, game.users);
      if (validation.ok && validation.changed) {
        input.value = validation.name;
      }
    });
  }

  wrapUserConfigSubmit(app);
  return true;
}

function enhanceUserConfig(app, html) {
  const root = resolveRoot(app, html);
  if (!root || !isUserConfigApp(app, root)) return;
  removePronounsField(root);
  enablePlayerNameField(app, root);
  injectCreateCharacterButton(app, root);
}

let _socketsRegistered = false;

export function registerUserConfigSockets() {
  if (_socketsRegistered) return;
  _socketsRegistered = true;

  game.socket?.on?.(SOCKET_NAME, async (data, senderUserId) => {
    if (!data) return;

    if (data.type === "createPlayerCharacterResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingCreateRequests.get(data.requestId);
      if (resolve) {
        pendingCreateRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.type === "renamePlayerUserResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingRenameRequests.get(data.requestId);
      if (resolve) {
        pendingRenameRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (data.action === "renamePlayerUser") {
      if (!game.user?.isGM) return;

      const targetGm = data.gmUserId || game.users?.activeGM?.id;
      if (!targetGm || game.user.id !== targetGm) return;

      const sendRenameResponse = (result) => {
        game.socket.emit(SOCKET_NAME, {
          type: "renamePlayerUserResponse",
          requestId: data.requestId,
          targetUserId: data.userId,
          result,
        });
      };

      if (typeof senderUserId === "string" && senderUserId && senderUserId !== data.userId) {
        sendRenameResponse({ ok: false, error: "CTSDND35.UserConfig.ErrorNameNoPermission" });
        return;
      }

      const requestingUser = data.userId ? game.users?.get?.(data.userId) : null;
      const noneRole = globalThis.CONST?.USER_ROLES?.NONE ?? 0;
      if (
        !requestingUser ||
        requestingUser.isGM ||
        Number(requestingUser.role) === noneRole ||
        !canDirectlyRenameUser(game.user, requestingUser)
      ) {
        sendRenameResponse({ ok: false, error: "CTSDND35.UserConfig.ErrorNameNoPermission" });
        return;
      }

      const validation = validateUserNameChange(data.name, requestingUser, game.users);
      if (!validation.ok) {
        sendRenameResponse({ ok: false, error: validation.error, name: validation.name });
        return;
      }
      if (!validation.changed) {
        sendRenameResponse({ ok: true, name: validation.name });
        return;
      }

      try {
        await requestingUser.update({ name: validation.name });
        sendRenameResponse({ ok: true, name: validation.name });
      } catch (err) {
        console.error("CTS 3.5e SRD | GM socket failed to rename player user:", err);
        sendRenameResponse({
          ok: false,
          error: "CTSDND35.UserConfig.ErrorNameGeneric",
          message: err?.message,
        });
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
      const userName = String(requestingUser.name ?? data.playerName ?? "").trim();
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
      console.error("CTS 3.5e SRD | GM socket failed to create player character:", err);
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

  Hooks.on("updateUser", (user, changes) => {
    if (!isActiveGm()) return;
    if (!changes || !Object.prototype.hasOwnProperty.call(changes, "character")) return;
    if (Object.prototype.hasOwnProperty.call(changes, "name")) return;
    const actorId = changes.character;
    if (!actorId) return;
    const actor = game.actors?.get?.(actorId);
    if (!actor?.name) return;
    void syncUserNameToCharacter(user, actor.name);
  });

  Hooks.on("updateActor", (actor, changes) => {
    if (!isActiveGm()) return;
    if (!actor?.id || actor.type !== "character") return;
    if (!changes || !Object.prototype.hasOwnProperty.call(changes, "name")) return;
    for (const user of game.users ?? []) {
      if (!user || user.isGM) continue;
      const assignedId = user.character?.id ?? (typeof user.character === "string" ? user.character : null);
      if (assignedId === actor.id) {
        void syncUserNameToCharacter(user, actor.name);
      }
    }
  });
}
