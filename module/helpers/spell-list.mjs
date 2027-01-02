/**
 * Shared helpers for spell class-level lists and custom class spell lists.
 * Pure functions so item sheets, character/level-up wizards, and tests share one path.
 */

import { preferDescribedDuplicate } from "./compendium-packs.mjs";
import { applyClassVariantLink, resolveClassVariant } from "./srd-variant-classes.mjs";
import { classCastingProfile, psionicRowAt } from "./progression-casting.mjs";

const SPELL_CLASS_ALIASES = {
  sor: "sorcerer",
  sorc: "sorcerer",
  sorcerer: "sorcerer",
  wiz: "wizard",
  wizard: "wizard",
  clr: "cleric",
  cleric: "cleric",
  dru: "druid",
  druid: "druid",
  brd: "bard",
  bard: "bard",
  pal: "paladin",
  paladin: "paladin",
  rgr: "ranger",
  ranger: "ranger",
  ass: "assassin",
  assassin: "assassin",
  blg: "blackguard",
  blackguard: "blackguard",
  adept: "adept",
  adp: "adept",
};

/** Common 3.5e SRD class-list labels offered as suggestions alongside world/compendium classes. */
export const DEFAULT_SPELL_CLASS_SUGGESTIONS = [
  "Sorcerer/Wizard",
  "Bard",
  "Cleric",
  "Druid",
  "Paladin",
  "Ranger",
  "Assassin",
  "Blackguard",
  "Adept",
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clampSpellLevel(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(9, Math.max(0, Math.floor(n)));
}

function descriptionTextOf(spell) {
  const raw = spell?.description ?? spell?.system?.description ?? "";
  if (typeof raw === "string") return raw;
  if (!raw || typeof raw !== "object") return "";
  return String(raw.value ?? raw.content ?? raw.html ?? raw.text ?? "");
}

function storedClassLevelsOf(spell) {
  return String(spell?.classLevels ?? spell?.system?.classLevels ?? "").trim();
}

/**
 * Normalize a class name or SRD abbreviation for spell-list matching.
 * Unknown/custom classes are preserved as trimmed lowercase text.
 * @param {string} value
 * @returns {string}
 */
export function normalizeSpellClassAlias(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!raw) return "";
  const compact = raw.replace(/\./g, "").replace(/\s+/g, "");
  return SPELL_CLASS_ALIASES[compact] || raw;
}

const SRD_LEVEL_CELL_RE = /(<(?:b|strong)>\s*Level:\s*<\/(?:b|strong)>(?:(?!(?:<\/tr|<\/p|<table)\b)[\s\S])*?<td[^>]*>)([\s\S]*?)(<\/td>)/i;
const INLINE_HTML_LEVEL_RE = /(<(?:b|strong)>\s*Level:\s*<\/(?:b|strong)>\s*)((?:(?!<\/(?:p|div|li|td|th|tr)|<br\b|\n)[\s\S])*)/i;
const EMPTY_PARAGRAPH_LEVEL_RE = /<p[^>]*>\s*<(?:b|strong)>\s*Level:\s*<\/(?:b|strong)>\s*<\/p>\s*/i;
const PLAIN_LEVEL_LINE_RE = /(^|\n)([ \t]*Level:[ \t]*)([^\n]*)/i;

