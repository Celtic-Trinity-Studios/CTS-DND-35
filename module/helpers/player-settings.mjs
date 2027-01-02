/**
 * Rules for GM-pushed player settings. Pure functions only.
 *
 * The world stores a list of entries: { id, key, value, locked, target }.
 * `target` is ALL_PLAYERS or one user id. A player's own entry wins over the
 * entry for everyone. `id` changes on every push, so a one-time push applies
 * once per browser.
 */

export const ALL_PLAYERS = "all";

/** Only these per-browser settings can be pushed. Accessibility and device options stay with the player. */
export const PUSHABLE_SETTINGS = Object.freeze([
  { key: "core.performanceMode", group: "Performance" },
  { key: "core.maxFPS", group: "Performance" },
  { key: "core.lightAnimation", group: "Performance" },
  { key: "core.visionAnimation", group: "Performance" },
  { key: "core.mipmap", group: "Performance" },
  { key: "core.pixelRatioResolutionScaling", group: "Performance" },
  { key: "cts-dnd-35.actorSheetLayout", group: "Character sheet and controls" },
  { key: "cts-dnd-35.actorSheetVisualTheme", group: "Character sheet and controls" },
  { key: "cts-dnd-35.combatBarVisibility", group: "Character sheet and controls" },
  { key: "cts-dnd-35.openCombatWindowOnTarget", group: "Character sheet and controls" },
  { key: "cts-dnd-35.showTargetRing", group: "Character sheet and controls" },
  { key: "cts-dnd-35.showBlindSpot", group: "Character sheet and controls" },
  { key: "cts-dnd-35.showCursorDistance", group: "Character sheet and controls" },
]);

export const LOW_END_PRESET = Object.freeze({
  "core.performanceMode": 0,
  "core.maxFPS": 30,
  "core.lightAnimation": false,
  "core.visionAnimation": false,
  "core.mipmap": false,
  "core.pixelRatioResolutionScaling": false,
});

const ALLOWED = new Set(PUSHABLE_SETTINGS.map((row) => row.key));

export function isPushableSetting(key) {
  return ALLOWED.has(key);
}

export function readPushEntries(stored) {
  const list = Array.isArray(stored?.entries) ? stored.entries : [];
  return list
    .filter((e) => e && e.id && e.target && isPushableSetting(e.key) && ["string", "number", "boolean"].includes(typeof e.value))
    .map((e) => ({ id: String(e.id), key: e.key, value: e.value, locked: e.locked === true, target: String(e.target) }));
}

/**
 * Add a push. Pushing to everyone replaces individual entries for the same settings.
 * @param {object[]} entries
 * @param {{ values: Record<string, any>, targets: string[], locked: boolean, makeId: () => string }} push
 */
export function addPush(entries, { values, targets, locked, makeId }) {
  let next = readPushEntries({ entries });
  for (const [key, value] of Object.entries(values || {})) {
    if (!isPushableSetting(key)) continue;
    for (const target of targets || []) {
      next = next.filter((e) => e.key !== key || (target !== ALL_PLAYERS && e.target !== target));
      next.push({ id: makeId(), key, value, locked: Boolean(locked), target });
    }
  }
  return next;
}

export function removePush(entries, id) {
  return readPushEntries({ entries }).filter((e) => e.id !== id);
}

/** The entry in force for each setting on one player. */
export function effectivePushes(entries, userId) {
  const out = new Map();
  for (const e of readPushEntries({ entries })) {
    if (e.target === userId) out.set(e.key, e);
    else if (e.target === ALL_PLAYERS && !out.has(e.key)) out.set(e.key, e);
  }
  return [...out.values()];
}

/**
 * @param {object[]} entries
 * @param {string} userId
 * @param {string[]} applied  Ids of pushes this browser has already applied.
 * @param {(key: string) => any} current
 * @returns {{ changes: object[], applied: string[] }}
 */
export function planPushChanges(entries, userId, applied, current) {
  const list = readPushEntries({ entries });
  const seen = new Set(Array.isArray(applied) ? applied : []);
  const changes = [];
  for (const e of effectivePushes(list, userId)) {
    if ((e.locked || !seen.has(e.id)) && current(e.key) !== e.value) changes.push(e);
    seen.add(e.id);
  }
  // A push for everyone that an override shadowed should not fire later when the override is released.
  for (const e of list) if (e.target === ALL_PLAYERS) seen.add(e.id);
  return { changes, applied: list.filter((e) => seen.has(e.id)).map((e) => e.id) };
}
