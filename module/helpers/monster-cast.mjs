/**
 * Match imported monster names to the SRD bestiary and describe cast-screen
 * breath weapons and spells when the actor itself has no usable items.
 */

export function monsterMatchKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bdragon\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function spellNameKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
