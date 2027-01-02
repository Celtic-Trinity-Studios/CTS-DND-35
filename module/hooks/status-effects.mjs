/**
 * Foundry v14 status effects registration, two-way ActiveEffect sync,
 * and automatic HP/nonlethal vitality condition application.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { computeDeathThreshold, getClassLevelUpStatus, xpLevelFromEcl, xpToReachNextLevelForCurve } from "../helpers/house-rules.mjs";
import { getActorEffectiveCharacterLevel } from "../utils/class-xp.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { applyClassXpGain, getClassXpOptions, syncActorTotalXpFromClasses } from "../utils/class-xp.mjs";
import { getItemAndActorFromHookArgs, getUpdateItemHookContext } from "../utils/item-hook-args.mjs";
import {
  LEVEL_UP_STATUS_KEY,
  OVERLAY_STATUS_KEYS,
  buildStatusEffectsConfig,
  colorToHexNumber,
  computeStatusBadgeLayout,
  computeVitalityFromHp,
  diffAutoConditions,
  formatVitalityTransition,
  isReadyToLevelUp,
  resolveEffectSpriteTint,
} from "../helpers/status-effects.mjs";

const FLAG_SCOPE = "cts-dnd-35";
const FLAG_AUTO_KEY = "autoConditions";

const STATUS_CONDITION_KEYS = new Set(CTSDND35.statusConditions.map((c) => c.key));

/** @type {Set<string>} */
const _syncingActors = new Set();

/** @type {Map<string, object>} */
const _pendingTransitions = new Map();

async function _withSyncGuard(actorUuid, fn) {
  if (!actorUuid) return fn();
  if (_syncingActors.has(actorUuid)) return;
  _syncingActors.add(actorUuid);
  try {
    return await fn();
  } finally {
    _syncingActors.delete(actorUuid);
  }
}

function _isAutoApplyEnabled() {
  try {
    return game.settings.get("cts-dnd-35", "autoApplyHealthConditions") !== false;
  } catch {
    return true;
  }
}

function _hasAnyProperty(obj, paths) {
  if (!obj || typeof obj !== "object") return false;
  for (const path of paths) {
    if (foundry.utils.hasProperty(obj, path)) return true;
  }
  return false;
}

function _isHiddenActor(actor) {
  if (!actor) return false;
  if (actor.isToken) return Boolean(actor.token?.hidden);
  const tokens = actor.getActiveTokens?.(false, true) ?? [];
  if (!tokens.length) return false;
  return tokens.every((t) => Boolean(t.hidden));
}

