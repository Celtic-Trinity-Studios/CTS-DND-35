/**
 * Pure 3.5e SRD spell duration, area/effect parsing, and grid-square coverage helpers.
 * No Foundry globals so everything can be unit-tested directly with Node.
 */

import { parseSpellRangeFt } from "./spell-range.mjs";
import { parentSpellName, spellKey, srdSpell } from "./magic-meta.mjs";

/** Areas that variant spells inherit or that their headers leave out. */
const INHERITED_AREAS = {
  "deep slumber": "One or more living creatures within a 10-ft.-radius burst",
  "solid fog": "Fog spreads in 20-ft. radius, 20 ft. high",
  "dispel magic, greater": "20-ft.-radius burst",
  "shout, greater": "60-ft. cone",
  darkness: "20-ft.-radius emanation",
  "deeper darkness": "60-ft.-radius emanation",
  "invisibility purge": (cl) => `${cl * 5}-ft.-radius emanation centered on you`,
  confusion: "All creatures in a 15-ft.-radius burst",
  "globe of invulnerability": "10-ft.-radius spherical emanation, centered on you",
  "delayed blast fireball": "20-ft.-radius spread",
};

function inheritedArea(spell, cl, desc) {
  const key = spellKey(spell?.name);
  if (!key) return "";
  const own = INHERITED_AREAS[key];
  if (own) return typeof own === "function" ? own(cl) : own;
  if (KNOWN_SPELL_AREAS[key]) return KNOWN_SPELL_AREAS[key];
  const parent = spellKey(parentSpellName(desc));
  return (parent && KNOWN_SPELL_AREAS[parent]) || "";
}

/** Widen Spell doubles the measurements of a burst, emanation, or spread. */
function widenArea(area) {
  if (!area || area.paintable || area.shape === "line" || /\bwall\b/i.test(area.raw || "")) return area;
  const out = { ...area, widened: true };
  for (const k of ["radiusFt", "diameterFt", "widthFt", "heightFt", "lengthFt"]) if (Number(out[k]) > 0) out[k] = Number(out[k]) * 2;
  out.label = String(area.label || "").replace(/(\d+)(?=\s*-?\s*(?:ft|x|×))/g, (m) => String(Number(m) * 2));
  return out;
}

const MAX_AREA_DIM_FT = 400;
const MAX_PAINT_SQUARES = 200;

/**
 * Curated specs for well-known player-painted spells whose SRD/sourcebook
 * Area line says "See text" or omits the `(S)` marker.
 */
const PAINTABLE_SPELL_SPECS = Object.freeze({
  caltrops: {
    baseSquares: 1,
    perLevelSquares: 1,
    perLevelDivisor: 2,
    unitFt: 5,
    defaultDurationRounds: (cl) => Math.max(1, cl),
    defaultDurationLabel: "1 round/level",
  },
});

/**
 * Canonical SRD area/effect strings used as a fallback when a spell item has no
 * explicit `system.area` field and no SRD stat-block header table in its
 * description (e.g. Hero Lab / Spell Compendium imports or manually created items).
 * Never overrides an explicit `Area:`, `Effect:`, or `Target:` header.
 */
