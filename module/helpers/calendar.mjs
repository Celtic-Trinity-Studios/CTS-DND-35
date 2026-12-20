/**
 * Calendar math for CTS 3.5e SRD.
 * A 360-day year of twelve 30-day months keeps travel, rest, and buff durations easy to count.
 * Foundry stores world time as seconds; 1 combat round is 6 seconds.
 */

export const ROUND_SECONDS = 6;
export const SECONDS_PER_MINUTE = 60;
export const MINUTES_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
export const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * MINUTES_PER_HOUR;
export const SECONDS_PER_DAY = SECONDS_PER_HOUR * HOURS_PER_DAY;
export const CALENDAR_YEAR_ZERO = 591;
export const DEFAULT_START_HOUR = 8;

export const CALENDAR_MONTHS = Object.freeze([
  { name: "Deepwinter", abbreviation: "Deep", ordinal: 1, days: DAYS_PER_MONTH },
  { name: "Thaw", abbreviation: "Thaw", ordinal: 2, days: DAYS_PER_MONTH },
  { name: "Seedmoon", abbreviation: "Seed", ordinal: 3, days: DAYS_PER_MONTH },
  { name: "Bloommoon", abbreviation: "Bloom", ordinal: 4, days: DAYS_PER_MONTH },
  { name: "Highsun", abbreviation: "High", ordinal: 5, days: DAYS_PER_MONTH },
  { name: "Goldfield", abbreviation: "Gold", ordinal: 6, days: DAYS_PER_MONTH },
  { name: "Harvestmoon", abbreviation: "Harvest", ordinal: 7, days: DAYS_PER_MONTH },
  { name: "Leafturn", abbreviation: "Leaf", ordinal: 8, days: DAYS_PER_MONTH },
  { name: "Duskfall", abbreviation: "Dusk", ordinal: 9, days: DAYS_PER_MONTH },
  { name: "Frostmoon", abbreviation: "Frost", ordinal: 10, days: DAYS_PER_MONTH },
  { name: "Longnight", abbreviation: "Long", ordinal: 11, days: DAYS_PER_MONTH },
  { name: "Yearsend", abbreviation: "Year", ordinal: 12, days: DAYS_PER_MONTH },
]);

export const CALENDAR_WEEKDAYS = Object.freeze([
  { name: "Starday", abbreviation: "Star", ordinal: 1 },
  { name: "Sunday", abbreviation: "Sun", ordinal: 2 },
  { name: "Moonday", abbreviation: "Moon", ordinal: 3 },
  { name: "Godsday", abbreviation: "Gods", ordinal: 4 },
  { name: "Waterday", abbreviation: "Water", ordinal: 5 },
  { name: "Earthday", abbreviation: "Earth", ordinal: 6 },
  { name: "Freeday", abbreviation: "Free", ordinal: 7, isRestDay: true },
]);

export const CTS_CALENDAR_CONFIG = Object.freeze({
  name: "CTS 3.5e Calendar",
  description: "A 360-day calendar used by CTS 3.5e SRD. Each month has 30 days.",
  years: {
    yearZero: CALENDAR_YEAR_ZERO,
    firstWeekday: 0,
    leapYear: null,
  },
  months: {
    values: CALENDAR_MONTHS.map((month) => ({ ...month })),
  },
  days: {
    values: CALENDAR_WEEKDAYS.map((day) => ({ ...day })),
    daysPerYear: DAYS_PER_YEAR,
    hoursPerDay: HOURS_PER_DAY,
    minutesPerHour: MINUTES_PER_HOUR,
    secondsPerMinute: SECONDS_PER_MINUTE,
  },
  seasons: {
    values: [
      { name: "Spring", monthStart: 3, monthEnd: 5 },
      { name: "Summer", monthStart: 6, monthEnd: 8 },
      { name: "Autumn", monthStart: 9, monthEnd: 11 },
      { name: "Winter", monthStart: 12, monthEnd: 2 },
    ],
  },
});

export const CLOCK_SPEEDS = Object.freeze([1, 10, 60]);
export const CLOCK_MODES = Object.freeze(["paused", "movement", "realtime"]);
export const DEFAULT_TRAVEL_SPEED_FT = 30;