function _escapeHtml(str) {
  const escape = foundry?.utils?.escapeHTML;
  if (typeof escape === "function") return escape(String(str ?? ""));
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const BADGE_FILL_COLOR = 0x0b0c12;
const BADGE_FILL_ALPHA = 0.88;
const BADGE_OUTER_STROKE_COLOR = 0x000000;
const BADGE_OUTER_STROKE_ALPHA = 0.95;
const BADGE_DEFAULT_BORDER_COLOR = 0xe2e8f0;
const BADGE_BORDER_ALPHA = 0.92;
const OVERLAY_FILL_ALPHA = 0.72;
const OVERLAY_BORDER_ALPHA = 0.95;

function _drawBadgeRect(g, x, y, size, radius, scale, borderColor) {
  const outerWidth = Math.max(2, 3 * scale);
  const borderWidth = Math.max(1, 1.5 * scale);
  if (typeof g.beginFill === "function" && typeof g.drawRoundedRect === "function") {
    g.lineStyle(outerWidth, BADGE_OUTER_STROKE_COLOR, BADGE_OUTER_STROKE_ALPHA);
    g.beginFill(BADGE_FILL_COLOR, BADGE_FILL_ALPHA);
    g.drawRoundedRect(x, y, size, size, radius);
    g.endFill();

    g.lineStyle(borderWidth, borderColor, BADGE_BORDER_ALPHA);
    g.drawRoundedRect(x, y, size, size, radius);
    return;
  }
  g.roundRect(x, y, size, size, radius)
    .fill({ color: BADGE_FILL_COLOR, alpha: BADGE_FILL_ALPHA })
    .stroke({ width: outerWidth, color: BADGE_OUTER_STROKE_COLOR, alpha: BADGE_OUTER_STROKE_ALPHA });
  g.roundRect(x, y, size, size, radius)
    .stroke({ width: borderWidth, color: borderColor, alpha: BADGE_BORDER_ALPHA });
}

function _drawOverlayDisc(g, cx, cy, radius, scale, borderColor) {
  const outerWidth = Math.max(3, 4.5 * scale);
  const borderWidth = Math.max(1.5, 2.25 * scale);
  if (typeof g.beginFill === "function" && typeof g.drawCircle === "function") {
    g.lineStyle(outerWidth, BADGE_OUTER_STROKE_COLOR, BADGE_OUTER_STROKE_ALPHA);
    g.beginFill(BADGE_FILL_COLOR, OVERLAY_FILL_ALPHA);
    g.drawCircle(cx, cy, radius);
    g.endFill();

    g.lineStyle(borderWidth, borderColor, OVERLAY_BORDER_ALPHA);
    g.drawCircle(cx, cy, radius);
    return;
  }
  g.circle(cx, cy, radius)
    .fill({ color: BADGE_FILL_COLOR, alpha: OVERLAY_FILL_ALPHA })
    .stroke({ width: outerWidth, color: BADGE_OUTER_STROKE_COLOR, alpha: BADGE_OUTER_STROKE_ALPHA });
  g.circle(cx, cy, radius)
    .stroke({ width: borderWidth, color: borderColor, alpha: OVERLAY_BORDER_ALPHA });
}

/**
 * Redraw a token's status-effect backing with dark high-contrast badges,
 * dual-contrast borders, and semantic tints so icons do not blend into tokens.
 *
 * @param {Token} token
 */
export function enhanceTokenStatusEffects(token) {
  if (!token || token.destroyed || !token.effects?.bg || token.effects.bg.destroyed) return;
  const bg = token.effects.bg;
  const children = token.effects.children ?? [];
  const overlay = token.effects.overlay;

  bg.clear();
  if (children.length <= 1) return;

  const docSize = typeof token.document?.getSize === "function"
    ? token.document.getSize()
    : { width: token.w || 100, height: token.h || 100 };
  const layout = computeStatusBadgeLayout({
    tokenHeight: docSize.height,
    uiScale: globalThis.canvas?.dimensions?.uiScale || 1,
  });

  const showIconConst = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON;
  const activeEffects = token.actor?.appliedEffects?.filter?.((e) => {
    if (!showIconConst) return true;
    return e.showIcon === showIconConst.ALWAYS || (e.showIcon === showIconConst.CONDITIONAL && e.isTemporary);
  }) ?? [];

  let i = 0;
  for (const child of children) {
    if (!child || child === bg || child.destroyed) continue;

    const effectDoc = Number.isInteger(child.zIndex) ? activeEffects[child.zIndex] : null;
    const nextTint = resolveEffectSpriteTint(effectDoc, child.tint);
    if (nextTint !== null) child.tint = nextTint;

    const currentTint = colorToHexNumber(child.tint, 0xffffff);
    const borderColor = currentTint !== null && currentTint !== 0xffffff
      ? currentTint
      : BADGE_DEFAULT_BORDER_COLOR;

    if (child === overlay) {
      const center = typeof token.document?.getCenterPoint === "function"
        ? token.document.getCenterPoint({ x: 0, y: 0 })
        : { x: docSize.width / 2, y: docSize.height / 2 };
      const overlaySize = Math.min(docSize.width * 0.6, docSize.height * 0.6);
      child.width = overlaySize;
      child.height = overlaySize;
      if (typeof child.position?.set === "function") child.position.set(center.x, center.y);
      else child.position = center;
      child.anchor?.set?.(0.5, 0.5);
      child.alpha = 0.96;
      _drawOverlayDisc(bg, center.x, center.y, overlaySize * 0.58, layout.scale, borderColor);
      continue;
    }

    const col = Math.floor(i / layout.rows);
    const row = i % layout.rows;
    const bx = col * layout.cellSize + layout.inset;
    const by = row * layout.cellSize + layout.inset;
    child.width = layout.iconSize;
    child.height = layout.iconSize;
    child.x = bx + layout.padding;
    child.y = by + layout.padding;
    if (child.anchor && (child.anchor.x || child.anchor.y)) child.anchor.set(0, 0);
    child.alpha = 1;
    _drawBadgeRect(bg, bx, by, layout.badgeSize, layout.radius, layout.scale, borderColor);
    i++;
  }
}

/**
 * Populate Foundry v14 CONFIG.statusEffects and CONFIG.specialStatusEffects
 * from CTSDND35.statusConditions. Call during the `init` hook.
 */
export function registerStatusEffectsConfig() {
  CONFIG.statusEffects = buildStatusEffectsConfig(CTSDND35.statusConditions);
  CONFIG.specialStatusEffects = foundry.utils.mergeObject(CONFIG.specialStatusEffects ?? {}, {
    DEFEATED: "dead",
    INVISIBLE: "invisible",
    BLIND: "blinded",
  });
}

/**
 * Sync an actor's `system.details.status.conditions` booleans to its embedded
 * Foundry ActiveEffect statuses (Token HUD icons & overlays).
 *
 * @param {Actor} actor
 * @param {Iterable<string>} [keys] - Subset of keys to check (defaults to all known conditions).
 */
export async function syncActorStatusEffects(actor, keys = STATUS_CONDITION_KEYS) {
  if (!actor || typeof actor.toggleStatusEffect !== "function") return;
  const conditions = actor.system?.details?.status?.conditions ?? {};

  await _withSyncGuard(actor.uuid, async () => {
    for (const key of keys) {
      if (!STATUS_CONDITION_KEYS.has(key)) continue;
      const want = Boolean(conditions[key]);
      const has = Boolean(actor.statuses?.has?.(key));
      if (want === has) continue;
      const overlay = want && OVERLAY_STATUS_KEYS.has(key);
      try {
        await actor.toggleStatusEffect(key, { active: want, overlay });
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Failed to toggle status effect "${key}" on ${actor.name}:`, err);
      }
    }
  });
}

/**
 * Sync ActiveEffect status changes (e.g. clicked in the Token HUD) back into
 * `system.details.status.conditions`.
 *
 * @param {ActiveEffect} effect
 * @param {string} userId
 */
async function _syncEffectToConditions(effect, userId, { syncAll = false } = {}) {
  if (userId && userId !== game.user?.id) return;
  const actor = effect?.parent;
  if (!actor || actor.documentName !== "Actor") return;
  if (_syncingActors.has(actor.uuid)) return;

  const effectStatuses = effect.statuses instanceof Set
    ? Array.from(effect.statuses)
    : Array.isArray(effect.statuses)
      ? effect.statuses
      : [];
  const relevant = syncAll
    ? Array.from(STATUS_CONDITION_KEYS)
    : effectStatuses.filter((id) => STATUS_CONDITION_KEYS.has(id));
  if (!relevant.length) return;

  const currentConditions = actor.system?.details?.status?.conditions ?? {};
  const patch = {};
  for (const key of relevant) {
    const has = Boolean(actor.statuses?.has?.(key));
    const cur = Boolean(currentConditions[key]);
    if (has !== cur) {
      patch[`system.details.status.conditions.${key}`] = has;
    }
  }
  if (!Object.keys(patch).length) return;

  await _withSyncGuard(actor.uuid, async () => {
    try {
      await actor.update(patch);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Failed to sync Token status to conditions for ${actor.name}:`, err);
    }
  });
}

async function _syncCombatantDefeated(actor, isDead) {
  if (!game.combat?.combatants || !actor) return;
  const combatant = game.combat.combatants.find((c) => {
    if (actor.isToken && actor.token?.id && c.tokenId) {
      return c.tokenId === actor.token.id;
    }
    return c.actorId === actor.id || c.actor === actor;
  });
  if (!combatant || Boolean(combatant.defeated) === Boolean(isDead)) return;
  if (!combatant.isOwner && !game.user?.isGM) return;
  try {
    await combatant.update({ defeated: Boolean(isDead) });
  } catch (err) {
    console.warn(`CTS 3.5e SRD | Could not update combatant defeated state for ${actor.name}:`, err);
  }
}

async function _postVitalityMessage(actor, transition) {
  const text = formatVitalityTransition({
    actorName: actor.token?.name || actor.name,
    ...transition,
  });
  if (!text) return;

  const isSevere = transition.added?.some((k) => k === "dead" || k === "dying" || k === "unconscious");
  const icon = transition.added?.includes("dead")
    ? "fa-skull"
    : transition.added?.includes("dying")
      ? "fa-droplet"
      : transition.added?.includes("unconscious")
        ? "fa-bed"
        : transition.added?.length
          ? "fa-triangle-exclamation"
          : "fa-heart-pulse";
  const cls = isSevere ? "cts-status-chat is-severe" : "cts-status-chat";
  const isNowDead = Boolean(transition.added?.includes("dead"));
  const lootBtn = isNowDead && actor?.uuid
    ? ` <button type="button" class="cts-chat-loot-btn" data-actor-uuid="${_escapeHtml(actor.uuid)}"><i class="fas fa-box-open"></i> Loot</button>`
    : "";

  const chatData = {
    speaker: ChatMessage.getSpeaker({ actor, token: actor.token }),
    content: `<div class="${cls}"><i class="fas ${icon}"></i> <span>${_escapeHtml(text)}</span>${lootBtn}</div>`,
  };
  if (_isHiddenActor(actor)) {
    chatData.whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id ?? u);
  }

  try {
    await ChatMessage.create(chatData);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not post vitality transition chat message:", err);
  }
}

