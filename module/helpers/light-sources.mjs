/**
 * Carried light sources. Bright radius is clear illumination; dim radius is shadowy.
 * Radii follow the 3.5e SRD adventuring-gear entries.
 */

export const CARRIED_LIGHT_FLAG = "carriedLightOn";

const TORCH_LIGHT = Object.freeze({
  bright: 20,
  dim: 40,
  angle: 360,
  color: "#ff9329",
  animation: "torch",
});

const HOODED_LANTERN = Object.freeze({
  bright: 30,
  dim: 60,
  angle: 360,
  color: "#ffd27a",
  animation: "flame",
});

/** @type {Readonly<Record<string, object>>} */
export const NAMED_LIGHT_SOURCES = Object.freeze({
  candle: Object.freeze({
    bright: 0,
    dim: 5,
    angle: 360,
    color: "#ffb347",
    animation: "flame",
  }),
  "lamp, common": Object.freeze({
    bright: 15,
    dim: 30,
    angle: 360,
    color: "#ffc46b",
    animation: "flame",
  }),
  "lantern, bullseye": Object.freeze({
    bright: 60,
    dim: 120,
    angle: 53,
    color: "#ffe0a3",
    animation: "flame",
  }),
  "lantern, hooded": HOODED_LANTERN,
  torch: TORCH_LIGHT,
  "everburning torch": Object.freeze({
    bright: 20,
    dim: 40,
    angle: 360,
    color: "#ffe08a",
    animation: "flame",
  }),
  sunrod: Object.freeze({
    bright: 30,
    dim: 60,
    angle: 360,
    color: "#fff4c2",
    animation: "",
  }),
  "gem of brightness": HOODED_LANTERN,
});

const NAME_ALIASES = Object.freeze({
  "common lamp": "lamp, common",
  "hooded lantern": "lantern, hooded",
  "bullseye lantern": "lantern, bullseye",
  "bull's-eye lantern": "lantern, bullseye",
  "bulls-eye lantern": "lantern, bullseye",
  "everburning torch": "everburning torch",
});

