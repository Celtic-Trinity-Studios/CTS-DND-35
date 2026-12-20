import assert from "node:assert/strict";
import {
  CALENDAR_YEAR_ZERO,
  ROUND_SECONDS,
  combatTickDuration,
  componentsFromWorldTime,
  durationTiming,
  formatCalendarDate,
  formatClockTime,
  isTeleportMovement,
  lightingPhaseForHour,
  lightingPresetForPhase,
  movementSeconds,
  normalizeClockMode,
  remainingRoundsFromExpiry,
  syncDurationToWorldTime,
  worldTimeFromComponents,
} from "../module/helpers/calendar.mjs";

const start = worldTimeFromComponents({
  year: CALENDAR_YEAR_ZERO,
  month: 0,
  dayOfMonth: 0,
  hour: 8,
  minute: 0,
  second: 0,
});
assert.equal(start, 8 * 3600);

const parts = componentsFromWorldTime(start);
assert.equal(parts.year, CALENDAR_YEAR_ZERO);
assert.equal(parts.month, 0);
assert.equal(parts.dayOfMonth, 0);
assert.equal(parts.hour, 8);
assert.equal(formatClockTime(parts.hour, parts.minute, parts.second), "8:00:00 AM");
assert.equal(formatClockTime(0, 5, 9), "12:05:09 AM");
assert.equal(formatClockTime(15, 42, 7), "3:42:07 PM");
assert.match(formatCalendarDate(parts), /Deepwinter 1, 591/);

const nextDay = componentsFromWorldTime(start + 24 * 3600);
assert.equal(nextDay.dayOfMonth, 1);
assert.equal(worldTimeFromComponents({
  year: nextDay.year,
  month: nextDay.month,
  dayOfMonth: nextDay.dayOfMonth,
  hour: nextDay.hour,
  minute: nextDay.minute,
  second: nextDay.second,
}), start + 24 * 3600);

assert.equal(lightingPhaseForHour(5), "dawn");
assert.equal(lightingPhaseForHour(8), "day");
assert.equal(lightingPhaseForHour(17), "dusk");
assert.equal(lightingPhaseForHour(21), "night");
assert.equal(lightingPhaseForHour(2), "night");
assert.equal(lightingPresetForPhase("day", ""), "day");
assert.equal(lightingPresetForPhase("day", "overcast"), "overcast");
assert.equal(lightingPresetForPhase("night", "day"), "moon");
assert.equal(lightingPresetForPhase("dusk", "day"), "dusk");
assert.equal(lightingPresetForPhase("day", "magical"), null);

const timing = durationTiming(10, 1000);
assert.equal(timing.durationSeconds, 10 * ROUND_SECONDS);
assert.equal(timing.expiresAtWorldTime, 1000 + 60);
assert.equal(remainingRoundsFromExpiry(timing.expiresAtWorldTime, 1000), 10);
assert.equal(remainingRoundsFromExpiry(timing.expiresAtWorldTime, 1001), 10);
assert.equal(remainingRoundsFromExpiry(timing.expiresAtWorldTime, 1054), 1);
assert.equal(remainingRoundsFromExpiry(timing.expiresAtWorldTime, 1060), 0);

const stamped = syncDurationToWorldTime({ roundsRemaining: 10 }, 2000);
assert.equal(stamped.expiresAtWorldTime, 2060);
assert.equal(stamped.roundsRemaining, 10);
assert.equal(stamped.changed, true);

const later = syncDurationToWorldTime(stamped, 2030);
assert.equal(later.roundsRemaining, 5);
assert.equal(later.expired, false);

const expired = syncDurationToWorldTime(stamped, 2060);
assert.equal(expired.expired, true);
assert.equal(expired.roundsRemaining, 0);

const ticked = combatTickDuration({ roundsRemaining: 3, expiresAtWorldTime: 9999 }, 500);
assert.equal(ticked.roundsRemaining, 2);
assert.equal(ticked.expiresAtWorldTime, 512);
assert.equal(ticked.expired, false);

assert.equal(normalizeClockMode({}), "movement");
assert.equal(normalizeClockMode({ running: true }), "movement");
assert.equal(normalizeClockMode({ running: false }), "paused");
assert.equal(normalizeClockMode({ mode: "realtime" }), "realtime");
assert.equal(movementSeconds(30, 30), 6);
assert.equal(movementSeconds(5, 30), 1);
assert.equal(movementSeconds(60, 30), 12);
assert.equal(movementSeconds(30, 20), 9);
assert.equal(movementSeconds(0, 30), 0);
assert.equal(isTeleportMovement({ passed: { waypoints: [{ action: "displace" }] } }), true);
assert.equal(isTeleportMovement({ passed: { waypoints: [{ action: "walk" }] } }), false);

console.log("calendar tests passed");