function _getCharacterLevel(actor) {
  const classItems = actor?.items?.filter?.((i) => i.type === "class") ?? [];
  if (classItems.length) {
    return classItems.reduce((sum, i) => sum + Math.max(0, Math.floor(Number(i.system?.level) || 0)), 0);
  }
  return Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
}

/**
 * Sync a single character's `levelup` status condition and token ActiveEffect
 * based on whether their current XP meets or exceeds the next-level threshold.
 *
 * @param {Actor} actor
 */
export async function syncCharacterLevelUpStatus(actor) {
  if (!actor || actor.type !== "character") return;
  if (!actor.isOwner && !game.user?.isGM) return;

  let want = false;
  const hr = getHouseRules();
  if (hr.classLevelXp) {
    const classItems = actor.items?.filter?.((i) => i.type === "class") ?? [];
    want = getClassLevelUpStatus(classItems, getClassXpOptions(hr)).anyReady;
  } else {
    const xp = actor.system?.details?.level?.xp ?? 0;
    const level = _getCharacterLevel(actor);
    const ecl = xpLevelFromEcl(getActorEffectiveCharacterLevel(actor) || level);
    const xpNext = xpToReachNextLevelForCurve(ecl, hr.xpCurve, 1);
    want = isReadyToLevelUp({ xp, level, xpNext });
  }
  const cur = Boolean(actor.system?.details?.status?.conditions?.[LEVEL_UP_STATUS_KEY]);
  const hasEffect = Boolean(actor.statuses?.has?.(LEVEL_UP_STATUS_KEY));

  try {
    if (want !== cur) {
      await actor.update({ [`system.details.status.conditions.${LEVEL_UP_STATUS_KEY}`]: want });
    } else if (want !== hasEffect) {
      await syncActorStatusEffects(actor, [LEVEL_UP_STATUS_KEY]);
    }
  } catch (err) {
    console.warn(`CTS 3.5e SRD | Failed to sync level-up status on ${actor.name}:`, err);
  }
}

