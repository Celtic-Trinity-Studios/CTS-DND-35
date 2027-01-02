/**
 * Applies GM-pushed settings inside each player's browser.
 */

import {
  addPush,
  effectivePushes,
  isPushableSetting,
  planPushChanges,
  readPushEntries,
  removePush,
} from "../helpers/player-settings.mjs";

const SYSTEM_ID = "cts-dnd-35";
const SETTING = "playerSettingsPush";
const OPTION = "ctsPlayerPush";

let reloadPrompt = null;

export function splitSettingKey(key) {
  const i = key.indexOf(".");
  return [key.slice(0, i), key.slice(i + 1)];
}

export function getPushEntries() {
  try {
    return readPushEntries(game.settings.get(SYSTEM_ID, SETTING));
  } catch {
    return [];
  }
}

function saveEntries(entries) {
  if (!game.user?.isGM) throw new Error("Only a GM can push player settings.");
  return game.settings.set(SYSTEM_ID, SETTING, { entries });
}

export function pushPlayerSettings({ values, targets, locked }) {
  return saveEntries(addPush(getPushEntries(), { values, targets, locked, makeId: () => foundry.utils.randomID() }));
}

export function releasePlayerSetting(id) {
  return saveEntries(removePush(getPushEntries(), id));
}

export function releaseAllPlayerSettings() {
  return saveEntries([]);
}

function isPlayer() {
  return Boolean(game.user) && !game.user.isGM;
}

function appliedKey() {
  return `${SYSTEM_ID}.appliedPush.${game.world?.id}.${game.user.id}`;
}

function readApplied() {
  try {
    const list = JSON.parse(game.settings.storage.get("client").getItem(appliedKey()) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeApplied(list) {
  game.settings.storage.get("client").setItem(appliedKey(), JSON.stringify(list));
}

function registered(entries) {
  return entries.filter((e) => game.settings.settings.has(e.key));
}

function currentValue(key) {
  return game.settings.get(...splitSettingKey(key));
}

/** Before the canvas exists, write straight to storage so no change handler runs early. */
function applyBeforeCanvas() {
  if (!isPlayer()) return;
  const { changes, applied } = planPushChanges(registered(getPushEntries()), game.user.id, readApplied(), currentValue);
  const storage = game.settings.storage.get("client");
  for (const e of changes) storage.setItem(e.key, JSON.stringify(e.value));
  writeApplied(applied);
}

async function applyLive() {
  if (!isPlayer()) return;
  const { changes, applied } = planPushChanges(registered(getPushEntries()), game.user.id, readApplied(), currentValue);
  writeApplied(applied);
  let needsReload = false;
  let count = 0;
  for (const e of changes) {
    try {
      await game.settings.set(...splitSettingKey(e.key), e.value, { [OPTION]: true });
      count += 1;
      if (game.settings.settings.get(e.key)?.requiresReload) needsReload = true;
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not apply pushed setting ${e.key}.`, err);
    }
  }
  if (count) ui.notifications?.info(`The GM updated ${count} of your settings.`);
  const config = [...(foundry.applications.instances?.values() ?? [])]
    .find((app) => app instanceof foundry.applications.settings.SettingsConfig);
  if (config?.rendered) config.render();
  if (needsReload && !reloadPrompt) {
    reloadPrompt = foundry.applications.settings.SettingsConfig.reloadConfirm({ world: false })
      .finally(() => { reloadPrompt = null; });
  }
}

function lockedValue(key) {
  return effectivePushes(getPushEntries(), game.user.id).find((e) => e.key === key && e.locked);
}

function enforceLock(key, value, options) {
  if (options?.[OPTION] || !isPushableSetting(key) || !isPlayer()) return;
  const lock = lockedValue(key);
  if (!lock || lock.value === value) return;
  const name = game.i18n.localize(game.settings.settings.get(key)?.name || key);
  ui.notifications?.warn(`The GM has locked "${name}".`);
  setTimeout(() => game.settings.set(...splitSettingKey(key), lock.value, { [OPTION]: true }), 0);
}

function markLockedInputs(app, element) {
  if (!isPlayer()) return;
  const root = element instanceof HTMLElement ? element : app?.element;
  if (!root?.querySelector) return;
  for (const e of effectivePushes(getPushEntries(), game.user.id)) {
    if (!e.locked) continue;
    const input = root.querySelector(`[name="${e.key}"]`);
    if (!input) continue;
    input.disabled = true;
    input.setAttribute("disabled", "");
    const group = input.closest(".form-group");
    if (group && !group.querySelector(".cts-locked-setting")) {
      const note = document.createElement("p");
      note.className = "hint cts-locked-setting";
      note.innerHTML = `<i class="fa-solid fa-lock" inert></i> Locked by the GM.`;
      group.append(note);
    }
  }
}

export function registerPlayerSettingsPush(menuType) {
  game.settings.register(SYSTEM_ID, SETTING, {
    name: "Pushed player settings",
    scope: "world",
    config: false,
    type: Object,
    default: { entries: [] },
    onChange: () => {
      applyLive().catch((err) => console.warn("CTS 3.5e SRD | Could not apply pushed settings.", err));
      menuType.refresh?.();
    },
  });
  game.settings.registerMenu(SYSTEM_ID, "playerSettingsMenu", {
    name: "Player Settings",
    label: "Push Settings to Players",
    hint: "Set performance, sheet, and control options in your players' browsers, once or locked.",
    icon: "fa-solid fa-sliders",
    type: menuType,
    restricted: true,
  });
  Hooks.once("setup", () => {
    try {
      applyBeforeCanvas();
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not apply pushed settings.", err);
    }
  });
  Hooks.on("clientSettingChanged", enforceLock);
  Hooks.on("renderSettingsConfig", markLockedInputs);
}