function whole(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

export function currentWorldTime() {
  return Math.max(0, whole(globalThis.game?.time?.worldTime, 0));
}

export function isCombatClockActive() {
  const combats = globalThis.game?.combats;
  if (combats?.some) return combats.some((combat) => combat?.started);
  return Boolean(globalThis.game?.combat?.started);
}

export function isActiveGm() {
  const user = globalThis.game?.user;
  if (!user) return false;
  const activeGm = globalThis.game?.users?.activeGM;
  if (activeGm) return user.id === activeGm.id;
  return Boolean(user.isGM);
}

/**
 * Break a world-time stamp into calendar parts.
 * Month and day indexes are 0-based to match Foundry's TimeComponents.
 */
export function componentsFromWorldTime(worldTime, { yearZero = CALENDAR_YEAR_ZERO } = {}) {
  const seconds = Math.max(0, whole(worldTime, 0));
  const daysTotal = Math.floor(seconds / SECONDS_PER_DAY);
  const secondOfDay = seconds % SECONDS_PER_DAY;
  const yearIndex = Math.floor(daysTotal / DAYS_PER_YEAR);
  const dayOfYear = daysTotal % DAYS_PER_YEAR;
  const month = Math.floor(dayOfYear / DAYS_PER_MONTH);
  const dayOfMonth = dayOfYear % DAYS_PER_MONTH;
  const hour = Math.floor(secondOfDay / SECONDS_PER_HOUR);
  const minute = Math.floor((secondOfDay % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const second = secondOfDay % SECONDS_PER_MINUTE;
  return {
    year: yearZero + yearIndex,
    month,
    day: dayOfYear,
    dayOfMonth,
    dayOfWeek: daysTotal % CALENDAR_WEEKDAYS.length,
    hour,
    minute,
    second,
  };
}

export function worldTimeFromComponents({
  year = CALENDAR_YEAR_ZERO,
  month = 0,
  dayOfMonth = 0,
  hour = 0,
  minute = 0,
  second = 0,
} = {}, { yearZero = CALENDAR_YEAR_ZERO } = {}) {
  const yearIndex = Math.max(0, whole(year, yearZero) - yearZero);
  const monthIndex = Math.min(MONTHS_PER_YEAR - 1, Math.max(0, whole(month, 0)));
  const dayIndex = Math.min(DAYS_PER_MONTH - 1, Math.max(0, whole(dayOfMonth, 0)));
  const hourValue = Math.min(HOURS_PER_DAY - 1, Math.max(0, whole(hour, 0)));
  const minuteValue = Math.min(MINUTES_PER_HOUR - 1, Math.max(0, whole(minute, 0)));
  const secondValue = Math.min(SECONDS_PER_MINUTE - 1, Math.max(0, whole(second, 0)));
  const days = yearIndex * DAYS_PER_YEAR + monthIndex * DAYS_PER_MONTH + dayIndex;
  return days * SECONDS_PER_DAY
    + hourValue * SECONDS_PER_HOUR
    + minuteValue * SECONDS_PER_MINUTE
    + secondValue;
}

export function formatClockTime(hour, minute, second = 0) {
  const h = ((whole(hour, 0) % 24) + 24) % 24;
  const m = Math.min(59, Math.max(0, whole(minute, 0)));
  const s = Math.min(59, Math.max(0, whole(second, 0)));
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")} ${suffix}`;
}

export function formatCalendarDate(components = {}) {
  const month = CALENDAR_MONTHS[Math.max(0, whole(components.month, 0))] ?? CALENDAR_MONTHS[0];
  const weekday = CALENDAR_WEEKDAYS[Math.max(0, whole(components.dayOfWeek, 0))] ?? CALENDAR_WEEKDAYS[0];
  const day = Math.max(1, whole(components.dayOfMonth, 0) + 1);
  const year = whole(components.year, CALENDAR_YEAR_ZERO);
  return `${weekday.name}, ${month.name} ${day}, ${year}`;
}

export function formatCalendarStamp(worldTime = currentWorldTime()) {
  const parts = componentsFromWorldTime(worldTime);
  return {
    ...parts,
    dateLabel: formatCalendarDate(parts),
    timeLabel: formatClockTime(parts.hour, parts.minute, parts.second),
    phase: lightingPhaseForHour(parts.hour),
  };
}

/**
 * Outdoor light band for an hour of the day.
 * Dawn and dusk are shadowy; night uses moonlight.
 */
export function lightingPhaseForHour(hour) {
  const h = ((whole(hour, 0) % 24) + 24) % 24;
  if (h >= 5 && h < 7) return "dawn";
  if (h >= 7 && h < 17) return "day";
  if (h >= 17 && h < 19) return "dusk";
  return "night";
}

export function lightingPhaseLabel(phase) {
  if (phase === "dawn") return "Dawn";
  if (phase === "day") return "Day";
  if (phase === "dusk") return "Dusk";
  return "Night";
}

/**
 * Choose a scene lighting preset for the current outdoor phase.
 * Magical darkness is left alone. Overcast stays overcast during the day.
 * @returns {string | null}
 */
export function lightingPresetForPhase(phase, currentPresetId = "") {
  if (currentPresetId === "magical") return null;
  if (phase === "day") return currentPresetId === "overcast" ? "overcast" : "day";
  if (phase === "dawn" || phase === "dusk") return "dusk";
  return "moon";
}

export function durationTiming(roundsRemaining, worldTime = currentWorldTime()) {
  const stamp = Math.max(0, whole(worldTime, 0));
  if (roundsRemaining == null || roundsRemaining === "") {
    return {
      roundsRemaining: null,
      appliedAtWorldTime: stamp,
      durationSeconds: null,
      expiresAtWorldTime: null,
    };
  }
  const rounds = Math.max(0, whole(roundsRemaining, 0));
  const durationSeconds = rounds * ROUND_SECONDS;
  return {
    roundsRemaining: rounds,
    appliedAtWorldTime: stamp,
    durationSeconds,
    expiresAtWorldTime: stamp + durationSeconds,
  };
}

export function remainingRoundsFromExpiry(expiresAtWorldTime, worldTime = currentWorldTime()) {
  if (expiresAtWorldTime == null || expiresAtWorldTime === "") return null;
  const left = whole(expiresAtWorldTime, 0) - Math.max(0, whole(worldTime, 0));
  if (left <= 0) return 0;
  return Math.max(1, Math.ceil(left / ROUND_SECONDS));
}

/**
 * Align a timed effect with the current world clock.
 * Existing effects that only stored rounds remaining are stamped from now.
 */
export function syncDurationToWorldTime(entry = {}, worldTime = currentWorldTime()) {
  const stamp = Math.max(0, whole(worldTime, 0));
  if (entry.roundsRemaining == null && entry.expiresAtWorldTime == null) {
    return { ...entry, changed: false, expired: false };
  }

  let expiresAt = entry.expiresAtWorldTime;
  if (expiresAt == null || expiresAt === "") {
    const rounds = Math.max(0, whole(entry.roundsRemaining, 0));
    expiresAt = stamp + rounds * ROUND_SECONDS;
  } else {
    expiresAt = whole(expiresAt, stamp);
  }

  const remaining = remainingRoundsFromExpiry(expiresAt, stamp);
  const expired = remaining <= 0;
  const nextRounds = expired ? 0 : remaining;
  const changed = expired
    || nextRounds !== entry.roundsRemaining
    || entry.expiresAtWorldTime == null
    || whole(entry.expiresAtWorldTime, -1) !== expiresAt;

  return {
    ...entry,
    expiresAtWorldTime: expiresAt,
    appliedAtWorldTime: entry.appliedAtWorldTime ?? stamp,
    durationSeconds: entry.durationSeconds ?? (entry.roundsRemaining != null
      ? Math.max(0, whole(entry.roundsRemaining, 0)) * ROUND_SECONDS
      : null),
    roundsRemaining: entry.roundsRemaining == null && !expired ? nextRounds : nextRounds,
    changed,
    expired,
  };
}

export function combatTickDuration(entry = {}, worldTime = currentWorldTime()) {
  if (entry.roundsRemaining == null) {
    return { ...entry, expired: false, changed: false };
  }
  const left = Math.max(0, whole(entry.roundsRemaining, 0) - 1);
  return {
    ...entry,
    roundsRemaining: left,
    expiresAtWorldTime: Math.max(0, whole(worldTime, 0)) + left * ROUND_SECONDS,
    expired: left <= 0,
    changed: true,
  };
}

export function clockAdvanceSeconds(elapsedRealMs, speed = 1) {
  const elapsed = Math.max(0, Number(elapsedRealMs) || 0);
  const rate = CLOCK_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
  return Math.max(0, Math.floor((elapsed / 1000) * rate));
}

export function normalizeClockMode(raw = {}) {
  if (CLOCK_MODES.includes(raw?.mode)) return raw.mode;
  if (raw?.running === false) return "paused";
  return "movement";
}

export function actorTravelSpeedFt(actor) {
  const land = Number(actor?.system?.attributes?.speed?.land?.total);
  if (Number.isFinite(land) && land > 0) return land;
  const fly = Number(actor?.system?.attributes?.speed?.fly?.total);
  if (Number.isFinite(fly) && fly > 0) return fly;
  const swim = Number(actor?.system?.attributes?.speed?.swim?.total);
  if (Number.isFinite(swim) && swim > 0) return swim;
  return DEFAULT_TRAVEL_SPEED_FT;
}

export function movementDistanceFt(movement) {
  const cost = Number(movement?.passed?.cost);
  if (Number.isFinite(cost) && cost > 0) return cost;
  const distance = Number(movement?.passed?.distance);
  if (Number.isFinite(distance) && distance > 0) return distance;
  return 0;
}

/**
 * Seconds spent covering a distance at a 3.5e tactical speed.
 * Speed 30 covers 30 ft in one 6-second round, so 5 ft is 1 second.
 */
export function movementSeconds(distanceFt, speedFt = DEFAULT_TRAVEL_SPEED_FT) {
  const distance = Math.max(0, Number(distanceFt) || 0);
  if (distance <= 0) return 0;
  const speed = Math.max(5, Number(speedFt) || DEFAULT_TRAVEL_SPEED_FT);
  return Math.max(1, Math.round((distance / speed) * ROUND_SECONDS));
}

export function isTeleportMovement(movement, operation = {}) {
  if (operation?.ctsTeleport || operation?.teleport) return true;
  const waypoints = movement?.passed?.waypoints;
  if (!Array.isArray(waypoints)) return false;
  return waypoints.some((waypoint) => waypoint?.action === "displace" || waypoint?.teleport === true);
}