export function stripLightText(value) {
  const raw = typeof value === "object" && value ? (value.value ?? "") : value;
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeLightName(name) {
  return stripLightText(name).toLowerCase();
}

function asBool(value) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

function asRadius(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

function asAngle(value, fallback = 360) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(360, n);
}

function cloneSource(source) {
  if (!source) return null;
  return {
    bright: asRadius(source.bright, 0),
    dim: asRadius(source.dim, 0),
    angle: asAngle(source.angle, 360),
    color: String(source.color || "#ff9329"),
    animation: String(source.animation || ""),
  };
}

export function catalogLightSource(name) {
  const key = normalizeLightName(name);
  const alias = NAME_ALIASES[key] || key;
  return cloneSource(NAMED_LIGHT_SOURCES[alias] || null);
}

/**
 * Read illumination radii from SRD-style item text.
 * Flint and steel, tindertwigs, and crafting notes are ignored.
 * @param {unknown} description
 * @returns {object|null}
 */
export function parseLightFromDescription(description) {
  const text = stripLightText(description);
  if (!text) return null;
  if (/\blighting a torch\b/i.test(text) && !/\billuminat/i.test(text)) return null;

  const cone = text.match(
    /clear illumination in an? (\d+)\s*-?\s*foot cone and shadowy illumination in an? (\d+)\s*-?\s*foot cone/i,
  );
  if (cone) {
    return cloneSource({
      bright: Number(cone[1]),
      dim: Number(cone[2]),
      angle: 53,
      color: "#ffe0a3",
      animation: "flame",
    });
  }

  const dimOnly = text.match(/dimly illuminates an? (\d+)\s*-?\s*foot radius/i);
  if (dimOnly) {
    return cloneSource({
      bright: 0,
      dim: Number(dimOnly[1]),
      angle: 360,
      color: "#ffb347",
      animation: "flame",
    });
  }

  const bright = text.match(/clearly illuminat(?:es|ing) an? (\d+)\s*-?\s*foot radius/i);
  const shadowy = text.match(/shadowy illumination(?: out to| in)? an? (\d+)\s*-?\s*foot radius/i);
  if (bright) {
    const brightFt = Number(bright[1]);
    const dimFt = shadowy ? Number(shadowy[1]) : brightFt * 2;
    return cloneSource({
      bright: brightFt,
      dim: Math.max(brightFt, dimFt),
      angle: 360,
      color: "#ff9329",
      animation: "torch",
    });
  }

  if (/\b(?:sheds?|gives off|emits?)\b[^.]{0,48}\blight as a hooded lantern\b/i.test(text)
    || /\blight as a hooded lantern\b/i.test(text)) {
    return cloneSource(HOODED_LANTERN);
  }
  if (/\b(?:sheds?|gives off|emits?)\b[^.]{0,48}\blight as a torch\b/i.test(text)
    || /\blight as a torch\b/i.test(text)) {
    return cloneSource(TORCH_LIGHT);
  }
  return null;
}

export function normalizeStoredLightSource(raw) {
  if (!raw || typeof raw !== "object") return null;
  const enabled = asBool(raw.enabled);
  if (enabled === false) return { enabled: false };
  const hasRadii = raw.bright != null || raw.dim != null;
  if (enabled !== true && !hasRadii) return null;
  return {
    enabled: enabled !== false,
    bright: raw.bright == null || raw.bright === "" ? null : asRadius(raw.bright, 0),
    dim: raw.dim == null || raw.dim === "" ? null : asRadius(raw.dim, 0),
    angle: raw.angle == null || raw.angle === "" ? null : asAngle(raw.angle, 360),
    color: raw.color ? String(raw.color) : "",
    animation: raw.animation != null ? String(raw.animation) : "",
  };
}

export function lightSourceSystemData(source, { enabled = true } = {}) {
  const resolved = cloneSource(source);
  if (!resolved) {
    return { enabled: false, bright: 0, dim: 0, angle: 360, color: "", animation: "" };
  }
  return { enabled, ...resolved };
}

/**
 * @param {object} item
 * @returns {object|null}
 */
export function resolveItemLightSource(item) {
  if (!item) return null;
  const stored = normalizeStoredLightSource(item.system?.lightSource);
  if (stored?.enabled === false) return null;

  const fallback = catalogLightSource(item.name) || parseLightFromDescription(item.system?.description);
  if (!stored && !fallback) return null;

  const bright = stored?.bright ?? fallback?.bright ?? 0;
  const dim = stored?.dim ?? fallback?.dim ?? Math.max(bright * 2, bright);
  if (bright <= 0 && dim <= 0) return null;
  return {
    itemId: item._id || item.id || "",
    name: String(item.name || "Light"),
    bright,
    dim: Math.max(dim, bright),
    angle: stored?.angle ?? fallback?.angle ?? 360,
    color: stored?.color || fallback?.color || "#ff9329",
    animation: stored?.animation || fallback?.animation || "",
  };
}

export function itemIsLightSource(item) {
  return Boolean(resolveItemLightSource(item));
}

export function itemIsEquipped(item) {
  const equipped = item?.system?.equipped;
  if (item?.type === "weapon") return equipped !== false && equipped !== "false";
  return equipped === true || equipped === "true";
}

export function equippedLightSources(actor) {
  const items = actor?.items ? [...actor.items] : [];
  return items
    .filter((item) => itemIsEquipped(item))
    .map((item) => resolveItemLightSource(item))
    .filter(Boolean)
    .sort((a, b) => b.dim - a.dim || b.bright - a.bright || a.name.localeCompare(b.name));
}

export function carriedLightSources(actor) {
  const items = actor?.items ? [...actor.items] : [];
  return items.map((item) => resolveItemLightSource(item)).filter(Boolean);
}

export function strongestLightSource(sources = []) {
  if (!sources.length) return null;
  return [...sources].sort((a, b) => b.dim - a.dim || b.bright - a.bright)[0];
}

export function actorHasCarriedLightOn(actor) {
  const flag = actor?.getFlag?.("cts-dnd-35", CARRIED_LIGHT_FLAG)
    ?? actor?.flags?.["cts-dnd-35"]?.[CARRIED_LIGHT_FLAG];
  return flag === true || flag === "true";
}

export function tokenLightIsActive(light = {}) {
  return asRadius(light.dim, 0) > 0 || asRadius(light.bright, 0) > 0;
}

export function tokenLightFromSource(source) {
  if (!source) return offTokenLight();
  return {
    dim: asRadius(source.dim, 0),
    bright: asRadius(source.bright, 0),
    angle: asAngle(source.angle, 360),
    color: source.color || "#ff9329",
    alpha: 0.45,
    luminosity: 0.5,
    animation: {
      type: source.animation || null,
      speed: 5,
      intensity: 5,
    },
    darkness: { min: 0, max: 1 },
  };
}

export function offTokenLight() {
  return {
    dim: 0,
    bright: 0,
    angle: 360,
    animation: { type: null },
  };
}

export function sheetLightSourceData(item) {
  const stored = normalizeStoredLightSource(item?.system?.lightSource) || {};
  const resolved = resolveItemLightSource(item);
  const detected = catalogLightSource(item?.name) || parseLightFromDescription(item?.system?.description);
  const enabled = stored.enabled === false ? false : Boolean(resolved);
  return {
    enabled,
    bright: stored.bright ?? resolved?.bright ?? detected?.bright ?? 0,
    dim: stored.dim ?? resolved?.dim ?? detected?.dim ?? 0,
    angle: stored.angle ?? resolved?.angle ?? detected?.angle ?? 360,
    color: stored.color || resolved?.color || detected?.color || "#ff9329",
    animation: stored.animation || resolved?.animation || detected?.animation || "",
    detected: Boolean(detected),
  };
}

export function tokenLightMatches(current = {}, next = {}) {
  const curAnim = current.animation?.type || current.animation || null;
  const nextAnim = next.animation?.type || next.animation || null;
  return asRadius(current.dim, 0) === asRadius(next.dim, 0)
    && asRadius(current.bright, 0) === asRadius(next.bright, 0)
    && asAngle(current.angle, 360) === asAngle(next.angle, 360)
    && String(current.color || "") === String(next.color || "")
    && String(curAnim || "") === String(nextAnim || "");
}
