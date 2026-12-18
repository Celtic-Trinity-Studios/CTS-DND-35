/**
 * Convert an Actor between "character" and "npc" while preserving its ID,
 * items, active effects, flags, portrait, token links, and combat references.
 */

export const CONVERTIBLE_ACTOR_TYPES = Object.freeze(["character", "npc"]);

function cloneData(value) {
  if (typeof globalThis.foundry?.utils?.deepClone === "function") {
    return globalThis.foundry.utils.deepClone(value);
  }
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function escapeHtml(value) {
  const str = String(value ?? "");
  if (typeof globalThis.foundry?.utils?.escapeHTML === "function") {
    return globalThis.foundry.utils.escapeHTML(str);
  }
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function localize(key, fallback) {
  try {
    const v = globalThis.game?.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function format(key, data, fallback) {
  try {
    const v = globalThis.game?.i18n?.format?.(key, data);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

/**
 * Return the opposite convertible actor type ("npc" <-> "character"), or null.
 * @param {string | null | undefined} type
 * @returns {"character" | "npc" | null}
 */
export function getOppositeActorType(type) {
  if (type === "character") return "npc";
  if (type === "npc") return "character";
  return null;
}

/**
 * Whether the current (or provided) GM user can convert this actor's type.
 * Synthetic unlinked token actors cannot be converted independently of their base actor.
 * @param {object | null | undefined} actor
 * @param {{ isGM?: boolean, packs?: { get?: Function } | null }} [options]
 * @returns {boolean}
 */
export function canConvertActorType(actor, options = {}) {
  const isGM = options.isGM ?? Boolean(globalThis.game?.user?.isGM);
  if (!isGM) return false;
  if (!actor || typeof actor !== "object") return false;
  if (!getOppositeActorType(actor.type)) return false;
  if (actor.isToken) return false;
  if (actor.pack) {
    const packs = options.packs ?? globalThis.game?.packs;
    const pack = packs?.get?.(actor.pack);
    if (pack?.locked) return false;
  }
  return true;
}

/**
 * Build the replacement persisted `system` object for changing `fromType` -> `toType`.
 * Pure helper; does not mutate `sourceSystem`.
 * @param {object | null | undefined} sourceSystem
 * @param {string} fromType
 * @param {string} toType
 * @returns {object}
 */
export function buildActorTypeConversionSystem(sourceSystem, fromType, toType) {
  const next = cloneData(sourceSystem && typeof sourceSystem === "object" ? sourceSystem : {});
  if (fromType === "npc" && toType === "character") {
    // Clear NPC defeat-XP override so actor.mjs's legacy PC XP mirror doesn't
    // copy it into `details.level.xp` on a newly converted character.
    if (
      next.details &&
      typeof next.details === "object" &&
      next.details.xpValue != null &&
      next.details.xpValue !== ""
    ) {
      next.details.xpValue = null;
    }
  }
  return next;
}

/**
 * Build an optional recursive patch for `prototypeToken` after changing actor type.
 * Returns null if no token change is needed.
 * @param {object | null | undefined} prototypeToken
 * @param {"character" | "npc"} toType
 * @param {{ updateTokenDefaults?: boolean, unlinkToken?: boolean }} [options]
 * @returns {Record<string, unknown> | null}
 */
export function buildPrototypeTokenConversionPatch(prototypeToken, toType, options = {}) {
  const patch = {};
  if (toType === "character" && options.updateTokenDefaults !== false) {
    if (!prototypeToken?.actorLink) patch["prototypeToken.actorLink"] = true;
    if (!prototypeToken?.sight?.enabled) patch["prototypeToken.sight.enabled"] = true;
  } else if (toType === "npc" && options.unlinkToken === true) {
    if (prototypeToken?.actorLink !== false) patch["prototypeToken.actorLink"] = false;
  }
  return Object.keys(patch).length ? patch : null;
}

/**
 * Convert an Actor between "character" and "npc" in place.
 * Uses `{ recursive: false, diff: false }` with the full cloned source `system`
 * object as required by Foundry VTT v13/v14 when changing a Document's `type`.
 *
 * @param {Actor} actor
 * @param {"character" | "npc"} [targetType]
 * @param {{ updateTokenDefaults?: boolean, unlinkToken?: boolean, silent?: boolean }} [options]
 * @returns {Promise<Actor | null>}
 */
export async function convertActorType(actor, targetType, options = {}) {
  const target = targetType ?? getOppositeActorType(actor?.type);
  if (!actor || !target || !CONVERTIBLE_ACTOR_TYPES.includes(target)) return null;
  if (actor.type === target) return actor;

  if (!canConvertActorType(actor)) {
    if (!options.silent) {
      const msg = actor.isToken
        ? localize("CTSDND35.ActorType.CannotConvertToken", "Open the base actor from the Actors sidebar to convert its type.")
        : localize("CTSDND35.ActorType.NoPermission", "Only the GM can convert an actor between Character and NPC.");
      globalThis.ui?.notifications?.warn?.(msg);
    }
    return null;
  }

  const sheet = actor.sheet;
  const wasRendered = Boolean(sheet?.rendered);
  const pos = wasRendered
    ? { left: sheet.position?.left, top: sheet.position?.top }
    : null;

  if (wasRendered) {
    try {
      await sheet.close({ submit: false });
    } catch {
      /* ignore close errors */
    }
  }

  const fromType = actor.type;
  const sourceSystem =
    actor._source?.system ??
    (typeof actor.toObject === "function" ? actor.toObject().system : null) ??
    actor.system ??
    {};
  const nextSystem = buildActorTypeConversionSystem(sourceSystem, fromType, target);

  try {
    await actor.update(
      { type: target, system: nextSystem },
      { recursive: false, diff: false },
    );

    const tokenPatch = buildPrototypeTokenConversionPatch(actor.prototypeToken, target, options);
    if (tokenPatch) {
      await actor.update(tokenPatch);
    }
  } catch (err) {
    console.error("CTS 3.5e SRD | Failed to convert actor type:", err);
    if (!options.silent) {
      globalThis.ui?.notifications?.error?.(
        localize("CTSDND35.ActorType.Failed", "Could not convert actor type. See console for details."),
      );
    }
    if (wasRendered) {
      try {
        actor.sheet?.render(true, pos ?? {});
      } catch {
        /* ignore */
      }
    }
    return null;
  }

  try {
    globalThis.ui?.actors?.render?.();
  } catch {
    /* ignore */
  }

  try {
    const inCombat = Array.from(globalThis.game?.combats ?? []).some((c) =>
      Array.from(c.combatants ?? []).some((cb) => cb.actorId === actor.id),
    );
    if (inCombat) globalThis.ui?.combat?.render?.();
  } catch {
    /* ignore */
  }

  if (wasRendered) {
    try {
      actor.sheet?.render(true, pos ?? {});
    } catch {
      /* ignore */
    }
  }

  if (!options.silent) {
    const typeLabel = target === "npc"
      ? localize("CTSDND35.ActorType.NpcLabel", "NPC")
      : localize("CTSDND35.ActorType.CharacterLabel", "Character");
    const msg = format(
      "CTSDND35.ActorType.ConvertedNotice",
      { name: actor.name, type: typeLabel },
      `${actor.name} converted to ${typeLabel}.`,
    );
    globalThis.ui?.notifications?.info?.(msg);
  }

  return actor;
}

/**
 * Show a confirmation dialog and convert the actor between Character and NPC.
 * @param {Actor} actor
 * @returns {Promise<Actor | null>}
 */
export async function promptConvertActorType(actor) {
  if (!canConvertActorType(actor)) {
    if (actor?.isToken) {
      globalThis.ui?.notifications?.warn?.(
        localize("CTSDND35.ActorType.CannotConvertToken", "Open the base actor from the Actors sidebar to convert its type."),
      );
    }
    return null;
  }

  const target = getOppositeActorType(actor.type);
  const toNpc = target === "npc";
  const title = toNpc
    ? localize("CTSDND35.ActorType.ConvertToNpc", "Convert to NPC")
    : localize("CTSDND35.ActorType.ConvertToCharacter", "Convert to Character");
  const typeLabel = toNpc
    ? localize("CTSDND35.ActorType.NpcLabel", "NPC")
    : localize("CTSDND35.ActorType.CharacterLabel", "Character");
  const promptText = format(
    "CTSDND35.ActorType.ConfirmPrompt",
    { name: actor.name, type: typeLabel },
    `Convert ${actor.name} to ${typeLabel}?`,
  );
  const preserveHint = localize(
    "CTSDND35.ActorType.PreserveHint",
    "All stats, classes, items, spells, active effects, portrait, and token references are kept.",
  );
  const checkboxHtml = toNpc
    ? `<label class="checkbox" style="display:flex;align-items:center;gap:6px;margin-top:8px;">
         <input type="checkbox" name="unlinkToken" />
         <span>${escapeHtml(localize("CTSDND35.ActorType.OptUnlinkToken", "Unlink prototype token from actor (treat as independent instances)"))}</span>
       </label>`
    : `<label class="checkbox" style="display:flex;align-items:center;gap:6px;margin-top:8px;">
         <input type="checkbox" name="updateTokenDefaults" checked />
         <span>${escapeHtml(localize("CTSDND35.ActorType.OptCharacterToken", "Update prototype token (link actor data & enable vision)"))}</span>
       </label>`;

  const content = `<p>${escapeHtml(promptText)}</p><p class="notes">${escapeHtml(preserveHint)}</p>${checkboxHtml}`;
  const cancelLabel = localize("Cancel", "Cancel");

  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm === "function") {
    const result = await DialogV2.confirm({
      window: { title },
      content,
      yes: {
        label: title,
        icon: "fas fa-right-left",
        callback: (_event, button) => ({
          confirmed: true,
          updateTokenDefaults: Boolean(button?.form?.elements?.updateTokenDefaults?.checked),
          unlinkToken: Boolean(button?.form?.elements?.unlinkToken?.checked),
        }),
      },
      no: {
        label: cancelLabel,
        callback: () => null,
      },
      rejectClose: false,
    });
    if (!result?.confirmed) return null;
    return convertActorType(actor, target, {
      updateTokenDefaults: result.updateTokenDefaults,
      unlinkToken: result.unlinkToken,
    });
  }

  return convertActorType(actor, target);
}