/**
 * Sync the `levelup` status effect for all world character actors (e.g. on GM ready).
 */
export async function syncAllCharactersLevelUpStatus() {
  if (!game.user?.isGM) return;
  for (const actor of game.actors ?? []) {
    if (actor.type !== "character") continue;
    await syncCharacterLevelUpStatus(actor);
  }
}

/**
 * Register all status effect synchronization and auto-vitality hooks.
 */
export function registerStatusEffectHooks() {
  // 1. Auto-apply HP & nonlethal vitality conditions inside the same actor update.
  Hooks.on("preUpdateActor", (actor, changed, options) => {
    if (actor.type !== "character" && actor.type !== "npc") return;
    if (
      foundry.utils.hasProperty(changed, "system.details.status.conditions.dead") &&
      foundry.utils.getProperty(changed, "system.details.status.conditions.dead") === false &&
      actor.getFlag?.(FLAG_SCOPE, "lootableFromDeath")
    ) {
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.lootable`, false);
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.lootableFromDeath`, false);
    }

    // Auto-toggle "Level Up" status when a character's XP crosses the next-level threshold.
    const levelUpPath = `system.details.status.conditions.${LEVEL_UP_STATUS_KEY}`;
    if (
      actor.type === "character" &&
      foundry.utils.hasProperty(changed, "system.details.level.xp")
    ) {
      if (getHouseRules().classLevelXp) {
        if (!options?.ctsClassXpHandled && options && typeof options === "object") {
          options.ctsPrevXp = Math.max(0, Math.floor(Number(actor.system?.details?.level?.xp) || 0));
        }
      } else if (!foundry.utils.hasProperty(changed, levelUpPath)) {
        const hr = getHouseRules();
        const nextXp = Math.max(0, Math.floor(Number(foundry.utils.getProperty(changed, "system.details.level.xp")) || 0));
        const lvl = _getCharacterLevel(actor);
        const ecl = xpLevelFromEcl(getActorEffectiveCharacterLevel(actor) || lvl);
        const xpNext = xpToReachNextLevelForCurve(ecl, hr.xpCurve, 1);
        const wantLevelUp = isReadyToLevelUp({ xp: nextXp, level: lvl, xpNext });
        const curLevelUp = Boolean(actor.system?.details?.status?.conditions?.[LEVEL_UP_STATUS_KEY]);
        if (wantLevelUp !== curLevelUp) {
          foundry.utils.setProperty(changed, levelUpPath, wantLevelUp);
        }
      }
    }

    if (!_isAutoApplyEnabled()) return;

    const hpChanged = _hasAnyProperty(changed, [
      "system.attributes.hp.value",
      "system.attributes.hp.max",
      "system.attributes.hp.nonlethal",
    ]);
    if (!hpChanged) return;

    const curHpObj = actor.system?.attributes?.hp ?? {};
    const prevHpValue = Math.floor(Number(curHpObj.value) || 0);
    const nextHpValue = foundry.utils.hasProperty(changed, "system.attributes.hp.value")
      ? Math.floor(Number(foundry.utils.getProperty(changed, "system.attributes.hp.value")) || 0)
      : prevHpValue;
    const nextHpMax = foundry.utils.hasProperty(changed, "system.attributes.hp.max")
      ? Math.max(0, Math.floor(Number(foundry.utils.getProperty(changed, "system.attributes.hp.max")) || 0))
      : Math.max(0, Math.floor(Number(curHpObj.max) || 0));
    const nextNonlethal = foundry.utils.hasProperty(changed, "system.attributes.hp.nonlethal")
      ? Math.max(0, Math.floor(Number(foundry.utils.getProperty(changed, "system.attributes.hp.nonlethal")) || 0))
      : Math.max(0, Math.floor(Number(curHpObj.nonlethal) || 0));

    const creatureType = actor.system?.details?.creatureType || actor.system?.traits?.type || "";
    const currentVitality = foundry.utils.hasProperty(changed, "system.details.status.vitality")
      ? foundry.utils.getProperty(changed, "system.details.status.vitality")
      : actor.system?.details?.status?.vitality || "normal";

    const hr = getHouseRules();
    const conScore = Number(actor.system?.abilities?.con?.effective ?? actor.system?.abilities?.con?.value ?? 10);
    const totalLevel = actor.items
      ? actor.items.reduce((s, i) => s + (i.type === "class" ? Math.max(0, Math.floor(Number(i.system?.level) || 0)) : 0), 0) || 1
      : 1;
    const deathThreshold = computeDeathThreshold({
      conScore,
      level: totalLevel,
      hpMax: nextHpMax,
      rule: hr.deathThreshold,
    });

    const result = computeVitalityFromHp({
      hpValue: nextHpValue,
      hpMax: nextHpMax,
      nonlethal: nextNonlethal,
      creatureType,
      currentVitality,
      hpDecreased: nextHpValue < prevHpValue,
      deathThreshold,
    });
    const breathStage = foundry.utils.getProperty(changed, "system.rules.world.breath.stage") ?? actor.system?.rules?.world?.breath?.stage;
    if (Number(breathStage) === 1 && nextHpValue === 0 && !result.immuneToNonlethal) {
      result.vitality = "unconscious";
      result.conditions = ["unconscious"];
    }

    const prevAuto = actor.getFlag?.(FLAG_SCOPE, FLAG_AUTO_KEY) ?? [];
    const currentConditions = foundry.utils.mergeObject(
      foundry.utils.deepClone(actor.system?.details?.status?.conditions ?? {}),
      foundry.utils.getProperty(changed, "system.details.status.conditions") ?? {},
      { inplace: false },
    );

    const { changes, added, removed } = diffAutoConditions({
      prevAuto,
      nextAuto: result.conditions,
      currentConditions,
    });

    for (const [key, value] of Object.entries(changes)) {
      foundry.utils.setProperty(changed, `system.details.status.conditions.${key}`, value);
    }

    const prevAutoSorted = [...(Array.isArray(prevAuto) ? prevAuto : [])].sort().join(",");
    const nextAutoSorted = [...result.conditions].sort().join(",");
    if (prevAutoSorted !== nextAutoSorted) {
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.${FLAG_AUTO_KEY}`, result.conditions);
    }

    if (result.vitality !== currentVitality) {
      foundry.utils.setProperty(changed, "system.details.status.vitality", result.vitality);
    }

    if (added.includes("dead")) {
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.lootable`, true);
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.lootableFromDeath`, true);
    } else if (removed.includes("dead") && actor.getFlag?.(FLAG_SCOPE, "lootableFromDeath")) {
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.lootable`, false);
      foundry.utils.setProperty(changed, `flags.${FLAG_SCOPE}.lootableFromDeath`, false);
    }

    if (added.length || removed.length) {
      _pendingTransitions.set(actor.uuid, {
        added,
        removed,
        hpValue: nextHpValue,
        nonlethal: nextNonlethal,
        immuneToNonlethal: result.immuneToNonlethal,
      });
    }
  });

  // 2. Sync actor conditions -> Foundry ActiveEffect token icons, plus chat notice & combatant defeat.
  Hooks.on("updateActor", async (actor, changed, options, userId) => {
    if (actor.type !== "character" && actor.type !== "npc") return;
    if (userId && userId !== game.user?.id) return;

    if (
      actor.type === "character" &&
      getHouseRules().classLevelXp &&
      !options?.ctsClassXpHandled &&
      typeof options?.ctsPrevXp === "number" &&
      foundry.utils.hasProperty(changed, "system.details.level.xp")
    ) {
      const nextXp = Math.max(0, Math.floor(Number(foundry.utils.getProperty(changed, "system.details.level.xp")) || 0));
      const delta = nextXp - options.ctsPrevXp;
      if (delta > 0) {
        await applyClassXpGain(actor, delta);
      }
    }

    const conditionsChanged = foundry.utils.hasProperty(changed, "system.details.status.conditions");
    const hpChanged =
      foundry.utils.hasProperty(changed, "system.attributes.hp.value") ||
      foundry.utils.hasProperty(changed, "system.attributes.hp.nonlethal") ||
      foundry.utils.hasProperty(changed, "system.attributes.hp.max");
    const rawTransition = _pendingTransitions.get(actor.uuid);
    if (rawTransition) _pendingTransitions.delete(actor.uuid);
    const transition = hpChanged ? rawTransition : null;

    if (conditionsChanged && !_syncingActors.has(actor.uuid)) {
      const changedObj = foundry.utils.getProperty(changed, "system.details.status.conditions");
      const keysToSync = changedObj && typeof changedObj === "object"
        ? Object.keys(changedObj)
        : STATUS_CONDITION_KEYS;
      await syncActorStatusEffects(actor, keysToSync);
    }

    if (transition) {
      if (transition.added?.includes("dead")) {
        await _syncCombatantDefeated(actor, true);
      } else if (transition.removed?.includes("dead")) {
        await _syncCombatantDefeated(actor, false);
      }
      await _postVitalityMessage(actor, transition);
    }
  });

  // 3. Sync Foundry Token HUD ActiveEffects -> actor conditions.
  Hooks.on("createActiveEffect", (effect, _options, userId) => {
    _syncEffectToConditions(effect, userId);
  });

  Hooks.on("deleteActiveEffect", (effect, _options, userId) => {
    _syncEffectToConditions(effect, userId);
  });

  Hooks.on("updateActiveEffect", (effect, changed, _options, userId) => {
    if (changed.disabled === undefined && changed.statuses === undefined) return;
    _syncEffectToConditions(effect, userId, { syncAll: changed.statuses !== undefined });
  });

  // 4. Sync "Level Up" status when a character is created or its class levels change.
  Hooks.on("createActor", (actor, _options, userId) => {
    if (userId && userId !== game.user?.id) return;
    if (actor?.type !== "character") return;
    void syncCharacterLevelUpStatus(actor);
  });

  Hooks.on("createItem", (...args) => {
    const userId = typeof args.at(-1) === "string" ? args.at(-1) : null;
    if (userId && userId !== game.user?.id) return;
    const { item, actor } = getItemAndActorFromHookArgs(args[0], args[1]);
    if (item?.type !== "class" || actor?.type !== "character") return;
    void syncCharacterLevelUpStatus(actor);
  });

  Hooks.on("updateItem", (...args) => {
    const userId = typeof args.at(-1) === "string" ? args.at(-1) : null;
    if (userId && userId !== game.user?.id) return;
    const { item, actor, changed } = getUpdateItemHookContext(args[0], args[1], args[2]);
    if (item?.type !== "class" || (actor?.type !== "character" && actor?.type !== "npc")) return;
    const levelChanged = foundry.utils.hasProperty(changed, "system.level");
    const xpChanged = foundry.utils.hasProperty(changed, "system.xp");
    if (!levelChanged && !xpChanged) return;
    if (xpChanged && getHouseRules().classLevelXp) {
      void syncActorTotalXpFromClasses(actor);
    }
    if (actor.type === "character") {
      void syncCharacterLevelUpStatus(actor);
    }
  });

  Hooks.on("deleteItem", (...args) => {
    const userId = typeof args.at(-1) === "string" ? args.at(-1) : null;
    if (userId && userId !== game.user?.id) return;
    const { item, actor } = getItemAndActorFromHookArgs(args[0], args[1]);
    if (item?.type !== "class" || actor?.type !== "character") return;
    void syncCharacterLevelUpStatus(actor);
  });

  // 5. Render high-contrast badges & semantic tints on token status icons.
  Hooks.on("refreshToken", (token, flags) => {
    if (flags && !flags.refreshEffects && !flags.refreshSize && !flags.redrawEffects) return;
    try {
      enhanceTokenStatusEffects(token);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Failed to enhance token status effects.", err);
    }
  });

  Hooks.on("canvasReady", () => {
    for (const token of canvas?.tokens?.placeables ?? []) {
      try {
        enhanceTokenStatusEffects(token);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Failed to enhance token status effects.", err);
      }
    }
  });
}
