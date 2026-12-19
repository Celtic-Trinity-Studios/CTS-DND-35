/**
 * Calendar HUD, clock runtime, buff expiry, and outdoor lighting.
 */

import { CalendarApp } from "../apps/calendar-app.mjs";
import { lightingPhaseLabel } from "../helpers/calendar.mjs";
import {
  applyClockLightingToWorld,
  calendarSnapshot,
  initializeCalendarIfNeeded,
  registerCalendarSettings,
  startPlayClock,
} from "../helpers/world-time.mjs";
import { syncSpellBuffsToWorldTime } from "./spell-automation.mjs";
import { syncSpellAreasToWorldTime } from "./spell-areas.mjs";

const HUD_ID = "cts-calendar-hud";

function hudRoot() {
  return document.getElementById(HUD_ID);
}

function renderCalendarHud() {
  if (!game?.ready) return;
  let root = hudRoot();
  if (!root) {
    root = document.createElement("button");
    root.id = HUD_ID;
    root.type = "button";
    root.className = "cts-calendar-hud";
    root.addEventListener("click", (ev) => {
      ev.preventDefault();
      CalendarApp.open();
    });
    document.body.appendChild(root);
  }

  const snap = calendarSnapshot();
  const phase = lightingPhaseLabel(snap.phase);
  let state = "";
  if (snap.combat) state = game.i18n.localize("CTSDND35.Calendar.HudCombat");
  else if (snap.paused || !snap.clock.running) state = game.i18n.localize("CTSDND35.Calendar.HudPaused");
  else if (snap.clock.speed !== 1) state = game.i18n.format("CTSDND35.Calendar.HudSpeed", { speed: snap.clock.speed });

  root.dataset.phase = snap.phase;
  root.title = game.i18n.localize("CTSDND35.Calendar.HudHint");
  root.innerHTML = `
    <span class="cts-calendar-hud-date">${snap.dateLabel}</span>
    <span class="cts-calendar-hud-time">${snap.timeLabel}</span>
    <span class="cts-calendar-hud-phase">${phase}</span>
    ${state ? `<span class="cts-calendar-hud-state">${state}</span>` : ""}
  `;

  const app = CalendarApp._instance;
  if (!app?.rendered) return;
  const appRoot = app.element?.[0] ?? app.element;
  const active = document.activeElement;
  if (appRoot && active && appRoot.contains(active) && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
  app.render(false);
}

async function handleWorldTimeChange(worldTime, _delta) {
  renderCalendarHud();
  if (!game.user?.isGM) return;
  try {
    await applyClockLightingToWorld();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Calendar lighting update failed.", err);
  }
  try {
    await syncSpellBuffsToWorldTime(worldTime);
    await syncSpellAreasToWorldTime(worldTime);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Calendar duration sync failed.", err);
  }
}

export { registerCalendarSettings };

export function registerCalendarRuntime() {
  Hooks.on("canvasReady", () => renderCalendarHud());
  Hooks.on("updateWorldTime", (worldTime, delta) => {
    handleWorldTimeChange(worldTime, delta);
  });
  Hooks.on("pauseGame", () => renderCalendarHud());
  Hooks.on("combatStart", () => renderCalendarHud());
  Hooks.on("updateCombat", () => renderCalendarHud());
  Hooks.on("deleteCombat", async () => {
    renderCalendarHud();
    if (!game.user?.isGM) return;
    try {
      await syncSpellBuffsToWorldTime();
      await syncSpellAreasToWorldTime();
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not sync durations after combat.", err);
    }
  });
  Hooks.on("updateScene", (scene, changes) => {
    if (scene?.id !== canvas?.scene?.id) return;
    if (changes?.flags?.["cts-dnd-35"]) renderCalendarHud();
    if (CalendarApp._instance?.rendered) CalendarApp._instance.render(false);
  });

  renderCalendarHud();
}

export async function startCalendarForWorld() {
  try {
    game.time?.initializeCalendar?.();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not apply the world calendar.", err);
  }
  try {
    await initializeCalendarIfNeeded();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not initialize the calendar.", err);
  }
  try {
    await applyClockLightingToWorld();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not apply calendar lighting.", err);
  }
  if (game.user?.isGM) startPlayClock();
  renderCalendarHud();
}
