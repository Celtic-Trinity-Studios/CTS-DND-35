/**
 * World clock runtime for CTS 3.5e SRD.
 * Combat advances 6 seconds per round. Outside combat the default clock is
 * movement-based: time stays paused until a token moves, unless the GM turns
 * on "as time passes".
 */

import {
  CLOCK_MODES,
  CLOCK_SPEEDS,
  CTS_CALENDAR_CONFIG,
  DEFAULT_START_HOUR,
  SECONDS_PER_HOUR,
  currentWorldTime,
  formatCalendarStamp,
  isActiveGm,
  isCombatClockActive,
  lightingPhaseForHour,
  lightingPresetForPhase,
  normalizeClockMode,
  worldTimeFromComponents,
} from "./calendar.mjs";
import { applyLightingPreset } from "./lighting.mjs";

export const SYSTEM_ID = "cts-dnd-35";
export const CLOCK_SETTING = "calendarClock";
export const INIT_SETTING = "calendarInitialized";

const CLOCK_TICK_MS = 1000;

let clockTimer = null;
let lastClockRealMs = 0;
let clockBusy = false;
let applyingClockLight = false;

export function registerCalendarConfig() {
  if (!globalThis.CONFIG?.time) return;
  CONFIG.time.roundTime = 6;
  CONFIG.time.turnTime = 0;
  CONFIG.time.worldCalendarConfig = foundry.utils.deepClone(CTS_CALENDAR_CONFIG);
}

export function registerCalendarSettings() {
  game.settings.register(SYSTEM_ID, CLOCK_SETTING, {
    name: "Calendar clock",
    hint: "Clock mode and realtime speed. Movement is the default: time advances when tokens move.",
    scope: "world",
    config: false,
    type: Object,
    default: { mode: "movement", running: false, speed: 1 },
  });
  game.settings.register(SYSTEM_ID, INIT_SETTING, {
    name: "Calendar initialized",
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });
}

export function readClockState() {
  try {
    const raw = game.settings.get(SYSTEM_ID, CLOCK_SETTING) ?? {};
    const speed = CLOCK_SPEEDS.includes(Number(raw.speed)) ? Number(raw.speed) : 1;
    const mode = normalizeClockMode(raw);
    return {
      mode,
      running: mode === "realtime",
      speed,
    };
  } catch {
    return { mode: "movement", running: false, speed: 1 };
  }
}

export async function writeClockState(patch = {}) {
  if (!game.user?.isGM) return readClockState();
  const current = readClockState();
  const next = { ...current, ...patch };
  if (!CLOCK_SPEEDS.includes(Number(next.speed))) next.speed = 1;
  if (patch.mode != null) next.mode = CLOCK_MODES.includes(patch.mode) ? patch.mode : current.mode;
  else if (patch.running === true) next.mode = "realtime";
  else if (patch.running === false && current.mode === "realtime") next.mode = "paused";
  next.mode = normalizeClockMode(next);
  next.running = next.mode === "realtime";
  await game.settings.set(SYSTEM_ID, CLOCK_SETTING, {
    mode: next.mode,
    running: next.running,
    speed: next.speed,
  });
  return readClockState();
}

export function calendarSnapshot() {
  const stamp = formatCalendarStamp(currentWorldTime());
  const clock = readClockState();
  const combat = isCombatClockActive();
  const paused = Boolean(game.paused);
  return {
    ...stamp,
    clock,
    combat,
    paused,
    live: clock.mode === "realtime" && !combat && !paused,
    worldTime: currentWorldTime(),
  };
}

export async function initializeCalendarIfNeeded() {
  if (!isActiveGm()) return;
  try {
    if (game.settings.get(SYSTEM_ID, INIT_SETTING)) return;
  } catch {
    return;
  }
  if (currentWorldTime() === 0 && typeof game.time?.set === "function") {
    await game.time.set(DEFAULT_START_HOUR * SECONDS_PER_HOUR);
  } else if (currentWorldTime() === 0 && typeof game.time?.advance === "function") {
    await game.time.advance(DEFAULT_START_HOUR * SECONDS_PER_HOUR);
  }
  await game.settings.set(SYSTEM_ID, INIT_SETTING, true);
}

export async function advanceWorldTime(seconds, options = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Only the GM can advance the calendar.");
    return currentWorldTime();
  }
  const delta = Math.trunc(Number(seconds) || 0);
  if (!delta) return currentWorldTime();
  if (typeof game.time?.advance === "function") {
    return game.time.advance(delta, options);
  }
  return currentWorldTime();
}

