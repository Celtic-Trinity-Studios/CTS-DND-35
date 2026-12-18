/**
 * UI entry points for converting world Actors between Character and NPC:
 *  - "Convert to NPC" / "Convert to Character" context menu options in the Actors sidebar
 */

import { canConvertActorType, promptConvertActorType } from "../helpers/actor-type.mjs";

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function getEntryIdFromElement(li) {
  const el = li instanceof HTMLElement ? li : li?.[0];
  const target = el?.matches?.("[data-entry-id], [data-document-id]")
    ? el
    : el?.closest?.("[data-entry-id], [data-document-id]") ?? el;
  return target?.dataset?.entryId ?? target?.dataset?.documentId ?? "";
}

function resolveActorFromElement(li) {
  const id = getEntryIdFromElement(li);
  return id ? game.actors?.get(id) ?? null : null;
}

function appendConvertActorTypeContextOptions(options) {
  if (!Array.isArray(options)) return;

  const toNpcLabel = localize("CTSDND35.ActorType.ConvertToNpc", "Convert to NPC");
  if (!options.some((o) => o?.classes === "cts-ctx-convert-to-npc")) {
    options.push({
      name: toNpcLabel,
      icon: '<i class="fas fa-right-left"></i>',
      classes: "cts-ctx-convert-to-npc",
      condition: (li) => {
        const actor = resolveActorFromElement(li);
        return Boolean(actor && actor.type === "character" && canConvertActorType(actor));
      },
      callback: (li) => {
        const actor = resolveActorFromElement(li);
        if (actor) promptConvertActorType(actor);
      },
    });
  }

  const toCharLabel = localize("CTSDND35.ActorType.ConvertToCharacter", "Convert to Character");
  if (!options.some((o) => o?.classes === "cts-ctx-convert-to-character")) {
    options.push({
      name: toCharLabel,
      icon: '<i class="fas fa-right-left"></i>',
      classes: "cts-ctx-convert-to-character",
      condition: (li) => {
        const actor = resolveActorFromElement(li);
        return Boolean(actor && actor.type === "npc" && canConvertActorType(actor));
      },
      callback: (li) => {
        const actor = resolveActorFromElement(li);
        if (actor) promptConvertActorType(actor);
      },
    });
  }
}

let _registered = false;

export function registerActorTypeHooks() {
  if (_registered) return;
  _registered = true;

  // v14 getActorContextOptions + legacy getActorDirectoryEntryContext
  Hooks.on("getActorContextOptions", (_app, options) => appendConvertActorTypeContextOptions(options));
  Hooks.on("getActorDirectoryEntryContext", (_html, options) => appendConvertActorTypeContextOptions(options));
}
