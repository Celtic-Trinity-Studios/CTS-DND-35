/**
 * Foundry VTT integration for per-player monster knowledge:
 *  - Masks canvas token nameplates as "Unknown" for players who do not know the monster.
 *  - Masks unknown monster names in the Combat Tracker and Chat Messages per client.
 *  - Exposes GM/API helpers (`teachMonster`, `forgetMonster`, `setMonsterKnown`, etc.)
 *    so future learning mechanics (Knowledge checks, bestiary discovery, etc.) plug right in.
 *  - Adds a GM-only Token HUD button on NPC tokens to view/toggle which players know a monster.
 */

import {
  MONSTER_KNOWLEDGE_FLAG,
  MONSTER_KNOWLEDGE_MODE_FLAG,
  MONSTER_KNOWLEDGE_MODES,
  SYSTEM_ID,
  UNKNOWN_MONSTER_LABEL,
  computeUpdatedKnownMonsters,
  getDisplayNameForUser,
  getMonsterKey,
  getMonsterKnowledgeMode,
  getUserKnownMonsters,
  isBasicMonster,
  isMonsterKnown,
  isSubjectToMonsterKnowledge,
} from "../helpers/monster-knowledge.mjs";

const SETTING_ENABLE = "enableMonsterKnowledge";

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _localize(key, fallback) {
  try {
    const val = game.i18n?.localize?.(key);
    if (val && val !== key) return val;
  } catch {
    /* ignore */
  }
  return fallback;
}

