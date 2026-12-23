/**
 * Canvas combat hotkeys: A attacks, C casts.
 * Foundry's character sheet defaults to C and consumes the key first, so the
 * sheet shortcut is moved to S when both still share C.
 * Foundry also defaults token movement to WASD and canvas pan to the arrows.
 * Those collide with A/S, and pan makes the map slide opposite the arrow, so
 * default movement is moved onto the arrow keys.
 */

export const ATTACK_HOTKEY = "KeyA";
export const CAST_HOTKEY = "KeyC";
export const CHARACTER_SHEET_FALLBACK_HOTKEY = "KeyS";

export const TOKEN_MOVE_HOTKEYS = [
  { action: "moveUp", wasd: "KeyW", arrow: "ArrowUp" },
  { action: "moveLeft", wasd: "KeyA", arrow: "ArrowLeft" },
  { action: "moveDown", wasd: "KeyS", arrow: "ArrowDown" },
  { action: "moveRight", wasd: "KeyD", arrow: "ArrowRight" },
];

export const PAN_ARROW_HOTKEYS = [
  { action: "panUp", arrow: "ArrowUp" },
  { action: "panLeft", arrow: "ArrowLeft" },
  { action: "panDown", arrow: "ArrowDown" },
  { action: "panRight", arrow: "ArrowRight" },
];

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

function cloneBindings(bindings) {
  return (Array.isArray(bindings) ? bindings : []).map((binding) => {
    const next = { key: binding?.key };
    if (binding?.modifiers?.length) next.modifiers = [...binding.modifiers];
    return next;
  });
}

function bindingSignature(bindings) {
  return cloneBindings(bindings)
    .map((binding) => `${binding.key}|${(binding.modifiers ?? []).join(",")}`)
    .join(";");
}

function bindingsEqual(left, right) {
  return bindingSignature(left) === bindingSignature(right);
}

/**
 * Drop Foundry's default WASD token-move keys. If that leaves the action empty,
 * put the matching arrow key on it so Left still moves left.
 * Custom non-WASD bindings are kept.
 * @param {Array<{key?: string, modifiers?: string[]}>} bindings
 * @param {{wasd: string, arrow: string}} keys
 * @returns {Array<{key?: string, modifiers?: string[]}>|null}
 */
export function tokenMoveBindingsWithoutWasd(bindings, keys) {
  const current = cloneBindings(bindings);
  const next = current.filter((binding) => !isPlainHotkey(binding, keys.wasd));
  const hasArrow = hasPlainHotkey(next, keys.arrow);
  const hasCustom = next.some((binding) => !isPlainHotkey(binding, keys.arrow));
  if (!hasArrow && !hasCustom) next.push({ key: keys.arrow });
  if (bindingsEqual(current, next)) return null;
  return next;
}

/**
 * Remove a plain arrow from a pan action so it can move tokens instead.
 * Numpad and other pan keys stay in place.
 * @param {Array<{key?: string, modifiers?: string[]}>} bindings
 * @param {string} arrow
 * @returns {Array<{key?: string, modifiers?: string[]}>|null}
 */
export function panBindingsWithoutArrow(bindings, arrow) {
  const current = cloneBindings(bindings);
  if (!hasPlainHotkey(current, arrow)) return null;
  return current.filter((binding) => !isPlainHotkey(binding, arrow));
}

export async function migrateCanvasMovementHotkeys() {
  if (!game.keybindings?.get || !game.keybindings?.set) return false;
  let changed = false;

  for (const keys of TOKEN_MOVE_HOTKEYS) {
    let current;
    try {
      current = game.keybindings.get("core", keys.action);
    } catch (_err) {
      continue;
    }
    const next = tokenMoveBindingsWithoutWasd(current, keys);
    if (!next) continue;
    await game.keybindings.set("core", keys.action, next);
    changed = true;
  }

  for (const keys of PAN_ARROW_HOTKEYS) {
    let moveBindings;
    let panBindings;
    try {
      moveBindings = game.keybindings.get("core", keys.action.replace("pan", "move"));
      panBindings = game.keybindings.get("core", keys.action);
    } catch (_err) {
      continue;
    }
    if (!hasPlainHotkey(moveBindings, keys.arrow)) continue;
    const next = panBindingsWithoutArrow(panBindings, keys.arrow);
    if (!next) continue;
    await game.keybindings.set("core", keys.action, next);
    changed = true;
  }

  return changed;
}
