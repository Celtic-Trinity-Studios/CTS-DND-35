/**
 * Calendar window for CTS 3.5e SRD.
 * Shows the current date and time. The GM can run, pause, or jump the clock.
 */

import {
  CALENDAR_MONTHS,
  CLOCK_SPEEDS,
  lightingPhaseLabel,
} from "../helpers/calendar.mjs";
import {
  advanceWorldTime,
  calendarSnapshot,
  setSceneAboveGround,
  setSceneFollowClock,
  setWorldDateTime,
  writeClockState,
} from "../helpers/world-time.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

const PHASE_ICONS = {
  dawn: "fa-solid fa-cloud-sun",
  day: "fa-solid fa-sun",
  dusk: "fa-solid fa-cloud-sun",
  night: "fa-solid fa-moon",
};

function sceneContext(scene) {
  if (!scene) return null;
  const aboveGround = Boolean(scene.getFlag?.("cts-dnd-35", "aboveGround"));
  const followFlag = scene.getFlag?.("cts-dnd-35", "followClock");
  return {
    id: scene.id,
    name: scene.name,
    aboveGround,
    followClock: aboveGround && followFlag !== false,
  };
}

export class CalendarApp extends BaseApplication {
  static _instance = null;

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-calendar",
      classes: ["cts-dnd-35", "cts-calendar-app"],
      template: "systems/cts-dnd-35/templates/apps/calendar-app.hbs",
      width: 460,
      height: "auto",
      resizable: true,
    });
  }

  get title() {
    return game.i18n.localize("CTSDND35.Calendar.Title");
  }

  static open() {
    if (!this._instance) this._instance = new this();
    this._instance.render(true, { focus: true });
    return this._instance;
  }

  getData() {
    const snap = calendarSnapshot();
    const scene = canvas?.scene ?? null;
    let statusLabel = game.i18n.localize("CTSDND35.Calendar.StatusMovement");
    if (snap.combat) statusLabel = game.i18n.localize("CTSDND35.Calendar.StatusCombat");
    else if (snap.paused) statusLabel = game.i18n.localize("CTSDND35.Calendar.StatusPausedGame");
    else if (snap.clock.mode === "paused") statusLabel = game.i18n.localize("CTSDND35.Calendar.StatusPaused");
    else if (snap.clock.mode === "realtime") statusLabel = game.i18n.localize("CTSDND35.Calendar.StatusRunning");

    return {
      ...snap,
      isGM: Boolean(game.user?.isGM),
      phaseLabel: lightingPhaseLabel(snap.phase),
      phaseIcon: PHASE_ICONS[snap.phase] || PHASE_ICONS.day,
      statusLabel,
      dayNumber: snap.dayOfMonth + 1,
      modes: [
        { id: "paused", label: game.i18n.localize("CTSDND35.Calendar.ModePaused"), selected: snap.clock.mode === "paused" },
        { id: "movement", label: game.i18n.localize("CTSDND35.Calendar.ModeMovement"), selected: snap.clock.mode === "movement" },
        { id: "realtime", label: game.i18n.localize("CTSDND35.Calendar.ModeRealtime"), selected: snap.clock.mode === "realtime" },
      ],
      realtime: snap.clock.mode === "realtime",
      months: CALENDAR_MONTHS.map((month, index) => ({
        index,
        name: month.name,
        selected: index === snap.month,
      })),
      speeds: CLOCK_SPEEDS.map((speed) => ({
        value: speed,
        label: game.i18n.format("CTSDND35.Calendar.SpeedValue", { speed }),
        selected: speed === snap.clock.speed,
      })),
      advances: [
        { seconds: 6, label: game.i18n.localize("CTSDND35.Calendar.AdvanceRound") },
        { seconds: 60, label: game.i18n.localize("CTSDND35.Calendar.AdvanceMinute") },
        { seconds: 600, label: game.i18n.localize("CTSDND35.Calendar.AdvanceTenMinutes") },
        { seconds: 3600, label: game.i18n.localize("CTSDND35.Calendar.AdvanceHour") },
        { seconds: 28800, label: game.i18n.localize("CTSDND35.Calendar.AdvanceRest") },
        { seconds: 86400, label: game.i18n.localize("CTSDND35.Calendar.AdvanceDay") },
      ],
      scene: sceneContext(scene),
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html?.[0] ?? html;
    if (!root || !game.user?.isGM) return;

    root.querySelectorAll("[data-calendar-mode]").forEach((button) => {
      button.addEventListener("click", async (ev) => {
        ev.preventDefault();
        await writeClockState({ mode: button.dataset.calendarMode });
        this.render(false);
      });
    });

    root.querySelector("select[name='clockSpeed']")?.addEventListener("change", async (ev) => {
      await writeClockState({ speed: Number(ev.currentTarget.value) || 1 });
      this.render(false);
    });

    root.querySelectorAll("[data-calendar-advance]").forEach((button) => {
      button.addEventListener("click", async (ev) => {
        ev.preventDefault();
        await advanceWorldTime(Number(button.dataset.calendarAdvance) || 0);
      });
    });

    root.querySelector("[data-calendar-action='set-time']")?.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const year = Number(root.querySelector("[name='year']")?.value);
      const month = Number(root.querySelector("[name='month']")?.value);
      const day = Number(root.querySelector("[name='day']")?.value);
      const hour = Number(root.querySelector("[name='hour']")?.value);
      const minute = Number(root.querySelector("[name='minute']")?.value);
      const second = Number(root.querySelector("[name='second']")?.value);
      await setWorldDateTime({
        year,
        month,
        dayOfMonth: Math.max(0, day - 1),
        hour,
        minute,
        second,
      });
    });

    root.querySelector("input[name='aboveGround']")?.addEventListener("change", async (ev) => {
      const scene = canvas?.scene;
      if (!scene) return;
      await setSceneAboveGround(scene, ev.currentTarget.checked);
      this.render(false);
    });

    root.querySelector("input[name='followClock']")?.addEventListener("change", async (ev) => {
      const scene = canvas?.scene;
      if (!scene) return;
      await setSceneFollowClock(scene, ev.currentTarget.checked);
      this.render(false);
    });
  }
}