function _format(key, data, fallback) {
  try {
    const val = game.i18n?.format?.(key, data);
    if (val && val !== key) return val;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function isMonsterKnowledgeEnabled() {
  try {
    return game.settings?.get?.(SYSTEM_ID, SETTING_ENABLE) !== false;
  } catch {
    return true;
  }
}

export function getUnknownMonsterLabel() {
  return _localize("CTSDND35.MonsterKnowledge.Unknown", UNKNOWN_MONSTER_LABEL);
}

function _resolveBaseActor(actor, token = null) {
  const tokDoc = token?.document ?? token ?? actor?.token ?? null;
  if (tokDoc?.baseActor) return tokDoc.baseActor;
  if (actor?.isToken && actor.id) {
    return game.actors?.get?.(actor.id) ?? actor;
  }
  return actor ?? null;
}

function _resolveUser(userOrId) {
  if (!userOrId) return game.user ?? null;
  if (typeof userOrId === "string") return game.users?.get?.(userOrId) ?? null;
  return userOrId;
}

function _resolveTarget(target) {
  if (!target) return { actor: null, token: null, baseActor: null };
  if (typeof target === "string") return { actor: null, token: null, baseActor: null };
  const token = target.documentName === "Token" ? target : target.document?.documentName === "Token" ? target.document : target.token ?? null;
  const actor = target.actor ?? (target.documentName === "Actor" || target.type ? target : null) ?? token?.actor ?? null;
  const baseActor = _resolveBaseActor(actor, token);
  return { actor, token, baseActor };
}

/**
 * Return true if `user` (defaults to `game.user`) knows `target` (Actor, Token, or TokenDocument).
 */
export function doesUserKnowMonster(target, user = game.user) {
  const resolvedUser = _resolveUser(user);
  const { actor, token, baseActor } = _resolveTarget(target);
  return isMonsterKnown(actor, resolvedUser, {
    token,
    baseActor,
    enabled: isMonsterKnowledgeEnabled(),
  });
}

/**
 * Return the display name `user` (defaults to `game.user`) should see for `actor` / `token`.
 */
export function getVisibleCreatureName(actor, { token = null, user = game.user } = {}) {
  const resolvedUser = _resolveUser(user);
  const tokDoc = token?.document ?? token ?? null;
  const baseActor = _resolveBaseActor(actor, tokDoc);
  return getDisplayNameForUser(actor, resolvedUser, {
    token: tokDoc,
    baseActor,
    enabled: isMonsterKnowledgeEnabled(),
    unknownLabel: getUnknownMonsterLabel(),
  });
}

/**
 * Wrap a creature name in an HTML span tagged with its token/actor UUID so
 * `renderChatMessageHTML` can mask it per-client without altering the stored message.
 */
export function formatCreatureNameHtml(name, { actor = null, token = null } = {}) {
  const escaped = _escapeHtml(name);
  if (!escaped) return "";
  const tokDoc = token?.document ?? token ?? null;
  const actorUuid = actor?.uuid || "";
  const tokenUuid = tokDoc?.uuid || "";
  if (!actorUuid && !tokenUuid) return escaped;
  const attrs = [];
  if (actorUuid) attrs.push(`data-cts-actor-uuid="${_escapeHtml(actorUuid)}"`);
  if (tokenUuid) attrs.push(`data-cts-token-uuid="${_escapeHtml(tokenUuid)}"`);
  return `<span class="cts-creature-name" ${attrs.join(" ")}>${escaped}</span>`;
}

function _lookupFromUuidSync(uuid) {
  if (!uuid) return null;
  try {
    if (typeof globalThis.fromUuidSync === "function") {
      return globalThis.fromUuidSync(uuid);
    }
  } catch {
    /* ignore */
  }
  return null;
}

function _resolveCreatureFromUuids(tokenUuid, actorUuid) {
  let token = tokenUuid ? _lookupFromUuidSync(tokenUuid) : null;
  let actor = actorUuid ? _lookupFromUuidSync(actorUuid) : null;
  if (token?.document) token = token.document;
  if (!actor && token?.actor) actor = token.actor;
  if (!token && actor?.token) token = actor.token;
  return { actor, token, baseActor: _resolveBaseActor(actor, token) };
}

function _resolveCreatureFromSpeaker(speaker) {
  if (!speaker || typeof speaker !== "object") return { actor: null, token: null, baseActor: null };
  let token = null;
  if (speaker.scene && speaker.token) {
    token = game.scenes?.get?.(speaker.scene)?.tokens?.get?.(speaker.token) ?? null;
  } else if (speaker.token) {
    token = canvas?.scene?.tokens?.get?.(speaker.token) ?? null;
  }
  const actor = token?.actor ?? (speaker.actor ? game.actors?.get?.(speaker.actor) : null) ?? null;
  return { actor, token, baseActor: _resolveBaseActor(actor, token) };
}

/**
 * Update a single canvas Token's nameplate text to match what `game.user` is allowed to know.
 */
export function syncTokenNameplate(token) {
  if (!token?.nameplate) return;
  const doc = token.document ?? token;
  const actor = token.actor ?? doc.actor ?? null;
  const nextText = getVisibleCreatureName(actor, { token: doc, user: game.user });
  if (typeof nextText === "string" && token.nameplate.text !== nextText) {
    token.nameplate.text = nextText;
  }
}

/**
 * Refresh every placed token nameplate on the currently viewed canvas.
 */
export function refreshAllTokenNameplates() {
  for (const token of canvas?.tokens?.placeables ?? []) {
    try {
      syncTokenNameplate(token);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Failed to refresh token nameplate.", err);
    }
  }
}

/**
 * Mask unknown monster names inside a rendered Combat Tracker element for non-GM clients.
 */
export function maskCombatTracker(app, html) {
  if (game.user?.isGM || !isMonsterKnowledgeEnabled()) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  const combat = app?.viewed ?? game.combat ?? null;
  if (!combat?.combatants) return;

  const unknownLabel = getUnknownMonsterLabel();
  for (const row of root.querySelectorAll("[data-combatant-id]")) {
    const id = row.dataset?.combatantId;
    if (!id) continue;
    const combatant = combat.combatants.get(id);
    if (!combatant) continue;
    const token = combatant.token ?? null;
    const actor = combatant.actor ?? token?.actor ?? null;
    if (!actor) continue;
    if (isMonsterKnown(actor, game.user, { token, baseActor: _resolveBaseActor(actor, token), enabled: true })) {
      continue;
    }
    const realName = String(combatant.name || token?.name || actor.name || "");
    const nameEl = row.querySelector(".token-name h4, .token-name strong, .combatant-name, .name");
    if (nameEl) nameEl.textContent = unknownLabel;
    const img = row.querySelector("img.token-image, img");
    if (img) {
      if (!img.alt || img.alt === realName) img.alt = unknownLabel;
      if (img.title && img.title === realName) img.title = unknownLabel;
    }
  }
}

/**
 * Mask unknown monster names inside a rendered chat message element for non-GM clients.
 */
export function maskChatMessage(message, html) {
  if (game.user?.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;

  const enabled = isMonsterKnowledgeEnabled();
  const unknownLabel = getUnknownMonsterLabel();

  if (message?.speaker) {
    const { actor, token, baseActor } = _resolveCreatureFromSpeaker(message.speaker);
    if (actor) {
      const senderEl = root.querySelector(".message-sender");
      if (senderEl) {
        const known = isMonsterKnown(actor, game.user, { token, baseActor, enabled });
        if (!known) {
          senderEl.textContent = unknownLabel;
        } else if (senderEl.textContent === unknownLabel) {
          senderEl.textContent = String(message.alias || token?.name || actor.name || "");
        }
      }
    }
  }

  for (const span of root.querySelectorAll(".cts-creature-name")) {
    const { actor, token, baseActor } = _resolveCreatureFromUuids(
      span.dataset?.ctsTokenUuid,
      span.dataset?.ctsActorUuid,
    );
    if (!actor) continue;
    const known = isMonsterKnown(actor, game.user, { token, baseActor, enabled });
    if (!known) {
      span.textContent = unknownLabel;
    } else if (span.textContent === unknownLabel) {
      span.textContent = String(token?.name || actor.name || "");
    }
  }
}

/**
 * Refresh token nameplates, Combat Tracker, Combat/Spellcasting windows, and chat log
 * whenever monster knowledge state or relevant actor/token data changes.
 */
export function refreshAllMonsterNames() {
  refreshAllTokenNameplates();

  try {
    ui.combat?.render?.(false);
  } catch {
    /* ignore */
  }

  // Re-render open CombatWindow / SpellcastingWindow without creating circular imports.
  for (const win of Object.values(ui.windows ?? {})) {
    if (win?.id === "cts-combat-window" || win?.id === "cts-spellcasting-window") {
      if (win.rendered) win.render(false);
    }
  }
  for (const win of foundry?.applications?.instances?.values?.() ?? []) {
    if (win?.id === "cts-combat-window" || win?.id === "cts-spellcasting-window") {
      if (win.rendered) win.render(false);
    }
  }

  // Re-evaluate already-rendered chat cards.
  const chatRoot = ui.chat?.element instanceof HTMLElement ? ui.chat.element : ui.chat?.element?.[0];
  if (chatRoot && !game.user?.isGM) {
    for (const msgEl of chatRoot.querySelectorAll("[data-message-id]")) {
      const msg = game.messages?.get?.(msgEl.dataset?.messageId);
      if (msg) maskChatMessage(msg, msgEl);
    }
  }
}

/**
 * Mark a monster as known or unknown for a single player (`User`).
 * @param {User | string} userOrId
 * @param {Actor | Token | TokenDocument | string} target
 * @param {boolean} shouldKnow
 * @returns {Promise<boolean>} True if the user's known list changed.
 */
export async function setMonsterKnown(userOrId, target, shouldKnow) {
  const user = _resolveUser(userOrId);
  if (!user?.id || user.isGM) return false;
  if (!game.user?.isGM && user.id !== game.user?.id) {
    console.warn("CTS 3.5e SRD | Only the GM can update another player's monster knowledge.");
    return false;
  }
  const { actor, token, baseActor } = _resolveTarget(target);
  const key = typeof target === "string" ? getMonsterKey(target) : getMonsterKey(actor ?? target, { baseActor, token });
  if (!key) return false;

  const current = user.getFlag?.(SYSTEM_ID, MONSTER_KNOWLEDGE_FLAG) ?? [];
  const { changed, list } = computeUpdatedKnownMonsters(current, key, Boolean(shouldKnow));
  if (!changed) return false;

  await user.setFlag(SYSTEM_ID, MONSTER_KNOWLEDGE_FLAG, list);
  return true;
}

export function teachMonster(userOrId, target) {
  return setMonsterKnown(userOrId, target, true);
}

export function forgetMonster(userOrId, target) {
  return setMonsterKnown(userOrId, target, false);
}

export function getKnownMonsters(userOrId = game.user) {
  const user = _resolveUser(userOrId);
  return [...getUserKnownMonsters(user)].sort();
}

/**
 * Set the monster knowledge override mode (`"auto"`, `"known"`, `"requireLearn"`)
 * on an Actor or TokenDocument (GM only).
 */
export async function setMonsterKnowledgeMode(target, mode) {
  if (!game.user?.isGM || !target) return false;
  const doc = target.document ?? target;
  if (typeof doc.setFlag !== "function") return false;
  if (mode === MONSTER_KNOWLEDGE_MODES.KNOWN || mode === MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN) {
    await doc.setFlag(SYSTEM_ID, MONSTER_KNOWLEDGE_MODE_FLAG, mode);
    return true;
  }
  if (typeof doc.unsetFlag === "function") {
    await doc.unsetFlag(SYSTEM_ID, MONSTER_KNOWLEDGE_MODE_FLAG);
  } else {
    await doc.update({ [`flags.${SYSTEM_ID}.-=${MONSTER_KNOWLEDGE_MODE_FLAG}`]: null });
  }
  return true;
}

/**
 * Open a GM-only dialog to manage which individual players know a monster.
 * @param {Token | TokenDocument | Actor} target
 */
export async function openMonsterKnowledgeDialog(target) {
  if (!game.user?.isGM) return;
  const DialogV2 = foundry?.applications?.api?.DialogV2;
  if (!DialogV2?.prompt && !DialogV2?.wait) return;

  const { actor, token, baseActor } = _resolveTarget(target);
  if (!actor) return;

  const key = getMonsterKey(actor, { baseActor, token });
  const displayName = token?.name || actor.name || "Monster";
  const basic = isBasicMonster(actor, { token, baseActor });
  const mode = getMonsterKnowledgeMode(actor, token);
  const players = Array.from(game.users ?? []).filter((u) => u && !u.isGM);

  const statusText = basic
    ? _localize("CTSDND35.MonsterKnowledge.StatusBasic", "Basic monster (known by all players unless set to Require learning)")
    : _localize("CTSDND35.MonsterKnowledge.StatusUnknown", "Not a basic monster (shows as Unknown until a player learns it)");

  const playerRows = players.length
    ? players
        .map((u) => {
          const learned = getUserKnownMonsters(u).has(key);
          const autoKnown = mode === MONSTER_KNOWLEDGE_MODES.KNOWN || (mode === MONSTER_KNOWLEDGE_MODES.AUTO && basic);
          const badge = autoKnown && !learned
            ? ` <small class="cts-mk-auto-tag">(${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.AutoTag", "auto"))})</small>`
            : "";
          return `
            <label class="cts-mk-player-row">
              <input type="checkbox" name="player" value="${_escapeHtml(u.id)}" ${learned ? "checked" : ""} />
              <span>${_escapeHtml(u.name)}${badge}</span>
            </label>
          `;
        })
        .join("")
    : `<p class="notes">${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.NoPlayers", "No non-GM players in this world."))}</p>`;

  const content = `
    <div class="cts-mk-dialog">
      <p class="cts-mk-summary"><strong>${_escapeHtml(displayName)}</strong></p>
      <p class="notes">${_escapeHtml(statusText)}</p>
      <div class="form-group">
        <label>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.ModeLabel", "Visibility Mode"))}</label>
        <select name="mode">
          <option value="${MONSTER_KNOWLEDGE_MODES.AUTO}" ${mode === MONSTER_KNOWLEDGE_MODES.AUTO ? "selected" : ""}>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.ModeAuto", "Auto (basic known, others must be learned)"))}</option>
          <option value="${MONSTER_KNOWLEDGE_MODES.KNOWN}" ${mode === MONSTER_KNOWLEDGE_MODES.KNOWN ? "selected" : ""}>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.ModeKnown", "Always known to everyone"))}</option>
          <option value="${MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN}" ${mode === MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN ? "selected" : ""}>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.ModeRequireLearn", "Require learning (even if basic/friendly)"))}</option>
        </select>
      </div>
      <div class="cts-mk-players-head">
        <span>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.PlayersLabel", "Players who have learned this monster"))}</span>
        ${
          players.length
            ? `<span class="cts-mk-quick-btns">
                <button type="button" data-cts-mk-all>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.SelectAll", "All"))}</button>
                <button type="button" data-cts-mk-none>${_escapeHtml(_localize("CTSDND35.MonsterKnowledge.SelectNone", "None"))}</button>
              </span>`
            : ""
        }
      </div>
      <div class="cts-mk-player-list">${playerRows}</div>
    </div>
  `;

  const result = await DialogV2.wait({
    window: {
      title: _format("CTSDND35.MonsterKnowledge.DialogTitle", { name: displayName }, `Monster Knowledge: ${displayName}`),
    },
    content,
    render: (_event, dialog) => {
      const root = dialog?.element instanceof HTMLElement ? dialog.element : null;
      if (!root) return;
      root.querySelector("[data-cts-mk-all]")?.addEventListener("click", () => {
        for (const cb of root.querySelectorAll('input[name="player"]')) cb.checked = true;
      });
      root.querySelector("[data-cts-mk-none]")?.addEventListener("click", () => {
        for (const cb of root.querySelectorAll('input[name="player"]')) cb.checked = false;
      });
    },
    buttons: [
      {
        action: "save",
        label: _localize("Save", "Save"),
        icon: "fas fa-check",
        default: true,
        callback: (_event, button) => {
          const form = button?.form;
          const nextMode = form?.elements?.mode?.value ?? MONSTER_KNOWLEDGE_MODES.AUTO;
          const checked = new Set(
            Array.from(form?.querySelectorAll?.('input[name="player"]:checked') ?? []).map((el) => el.value),
          );
          return { nextMode, checked };
        },
      },
      {
        action: "cancel",
        label: _localize("Cancel", "Cancel"),
        icon: "fas fa-times",
      },
    ],
    rejectClose: false,
  });

  if (!result || result === "cancel") return;

  const modeTarget = token ?? actor;
  if (result.nextMode !== mode) {
    await setMonsterKnowledgeMode(modeTarget, result.nextMode);
  }
  for (const u of players) {
    await setMonsterKnown(u, key, result.checked.has(u.id));
  }
  refreshAllMonsterNames();
}

function _flagChanged(changes, flagKey) {
  if (!changes || typeof changes !== "object") return false;
  const scoped = changes.flags?.[SYSTEM_ID];
  if (scoped && (Object.prototype.hasOwnProperty.call(scoped, flagKey) || Object.prototype.hasOwnProperty.call(scoped, `-=${flagKey}`))) {
    return true;
  }
  return Object.keys(changes).some(
    (k) => k === `flags.${SYSTEM_ID}.${flagKey}` || k === `flags.${SYSTEM_ID}.-=${flagKey}`,
  );
}

let _hooksRegistered = false;

export function registerMonsterKnowledgeHooks() {
  if (_hooksRegistered) return;
  _hooksRegistered = true;

  const safeSync = (token) => {
    try {
      syncTokenNameplate(token);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Token nameplate sync failed.", err);
    }
  };

  Hooks.on("drawToken", safeSync);
  Hooks.on("refreshToken", safeSync);
  Hooks.on("hoverToken", safeSync);
  Hooks.on("canvasReady", () => refreshAllTokenNameplates());

  Hooks.on("renderCombatTracker", (app, html) => {
    try {
      maskCombatTracker(app, html);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Combat tracker name masking failed.", err);
    }
  });

  Hooks.on("renderChatMessageHTML", (message, html) => {
    try {
      maskChatMessage(message, html);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Chat message name masking failed.", err);
    }
  });

  // GM-only Token HUD button on NPC tokens to view/toggle monster knowledge per player.
  Hooks.on("renderTokenHUD", (hud, html) => {
    if (!game.user?.isGM || !isMonsterKnowledgeEnabled()) return;
    const token = hud?.object;
    const actor = token?.actor;
    if (!actor || actor.type !== "npc") return;

    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-monster-knowledge")) return;

    const doc = token.document ?? token;
    const baseActor = _resolveBaseActor(actor, doc);
    const subject = isSubjectToMonsterKnowledge(actor, { token: doc });
    const players = Array.from(game.users ?? []).filter((u) => u && !u.isGM);
    const knownCount = players.filter((u) => isMonsterKnown(actor, u, { token: doc, baseActor, enabled: true })).length;
    const allKnown = !subject || (players.length > 0 && knownCount === players.length);

    const tooltip = !subject
      ? _localize("CTSDND35.MonsterKnowledge.HudAlwaysKnown", "Monster Knowledge: known to everyone")
      : players.length === 0
        ? _localize("CTSDND35.MonsterKnowledge.HudButton", "Monster Knowledge")
        : _format(
            "CTSDND35.MonsterKnowledge.HudCount",
            { known: knownCount, total: players.length },
            `Monster Knowledge (${knownCount}/${players.length} players know)`,
          );

    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `control-icon cts-hud-monster-knowledge${allKnown ? "" : " is-unknown"}`;
    btn.title = tooltip;
    btn.setAttribute("data-tooltip", tooltip);
    btn.innerHTML = `<i class="fas ${allKnown ? "fa-book-open" : "fa-eye-slash"}"></i>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      void openMonsterKnowledgeDialog(token);
    });
    col.appendChild(btn);
  });

  Hooks.on("updateUser", (_user, changes) => {
    if (_flagChanged(changes, MONSTER_KNOWLEDGE_FLAG)) {
      refreshAllMonsterNames();
    }
  });

  Hooks.on("updateActor", (actor, changes) => {
    if (!actor || actor.type !== "npc") return;
    if (
      changes?.name !== undefined ||
      changes?.ownership !== undefined ||
      _flagChanged(changes, MONSTER_KNOWLEDGE_MODE_FLAG) ||
      foundry.utils.hasProperty(changes, "system.traits.type") ||
      foundry.utils.hasProperty(changes, "system.details.cr")
    ) {
      refreshAllMonsterNames();
    }
  });

  Hooks.on("updateToken", (_tokenDoc, changes) => {
    if (
      changes?.name !== undefined ||
      changes?.disposition !== undefined ||
      changes?.displayName !== undefined ||
      _flagChanged(changes, MONSTER_KNOWLEDGE_MODE_FLAG)
    ) {
      refreshAllMonsterNames();
    }
  });
}

export const monsterKnowledgeApi = Object.freeze({
  getMonsterKey,
  getMonsterKnowledgeMode,
  getKnownMonsters,
  getVisibleCreatureName,
  isBasicMonster,
  isEnabled: isMonsterKnowledgeEnabled,
  isKnown: doesUserKnowMonster,
  teach: teachMonster,
  forget: forgetMonster,
  setKnown: setMonsterKnown,
  setMode: setMonsterKnowledgeMode,
  openDialog: openMonsterKnowledgeDialog,
  refresh: refreshAllMonsterNames,
});