const KNOWN_SPELL_AREAS = Object.freeze({
  "acid fog": "Fog spreads in 20-ft. radius, 20 ft. high",
  "alarm": "20-ft.-radius emanation centered on a point in space",
  "antilife shell": "10-ft.-radius emanation, centered on you",
  "antimagic field": "10-ft.-radius emanation, centered on you",
  "antiplant shell": "10-ft.-radius emanation, centered on you",
  "bane": "All enemies within 50 ft.",
  "black tentacles": "20-ft.-radius spread",
  "blade barrier": "Wall of whirling blades up to 20 ft. long/level, 20 ft. high",
  "blasphemy": "Nonevil creatures in a 40-ft.-radius spread centered on you",
  "bless": "The caster and all allies within a 50-ft. burst, centered on the caster",
  "burning hands": "15-ft. cone",
  "calm emotions": "Creatures in a 20-ft.-radius spread",
  "chaos hammer": "20-ft.-radius burst",
  "circle of death": "Several living creatures within a 40-ft.-radius burst",
  "cloudkill": "Cloud spreads in 20-ft. radius, 20 ft. high",
  "color spray": "15-ft. cone",
  "cone of cold": "60-ft. cone",
  "consecrate": "20-ft.-radius emanation",
  "crushing despair": "30-ft. cone",
  "darkness": "20-ft.-radius emanation",
  "daylight": "60-ft.-radius emanation",
  "deathwatch": "30-ft. cone",
  "deeper darkness": "60-ft.-radius emanation",
  "delayed blast fireball": "20-ft.-radius spread",
  "desecrate": "20-ft.-radius emanation",
  "detect chaos": "60-ft. cone",
  "detect evil": "60-ft. cone",
  "detect good": "60-ft. cone",
  "detect law": "60-ft. cone",
  "detect magic": "60-ft. cone",
  "detect scrying": "40-ft.-radius emanation centered on you",
  "detect secret doors": "60-ft. cone",
  "detect snares and pits": "60-ft. cone",
  "detect thoughts": "60-ft. cone",
  "detect undead": "60-ft. cone",
  "dictum": "Nonlawful creatures in a 40-ft.-radius spread centered on you",
  "dimensional lock": "20-ft.-radius emanation centered on a point in space",
  "dispel magic": "One spellcaster, creature, or object; or 20-ft.-radius burst",
  "dispel magic, greater": "One spellcaster, creature, or object; or 20-ft.-radius burst",
  "earthquake": "80-ft.-radius spread (S)",
  "entangle": "Plants in a 40-ft.-radius spread",
  "faerie fire": "Creatures and objects within a 5-ft.-radius burst",
  "false vision": "40-ft.-radius emanation",
  "fear": "30-ft. cone",
  "fire storm": "Two 10-ft. cubes per level (S)",
  "fireball": "20-ft.-radius spread",
  "flame strike": "Cylinder (10-ft. radius, 40 ft. high)",
  "flaming sphere": "5-ft.-diameter sphere",
  "fog cloud": "Fog spreads in 20-ft. radius, 20 ft. high",
  "forcecage": "Barred cage (20-ft. cube)",
  "glitterdust": "Creatures and objects within 10-ft.-radius spread",
  "globe of invulnerability": "10-ft.-radius spherical emanation, centered on you",
  "globe of invulnerability, lesser": "10-ft.-radius spherical emanation, centered on you",
  "grease": "One object or a 10-ft. square",
  "guards and wards": "Up to 200 sq. ft./level (S)",
  "gust of wind": "60-ft. line from you",
  "hallow": "40-ft. radius emanating from the touched point",
  "hellball": "40-ft.-radius spread",
  "holy smite": "20-ft.-radius burst",
  "holy word": "Nongood creatures in a 40-ft.-radius spread centered on you",
  "hypnotic pattern": "Colorful lights in a 10-ft.-radius spread",
  "ice storm": "Cylinder (20-ft. radius, 40 ft. high)",
  "incendiary cloud": "Cloud spreads in 20-ft. radius, 20 ft. high",
  "invisibility sphere": "10-ft.-radius emanation around the creature or object touched",
  "lightning bolt": "120-ft. line from you",
  "lullaby": "Living creatures within a 10-ft.-radius burst",
  "mage's disjunction": "All magical effects and magic items within a 40-ft.-radius burst",
  "magic circle against chaos": "10-ft.-radius emanation from touched creature",
  "magic circle against evil": "10-ft.-radius emanation from touched creature",
  "magic circle against good": "10-ft.-radius emanation from touched creature",
  "magic circle against law": "10-ft.-radius emanation from touched creature",
  "meteor swarm": "Four 40-ft.-radius spreads; see text",
  "mind fog": "Fog spreads in 20-ft. radius, 20 ft. high",
  "obscuring mist": "Cloud spreads in 20-ft. radius from you, 20 ft. high",
  "order's wrath": "Nonlawful creatures within a burst that fills a 30-ft. cube",
  "prayer": "All allies and foes within a 40-ft.-radius burst centered on you",
  "prismatic sphere": "10-ft.-radius sphere centered on you",
  "prismatic spray": "60-ft. cone",
  "prismatic wall": "Wall 4 ft./level wide, 2 ft./level high",
  "rainbow pattern": "Colorful lights with a 20-ft.-radius spread",
  "repel metal or stone": "60-ft. line from you",
  "repel vermin": "10-ft.-radius emanation centered on you",
  "repel wood": "60-ft. line-shaped emanation from you",
  "repulsion": "Up to 10-ft.-radius/level emanation centered on you",
  "reverse gravity": "Up to one 10-ft. cube per two levels (S)",
  "scintillating pattern": "Colorful lights in a 20-ft.-radius spread",
  "shatter": "5-ft.-radius spread; or one solid object or one crystalline creature",
  "shout": "30-ft. cone",
  "shout, greater": "60-ft. cone",
  "silence": "20-ft.-radius emanation centered on a creature, object, or point in space",
  "silent image": "Visual figment that cannot extend beyond four 10-ft. cubes + one 10-ft. cube/level (S)",
  "sleep": "One or more living creatures within a 10-ft.-radius burst",
  "sleet storm": "Cylinder (40-ft. radius, 20 ft. high)",
  "solid fog": "Fog spreads in 20-ft. radius, 20 ft. high",
  "song of discord": "Creatures within a 20-ft.-radius spread",
  "sound burst": "10-ft.-radius spread",
  "spike growth": "One 20-ft. square/level",
  "spike stones": "One 20-ft. square/level",
  "stinking cloud": "Cloud spreads in 20-ft. radius, 20 ft. high",
  "storm of vengeance": "360-ft.-radius storm cloud",
  "sunbeam": "60-ft. line from your hand",
  "sunburst": "80-ft.-radius burst",
  "tiny hut": "20-ft.-radius sphere centered on your location",
  "transmute metal to wood": "All metal objects within a 40-ft.-radius burst",
  "undeath to death": "Several undead creatures within a 40-ft.-radius burst",
  "unhallow": "40-ft. radius emanating from the touched point",
  "unholy blight": "20-ft.-radius spread",
  "wail of the banshee": "One living creature/level within a 40-ft.-radius spread",
  "wall of fire": "Opaque sheet of flame up to 20 ft. long/level, 20 ft. high",
  "wall of force": "Wall whose area is up to one 10-ft. square/level",
  "wall of ice": "Anchored plane of ice, up to one 10-ft. square/level",
  "wall of iron": "Iron wall whose area is up to one 5-ft. square/level; see text",
  "wall of stone": "Stone wall whose area is up to one 5-ft. square/level (S)",
  "wall of thorns": "Wall of thorny brush, up to one 10-ft. cube/level (S)",
  "waves of exhaustion": "60-ft. cone",
  "waves of fatigue": "30-ft. cone",
  "web": "Webs in a 20-ft.-radius spread",
  "wind wall": "Wall up to 10 ft./level long and 5 ft./level high (S)",
  "word of chaos": "Nonchaotic creatures in a 40-ft.-radius spread centered on you",
  "zone of silence": "5-ft.-radius emanation centered on you",
  "zone of truth": "20-ft.-radius emanation",
});

/**
 * Extract an explicit AoE geometry phrase from prose when a spell has no
 * structured `Area:` / `Effect:` header (e.g. Hero Lab / sourcebook imports).
 * Kept intentionally strict so distance mentions in single-target spells do not match.
 * @param {string} descHtml
 * @returns {string}
 */
function extractAreaFromProse(descHtml) {
  const body = cleanText(String(descHtml ?? "").replace(/<table[\s\S]*?<\/table>/gi, " "));
  if (!body) return "";
  const m = body.match(
    /\b\d+(?:\s*-\s*|\s+)(?:ft\.?|foot|feet)(?:(?:\s*-\s*|\s+)radius(?:\s+(?:spread|burst|emanation|sphere|cylinder|cloud|hemisphere|area))|(?:\s*-\s*|\s+)cone(?:-shaped)?|(?:\s*-\s*|\s+)line(?:-shaped)?\s+(?:of|burst|from)|(?:\s*-\s*|\s+)diameter(?:\s*-\s*|\s+)(?:sphere|globe|cylinder|disk))\b/i,
  );
  return m ? m[0].replace(/\b(?:feet|foot)\b/gi, "ft.").trim() : "";
}

export const SCHOOL_COLORS = Object.freeze({
  abjuration: 0x4895ef,
  conjuration: 0x2ec4b6,
  divination: 0xffd166,
  enchantment: 0xff6b9d,
  evocation: 0xf77f00,
  illusion: 0xc77dff,
  necromancy: 0x9b5de5,
  transmutation: 0x52b788,
  universal: 0xadb5bd,
});

const WORD_NUMBERS = Object.freeze({
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
});

/**
 * Return a PIXI numeric hex color for a 3.5e SRD spell school.
 * @param {string} school
 * @returns {number}
 */