export async function setWorldDateTime(parts = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Only the GM can set the calendar.");
    return currentWorldTime();
  }
  const target = worldTimeFromComponents(parts);
  if (typeof game.time?.set === "function") {
    return game.time.set(target);
  }
  const delta = target - currentWorldTime();
  return advanceWorldTime(delta);
}

function sceneFollowsClock(scene) {
  if (!scene) return false;
  const aboveGround = Boolean(scene.getFlag?.(SYSTEM_ID, "aboveGround"));
  if (!aboveGround) return false;
  const follow = scene.getFlag?.(SYSTEM_ID, "followClock");
  return follow !== false;
}

export async function setSceneAboveGround(scene, aboveGround) {
  if (!scene || !game.user?.isGM) return;
  const next = Boolean(aboveGround);
  await scene.update({
    [`flags.${SYSTEM_ID}.aboveGround`]: next,
    [`flags.${SYSTEM_ID}.followClock`]: next,
  });
  if (next) await applyClockLightingToScene(scene);
}

export async function setSceneFollowClock(scene, followClock) {
  if (!scene || !game.user?.isGM) return;
  await scene.setFlag(SYSTEM_ID, "followClock", Boolean(followClock));
  if (followClock) await applyClockLightingToScene(scene);
}

export async function applyClockLightingToScene(scene) {
  if (!sceneFollowsClock(scene)) return false;
  const current = scene.getFlag?.(SYSTEM_ID, "lighting") || "";
  const hour = formatCalendarStamp(currentWorldTime()).hour;
  const phase = lightingPhaseForHour(hour);
  const presetId = lightingPresetForPhase(phase, current);
  if (!presetId || presetId === current) return false;
  applyingClockLight = true;
  try {
    await applyLightingPreset(scene, presetId, {
      animate: scene.id === canvas?.scene?.id,
      fromClock: true,
    });
  } finally {
    applyingClockLight = false;
  }
  return true;
}

export async function applyClockLightingToWorld() {
  if (!isActiveGm()) return;
  for (const scene of game.scenes ?? []) {
    try {
      await applyClockLightingToScene(scene);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not follow the calendar light on a scene.", err);
    }
  }
}

export function isApplyingClockLight() {
  return applyingClockLight;
}

export async function markManualLighting(scene) {
  if (!scene || !game.user?.isGM || applyingClockLight) return;
  if (!scene.getFlag?.(SYSTEM_ID, "aboveGround")) return;
  if (scene.getFlag?.(SYSTEM_ID, "followClock") === false) return;
  await scene.setFlag(SYSTEM_ID, "followClock", false);
}

function shouldRunPlayClock() {
  if (!isActiveGm()) return false;
  const clock = readClockState();
  if (clock.mode !== "realtime") return false;
  if (game.paused) return false;
  if (isCombatClockActive()) return false;
  return true;
}

async function tickPlayClock() {
  if (clockBusy || !shouldRunPlayClock()) {
    lastClockRealMs = Date.now();
    return;
  }
  const now = Date.now();
  const elapsed = lastClockRealMs ? now - lastClockRealMs : CLOCK_TICK_MS;
  lastClockRealMs = now;
  const clock = readClockState();
  const delta = Math.max(0, Math.floor((elapsed / 1000) * clock.speed));
  if (delta <= 0) return;
  clockBusy = true;
  try {
    await advanceWorldTime(delta, { ctsPlayClock: true });
  } catch (err) {
    console.warn("CTS 3.5e SRD | Play clock could not advance time.", err);
  } finally {
    clockBusy = false;
  }
}

export function startPlayClock() {
  stopPlayClock();
  lastClockRealMs = Date.now();
  clockTimer = setInterval(() => {
    tickPlayClock();
  }, CLOCK_TICK_MS);
}

export function stopPlayClock() {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

export function shouldSyncDurationsFromWorldTime(_deltaSeconds) {
  return true;
}

export function shouldAdvanceTimeFromMovement() {
  if (!isActiveGm()) return false;
  if (game.paused) return false;
  if (isCombatClockActive()) return false;
  return readClockState().mode === "movement";
}

export async function migrateClockModeIfNeeded() {
  if (!isActiveGm()) return readClockState();
  try {
    const raw = game.settings.get(SYSTEM_ID, CLOCK_SETTING) ?? {};
    if (CLOCK_MODES.includes(raw.mode)) return readClockState();
    return writeClockState({ mode: normalizeClockMode(raw) });
  } catch {
    return readClockState();
  }
}