function stripInlineHtml(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extract the raw `Level:` value from a spell description (SRD HTML table, inline HTML, or plain text).
 * @param {string} description
 * @returns {string}
 */
export function extractSpellLevelLine(description) {
  const desc = String(description || "");
  if (!desc) return "";

  const tableMatch = desc.match(SRD_LEVEL_CELL_RE);
  if (tableMatch) return stripInlineHtml(tableMatch[2]);

  const inlineMatch = desc.match(INLINE_HTML_LEVEL_RE);
  if (inlineMatch) {
    const cleaned = stripInlineHtml(inlineMatch[2]);
    if (cleaned) return cleaned;
  }

  const textOnly = desc
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(td|tr|p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ");
  const plainMatch = textOnly.match(/level:\s*([^\n]+)/i);
  return plainMatch ? plainMatch[1].replace(/\s+/g, " ").trim() : "";
}

/**
 * Parse a comma-separated class/level line (e.g. `"Sorcerer/Wizard 3, Warlock 2"`).
 * @param {string} text
 * @returns {Array<{ label: string, level: number }>}
 */
export function parseSpellClassLevelEntries(text) {
  const raw = String(text || "").trim();
  if (!raw) return [];
  const entries = [];
  const seen = new Map();
  for (const part of raw.split(",")) {
    const cleaned = part.replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    const match = cleaned.match(/^(.+?)\s+(\d+)$/);
    if (!match) continue;
    const label = match[1].trim();
    if (!label) continue;
    const level = clampSpellLevel(match[2], 0);
    const key = label.toLowerCase();
    if (seen.has(key)) {
      entries[seen.get(key)].level = level;
    } else {
      seen.set(key, entries.length);
      entries.push({ label, level });
    }
  }
  return entries;
}

/**
 * Format class/level entries into a canonical comma-separated string.
 * @param {Array<{ label: string, level: number }>} entries
 * @returns {string}
 */
export function unionSpellClassLevels(...values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    for (const part of String(value || "").split(",")) {
      const cleaned = part.replace(/\s+/g, " ").trim();
      const key = cleaned.toLowerCase();
      if (!cleaned || seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out.join(", ");
}

export function formatSpellClassLevelEntries(entries) {
  if (!Array.isArray(entries)) return "";
  return entries
    .map((entry) => {
      const label = String(entry?.label || "").replace(/\s+/g, " ").trim();
      if (!label) return "";
      const level = clampSpellLevel(entry?.level, 0);
      return `${label} ${level}`;
    })
    .filter(Boolean)
    .join(", ");
}

/**
 * Return ordered `{ label, level }` entries for a spell.
 * Reads the description's `Level:` line when present; otherwise falls back to `system.classLevels`.
 * @param {object} spell
 * @returns {Array<{ label: string, level: number }>}
 */
export function getSpellClassLevelEntries(spell) {
  const descLine = extractSpellLevelLine(descriptionTextOf(spell));
  if (descLine) {
    const parsed = parseSpellClassLevelEntries(descLine);
    if (parsed.length) return parsed;
  }
  const stored = storedClassLevelsOf(spell);
  return stored ? parseSpellClassLevelEntries(stored) : [];
}

/**
 * Build a lookup map of normalized class/list names to spell level for a spell.
 * @param {object} spell
 * @returns {Record<string, number>}
 */
export function spellClassLevelMap(spell) {
  const entries = getSpellClassLevelEntries(spell);
  const result = {};
  for (const entry of entries) {
    const lower = entry.label.toLowerCase().trim();
    const level = clampSpellLevel(entry.level, 0);
    if (!lower) continue;
    result[lower] = level;
    for (const part of lower.split("/")) {
      const key = normalizeSpellClassAlias(part);
      if (key) result[key] = level;
    }
  }
  return result;
}

/**
 * Update or insert the `Level:` line inside a spell description HTML/text string.
 * Preserves SRD table formatting when present.
 * @param {string} description
 * @param {Array<{ label: string, level: number }>} entries
 * @returns {string}
 */
export function upsertSpellLevelInDescription(description, entries) {
  const desc = String(description || "");
  const formatted = formatSpellClassLevelEntries(entries);
  const escaped = escapeHtml(formatted);

  if (SRD_LEVEL_CELL_RE.test(desc)) {
    return desc.replace(SRD_LEVEL_CELL_RE, (_m, open, inner, close) => {
      const trailingBr = /(<br\s*\/?>\s*)$/i.exec(inner)?.[1] || "";
      return `${open}${escaped}${trailingBr}${close}`;
    });
  }

  if (INLINE_HTML_LEVEL_RE.test(desc)) {
    const replaced = desc.replace(INLINE_HTML_LEVEL_RE, (_m, prefix) => `${prefix}${escaped}`);
    if (!formatted) return replaced.replace(EMPTY_PARAGRAPH_LEVEL_RE, "").trimStart();
    return replaced;
  }

  if (PLAIN_LEVEL_LINE_RE.test(desc)) {
    return desc.replace(PLAIN_LEVEL_LINE_RE, (_m, lead, prefix) => (formatted ? `${lead}${prefix}${formatted}` : lead));
  }

  if (!formatted) return desc;
  const line = `<p><strong>Level:</strong> ${escaped}</p>`;
  return desc.trim() ? `${line}\n${desc}` : line;
}

/**
 * Normalize a class's `system.spellcasting.customSpells` list into a clean sorted array.
 * @param {unknown} raw
 * @returns {Array<{ name: string, level: number, uuid: string }>}
 */
export function normalizeCustomClassSpells(raw) {
  let list = raw;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      list = [];
    }
  }
  if (list && !Array.isArray(list) && typeof list === "object") {
    list = Object.values(list);
  }
  if (!Array.isArray(list)) return [];

  const byKey = new Map();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    const level = clampSpellLevel(item.level, 0);
    const uuid = String(item.uuid || "").trim();
    byKey.set(name.toLowerCase(), { name, level, uuid });
  }

  return Array.from(byKey.values()).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

/**
 * Parse a class's optional base spell list inheritance string (e.g. `"Wizard, Cleric"`).
 * @param {string|string[]} raw
 * @returns {string[]}
 */
export function parseClassSpellLists(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || "").split(",");
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const cleaned = String(part || "").replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function lookupClassNameInMap(levelMap, className) {
  const raw = String(className || "").trim().toLowerCase();
  if (!raw) return null;
  let best = null;
  const consider = (key) => {
    if (!key) return;
    if (Object.prototype.hasOwnProperty.call(levelMap, key)) {
      const val = Number(levelMap[key]);
      if (Number.isFinite(val) && (best === null || val < best)) best = val;
    }
  };
  consider(raw);
  const normalized = normalizeSpellClassAlias(raw);
  consider(normalized);
  if (raw.includes("/")) {
    for (const part of raw.split("/")) {
      consider(part.trim());
      consider(normalizeSpellClassAlias(part));
    }
  }
  if (normalized === "wizard" || normalized === "sorcerer") {
    consider("sorcerer/wizard");
  }
  return best;
}

/**
 * Resolve the spell level at which a class can cast a given spell, or `null` if not on its list.
 * Precedence:
 * 1. Explicit entry in `classDoc.system.spellcasting.customSpells` (matches UUID or name).
 * 2. Lowest matching level in the spell's class-level map for `classDoc.name` or any entry in
 *    `classDoc.system.spellcasting.spellLists`.
 * @param {object} spell
 * @param {object|string} classDocOrName
 * @returns {number|null}
 */
export function resolveSpellLevelForClass(spell, classDocOrName) {
  if (!spell || !classDocOrName) return null;

  const isObj = typeof classDocOrName === "object";
  const className = isObj ? String(classDocOrName.name || "") : String(classDocOrName);
  const spellcasting = isObj ? classDocOrName.system?.spellcasting || {} : {};

  if (isObj) {
    const customSpells = normalizeCustomClassSpells(spellcasting.customSpells);
    if (customSpells.length) {
      const spellUuid = String(spell.uuid || "").trim();
      const spellName = String(spell.name || "").trim().toLowerCase();
      const hit = customSpells.find(
        (entry) =>
          (spellUuid && entry.uuid && entry.uuid === spellUuid) ||
          (spellName && entry.name.toLowerCase() === spellName)
      );
      if (hit) return hit.level;
    }
  }

  const levelMap = spellClassLevelMap(spell);
  const candidates = [];
  if (className.trim()) candidates.push(className.trim());
  if (isObj) {
    for (const listName of parseClassSpellLists(spellcasting.spellLists)) {
      candidates.push(listName);
    }
  }

  let best = null;
  for (const candidate of candidates) {
    const lvl = lookupClassNameInMap(levelMap, candidate);
    if (lvl !== null && (best === null || lvl < best)) best = lvl;
  }
  if (best === null && isObj && isPsionicClass(classDocOrName)) {
    for (const candidate of classCastingProfile(classDocOrName).lists) {
      const lvl = lookupClassNameInMap(levelMap, candidate);
      if (lvl !== null && (best === null || lvl < best)) best = lvl;
    }
  }
  return best;
}

function isPsionicClass(classDoc) {
  const type = String(classDoc?.system?.spellcasting?.type || "").toLowerCase();
  if (type.includes("psion")) return true;
  return (!type || type === "none") && Boolean(classDoc?.flags) && Boolean(classCastingProfile(classDoc).psionic);
}

function psionicProfileFor(classSystem, className) {
  const type = String(classSystem?.spellcasting?.type || "").toLowerCase();
  if (!classSystem || (!type.includes("psion") && !className)) return null;
  if (type && type !== "none" && !type.includes("psion")) return null;
  const profile = classCastingProfile({ name: className || "", system: classSystem });
  return profile.psionic ? profile : null;
}

/** New powers a manifester learns between two levels, and the highest power level allowed. */
export function getPowerPickAllowance(classDoc, fromLevel, toLevel) {
  const profile = classDoc ? classCastingProfile(classDoc) : null;
  if (!profile?.psionic) return null;
  const before = psionicRowAt(profile, fromLevel);
  const after = psionicRowAt(profile, toLevel);
  return { picks: Math.max(0, after.known - before.known), maxLevel: after.max || -1 };
}

function parseProgressionTable(spellcasting) {
  let progression = spellcasting?.progression || spellcasting?.spellsPerDayByLevel || {};
  if (typeof progression === "string") {
    try {
      progression = JSON.parse(progression);
    } catch {
      progression = {};
    }
  }
  return progression && typeof progression === "object" ? progression : {};
}

/** Table row for a class level. Levels past the end of the table keep the last row. */
function progressionRow(progression, level) {
  const row = progression[level] || progression[String(level)];
  if (row) return row;
  const last = Math.max(0, ...Object.keys(progression).map(Number).filter(Number.isFinite));
  return last > 0 && Number(level) > last ? progression[last] || {} : {};
}

/**
 * Maximum spell level a class can cast at `classLevel`.
 * Returns `-1` for non-casters or levels with no slots/spells known in a defined progression table.
 * Returns `9` when a casting class has no progression table configured yet (e.g. a custom class).
 * @param {object} classSystem
 * @param {number} classLevel
 * @returns {number}
 */
export function maxSpellLevelForClass(classSystem, classLevel, className = "") {
  const spellcasting = classSystem?.spellcasting || {};
  const type = String(spellcasting.type || "none").trim().toLowerCase();
  const psi = psionicProfileFor(classSystem, className);
  if (psi) return psionicRowAt(psi, classLevel).max || -1;
  if (!type || type === "none" || type === "incarnum") return -1;

  const progression = parseProgressionTable(spellcasting);
  if (Object.keys(progression).length === 0) {
    // Prestige classes that advance another class have no spells of their own.
    if (!classCastingProfile({ name: className || "", system: classSystem }).ownCaster) return -1;
    return 9;
  }

  const row = progressionRow(progression, classLevel);
  const perDay = row?.spellsPerDay || row?.perDay || {};
  const known = row?.spellsKnown || row?.known || {};
  const levels = [...Object.entries(perDay), ...Object.entries(known)]
    .filter(([, n]) => Number.isFinite(Number(n)) && Number(n) >= 0)
    .map(([lvl]) => Number(lvl))
    .filter((n) => Number.isFinite(n));
  return levels.length ? Math.max(...levels) : -1;
}

/**
 * Compute new spell picks allowed per spell level when advancing a spontaneous caster
 * from `fromLevel` (exclusive; `0` for initial creation) to `toLevel` (inclusive).
 * Uses `spellsKnown` when present in the progression table; falls back to `spellsPerDay`.
 * @param {object} classSystem
 * @param {number} fromLevel
 * @param {number} toLevel
 * @returns {Record<string, number>}
 */
export function getSpellPickCapsByLevel(classSystem, fromLevel, toLevel, className = "") {
  const psi = psionicProfileFor(classSystem, className);
  if (psi) {
    const after = psionicRowAt(psi, toLevel);
    const gain = after.known - psionicRowAt(psi, fromLevel).known;
    return gain > 0 ? { [String(after.max)]: gain } : {};
  }
  const progression = parseProgressionTable(classSystem?.spellcasting);
  const hasKnown = Object.values(progression).some((row) => {
    const known = row?.spellsKnown || row?.known;
    return known && typeof known === "object" && Object.keys(known).length > 0;
  });
  const oldRow = fromLevel > 0 ? progressionRow(progression, fromLevel) : {};
  const newRow = toLevel > 0 ? progressionRow(progression, toLevel) : {};
  const oldMap = hasKnown ? oldRow?.spellsKnown || oldRow?.known || {} : oldRow?.spellsPerDay || oldRow?.perDay || {};
  const newMap = hasKnown ? newRow?.spellsKnown || newRow?.known || {} : newRow?.spellsPerDay || newRow?.perDay || {};
  const allLvls = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);
  const caps = {};
  for (const lvl of allLvls) {
    const gain = (Number(newMap[lvl]) || 0) - (Number(oldMap[lvl]) || 0);
    if (gain > 0) caps[String(lvl)] = gain;
  }
  return caps;
}

/**
 * Merge compendium documents with world documents. World items override matching
 * names unless the world copy has no rules text and the pack copy does.
 * @template T
 * @param {T[]} packDocs
 * @param {T[]} worldDocs
 * @returns {T[]}
 */
export function mergeChoiceListsWithWorld(packDocs = [], worldDocs = []) {
  const byName = new Map();
  for (const doc of packDocs) {
    const key = String(doc?.name || "").trim().toLowerCase();
    if (!key) continue;
    byName.set(key, doc);
  }
  for (const doc of worldDocs) {
    const key = String(doc?.name || "").trim().toLowerCase();
    if (!key) continue;
    const current = byName.get(key);
    const winner = preferDescribedDuplicate(current, doc, { incomingWinsTies: true });
    if (winner?.type === "spell" && current && doc) {
      const mergedLevels = unionSpellClassLevels(current.system?.classLevels ?? current.classLevels, doc.system?.classLevels ?? doc.classLevels);
      if (mergedLevels) {
        if (winner.system && typeof winner.system === "object") winner.system.classLevels = mergedLevels;
        else winner.classLevels = mergedLevels;
      }
    }
    if (winner?.type === "class") {
      const link = resolveClassVariant(winner);
      const other = winner === doc ? current : doc;
      applyClassVariantLink(winner, link.variantOf ? link : resolveClassVariant(other));
    }
    byName.set(key, winner);
  }
  return Array.from(byName.values());
}

/**
 * Filter, sort, and group wizard spell rows by level, class, or name.
 * Shared by CharacterWizard and LevelUpWizard so multiclass casters can
 * organize spells consistently across both wizards.
 *
 * @param {Array<object>} spells - Annotated spell objects containing `name`, `spellLevel`,
 *   `available`, and optional `casterClasses` (`string[]`), `casterClassLevels` (`Record<string, number>`),
 *   and `classNames` (`string[]`).
 * @param {object} [options]
 * @param {string} [options.sortBy="level"] - `"level" | "class" | "name"`
 * @param {string} [options.levelFilter="all"] - `"all"` or stringified spell level `"0"`..`"9"`
 * @param {string} [options.classFilter="all"] - `"all"` or class name
 * @param {string[]} [options.casterClassNames=[]] - Ordered casting class names on the character
 * @param {boolean} [options.includeOtherClasses=false] - Whether to include non-character spell classes in `classOptions`
 * @param {Record<string, boolean>} [options.collapsedMap={}] - Group collapse state keyed by group key
 * @returns {{
 *   sortBy: "level"|"class"|"name",
 *   levelFilter: string,
 *   classFilter: string,
 *   isFlat: boolean,
 *   spells: Array<object>,
 *   groups: Array<{ key: string, label: string, collapsed: boolean, spells: Array<object> }>,
 *   levelOptions: Array<{ value: string, label: string }>,
 *   classOptions: Array<{ value: string, label: string }>
 * }}
 */
export function organizeWizardSpells(spells = [], options = {}) {
  const rawSort = String(options.sortBy || "level").toLowerCase();
  const sortBy = rawSort === "class" || rawSort === "name" ? rawSort : "level";
  const collapsedMap = options.collapsedMap && typeof options.collapsedMap === "object" ? options.collapsedMap : {};
  const includeOtherClasses = Boolean(options.includeOtherClasses);

  const seenCaster = new Set();
  const casterList = [];
  for (const name of options.casterClassNames || []) {
    const cleaned = String(name || "").trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || seenCaster.has(key)) continue;
    seenCaster.add(key);
    casterList.push(cleaned);
  }
  casterList.sort((a, b) => a.localeCompare(b));

  const otherClassSet = new Map();
  if (includeOtherClasses) {
    for (const spell of spells) {
      for (const label of spell.classNames || []) {
        const cleaned = String(label || "").trim();
        const key = cleaned.toLowerCase();
        if (!cleaned || seenCaster.has(key) || otherClassSet.has(key)) continue;
        otherClassSet.set(key, cleaned);
      }
    }
  }
  const otherList = Array.from(otherClassSet.values()).sort((a, b) => a.localeCompare(b));
  const allClassLabels = [...casterList, ...otherList];
  const classOptions = allClassLabels.map((label) => ({ value: label, label }));

  const rawClassFilter = String(options.classFilter || "all").trim();
  const classFilterKey = rawClassFilter.toLowerCase();
  const classFilter =
    classFilterKey === "all" || !allClassLabels.some((label) => label.toLowerCase() === classFilterKey)
      ? "all"
      : allClassLabels.find((label) => label.toLowerCase() === classFilterKey);

  const matchClassKey = classFilter === "all" ? "" : classFilter.toLowerCase();
  const afterClass = matchClassKey
    ? spells
        .filter((spell) => {
          const casterHit = (spell.casterClasses || []).some((c) => c.toLowerCase() === matchClassKey);
          if (casterHit) return true;
          return (spell.classNames || []).some((c) => c.toLowerCase() === matchClassKey);
        })
        .map((spell) => {
          const mapped = spell.casterClassLevels?.[matchClassKey];
          return mapped !== undefined ? { ...spell, spellLevel: Number(mapped) || 0 } : spell;
        })
    : spells;

  const levelSet = new Set();
  for (const spell of afterClass) {
    levelSet.add(clampSpellLevel(spell.spellLevel, 0));
  }
  const sortedLevels = Array.from(levelSet).sort((a, b) => a - b);
  const levelOptions = sortedLevels.map((lvl) => ({ value: String(lvl), label: `Level ${lvl}` }));

  const rawLevelFilter = String(options.levelFilter ?? "all").trim();
  const levelFilter =
    rawLevelFilter === "all" || !sortedLevels.includes(Number(rawLevelFilter)) ? "all" : String(Number(rawLevelFilter));

  const filtered =
    levelFilter === "all"
      ? afterClass.slice()
      : afterClass.filter((spell) => String(clampSpellLevel(spell.spellLevel, 0)) === levelFilter);

  if (sortBy === "name") {
    filtered.sort(
      (a, b) => String(a.name || "").localeCompare(String(b.name || "")) || (Number(a.spellLevel) || 0) - (Number(b.spellLevel) || 0)
    );
    return {
      sortBy,
      levelFilter,
      classFilter,
      isFlat: true,
      spells: filtered,
      groups: [],
      levelOptions,
      classOptions
    };
  }

  if (sortBy === "class") {
    const byClass = new Map();
    const addToBucket = (bucketLabel, spellObj) => {
      if (!byClass.has(bucketLabel)) byClass.set(bucketLabel, []);
      byClass.get(bucketLabel).push(spellObj);
    };
    for (const spell of filtered) {
      if (classFilter !== "all") {
        addToBucket(classFilter, spell);
        continue;
      }
      const casterMatches = spell.casterClasses || [];
      if (casterMatches.length) {
        for (const clsName of casterMatches) {
          const mapped = spell.casterClassLevels?.[clsName.toLowerCase()];
          const entry = mapped !== undefined ? { ...spell, spellLevel: Number(mapped) || 0 } : spell;
          addToBucket(clsName, entry);
        }
      } else {
        const fallback = (spell.classNames || [])[0] || "Other";
        addToBucket(fallback, spell);
      }
    }
    const groups = Array.from(byClass.entries())
      .sort(([a], [b]) => {
        if (a === "Other" && b !== "Other") return 1;
        if (b === "Other" && a !== "Other") return -1;
        return a.localeCompare(b);
      })
      .map(([label, list]) => {
        list.sort(
          (a, b) => (Number(a.spellLevel) || 0) - (Number(b.spellLevel) || 0) || String(a.name || "").localeCompare(String(b.name || ""))
        );
        const key = `class:${label.toLowerCase()}`;
        return { key, label, collapsed: collapsedMap[key] === true, spells: list };
      });
    return {
      sortBy,
      levelFilter,
      classFilter,
      isFlat: false,
      spells: filtered,
      groups,
      levelOptions,
      classOptions
    };
  }

  // Default: sortBy === "level"
  const byLevel = new Map();
  for (const spell of filtered) {
    const lvl = clampSpellLevel(spell.spellLevel, 0);
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl).push(spell);
  }
  const groups = Array.from(byLevel.entries())
    .sort(([a], [b]) => a - b)
    .map(([lvl, list]) => {
      list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
      const key = String(lvl);
      return { key, label: `Level ${lvl}`, collapsed: collapsedMap[key] === true, spells: list };
    });
  return {
    sortBy,
    levelFilter,
    classFilter,
    isFlat: false,
    spells: filtered,
    groups,
    levelOptions,
    classOptions
  };
}