export function schoolColorHex(school) {
  const key = String(school ?? "").trim().toLowerCase().split(/[\s(/[]/)[0];
  return SCHOOL_COLORS[key] ?? 0x3a86ff;
}

function decodeHtmlEntities(text) {
  return String(text ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&minus;/gi, "-")
    .replace(/&ndash;/gi, "-")
    .replace(/&mdash;/gi, "-")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'");
}

function cleanText(html) {
  return decodeHtmlEntities(String(html ?? "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalize minor SRD spacing glitches like "20-ft. -radius" or "10- ft. -radius"
 * into "20-ft.-radius".
 * @param {string} text
 * @returns {string}
 */
function normalizeFtSpacing(text) {
  return String(text ?? "")
    .replace(/(\d)\s*-\s*(?:feet|foot|ft\.?)(?=\s|$|-|\/|[,;)])/gi, "$1-ft.")
    .replace(/\b(?:feet|foot|ft\.?)\s*-\s*/gi, "ft.-")
    .replace(/\.\.+/g, ".")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumberToken(token) {
  if (token == null) return null;
  const raw = String(token).trim().toLowerCase().replace(/,/g, "");
  if (!raw) return null;
  if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, raw)) return WORD_NUMBERS[raw];
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * Extract structured stat-block header fields (Range, Area, Effect, Target,
 * Duration, Casting Time, Saving Throw, etc.) from a spell's HTML description.
 * Supports both SRD HTML table rows and plain/paragraph "Label: Value" lines.
 *
 * @param {string} descriptionHtml
 * @returns {Record<string, string>}
 */
export function extractSpellHeaderFields(descriptionHtml) {
  const html = String(descriptionHtml ?? "");
  const out = {};
  if (!html) return out;

  // 1. SRD table rows: <tr><td><b>Duration:</b></td><td>1 round/level</td></tr>
  const rowRe = /<tr[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html))) {
    const key = cleanText(m[1]).replace(/:+$/, "").trim().toLowerCase();
    const val = cleanText(m[2]);
    if (key && key.length <= 40 && val && !out[key]) {
      out[key] = val;
    }
  }

  // 2. Plain / paragraph lines for non-table descriptions
  const plain = decodeHtmlEntities(
    html
      .replace(/<\/(?:p|div|li|tr|br|h[1-6])>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  );
  const labelRe = /^(level|components|casting time|range|target, effect, or area|target or area|area or target|target or effect|target\/effect|targets|target|area|effect|duration|saving throw|spell resistance)\s*:\s*(.+)$/i;
  for (const rawLine of plain.split(/\n+/)) {
    const line = rawLine.replace(/\s+/g, " ").trim();
    if (!line) continue;
    const lm = line.match(labelRe);
    if (!lm) continue;
    const key = lm[1].toLowerCase().replace(/\s+/g, " ").trim();
    const val = lm[2].trim();
    if (key && val && !out[key]) {
      out[key] = val;
    }
  }

  return out;
}

function unitToRounds(unitRaw) {
  const u = String(unitRaw ?? "").toLowerCase().replace(/\.$/, "");
  if (u.startsWith("round") || u === "full round" || u === "rd" || u === "rds") return 1;
  if (u.startsWith("min")) return 10;
  if (u.startsWith("hour") || u === "hr" || u === "hrs") return 600;
  if (u.startsWith("day")) return 14400;
  return null;
}

/**
 * Parse a 3.5e SRD spell duration string to determine whether the spell persists
 * on the battlefield and (when finite and deterministic) how many rounds it lasts.
 *
 * @param {string} durationText
 * @param {number} [casterLevel=1]
 * @param {{ extended?: boolean }} [opts]
 * @returns {{
 *   isPersistent: boolean,
 *   rounds: number | null,
 *   label: string,
 *   dismissible: boolean,
 *   concentration: boolean,
 *   permanent: boolean,
 *   raw: string,
 * }}
 */
export function parseSpellDuration(durationText, casterLevel = 1, { extended = false } = {}) {
  const raw = String(durationText ?? "").replace(/\s+/g, " ").trim();
  const base = {
    isPersistent: false,
    rounds: null,
    label: raw,
    dismissible: /\(d\)/i.test(raw),
    concentration: /\bconcentration\b/i.test(raw),
    permanent: /\bpermanent\b/i.test(raw),
    raw,
  };
  if (!raw) return base;

  const lower = raw.toLowerCase();
  if (/^instantaneous\b/.test(lower)) {
    return { ...base, isPersistent: false, rounds: 0, label: "Instantaneous" };
  }
  if (/^see text\b/.test(lower) || /^special\b/.test(lower)) {
    return base;
  }

  const cl = Math.max(1, Math.floor(Number(casterLevel) || 0));

  if (base.permanent) {
    return { ...base, isPersistent: true, rounds: null };
  }

  // Compound: "1 round + 1 round per three levels"
  const compoundRe = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(full\s+rounds?|rounds?|min\.?|minutes?|hours?|days?)\s*(?:\+|plus)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(full\s+rounds?|rounds?|min\.?|minutes?|hours?|days?)\s*(?:\/|per\s+)(?:(\d+|two|three|four|five)\s+)?(?:caster\s+)?levels?\b/i;
  const cm = lower.match(compoundRe);
  if (cm && !base.concentration) {
    const n1 = parseNumberToken(cm[1]) ?? 0;
    const u1 = unitToRounds(cm[2]) ?? 0;
    const n2 = parseNumberToken(cm[3]) ?? 0;
    const u2 = unitToRounds(cm[4]) ?? 0;
    const step = parseNumberToken(cm[5]) ?? 1;
    let rounds = n1 * u1 + Math.floor(cl / Math.max(1, step)) * n2 * u2;
    if (extended && rounds > 0) rounds *= 2;
    return { ...base, isPersistent: rounds > 0, rounds: rounds > 0 ? rounds : null };
  }

  // Pure concentration without fixed post-concentration tail stays until dropped
  if (base.concentration) {
    return { ...base, isPersistent: true, rounds: null };
  }

  // Per-level duration: "1 round/level", "10 min./level", "1 round /level", "One day/level", "1 hour/caster level"
  const perLvlRe = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(full\s+rounds?|rounds?|min\.?|minutes?|hours?|days?)\s*(?:\/|per\s+)(?:(\d+|two|three|four|five)\s+)?(?:caster\s+)?levels?\b/i;
  const pm = lower.match(perLvlRe);
  if (pm) {
    const n = parseNumberToken(pm[1]);
    const mult = unitToRounds(pm[2]);
    const step = parseNumberToken(pm[3]) ?? 1;
    if (n != null && mult != null) {
      let rounds = Math.max(1, Math.floor(cl / Math.max(1, step)) * n * mult);
      if (extended) rounds *= 2;
      return { ...base, isPersistent: true, rounds };
    }
  }

  // Dice duration: "2d4 rounds", "4d12 hours"
  if (/\b\d+d\d+\s+(?:rounds?|min\.?|minutes?|hours?|days?)\b/i.test(lower)) {
    return { ...base, isPersistent: true, rounds: null };
  }

  // Flat duration: "1 round", "1 full round", "20 rounds", "30 minutes", "24 hours"
  const flatRe = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty)\s+(full\s+rounds?|rounds?|min\.?|minutes?|hours?|days?)\b/i;
  const fm = lower.match(flatRe);
  if (fm) {
    const n = parseNumberToken(fm[1]);
    const mult = unitToRounds(fm[2]);
    if (n != null && mult != null && n > 0) {
      let rounds = n * mult;
      if (extended) rounds *= 2;
      return { ...base, isPersistent: true, rounds };
    }
  }

  // Triggered / discharged / usage durations
  if (/\buntil\s+(?:discharged|triggered|expended)\b/i.test(lower)) {
    return { ...base, isPersistent: true, rounds: null };
  }

  return base;
}

function parseScaledFeet(numStr, perLevel, divisorStr, cl) {
  const n = parseNumberToken(numStr);
  if (n == null || n <= 0) return null;
  if (!perLevel) return n;
  const div = parseNumberToken(divisorStr) ?? 1;
  return n * Math.max(1, Math.floor(cl / Math.max(1, div)));
}

const NUM_WORD_PAT = "(?:\\d+(?:,\\d+)*|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty)";
const DIV_WORD_PAT = "(?:\\d+|two|three|four|five)";

function makePaintArea({ maxSquares, unitFt = 5, raw = "", shapeable = true }) {
  const capped = maxSquares != null && Number.isFinite(maxSquares)
    ? Math.max(1, Math.min(MAX_PAINT_SQUARES, Math.floor(maxSquares)))
    : null;
  return {
    shape: "paint",
    paintable: true,
    shapeable,
    maxSquares: capped,
    unitFt,
    centeredOnCaster: false,
    fromCaster: false,
    needsDirection: false,
    label: capped === 1 ? "Paint 1 sq" : capped != null ? `Paint up to ${capped} sq` : "Paint squares",
    raw,
  };
}

/**
 * Detect whether a spell lets the player choose/paint individual grid squares
 * (e.g. shapeable `(S)` multi-cube/square spells, Caltrops, Spike Growth,
 * Wall of Stone, Wall of Thorns, Wind Wall, Silent Image, Fire Storm).
 * Returns a `{ shape: "paint", paintable: true, maxSquares, ... }` descriptor
 * or `null` for fixed-shape spells (Fireball, Grease, Web, Burning Hands, etc.).
 *
 * @param {object} spell
 * @param {number} cl
 * @param {{ areaRaw?: string, descRaw?: string }} [opts]
 */
export function parsePaintableSpellArea(spell, cl, { areaRaw = "", descRaw = "" } = {}) {
  const nameKey = String(spell?.name ?? "").trim().toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
  const text = normalizeFtSpacing(areaRaw);
  const lower = text.toLowerCase();
  const shapeable = /\(s\)/i.test(areaRaw);

  // Exclude overland mile-scale and massive fixed-radius spreads (e.g. Earthquake 80-ft radius)
  if (/\bmiles?\b/.test(lower) || /\bno two of which\b/.test(lower)) return null;
  if (/\bradius\b/.test(lower) && !/\bcubes?\b/.test(lower) && !/\bsquares?\b/.test(lower)) return null;

  const parseSquareCountFromText = (srcLower, isShapeable) => {
    // 1. Compound cubes/squares: "four 10-ft. cubes + one 10-ft. cube/level"
    //    or "one 5-ft. square, plus one additional 5-ft. square per two caster levels"
    const compRe = new RegExp(
      `\\b(${NUM_WORD_PAT})\\s+(\\d+)-ft\\.\\s*(squares?|cubes?)\\s*(?:,\\s*)?(?:\\+|plus)\\s*(${NUM_WORD_PAT})\\s+(?:additional\\s+)?(?:(\\d+)-ft\\.\\s*(?:squares?|cubes?)\\s*)?(?:\\/|per\\s+(?:every\\s+)?)(${DIV_WORD_PAT}\\s+)?(?:caster\\s+)?levels?\\b`,
      "i",
    );
    const cm = srcLower.match(compRe);
    if (cm) {
      const n1 = parseNumberToken(cm[1]) ?? 1;
      const side1 = parseNumberToken(cm[2]) ?? 5;
      const n2 = parseNumberToken(cm[4]) ?? 1;
      const side2 = cm[5] ? (parseNumberToken(cm[5]) ?? side1) : side1;
      const div = parseNumberToken(cm[6]) ?? 1;
      if (side1 <= MAX_AREA_DIM_FT && side2 <= MAX_AREA_DIM_FT) {
        const units1 = n1 * Math.max(1, Math.round(side1 / 5)) ** 2;
        const units2 = Math.floor(cl / Math.max(1, div)) * n2 * Math.max(1, Math.round(side2 / 5)) ** 2;
        const total = units1 + units2;
        if (total > 0 && total <= MAX_PAINT_SQUARES) {
          return { maxSquares: total, unitFt: side1 };
        }
      }
    }

    // 2. Scaling cubes/squares: "Two 10-ft. cubes per level (S)", "One 20-ft. square/level",
    //    "Up to one 10-ft. cube per two levels (S)", "10-ft. square/level", "up to one 5-ft. square/level"
    const scaleRe = new RegExp(
      `\\b(?:(${NUM_WORD_PAT})\\s+)?(\\d+)-ft\\.\\s*(squares?|cubes?)\\s*(?:\\/|per\\s+(?:every\\s+)?)(${DIV_WORD_PAT}\\s+)?(?:caster\\s+)?levels?\\b`,
      "i",
    );
    const sm = srcLower.match(scaleRe);
    if (sm) {
      const n = sm[1] ? (parseNumberToken(sm[1]) ?? 1) : 1;
      const side = parseNumberToken(sm[2]) ?? 5;
      const div = parseNumberToken(sm[4]) ?? 1;
      if (side <= 60) {
        const count = Math.max(1, Math.floor(cl / Math.max(1, div))) * n;
        // Flat wall panels (Wall of Force/Ice/Iron/Stone) count as 1 square long per panel when 5-ft,
        // or 2 squares long per 10-ft panel; cubes/ground squares cover (side/5)^2.
        const isWall = /\b(?:wall|anchored plane)\b/i.test(srcLower);
        const perUnit = isWall ? Math.max(1, Math.round(side / 5)) : Math.max(1, Math.round(side / 5)) ** 2;
        const total = count * perUnit;
        if (total > 0 && total <= MAX_PAINT_SQUARES) {
          return { maxSquares: total, unitFt: side };
        }
        if (total > MAX_PAINT_SQUARES && isShapeable) {
          return { maxSquares: MAX_PAINT_SQUARES, unitFt: side };
        }
      }
    }

    // 3. Explicit "(S)" flat count of multiple squares/cubes (e.g. "up to twenty 30-ft. cubes (S)")
    if (isShapeable) {
      const flatRe = new RegExp(`\\b(${NUM_WORD_PAT})\\s+(\\d+)-ft\\.\\s*(squares?|cubes?)\\b`, "i");
      const fm = srcLower.match(flatRe);
      if (fm) {
        const n = parseNumberToken(fm[1]) ?? 1;
        const side = parseNumberToken(fm[2]) ?? 5;
        if (n >= 2 && side <= 60) {
          const total = n * Math.max(1, Math.round(side / 5)) ** 2;
          return { maxSquares: Math.min(MAX_PAINT_SQUARES, total), unitFt: side };
        }
      }

      // 4. Explicit "(S)" square footage: "Up to 200 sq. ft./level (S)"
      const sqftRe = /\b(\d+(?:,\d+)*)\s*sq\.?\s*ft\.?(?:\s*(?:\/|per\s+)(?:(\d+|two|three|four)\s+)?level)?/i;
      const qm = srcLower.match(sqftRe);
      if (qm) {
        const perLvl = /\/|per\s+/i.test(qm[0]);
        const div = parseNumberToken(qm[2]) ?? 1;
        const sqft = parseNumberToken(qm[1]) ?? 0;
        const totalSqft = perLvl ? sqft * Math.max(1, Math.floor(cl / Math.max(1, div))) : sqft;
        const total = Math.max(1, Math.floor(totalSqft / 25));
        if (total <= MAX_PAINT_SQUARES) return { maxSquares: total, unitFt: 5 };
        return { maxSquares: MAX_PAINT_SQUARES, unitFt: 5 };
      }

      // 5. Explicit "(S)" wall length: "Wall up to 10 ft./level long ... (S)"
      if (/\b(?:wall|curtain|sheet|barrier)\b/i.test(srcLower)) {
        const wlRe = /(\d+(?:,\d+)*)\s*ft\.?(?:\s*\/\s*level)?\s*long/i;
        const wm = srcLower.match(wlRe);
        if (wm) {
          const perLvl = /\/\s*level/i.test(wm[0]);
          const lenFt = parseScaledFeet(wm[1], perLvl, null, cl) ?? 0;
          const total = Math.max(1, Math.round(lenFt / 5));
          if (total <= MAX_PAINT_SQUARES) return { maxSquares: total, unitFt: 5 };
        }
      }
    }

    return null;
  };

  if (lower) {
    const parsed = parseSquareCountFromText(lower, shapeable);
    if (parsed) {
      return makePaintArea({ ...parsed, raw: areaRaw, shapeable: shapeable || parsed.maxSquares > 1 });
    }
  }

  // Fallback for "Area: See text" or curated spells like Caltrops
  if (!lower || /^see text\b/.test(lower)) {
    const bodyPlain = normalizeFtSpacing(cleanText(String(descRaw ?? "").replace(/<table[\s\S]*?<\/table>/gi, " "))).toLowerCase();
    if (bodyPlain) {
      const fromBody = parseSquareCountFromText(bodyPlain, /\(s\)/i.test(bodyPlain) || /\b5-ft\.\s*square/i.test(bodyPlain));
      if (fromBody) {
        return makePaintArea({ ...fromBody, raw: areaRaw || "See text", shapeable: true });
      }
    }
  }

  const spec = PAINTABLE_SPELL_SPECS[nameKey];
  if (spec) {
    const total = spec.baseSquares + Math.floor(cl / Math.max(1, spec.perLevelDivisor || 1)) * (spec.perLevelSquares || 0);
    return makePaintArea({ maxSquares: total, unitFt: spec.unitFt || 5, raw: areaRaw || "See text", shapeable: true });
  }

  return null;
}

/**
 * Parse a spell's Area/Effect text into a concrete grid-drawable geometry.
 * Returns `null` for non-spatial spells (rays, summons, creature targets, "See text")
 * or overland mile-scale areas (> 400 ft).
 *
 * @param {object} spell - Spell Item document or plain object with `{ system }`
 * @param {number} [casterLevel=1]
 * @param {{ rangeFt?: number | null, headers?: Record<string, string> | null }} [opts]
 * @returns {object | null}
 */
export function parseSpellArea(spell, casterLevel = 1, { rangeFt = null, headers = null } = {}) {
  const sys = spell?.system || {};
  const descRaw = typeof sys.description === "object" ? String(sys.description?.value ?? "") : String(sys.description ?? "");
  const hdr = headers ?? extractSpellHeaderFields(descRaw);

  let areaRaw = String(
    sys.area?.value ?? sys.area ??
    hdr.area ??
    hdr["target or area"] ??
    hdr["area or target"] ??
    hdr["target, effect, or area"] ??
    sys.effect?.value ?? sys.effect ??
    hdr.effect ??
    hdr["target or effect"] ??
    hdr["target/effect"] ??
    "",
  ).trim();

  const cl = Math.max(1, Math.floor(Number(casterLevel) || 0));

  // Fallback for spells imported without an `Area:` header (e.g. Hero Lab / custom items),
  // as long as the spell does not declare an explicit `Target:` line.
  const hasExplicitTarget = Boolean(
    String(hdr.target ?? hdr.targets ?? "").trim() ||
    String(typeof sys.target === "object" ? (sys.target?.value ?? "") : (sys.target ?? "")).trim(),
  );
  if (!areaRaw && !hasExplicitTarget) {
    const nameKey = String(spell?.name ?? "").trim().toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (nameKey && Object.prototype.hasOwnProperty.call(KNOWN_SPELL_AREAS, nameKey)) {
      areaRaw = KNOWN_SPELL_AREAS[nameKey];
    } else if (descRaw) {
      areaRaw = extractAreaFromProse(descRaw);
    }
  }

  if (!areaRaw && !sys.automation && (srdSpell(spell?.name) || !hasExplicitTarget)) areaRaw = inheritedArea(spell, cl, descRaw);

  // 0. Player-painted / shapeable square-based areas (e.g. Caltrops, Fire Storm, Spike Growth, Wall of Stone)
  const paintArea = parsePaintableSpellArea(spell, cl, { areaRaw, descRaw });
  if (paintArea) return paintArea;

  if (!areaRaw) return null;

  const text = normalizeFtSpacing(areaRaw);
  const lower = text.toLowerCase();

  // Exclude non-spatial effects and overland mile-scale spells
  if (/^(?:see text|special|you|ray|one ray|two rays|magical sensor|illusory sounds?)\b/.test(lower)) {
    return null;
  }
  if (/\bmiles?\b/.test(lower)) return null;
  if (/\bno two of which\b/.test(lower)) return null;
  let effRangeFt = rangeFt != null && Number.isFinite(Number(rangeFt)) ? Number(rangeFt) : null;
  if (effRangeFt == null) {
    const rangeStr = String(sys.range?.value ?? sys.range ?? hdr.range ?? "").trim();
    const parsedRange = parseSpellRangeFt(rangeStr, cl);
    if (Number.isFinite(parsedRange.feet)) effRangeFt = parsedRange.feet;
  }

  const centeredOnCaster = /\bcentered on (?:you|the caster|your location)\b|\bsurrounds you\b|\bradius from you\b|\baround the creature or object touched\b/.test(lower);
  const fromCaster = centeredOnCaster || /\bfrom you\b|\bfrom your\b|\bemanating out from you\b/.test(lower);
  const shapeable = /\(s\)/i.test(areaRaw);

  // 1. Cone: "Cone-shaped burst/emanation", "30-ft. cone"
  if (/\bcone(?:-shaped)?\b/.test(lower)) {
    const explicit = lower.match(/(\d+(?:,\d+)*)-ft\.\s*(?:-\s*)?cone/);
    const lengthFt = explicit ? parseNumberToken(explicit[1]) : effRangeFt;
    if (!lengthFt || lengthFt <= 0 || lengthFt > MAX_AREA_DIM_FT) return null;
    return {
      shape: "cone",
      lengthFt,
      angleDeg: 90,
      centeredOnCaster: true,
      fromCaster: true,
      needsDirection: true,
      shapeable,
      label: `${lengthFt}-ft cone`,
      raw: areaRaw,
    };
  }

  // 2. Line: "60-ft. line", "Line-shaped gust...", "Line from your hand"
  if (/\bline(?:-shaped)?\b/.test(lower) && !/\bvertical lines?\b/.test(lower)) {
    const explicit = lower.match(/(\d+(?:,\d+)*)-ft\.(?:\/(?:caster\s+)?level)?\s*line/);
    const perLvl = /ft\.\/(?:caster\s+)?level\s*line/.test(lower);
    const lengthFt = explicit ? parseScaledFeet(explicit[1], perLvl, null, cl) : effRangeFt;
    if (!lengthFt || lengthFt <= 0 || lengthFt > MAX_AREA_DIM_FT) return null;
    const widthFt = 5;
    const lineFromCaster = fromCaster || (effRangeFt != null && Math.abs(effRangeFt - lengthFt) < 0.01);
    return {
      shape: "line",
      lengthFt,
      widthFt,
      centeredOnCaster: lineFromCaster,
      fromCaster: lineFromCaster,
      needsDirection: true,
      shapeable,
      label: `${lengthFt}-ft line`,
      raw: areaRaw,
    };
  }

  // 3. Wall / opaque sheet: "up to 20 ft. long/level", "up to 10 ft./level long", "4 ft./level wide"
  if (/\b(?:wall|opaque sheet|anchored plane)\b/.test(lower)) {
    let lengthFt = null;
    const wallLong = lower.match(/(\d+(?:,\d+)*)\s*ft\.?(?:\s*(\/)\s*(?:(\d+|two|three|four)\s+)?level)?\s*(?:long|wide)(?:\s*(\/)\s*(?:(\d+|two|three|four)\s+)?level)?/);
    if (wallLong) {
      const perLvl = Boolean(wallLong[2] || wallLong[4]);
      const div = wallLong[3] || wallLong[5] || null;
      lengthFt = parseScaledFeet(wallLong[1], perLvl, div, cl);
    }
    if (lengthFt == null) {
      const wallPanel = lower.match(/(\d+(?:,\d+)*)-ft\.\s*(?:square|cube)(?:\s*\/|\s*per\s+)(?:(\d+|two|three|four)\s+)?level/);
      if (wallPanel) {
        lengthFt = parseScaledFeet(wallPanel[1], true, wallPanel[2], cl);
      }
    }
    if (lengthFt != null && lengthFt > 0) {
      const capped = Math.min(lengthFt, MAX_AREA_DIM_FT);
      return {
        shape: "line",
        lengthFt: capped,
        widthFt: 5,
        centeredOnCaster: false,
        fromCaster: false,
        needsDirection: true,
        shapeable,
        label: `${capped}-ft wall`,
        raw: areaRaw,
      };
    }
  }

  // 4. Circle: radius (compound, scaling, or fixed)
  // e.g. "radius of up to 3 ft. + 1 ft./level"
  const radPlus = lower.match(/radius(?:\s+of(?:\s+up\s+to)?)?\s+(\d+)\s*ft\.?\s*\+\s*(\d+)\s*ft\.?\s*\/\s*level/);
  if (radPlus) {
    const radiusFt = (parseNumberToken(radPlus[1]) ?? 0) + (parseNumberToken(radPlus[2]) ?? 0) * cl;
    if (radiusFt > 0 && radiusFt <= MAX_AREA_DIM_FT) {
      return {
        shape: "circle",
        radiusFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${radiusFt}-ft radius`,
        raw: areaRaw,
      };
    }
    return null;
  }

  // e.g. "20-ft.-radius", "20-ft. radius", "10-ft.-radius/level", "40 ft./level radius", "radius of 5 ft. per two levels"
  const radBefore = lower.match(/(\d+(?:,\d+)*)(?:-|\s+)ft\.?(?:\s*\/\s*(?:(\d+|two|three|four)\s+)?level)?(?:-|\s+)radius(?:\s*\/\s*(?:(\d+|two|three|four)\s+)?level|\s+per\s+(?:(\d+|two|three|four)\s+)?level)?/);
  if (radBefore) {
    const perLvl = /\/level|\/\s*(?:\d+|two|three|four)\s+level|per\s+(?:\d+|two|three|four\s+)?level/.test(radBefore[0]);
    const div = radBefore[2] || radBefore[3] || radBefore[4] || null;
    const radiusFt = parseScaledFeet(radBefore[1], perLvl, div, cl);
    if (radiusFt && radiusFt <= MAX_AREA_DIM_FT) {
      return {
        shape: "circle",
        radiusFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${radiusFt}-ft radius`,
        raw: areaRaw,
      };
    }
    return null;
  }

  const radAfter = lower.match(/radius(?:\s+of(?:\s+up\s+to)?)?\s+(\d+(?:,\d+)*)(?:-|\s+)ft\.?(?:\s*(?:\/|per\s+)(?:(\d+|two|three|four)\s+)?level)?/);
  if (radAfter) {
    const perLvl = /\/|per\s+/.test(radAfter[0]);
    const radiusFt = parseScaledFeet(radAfter[1], perLvl, radAfter[2], cl);
    if (radiusFt && radiusFt <= MAX_AREA_DIM_FT) {
      return {
        shape: "circle",
        radiusFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${radiusFt}-ft radius`,
        raw: areaRaw,
      };
    }
    return null;
  }

  // 5. Circle: diameter (e.g. "5-ft.-diameter sphere", "1-ft.-diameter/level sphere")
  const diamMatch = lower.match(/(\d+(?:,\d+)*)(?:-|\s+)ft\.?(?:-|\s+)diameter(?:\s*\/\s*(?:(\d+|two|three|four)\s+)?level)?/);
  if (diamMatch) {
    const perLvl = /\//.test(diamMatch[0]);
    const diameterFt = parseScaledFeet(diamMatch[1], perLvl, diamMatch[2], cl);
    if (diameterFt && diameterFt / 2 <= MAX_AREA_DIM_FT) {
      return {
        shape: "circle",
        radiusFt: diameterFt / 2,
        diameterFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${diameterFt}-ft diameter`,
        raw: areaRaw,
      };
    }
    return null;
  }

  // 6. Rectangle: "N ft. by M ft." (with optional /level)
  const rectMatch = lower.match(/(\d+(?:,\d+)*)\s*ft\.?(?:\s*\/\s*level)?\s*by\s*(\d+(?:,\d+)*)\s*ft\.?(?:\s*\/\s*level)?/);
  if (rectMatch) {
    const parts = rectMatch[0].split(/\bby\b/);
    const wFt = parseScaledFeet(rectMatch[1], /\/\s*level/.test(parts[0]), null, cl);
    const hFt = parseScaledFeet(rectMatch[2], /\/\s*level/.test(parts[1]), null, cl);
    if (wFt && hFt && wFt <= MAX_AREA_DIM_FT && hFt <= MAX_AREA_DIM_FT) {
      return {
        shape: "rect",
        widthFt: wFt,
        heightFt: hFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${wFt}×${hFt}-ft`,
        raw: areaRaw,
      };
    }
    return null;
  }

  // 7. Square / Cube: "10-ft. square", "20-ft.-square", "20-ft. cube", "30-ft. cube/level"
  const sqMatch = lower.match(/(\d+(?:,\d+)*)(?:-|\s+)ft\.?(?:-|\s+)(square|cube)\b/);
  if (sqMatch) {
    const sideFt = parseNumberToken(sqMatch[1]);
    if (sideFt && sideFt <= MAX_AREA_DIM_FT) {
      const kind = sqMatch[2];
      return {
        shape: "rect",
        widthFt: sideFt,
        heightFt: sideFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${sideFt}-ft ${kind}`,
        raw: areaRaw,
      };
    }
    return null;
  }

  // 8. "within 50 ft." / "within a 50-ft. burst"
  const withinMatch = lower.match(/\bwithin\s+(?:a\s+)?(\d+(?:,\d+)*)(?:-|\s+)ft\.?(?:\s*(?:burst|spread|emanation))?/);
  if (withinMatch) {
    const radiusFt = parseNumberToken(withinMatch[1]);
    if (radiusFt && radiusFt <= MAX_AREA_DIM_FT) {
      return {
        shape: "circle",
        radiusFt,
        centeredOnCaster,
        fromCaster,
        needsDirection: false,
        shapeable,
        label: `${radiusFt}-ft radius`,
        raw: areaRaw,
      };
    }
  }

  return null;
}

/**
 * Convenience helper returning parsed headers, duration, area, and whether the
 * spell is a persistent spatial spell whose covered squares should be drawn.
 *
 * @param {object} spell
 * @param {number} [casterLevel=1]
 * @param {{ rangeFt?: number | null }} [opts]
 */
export function resolveSpellPersistence(spell, casterLevel = 1, { rangeFt = null } = {}) {
  const sys = spell?.system || {};
  const descRaw = typeof sys.description === "object" ? String(sys.description?.value ?? "") : String(sys.description ?? "");
  const headers = extractSpellHeaderFields(descRaw);
  const mm = sys.metamagic || {};
  const extended = mm.extend === true || mm.extend === "true";
  const cl = Math.max(1, Math.floor(Number(casterLevel) || 1));
  const durationRaw = String(sys.duration?.value ?? sys.duration ?? headers.duration ?? "").trim() || (sys.automation ? "" : srdSpell(spell?.name)?.duration || "");
  let duration = parseSpellDuration(durationRaw, cl, { extended });
  const nameKey = String(spell?.name ?? "").trim().toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
  const paintSpec = PAINTABLE_SPELL_SPECS[nameKey];
  if (!durationRaw && paintSpec?.defaultDurationRounds) {
    let rounds = paintSpec.defaultDurationRounds(cl);
    if (extended && rounds > 0) rounds *= 2;
    duration = {
      ...duration,
      isPersistent: rounds > 0,
      rounds,
      label: paintSpec.defaultDurationLabel || `${rounds} rounds`,
      raw: paintSpec.defaultDurationLabel || "",
    };
  }
  let area = parseSpellArea(spell, cl, { rangeFt, headers });
  if (area && (mm.widen === true || mm.widen === "true")) area = widenArea(area);
  return {
    headers,
    duration,
    area,
    isPaintable: Boolean(area?.paintable),
    isPersistentArea: Boolean(duration.isPersistent && area),
  };
}

function normalizeAngleDiffDeg(a, b) {
  let diff = ((a - b + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return Math.abs(diff);
}

function gridDistanceFt(dx, dy, gridDistFt, fiveTenFive) {
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (fiveTenFive) {
    const steps = Math.max(adx, ady) + Math.floor(Math.min(adx, ady) / 2);
    return steps * gridDistFt;
  }
  return Math.hypot(adx, ady) * gridDistFt;
}

/**
 * Compute all discrete 5-ft grid squares `{ gx, gy }` covered by `area` placed at `origin`.
 * Uses 3.5e SRD 5-10-5 diagonal distance by default.
 *
 * @param {{ gx: number, gy: number }} origin
 * @param {object} area - Output of `parseSpellArea`
 * @param {{ gridDistFt?: number, angleDeg?: number, fiveTenFive?: boolean }} [opts]
 * @returns {Array<{ gx: number, gy: number }>}
 */
export function computeCoveredSquares(origin, area, { gridDistFt = 5, angleDeg = 0, fiveTenFive = true } = {}) {
  if (!origin || !area) return [];
  const ox = Math.floor(Number(origin.gx) || 0);
  const oy = Math.floor(Number(origin.gy) || 0);
  const feet = Number.isFinite(Number(gridDistFt)) && Number(gridDistFt) > 0 ? Number(gridDistFt) : 5;
  const squares = [];

  if (area.shape === "circle") {
    const radiusFt = Math.max(0, Number(area.radiusFt) || 0);
    if (radiusFt < feet) {
      return [{ gx: ox, gy: oy }];
    }
    const maxCells = Math.ceil(radiusFt / feet);
    for (let dy = -maxCells; dy <= maxCells; dy++) {
      for (let dx = -maxCells; dx <= maxCells; dx++) {
        if (gridDistanceFt(dx, dy, feet, fiveTenFive) <= radiusFt + 0.001) {
          squares.push({ gx: ox + dx, gy: oy + dy });
        }
      }
    }
    return squares;
  }

  if (area.shape === "rect") {
    const wCells = Math.max(1, Math.round((Number(area.widthFt) || feet) / feet));
    const hCells = Math.max(1, Math.round((Number(area.heightFt) || feet) / feet));
    const x0 = ox - Math.floor((wCells - 1) / 2);
    const y0 = oy - Math.floor((hCells - 1) / 2);
    for (let dy = 0; dy < hCells; dy++) {
      for (let dx = 0; dx < wCells; dx++) {
        squares.push({ gx: x0 + dx, gy: y0 + dy });
      }
    }
    return squares;
  }

  if (area.shape === "cone") {
    const lengthFt = Math.max(feet, Number(area.lengthFt) || feet);
    const halfAngle = Math.max(5, Math.min(180, (Number(area.angleDeg) || 90) / 2));
    const maxCells = Math.ceil(lengthFt / feet);
    for (let dy = -maxCells; dy <= maxCells; dy++) {
      for (let dx = -maxCells; dx <= maxCells; dx++) {
        if (dx === 0 && dy === 0) continue;
        const dist = gridDistanceFt(dx, dy, feet, fiveTenFive);
        if (dist > lengthFt + 0.001) continue;
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (normalizeAngleDiffDeg(deg, angleDeg) <= halfAngle + 0.5) {
          squares.push({ gx: ox + dx, gy: oy + dy });
        }
      }
    }
    return squares;
  }

  if (area.shape === "line") {
    const lengthFt = Math.max(feet, Number(area.lengthFt) || feet);
    const widthFt = Math.max(feet, Number(area.widthFt) || feet);
    const halfW = Math.max(widthFt / 2, feet * 0.48);
    const rad = ((Number(angleDeg) || 0) * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const maxCells = Math.ceil((lengthFt + widthFt) / feet);
    const skipOrigin = Boolean(area.fromCaster);
    for (let dy = -maxCells; dy <= maxCells; dy++) {
      for (let dx = -maxCells; dx <= maxCells; dx++) {
        if (skipOrigin && dx === 0 && dy === 0) continue;
        const px = dx * feet;
        const py = dy * feet;
        const proj = px * ux + py * uy;
        if (proj < -0.001 || proj > lengthFt + 0.001) continue;
        const perp = Math.abs(-px * uy + py * ux);
        if (perp <= halfW + 0.001) {
          squares.push({ gx: ox + dx, gy: oy + dy });
        }
      }
    }
    return squares;
  }

  return [{ gx: ox, gy: oy }];
}

/**
 * Compute exposed outer border edges (in grid-square units) for a set of squares,
 * so the renderer can draw a crisp silhouette around the covered region.
 *
 * @param {Array<{ gx: number, gy: number }>} squares
 * @returns {Array<{ x1: number, y1: number, x2: number, y2: number }>}
 */
export function computeSquarePerimeterEdges(squares) {
  const set = new Set(squares.map((s) => `${s.gx},${s.gy}`));
  const edges = [];
  for (const { gx, gy } of squares) {
    if (!set.has(`${gx},${gy - 1}`)) edges.push({ x1: gx, y1: gy, x2: gx + 1, y2: gy });
    if (!set.has(`${gx},${gy + 1}`)) edges.push({ x1: gx, y1: gy + 1, x2: gx + 1, y2: gy + 1 });
    if (!set.has(`${gx - 1},${gy}`)) edges.push({ x1: gx, y1: gy, x2: gx, y2: gy + 1 });
    if (!set.has(`${gx + 1},${gy}`)) edges.push({ x1: gx + 1, y1: gy, x2: gx + 1, y2: gy + 1 });
  }
  return edges;
}

/**
 * Compute the centroid of a list of grid squares (in grid-square coordinates).
 * @param {Array<{ gx: number, gy: number }>} squares
 * @returns {{ x: number, y: number }}
 */
export function squareCentroid(squares) {
  if (!squares?.length) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const { gx, gy } of squares) {
    sx += gx + 0.5;
    sy += gy + 0.5;
  }
  return { x: sx / squares.length, y: sy / squares.length };
}

/**
 * Determine whether a spell's area text explicitly restricts affected creatures
 * to allies only (e.g. Bless) or enemies only (e.g. Bane), or affects everyone
 * inside the area (e.g. Fireball, Web, Burning Hands).
 * @param {string} areaRaw
 * @returns {"allies" | "enemies" | "all"}
 */
export function getAreaTargetFilter(areaRaw) {
  const lower = String(areaRaw ?? "").toLowerCase();
  if (!lower) return "all";
  const hasAllies = /\ballies\b|\bfriendly\b/.test(lower);
  const hasEnemies = /\benemies\b|\bfoes\b/.test(lower);
  if (hasAllies && !hasEnemies) return "allies";
  if (hasEnemies && !hasAllies) return "enemies";
  return "all";
}

/**
 * Format a compact remaining-duration label for the canvas overlay and UI.
 * @param {number | null | undefined} roundsRemaining
 * @param {string} [fallbackLabel=""]
 * @returns {string}
 */
export function formatRemainingDuration(roundsRemaining, fallbackLabel = "") {
  if (roundsRemaining != null && Number.isFinite(Number(roundsRemaining))) {
    const r = Math.max(0, Math.floor(Number(roundsRemaining)));
    if (r === 1) return "1 rd";
    if (r < 20) return `${r} rds`;
    if (r % 600 === 0 && r >= 600) {
      const hrs = r / 600;
      return `${hrs} hr${hrs === 1 ? "" : "s"}`;
    }
    if (r % 10 === 0 && r < 600) {
      const mins = r / 10;
      return `${mins} min`;
    }
    return `${r} rds`;
  }
  const fb = String(fallbackLabel ?? "").trim();
  if (!fb) return "Active";
  if (fb.length <= 28) return fb;
  return `${fb.slice(0, 27).trimEnd()}…`;
}
