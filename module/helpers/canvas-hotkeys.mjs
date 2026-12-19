/**
 * Canvas combat hotkeys: A attacks, C casts.
 * Foundry's character sheet defaults to C and consumes the key first, so the
 * sheet shortcut is moved to S when both still share C.
 */

export const ATTACK_HOTKEY = "KeyA";
export const CAST_HOTKEY = "KeyC";
export const CHARACTER_SHEET_FALLBACK_HOTKEY = "KeyS";

export function isPlainHotkey(binding, key) {
  return binding?.key === key && !(binding.modifiers?.length);
}

export function hasPlainHotkey(bindings, key) {
  return (bindings ?? []).some((binding) => isPlainHotkey(binding, key));
}

/**
 * If Cast and the character sheet both use unmodified C, drop C from the sheet
 * and put the sheet on S unless S is already bound there.
 * @param {Array<{key?: string, modifiers?: string[]}>} sheetBindings
 * @param {Array<{key?: string, modifiers?: string[]}>} castBindings
 * @returns {Array<{key?: string, modifiers?: string[]}>|null} Next sheet bindings, or null when unchanged.
 */
export function characterSheetBindingsForCastHotkey(sheetBindings, castBindings) {
  const sheet = Array.isArray(sheetBindings) ? sheetBindings : [];
  if (!hasPlainHotkey(castBindings, CAST_HOTKEY)) return null;
  if (!hasPlainHotkey(sheet, CAST_HOTKEY)) return null;

  const next = sheet.filter((binding) => !isPlainHotkey(binding, CAST_HOTKEY));
  if (!hasPlainHotkey(next, CHARACTER_SHEET_FALLBACK_HOTKEY)) {
    next.push({ key: CHARACTER_SHEET_FALLBACK_HOTKEY });
  }
  return next;
}

export async function migrateCharacterSheetOffCastHotkey() {
  if (!game.keybindings?.get || !game.keybindings?.set) return false;
  let sheet;
  let cast;
  try {
    sheet = game.keybindings.get("core", "characterSheet");
    cast = game.keybindings.get("cts-dnd-35", "openSpellcastingWindow");
  } catch (_err) {
    return false;
  }
  const next = characterSheetBindingsForCastHotkey(sheet, cast);
  if (!next) return false;
  await game.keybindings.set("core", "characterSheet", next);
  return true;
}
