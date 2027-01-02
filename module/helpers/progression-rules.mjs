import { CTSDND35 } from "./config.mjs";
import { baseCasterLevel, buildCastingPlan, castingAbility, classCastingProfile, preparationFromText } from "./progression-casting.mjs";
import * as prereq from "./progression-prereqs.mjs";
import { hydrateSpecialClassSystem } from "./special-classes.mjs";
import { characterSkillCatalog } from "./imported-skills.mjs";
import { getSizeIndex } from "./size-rules.mjs";
import { actorHasPolyglot, actorLanguageList, missingLanguageRequirements } from "./languages.mjs";
import {
  formatSpecialtyLabel,
  knowledgeLocalRegionFromName,
  regionNamesMatch,
} from "./skill-specialties.mjs";

export const EPIC_MIN_COMBINED_LEVEL = 21;

const EPIC_TYPE_TOKEN_RX = /(?:^|[,/;\s])epic(?:$|[,/;\s])/i;
const EPIC_CLASS_SOURCE_RX = /\bepic(?:\s*prestige|\s*class|\s*level|\b)/i;
const EPIC_SPELL_SOURCE_RX = /\bepic(?:\s*spells?|\s*magic|\s*level|\b)/i;
const SPELLCRAFT_DC_RX = /\bspellcraft\s+dc\s*:/i;

/**
 * Return true when a character's combined level unlocks epic content (exceeds 20, i.e. 21+).
 * @param {number} combinedLevel
 * @returns {boolean}
 */
export function isEpicLevelUnlocked(combinedLevel) {
  const n = Number(combinedLevel);
  return Number.isFinite(n) && n >= EPIC_MIN_COMBINED_LEVEL;
}

/**
 * Return true if a featType string designates an epic feat (e.g. "Epic", "Wild, Epic", "Epic, Psionic").
 * @param {string} featType
 * @returns {boolean}
 */
export function isEpicFeatType(featType) {
  return EPIC_TYPE_TOKEN_RX.test(String(featType || "").trim());
}

/**
 * Return true if a featType string designates a draconic feat (e.g. "Draconic", "draconic, general").
 * @param {string} featType
 * @returns {boolean}
 */
export function isDraconicFeatType(featType) {
  return /\bdraconic\b/i.test(String(featType || "").trim());
}

/**
 * Return true if a feat choice object or Foundry Item document is an epic feat.
 * Uses featType rather than source alone so non-epic [General] feats printed
 * in the SRD EpicFeats table remain visible below level 21.
 * @param {object} feat
 * @returns {boolean}
 */
export function isEpicFeat(feat) {
  if (!feat) return false;
  if (feat.type === "feat") return isEpicFeatType(feat.system?.featType ?? feat.featType);
  return isEpicFeatType(feat.system?.featType ?? feat.featType ?? feat.type);
}

/**
 * Match a feat type filter against imported type strings such as
 * "Fighter Bonus Feat, General" as well as the plain "General" label.
 * @param {string} featType
 * @param {string} filter
 * @returns {boolean}
 */
export function featTypeMatchesFilter(featType, filter) {
  const want = String(filter || "all").trim().toLowerCase();
  if (!want || want === "all") return true;
  const have = String(featType || "").trim().toLowerCase();
  if (!have) return false;
  if (have === want) return true;
  return have.split(/[,/]/).map((part) => part.trim()).includes(want);
}

/**
 * Turn imported feat type strings such as "Fighter Bonus Feat, General"
 * into the separate labels shown in the feat type filter.
 * @param {Iterable<string>} featTypes
 * @returns {string[]}
 */
export function featTypeFilterOptions(featTypes) {
  const labels = new Map();
  for (const raw of featTypes || []) {
    for (const part of String(raw || "").split(/[,/]/)) {
      const label = part.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      if (!labels.has(key)) labels.set(key, label);
    }
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * Return true if a class choice object or Foundry Item document is an epic class or prestige class.
 * @param {object} cls
 * @returns {boolean}
 */
export function isEpicClass(cls) {
  if (!cls) return false;
  const classType = cls.system?.classType ?? cls.classType ?? (cls.type !== "class" ? cls.type : "");
  if (EPIC_TYPE_TOKEN_RX.test(String(classType || ""))) return true;
  const source = cls.rawSource ?? cls.system?.source ?? cls.source ?? "";
  if (EPIC_CLASS_SOURCE_RX.test(String(source))) return true;
  const reqEpic = String(normalizeClassRequirements(cls.system?.requirements ?? cls.requirements).req_epic_feat ?? "").trim();
  return Boolean(reqEpic && reqEpic.toLowerCase() !== "none");
}

/**
 * Return true if a spell choice object or Foundry Item document is an epic spell.
 * Epic spells use Spellcraft DC rather than a 0–9 spell level, or have spellLevel >= 10,
 * or come from an EpicSpells source without normal class spell levels (keeping normal
 * 9th-level spells like Genesis printed in the SRD EpicSpells section visible).
 * @param {object} spell
 * @returns {boolean}
 */
export function isEpicSpell(spell) {
  if (!spell) return false;
  const spellLevel = Number(spell.system?.spellLevel ?? spell.spellLevel);
  if (Number.isFinite(spellLevel) && spellLevel >= 10) return true;
  const rawDesc = String(spell.system?.description ?? spell.description ?? "");
  const plainDesc = stripHlMarkup(rawDesc.replace(/<[^>]*>/g, " "));
  if (SPELLCRAFT_DC_RX.test(plainDesc)) return true;
  const source = String(spell.rawSource ?? spell.system?.source ?? spell.source ?? "");
  if (EPIC_SPELL_SOURCE_RX.test(source)) {
    const classLevels = String(spell.system?.classLevels ?? spell.classLevels ?? "").trim();
    const hasNormalLevel = Number.isFinite(spellLevel) && spellLevel > 0 && spellLevel <= 9;
    const hasClassLevels = Boolean(classLevels && classLevels.toLowerCase() !== "none");
    if (!hasNormalLevel && !hasClassLevels) return true;
  }
  return false;
}

export function getSkillRankCap(totalLevel, isClassSkill, { crossClassFullCap = false } = {}) {
  const classCap = (Number(totalLevel) || 0) + 3;
  if (isClassSkill || crossClassFullCap) return classCap;
  // PHB: half the class-skill max, without rounding up or down.
  return classCap / 2;
}

/** Whole ranks grant the skill-check bonus. A leftover half rank does not. */
export function skillRankBonus(ranks) {
  return Math.floor(Number(ranks) || 0);
}

/** Snap a stored rank total to the 3.5e half-rank grid. */
export function normalizeSkillRanks(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 2) / 2;
}

export function hasAbleLearnerFeat(featNames) {
  if (!featNames) return false;
  for (const name of featNames) {
    if (String(name || "").trim().toLowerCase() === "able learner") return true;
  }
  return false;
}

export function actorHasAbleLearner(actor) {
  return hasAbleLearnerFeat(getKnownFeatNames(actor));
}

/**
 * Ranks gained from spending one skill point.
 * Cross-class RAW buys ½ rank. Able Learner buys a full rank, or a leftover ½ rank at a x.5 cap.
 */
export function getSkillRankStep(isClassSkill, currentRanks, cap, { crossClassCost1 = false, ableLearner = false } = {}) {
  const current = normalizeSkillRanks(currentRanks);
  const remaining = Math.max(0, (Number(cap) || 0) - current);
  if (remaining <= 0) return 0;
  if (isClassSkill || crossClassCost1) return remaining >= 1 ? 1 : 0;
  if (ableLearner) {
    if (remaining >= 1) return 1;
    return remaining >= 0.5 ? 0.5 : 0;
  }
  return remaining >= 0.5 ? 0.5 : 0;
}

/** Ranks removed by one skill-point refund, matching the purchase step. */
export function getSkillRankDrop(isClassSkill, currentRanks, { crossClassCost1 = false, ableLearner = false } = {}) {
  const current = normalizeSkillRanks(currentRanks);
  if (current <= 0) return 0;
  const hasHalf = Math.round(current * 2) % 2 === 1;
  if (isClassSkill || crossClassCost1) return Math.min(1, current);
  if (ableLearner) return hasHalf ? 0.5 : Math.min(1, current);
  return Math.min(0.5, current);
}

/**
 * Parse a Hit Die label such as "d10", "D8", or 12 into its numeric die size (default 8).
 * @param {string|number} hitDie
 * @returns {number}
 */
export function parseHitDieSides(hitDie) {
  const n = Number(String(hitDie ?? "").trim().replace(/^d/i, ""));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 8;
}

/**
 * Compute starting HP for 3.5e SRD character creation:
 * level 1 grants max Hit Die + Con modifier (min 1);
 * each additional level grants fixed average (floor(hd / 2) + 1) + Con modifier (min 1).
 * In gestalt mode, each level uses the larger Hit Die of the chosen classes.
 * @param {Array<{ hitDie?: string|number, level?: number }>} classes
 * @param {number} conScore
 * @param {{ gestalt?: boolean }} [options]
 * @returns {number}
 */
export function computeStartingHp(classes, conScore = 10, { gestalt = false } = {}) {
  const entries = (Array.isArray(classes) ? classes : [])
    .map((c) => ({
      hd: parseHitDieSides(c?.hitDie),
      level: Math.max(0, Math.floor(Number(c?.level) || 0)),
    }))
    .filter((c) => c.level > 0);
  if (!entries.length) return 0;

  const parsedCon = conScore === "" || conScore === null || conScore === undefined ? 10 : Number(conScore);
  const conMod = Math.floor(((Number.isFinite(parsedCon) ? parsedCon : 10) - 10) / 2);
  const levelHds = [];
  if (gestalt && entries.length > 1) {
    const maxLevel = Math.max(...entries.map((e) => e.level));
    for (let lvl = 1; lvl <= maxLevel; lvl++) {
      let best = 0;
      for (const e of entries) {
        if (lvl <= e.level && e.hd > best) best = e.hd;
      }
      if (best > 0) levelHds.push(best);
    }
  } else {
    for (const e of entries) {
      for (let i = 0; i < e.level; i++) levelHds.push(e.hd);
    }
  }

  let total = 0;
  for (let i = 0; i < levelHds.length; i++) {
    const hd = levelHds[i];
    const base = i === 0 ? hd : Math.floor(hd / 2) + 1;
    total += Math.max(1, base + conMod);
  }
  return total;
}

/**
 * Extract the parenthetical average HP from a 3.5e SRD Hit Dice string (e.g. "1d8+1 (5 hp)", "62d8+806 (1,362 hp)").
 * @param {string} hitDiceText
 * @returns {number}
 */
export function parseSrdHitDiceHp(hitDiceText) {
  const match = String(hitDiceText ?? "").match(/\(([\d,]+)\s*hp\)/i);
  if (!match) return 0;
  const n = parseInt(match[1].replace(/,/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Normalize a 3.5e SRD Hit Dice string (or plain dice formula) into a rollable Foundry formula.
 * Handles commas, "plus" clauses, and fractional Hit Dice (e.g. "1/2 d8" -> "1d4", "1/4 d8" -> "1d2").
 * @param {string} hitDiceText
 * @returns {string}
 */
export function parseSrdHitDiceFormula(hitDiceText) {
  let raw = String(hitDiceText ?? "").trim();
  if (!raw) return "";
  const parenIdx = raw.indexOf("(");
  if (parenIdx >= 0) raw = raw.slice(0, parenIdx).trim();
  raw = raw
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/[−–—]/g, "-")
    .replace(/\bplus\b/gi, "+")
    .replace(/(\d+)\s*\/\s*(\d+)\s*d\s*(\d+)/gi, (_m, num, den, sides) => {
      const d = Number(den);
      const scaled = d > 0 ? Math.max(1, Math.floor((Number(sides) * Number(num)) / d)) : 1;
      return `1d${scaled}`;
    })
    .replace(/\s*([+-])\s*/g, "$1")
    .replace(/\s+/g, "")
    .trim();
  if (!raw || !/\d+d\d+/i.test(raw)) return "";
  if (!/^[\dd+\-*/()]+$/i.test(raw)) return "";
  return raw.toLowerCase();
}

const ALL_KNOWLEDGE_RE = /\bknowledge\s*\(\s*(?:all(?:\s+skills)?(?:,?\s*taken\s+individually)?|any)\s*\)/gi;
const SKILL_NAME_ALIASES = {
  "knowledge (nobility and royalty)": "kno",
  "knowledge (nobility & royalty)": "kno",
  "knowledge (architecture and engineering)": "ken",
  "knowledge (architecture & engineering)": "ken",
  "handle animals": "han",
};

/**
 * Resolve a class's `system.classSkills` (SRD display names, parenthetical subtypes, or 3-letter keys)
 * into unique canonical keys from `skillCatalog`.
 * @param {string[]|string} rawClassSkills
 * @param {Record<string, { label?: string }>} skillCatalog
 * @returns {string[]}
 */
export function normalizeClassSkillKeys(rawClassSkills, skillCatalog = {}) {
  const keys = Object.keys(skillCatalog || {});
  if (!keys.length) return [];

  const joined = Array.isArray(rawClassSkills)
    ? rawClassSkills.map((v) => String(v ?? "").trim()).filter(Boolean).join(", ")
    : String(rawClassSkills ?? "").trim();
  if (!joined) return [];

  const byKey = new Map(keys.map((k) => [k.toLowerCase(), k]));
  const byLabel = new Map();
  const knowledgeKeys = [];
  for (const k of keys) {
    const label = String(skillCatalog[k]?.label || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (label) {
      byLabel.set(label, k);
      if (label.startsWith("knowledge (")) knowledgeKeys.push(k);
    }
  }

  const out = new Set();

  // Expand "Knowledge (all skills, taken individually)" / "Knowledge (any)" (even when glued before another skill like "Listen").
  let remaining = joined.replace(ALL_KNOWLEDGE_RE, () => {
    for (const k of knowledgeKeys) out.add(k);
    return ", ";
  });

  // Also guard against a lone unclosed fragment such as "Knowledge (all skills" or "taken individually)".
  if (/\bknowledge\s*\(\s*all(?:\s+skills)?\b/i.test(remaining)) {
    for (const k of knowledgeKeys) out.add(k);
    remaining = remaining.replace(/\bknowledge\s*\(\s*all(?:\s+skills)?\b[^,)]*\)?/gi, ", ");
  }
  remaining = remaining.replace(/\btaken\s+individually\s*\)?/gi, ", ");

  for (const part of remaining.split(/,|;/)) {
    let token = part.replace(/\s+/g, " ").trim();
    if (!token) continue;
    // Strip trailing ability abbreviation sometimes attached in SRD source (e.g. "Knowledge (arcana) Int").
    token = token.replace(/\s+(?:str|dex|con|int|wis|cha)$/i, "").trim();
    const lower = token.toLowerCase();
    if (!lower) continue;

    if (byKey.has(lower)) {
      out.add(byKey.get(lower));
      continue;
    }
    if (byLabel.has(lower)) {
      out.add(byLabel.get(lower));
      continue;
    }
    const alias = SKILL_NAME_ALIASES[lower];
    if (alias && byKey.has(alias)) {
      out.add(byKey.get(alias));
      continue;
    }
    // Map parenthetical Craft/Profession/Perform subtypes (e.g. "Craft (alchemy)") to their base skill.
    const baseMatch = lower.match(/^(craft|profession|perform)\s*\(/);
    if (baseMatch && byLabel.has(baseMatch[1])) {
      out.add(byLabel.get(baseMatch[1]));
      continue;
    }
    // Regional Knowledge (local—Region) is still the Knowledge (Local) class skill.
    if (knowledgeLocalRegionFromName(token) && byKey.has("klo")) {
      out.add("klo");
    }
  }

  return Array.from(out);
}

const ALIGNMENT_CODES = new Set(["lg", "ng", "cg", "ln", "tn", "cn", "le", "ne", "ce"]);

function normalizeAlignmentCode(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (ALIGNMENT_CODES.has(raw)) return raw;
  const table = {
    "lawful good": "lg",
    "neutral good": "ng",
    "chaotic good": "cg",
    "lawful neutral": "ln",
    "true neutral": "tn",
    "neutral": "tn",
    "chaotic neutral": "cn",
    "lawful evil": "le",
    "neutral evil": "ne",
    "chaotic evil": "ce"
  };
  return table[raw] || "";
}

function axisOfAlignment(code) {
  const c = normalizeAlignmentCode(code);
  return {
    lawChaos: c.startsWith("l") ? "lawful" : c.startsWith("c") ? "chaotic" : "neutral",
    goodEvil: c.endsWith("g") ? "good" : c.endsWith("e") ? "evil" : "neutral"
  };
}

function alignmentClauseMatches(rawReq, actorCode) {
  const req = String(rawReq || "").trim().toLowerCase().replace(/^or\s+/, "").replace(/\bnon-/g, "non");
  const actorAxis = axisOfAlignment(actorCode);
  if (ALIGNMENT_CODES.has(req)) return req === actorCode;
  const exactCode = normalizeAlignmentCode(req);
  if (exactCode) return exactCode === actorCode;

  if (req === "any nonlawful") return actorAxis.lawChaos !== "lawful";
  if (req === "any nonchaotic") return actorAxis.lawChaos !== "chaotic";
  if (req === "any nongood") return actorAxis.goodEvil !== "good";
  if (req === "any nonevil") return actorAxis.goodEvil !== "evil";

  if (req === "any lawful") return actorAxis.lawChaos === "lawful";
  if (req === "any chaotic") return actorAxis.lawChaos === "chaotic";
  if (req === "any good") return actorAxis.goodEvil === "good";
  if (req === "any evil") return actorAxis.goodEvil === "evil";
  if (req === "any neutral") return actorAxis.lawChaos === "neutral" || actorAxis.goodEvil === "neutral";

  return true;
}

export function alignmentRequirementMatches(requirement, actorAlignment) {
  const req = String(requirement || "").trim().toLowerCase().replace(/\bnon-/g, "non");
  if (!req || req === "none" || req === "any") return true;
  const actorCode = normalizeAlignmentCode(actorAlignment);
  if (!actorCode) return false;

  const parts = req.split(/,|\s+or\s+/).map((part) => part.replace(/^or\s+/, "").trim()).filter(Boolean);
  if (parts.length > 1) return parts.some((part) => alignmentClauseMatches(part, actorCode));
  return alignmentClauseMatches(req, actorCode);
}

export function getSkillPointCost(isClassSkill, rankDelta = 1, { crossClassCost1 = false, ableLearner = false } = {}) {
  const ranks = Math.max(0, Number(rankDelta) || 0);
  if (ranks === 0) return 0;
  if (isClassSkill || crossClassCost1) return ranks;
  // Able Learner: 1 point per rank, and a leftover half rank still costs 1 point.
  if (ableLearner) return Math.ceil(ranks - 1e-9);
  return ranks * 2;
}

export function getKnownFeatNames(actor) {
  return new Set((actor?.items || []).filter((i) => i.type === "feat").map((i) => i.name.toLowerCase()));
}

const SIZE_ORDER = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];
const SIZE_WORD_TO_KEY = {
  fine: "fine",
  diminutive: "dim",
  dim: "dim",
  tiny: "tiny",
  small: "sm",
  sm: "sm",
  medium: "med",
  med: "med",
  large: "lg",
  lg: "lg",
  huge: "huge",
  gargantuan: "grg",
  grg: "grg",
  colossal: "col",
  col: "col"
};

function stripHlMarkup(text) {
  return String(text || "")
    .replace(/\{[^}]*\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPrereqClause(text) {
  return stripHlMarkup(text)
    .replace(/^requires?\s+/i, "")
    .replace(/\s+(?:feat\s+)?(?:is\s+)?(?:required|needed)\.?$/i, "")
    .replace(/\.$/, "")
    .trim();
}

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholePhrase(haystackLower, phraseLower) {
  if (!haystackLower || !phraseLower) return false;
  const rx = new RegExp(`(?<![a-z0-9])${escapeRegex(phraseLower)}(?![a-z0-9])`, "i");
  return rx.test(haystackLower);
}

const EXTRA_RACE_NAMES = [
  "doppelganger",
  "half elf",
  "half orc",
  "half giant",
  "deep gnome",
  "gray dwarf",
  "forest gnome",
  "rock gnome",
  "aquatic elf",
  "wild elf",
  "wood elf",
  "high elf",
  "gray elf",
  "drow",
  "draconian",
  "spellscale",
  "dragonborn"
];

function normalizeRaceToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9() ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function raceCatalogNames() {
  const names = new Set(EXTRA_RACE_NAMES.map(normalizeRaceToken));
  for (const race of Object.values(CTSDND35.races || {})) {
    const label = normalizeRaceToken(race?.label);
    if (label) names.add(label);
  }
  return names;
}

/**
 * True when an actor race satisfies a required race name.
 * Uses exact names so "half-elf" does not count as "elf".
 * @param {string} actorRace
 * @param {string} requiredRace
 * @returns {boolean}
 */
export function raceRequirementMatches(actorRace, requiredRace) {
  const have = normalizeRaceToken(actorRace);
  const want = normalizeRaceToken(requiredRace);
  if (!have || !want) return false;
  if (have === want) return true;
  return have.startsWith(`${want} (`) || have.startsWith(`${want} `);
}

function looksLikeRaceName(token) {
  return /^[a-z][a-z' ]{1,40}$/.test(token);
}

function raceOptionsFromClause(clause, catalog) {
  const original = String(clause || "").trim();
  if (!original) return null;
  const explicit = /^(?:race\b|\bmust be\b)/i.test(original) || /\brace$/i.test(original);
  let text = original
    .replace(/^must be (?:an? )?/i, "")
    .replace(/^race\s*[:\-]?\s*/i, "")
    .replace(/\s+race$/i, "")
    .trim();
  if (!text || /\d/.test(text)) return null;
  if (/\b(str|dex|con|int|wis|cha|ranks?|bab|feat|level|spell|domain|save|speed|size|alignment)\b/i.test(text)) {
    return null;
  }
  const parts = text
    .split(/\s*,\s*|\s+or\s+/i)
    .map((part) => part.replace(/^or\s+/i, "").replace(/^an?\s+/i, "").trim())
    .map(normalizeRaceToken)
    .filter(Boolean);
  if (!parts.length || !parts.every(looksLikeRaceName)) return null;
  const knownCount = parts.filter((part) => catalog.has(part)).length;
  if (knownCount === parts.length) return parts;
  if (knownCount > 0 && parts.length > 1) return parts;
  if (explicit) return parts;
  return null;
}

function mentionedCatalogRaces(clause, catalog) {
  const haystack = ` ${normalizeRaceToken(clause)} `;
  const names = [...catalog].sort((a, b) => b.length - a.length);
  const found = [];
  let rest = haystack;
  for (const name of names) {
    const needle = ` ${name} `;
    if (!rest.includes(needle)) continue;
    found.push(name);
    rest = rest.split(needle).join(" ");
  }
  return found;
}

function raceRequirementReasons(raw, clauses, actorRace) {
  const catalog = raceCatalogNames();
  const parsed = clauses.map((clause) => ({
    clause,
    options: raceOptionsFromClause(clause, catalog)
  }));
  const reasons = [];
  const fail = (options) => {
    if (!options.length) return;
    if (options.some((opt) => raceRequirementMatches(actorRace, opt))) return;
    reasons.push(`Race requirement: ${options.join(" or ")}`);
  };

  if (parsed.length && parsed.every((row) => row.options)) {
    fail([...new Set(parsed.flatMap((row) => row.options))]);
    return reasons;
  }

  for (const row of parsed) {
    if (row.options) {
      fail(row.options);
      continue;
    }
    if (!/\brace\b/i.test(row.clause) && !mentionedCatalogRaces(row.clause, catalog).length) continue;
    const mentioned = mentionedCatalogRaces(row.clause, catalog);
    if (mentioned.length) fail(mentioned);
  }
  return reasons;
}

function splitTopLevel(str, delimiter) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "[") depth += 1;
    else if ((ch === ")" || ch === "]") && depth > 0) depth -= 1;
    else if (depth === 0 && ch === delimiter) {
      out.push(str.slice(start, i));
      start = i + 1;
    }
  }
  out.push(str.slice(start));
  return out;
}

function splitPrereqClauses(raw) {
  const s = stripHlMarkup(raw);
  if (!s) return [];
  const delim = s.includes(";") ? ";" : ",";
  return splitTopLevel(s, delim).map(cleanPrereqClause).filter(Boolean);
}

const _skillLabelMapCache = new WeakMap();
function buildSkillLabelMap(skillCatalog = {}) {
  if (skillCatalog && typeof skillCatalog === "object" && _skillLabelMapCache.has(skillCatalog)) {
    return _skillLabelMapCache.get(skillCatalog);
  }
  const map = new Map();
  for (const [key, data] of Object.entries(skillCatalog || {})) {
    const lbl = String(data?.label || key).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (lbl) map.set(lbl, key);
    map.set(key.toLowerCase().replace(/[^a-z0-9]/g, ""), key);
  }
  if (skillCatalog && typeof skillCatalog === "object") _skillLabelMapCache.set(skillCatalog, map);
  return map;
}

const _featNamesLowerCache = new WeakMap();
function getCachedFeatNamesLower(allNames) {
  if (Array.isArray(allNames) && _featNamesLowerCache.has(allNames)) {
    return _featNamesLowerCache.get(allNames);
  }
  const out = (allNames || [])
    .map((n) => ({ orig: n, lower: String(n || "").trim().toLowerCase() }))
    .filter((f) => f.lower.length >= 3);
  if (Array.isArray(allNames)) _featNamesLowerCache.set(allNames, out);
  return out;
}

const SKILL_NAME_RX = "[A-Za-z][A-Za-z0-9 ()'\\[\\]\\u2014\\u2013\\-:]+?";

function skillTokenNorm(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function actorSkillLabel(key, skill) {
  if (skill?.label) return String(skill.label);
  const parent = String(skill?.parent || "");
  const specialty = String(skill?.specialty || "").trim();
  if (parent && specialty && CTSDND35.skills[parent]?.label) {
    return formatSpecialtyLabel(CTSDND35.skills[parent].label, specialty);
  }
  return String(characterSkillCatalog()[key]?.label || CTSDND35.skills[key]?.label || key || "");
}

function localKnowledgeRanksForRegion(actorSkills, region, actorRegion = "") {
  let best = 0;
  for (const [key, skill] of Object.entries(actorSkills || {})) {
    const label = actorSkillLabel(key, skill);
    const specialtyRegion = knowledgeLocalRegionFromName(label)
      || ((skill?.parent === "klo" || String(key).startsWith("klo--")) ? String(skill?.specialty || "") : "");
    if (specialtyRegion && regionNamesMatch(specialtyRegion, region)) {
      best = Math.max(best, Number(skill?.ranks) || 0);
    }
  }
  const generic = Number(actorSkills?.klo?.ranks) || 0;
  if (generic > best && regionNamesMatch(actorRegion, region)) best = generic;
  return best;
}

function bestLocalKnowledgeRanks(actorSkills) {
  let best = Number(actorSkills?.klo?.ranks) || 0;
  for (const [key, skill] of Object.entries(actorSkills || {})) {
    if (key === "klo" || key.startsWith("klo--") || skill?.parent === "klo") {
      best = Math.max(best, Number(skill?.ranks) || 0);
    }
  }
  return best;
}

function getActorSkillRanks(actorSkills, skillLabelMap, rawSkillName, actorRegion = "") {
  const norm = skillTokenNorm(rawSkillName);
  if (!norm) return 0;
  if (norm === "knowledgeany") {
    let best = 0;
    for (const [key, skill] of Object.entries(actorSkills || {})) {
      const label = actorSkillLabel(key, skill).toLowerCase();
      const knowledgeKey = (/^k[a-z]{2}$/.test(key) && key !== "knw") || String(key).startsWith("klo--") || skill?.parent === "klo";
      if (!knowledgeKey && !label.startsWith("knowledge")) continue;
      best = Math.max(best, Number(skill?.ranks) || 0);
    }
    return best;
  }
  const localRegion = knowledgeLocalRegionFromName(rawSkillName);
  if (localRegion) return localKnowledgeRanksForRegion(actorSkills, localRegion, actorRegion);
  if (norm === "knowledgelocal") return bestLocalKnowledgeRanks(actorSkills);

  const mappedKey = skillLabelMap.get(norm);
  if (mappedKey && actorSkills?.[mappedKey] != null) {
    return Number(actorSkills[mappedKey]?.ranks) || 0;
  }
  if (actorSkills?.[norm] != null) return Number(actorSkills[norm]?.ranks) || 0;
  for (const [k, v] of Object.entries(actorSkills || {})) {
    const kNorm = skillTokenNorm(k);
    const lNorm = skillTokenNorm(actorSkillLabel(k, v));
    if (kNorm === norm || lNorm === norm) return Number(v?.ranks) || 0;
  }
  return 0;
}

function parseRegionalFeatQualification(clause) {
  const text = String(clause || "");
  if (!/regional feats?/i.test(text) && !/knowledge\s*[\[(]\s*local/i.test(text) && !/knowledge\s*\(\s*local\s*\)\s*\(/i.test(text)) {
    return null;
  }
  const skill = text.match(/([0-9]+)\s*ranks?\s+(?:in|of)\s+(Knowledge\s*(?:\([^)]*\)|\[[^\]]*\])(?:\s*\([^)]*\))?)/i)
    || text.match(/(Knowledge\s*(?:\([^)]*\)|\[[^\]]*\])(?:\s*\([^)]*\))?)\s+([0-9]+)\s*ranks?/i);
  const skillName = skill ? (skill[2] && /knowledge/i.test(skill[2]) ? skill[2] : skill[1]) : "";
  const skillRanks = skill ? Number(/knowledge/i.test(skill[1]) ? skill[2] : skill[1]) || 0 : 0;
  const skillRegion = knowledgeLocalRegionFromName(skillName);
  const feat = text.match(/regional feats?\s+from\s+(?:the\s+)?(.+?)(?:\s*\(|$)/i)
    || text.match(/(?:qualify(?:\s+to\s+select)?(?:\s+for)?|select)\s+(?:the\s+)?(.+?)\s+regional feats?/i);
  if (!skillRegion && !feat) return null;
  const regionText = String(skillRegion || feat?.[1] || "")
    .replace(/\bcharacter\b/ig, " ")
    .replace(/\bregions?\b/ig, " ")
    .replace(/\s+/g, " ")
    .trim();
  const regions = regionText
    .split(/\s+or\s+/i)
    .map((part) => part.replace(/^the\s+/i, "").trim())
    .filter(Boolean);
  if (!regions.length) return null;
  return { regions, ranks: skillRanks || 2 };
}

function checkRegionalFeatQualification(clause, actor) {
  const parsed = parseRegionalFeatQualification(clause);
  if (!parsed) return { matched: false };
  const actorRegion = String(actor?.system?.details?.region || "");
  const skills = actor?.system?.skills || {};
  const homeOk = parsed.regions.some((region) => regionNamesMatch(actorRegion, region));
  const skillOk = parsed.regions.some((region) => localKnowledgeRanksForRegion(skills, region, actorRegion) >= parsed.ranks);
  if (homeOk || skillOk) return { matched: true, ok: true };
  const regionLabel = parsed.regions.join(" or ");
  return {
    matched: true,
    ok: false,
    reason: `Requires ${regionLabel} as home region or Knowledge (Local) (${regionLabel}) ${parsed.ranks} ranks`,
  };
}

function eachSkillRankRequirement(text, visit) {
  const raw = String(text || "");
  const named = new RegExp(`(${SKILL_NAME_RX})\\s+([0-9]+)\\s*ranks?\\b(?!\\s+(?:in|of)\\b)`, "gi");
  const reversed = new RegExp(`\\b([0-9]+)\\s*ranks?\\s+(?:in|of)\\s+(${SKILL_NAME_RX})(?=$|[;,]|\\s+(?:required|needed))`, "gi");
  for (const match of raw.matchAll(named)) visit(match[1].trim(), Number(match[2]) || 0);
  for (const match of raw.matchAll(reversed)) visit(match[2].trim(), Number(match[1]) || 0);
}

function hasFeatMatch(knownFeatNames, rawFeat) {
  const target = cleanPrereqClause(rawFeat).toLowerCase();
  if (!target) return true;
  if (knownFeatNames.has(target)) return true;
  // Handle wildcard parentheticals like "Weapon Focus (any)" or "Weapon Focus (any one)"
  const baseMatch = target.match(/^(.+?)\s*\(([^)]*)\)$/);
  if (baseMatch) {
    const base = baseMatch[1].trim();
    const inner = baseMatch[2].trim();
    if (/^(any|chosen|selected|one)\b/.test(inner)) {
      for (const kf of knownFeatNames) {
        if (kf === base || kf.startsWith(`${base} (`) || kf.startsWith(`${base}:`)) return true;
      }
      return false;
    }
    if (inner.includes(" or ") || inner.includes(",")) {
      const opts = inner.split(/\s+or\s+|,/i).map((o) => o.replace(/^or\s+/i, "").trim()).filter(Boolean);
      return opts.some((opt) => knownFeatNames.has(`${base} (${opt})`));
    }
    return false;
  }
  // If a prerequisite names a base feat without a specifier (e.g. "Weapon Focus"), accept specialized variants like "Weapon Focus (Longsword)"
  for (const kf of knownFeatNames) {
    if (kf.startsWith(`${target} (`) || kf.startsWith(`${target}:`)) return true;
  }
  return false;
}

function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] || "th"}`;
}

function getActorClassLevels(actor) {
  const levels = new Map();
  for (const item of actor?.items || []) {
    if (item?.type !== "class") continue;
    const key = String(item.name || "").trim().toLowerCase();
    const lvl = Number(item.system?.level) || 0;
    if (key && lvl > 0) levels.set(key, (levels.get(key) || 0) + lvl);
  }
  return levels;
}

/**
 * Dragontouched (Races of the Dragon / Dragon Magic): select draconic feats as if
 * you were a sorcerer of your character level.
 * @param {Map<string, number>} actorClassLevels
 * @param {{ featType?: string, knownFeatNames?: Set<string>, actorFeatures?: Set<string>, totalLevel?: number }} opts
 * @returns {Map<string, number>}
 */
function applyDragontouchedSorcererEquivalence(actorClassLevels, { featType, knownFeatNames, actorFeatures, totalLevel } = {}) {
  if (!isDraconicFeatType(featType)) return actorClassLevels;
  const hasDragontouched = hasFeatMatch(knownFeatNames || new Set(), "dragontouched")
    || Boolean(actorFeatures?.has("dragontouched"));
  if (!hasDragontouched) return actorClassLevels;
  const equiv = Math.max(0, Number(totalLevel) || 0);
  if (equiv <= 0) return actorClassLevels;
  const have = actorClassLevels.get("sorcerer") || 0;
  if (equiv <= have) return actorClassLevels;
  const next = new Map(actorClassLevels);
  next.set("sorcerer", equiv);
  return next;
}

/**
 * Creature type and subtype granted by a playable race.
 * Unknown races return null so a GM-entered identity is left alone.
 * @param {string} raceLabel
 * @returns {{ creatureType: string, creatureSubtype: string } | null}
 */
export function racialCreatureIdentity(raceLabel) {
  const race = String(raceLabel || "").toLowerCase();
  if (!race) return null;
  if (/\bkobold\b/.test(race)) return { creatureType: "Humanoid", creatureSubtype: "dragonblood, reptilian" };
  if (/\bspellscale\b/.test(race) || /\bdragonborn\b/.test(race)) {
    return { creatureType: "Humanoid", creatureSubtype: "dragonblood" };
  }
  if (/\bdraconian\b/.test(race)) return { creatureType: "Dragon", creatureSubtype: "" };
  return null;
}

function raceImpliesDragonblood(raceLabel) {
  const race = String(raceLabel || "").toLowerCase();
  return /\b(kobold|spellscale|dragonborn|draconian|half[-\s]?dragon)\b/.test(race);
}

function actorHasDragonbloodSubtype(actor, knownFeatNames = new Set(), actorFeatures = new Set()) {
  const have = `${actor?.system?.details?.creatureType || ""} ${actor?.system?.details?.creatureSubtype || ""} ${actor?.system?.details?.humanoidSubtype || ""} ${actor?.system?.traits?.type || ""} ${actor?.system?.traits?.subtype || ""}`.toLowerCase();
  if (have.includes("dragonblood")) return true;
  // Dragons qualify for dragonblood prerequisites, and draconians are dragons.
  if (/\bdragon\b/.test(have)) return true;
  if (raceImpliesDragonblood(actor?.system?.details?.race)) return true;
  // Dragontouched and Draconic Heritage both grant the dragonblood subtype.
  if (hasFeatMatch(knownFeatNames, "dragontouched") || actorFeatures.has("dragontouched")) return true;
  if (hasFeatMatch(knownFeatNames, "draconic heritage") || actorFeatures.has("draconic heritage")) return true;
  for (const name of knownFeatNames) {
    if (name === "draconic heritage" || name.startsWith("draconic heritage (")) return true;
  }
  for (const name of actorFeatures) {
    if (name === "draconic heritage" || name.startsWith("draconic heritage (")) return true;
  }
  return false;
}

function checkSpellcastingClause(clause, spellClasses, actorItems) {
  const castLvl = clause.match(/(?:able|ability)\s+to\s+cast\s+(\d+)(?:st|nd|rd|th)?[-\s]+level\s+(?:(arcane|divine|psionic)\s+)?spells?/i)
    || clause.match(/^(\d+)(?:st|nd|rd|th)?[-\s]+level\s+(arcane|divine|psionic)\s+spells?$/i);
  if (castLvl) {
    const reqLevel = Number(castLvl[1]) || 0;
    const reqType = String(castLvl[2] || "").toLowerCase();
    const ok = spellClasses.some((c) => {
      const type = String(c?.type || "").toLowerCase();
      if (reqType && !type.includes(reqType)) return false;
      const levels = Object.keys(c?.spellsPerDay || {}).map((n) => Number(n)).filter((n) => Number.isFinite(n));
      return levels.some((n) => n >= reqLevel && (Number(c.spellsPerDay?.[n]) || 0) > 0);
    });
    return { matched: true, ok, reason: ok ? "" : `Able to cast ${ordinal(reqLevel)}-level${reqType ? ` ${reqType}` : ""} spells required` };
  }

  const casterType = clause.match(/must be an?\s+(arcane|divine)\s+spellcaster/i)
    || clause.match(/^(arcane|divine)\s+spellcaster$/i);
  if (casterType) {
    const reqType = casterType[1].toLowerCase();
    const ok = spellClasses.some((c) => String(c?.type || "").toLowerCase().includes(reqType));
    return { matched: true, ok, reason: ok ? "" : `${casterType[1]} spellcaster required` };
  }

  const clNeed = clause.match(/\b(caster|manifester)\s+level\s*([0-9]+)/i);
  if (clNeed) {
    const kind = clNeed[1].toLowerCase();
    const need = Number(clNeed[2]) || 0;
    const have = spellClasses.reduce((best, row) => {
      if (kind === "manifester" && !String(row?.type || "").toLowerCase().includes("psionic")) return best;
      return Math.max(best, Number(row?.casterLevel ?? row?.classLevel) || 0);
    }, 0);
    return { matched: true, ok: have >= need, reason: have >= need ? "" : `${kind === "manifester" ? "Manifester" : "Caster"} level ${need}+ required` };
  }

  const spellKnown = clause.match(/(?:spell known:\s*|must have\s+)([^.;]+)/i);
  if (spellKnown && !/\b(?:rank|feat|level|bonus|score|ability|domain|taint|speed|size)\b/i.test(spellKnown[1])) {
    const want = spellKnown[1].trim().toLowerCase();
    const known = (actorItems || []).some((item) => item?.type === "spell" && String(item.name || "").toLowerCase().includes(want));
    if (known) return { matched: true, ok: true, reason: "" };
    if (/^spell known:/i.test(clause)) {
      return { matched: true, ok: false, reason: `Spell known: ${spellKnown[1].trim()}` };
    }
  }

  return { matched: false, ok: true, reason: "" };
}

function checkExtraVariableClause(clause, { actor, actorFeatures, knownFeatNames, actorClassLevels }) {
  const lower = clause.toLowerCase();
  const saves = actor?.system?.attributes?.savingThrows || {};
  const saveMatch = clause.match(/\bbase\s+(fort(?:itude)?|ref(?:lex)?|will)\s+save\s*\+?\s*([0-9]+)/i);
  if (saveMatch) {
    const map = { fort: "fort", fortitude: "fort", ref: "ref", reflex: "ref", will: "will" };
    const key = map[saveMatch[1].toLowerCase()];
    const need = Number(saveMatch[2]) || 0;
    const have = Number(saves?.[key]?.baseUsed ?? saves?.[key]?.base) || 0;
    return { matched: true, ok: have >= need, reason: have >= need ? "" : `Base ${key.toUpperCase()} save +${need} required` };
  }

  const clsLvl = clause.match(/^([A-Za-z][A-Za-z -]{1,30}?)\s+level\s+([0-9]+)(?:st|nd|rd|th)?(?:\s+or\s+higher|\+)?$/i);
  if (clsLvl && !/^(character|caster|manifester|initiator|class|spell)$/i.test(clsLvl[1].trim())) {
    const clsName = clsLvl[1].trim();
    const need = Number(clsLvl[2]) || 0;
    const have = actorClassLevels.get(clsName.toLowerCase()) || 0;
    return { matched: true, ok: have >= need, reason: have >= need ? "" : `${clsName} level ${need}+ required` };
  }

  const mustBeClass = clause.match(/^must be an?\s+([A-Za-z][A-Za-z ,'-]+)$/i);
  if (mustBeClass && !/\b(spellcaster|alignment|suffering|good|evil|lawful|chaotic|neutral|undead|construct|elemental|ooze|dragon|fey|giant|humanoid|outsider|plant|vermin|aberration)\b/i.test(mustBeClass[1])) {
    const opts = mustBeClass[1].split(/\s+or\s+|,/i).map((o) => o.replace(/^(?:or|a|an)\s+/i, "").trim().toLowerCase()).filter(Boolean);
    if (opts.length && opts.length <= 6) {
      const ok = opts.some((o) => (actorClassLevels.get(o) || 0) > 0);
      return { matched: true, ok, reason: ok ? "" : `Requires class: ${mustBeClass[1].trim()}` };
    }
  }

  if (/\bfly speed\b/i.test(lower)) {
    const fly = Number(actor?.system?.attributes?.speed?.fly?.total ?? actor?.system?.attributes?.speed?.fly?.base) || 0;
    return { matched: true, ok: fly > 0, reason: fly > 0 ? "" : "Fly speed required" };
  }

  const sizeMatch = clause.match(/\b(?:size\s+)?(fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)(?:\s+size)?(?:\s+or\s+(larger|smaller))?\b/i);
  if (sizeMatch && /\b(size|larger|smaller)\b/i.test(lower)) {
    const wantKey = SIZE_WORD_TO_KEY[sizeMatch[1].toLowerCase()];
    const dir = (sizeMatch[2] || "").toLowerCase();
    const actorSizeRaw = String(actor?.system?.traits?.size || actor?.system?.details?.size || "med").toLowerCase();
    const wantIdx = getSizeIndex(wantKey);
    const haveIdx = getSizeIndex(SIZE_WORD_TO_KEY[actorSizeRaw] || actorSizeRaw);
    if (wantIdx >= 0 && haveIdx >= 0) {
      const ok = dir === "larger" ? haveIdx >= wantIdx : dir === "smaller" ? haveIdx <= wantIdx : haveIdx === wantIdx;
      return { matched: true, ok, reason: ok ? "" : `Size ${clause} required` };
    }
  }

  const domainMatch = clause.match(/^([A-Za-z][A-Za-z ,'-]+?)\s+domain$/i);
  if (domainMatch) {
    const opts = domainMatch[1].split(/\s+or\s+|,/i).map((o) => o.replace(/^or\s+/i, "").trim().toLowerCase()).filter(Boolean);
    const ok = opts.some((opt) =>
      Array.from(actorFeatures).some((f) => f === opt || f === `${opt} domain` || f.startsWith(`${opt} (`))
    );
    return { matched: true, ok, reason: ok ? "" : `Requires ${domainMatch[1].trim()} domain` };
  }

  const featureKeywords = [
    ["turn or rebuke undead", ["turn undead", "rebuke undead", "turn or rebuke undead"]],
    ["turn undead", ["turn undead"]],
    ["rebuke undead", ["rebuke undead"]],
    ["bardic music", ["bardic music"]],
    ["wild shape", ["wild shape"]],
    ["evasion", ["evasion", "improved evasion"]],
    ["favored enemy", ["favored enemy"]],
    ["breath weapon", ["breath weapon"]],
    ["sneak attack", ["sneak attack"]],
    ["skirmish", ["skirmish"]],
    ["smite", ["smite"]],
    ["rage", ["rage"]]
  ];
  for (const [label, keys] of featureKeywords) {
    if (lower === label || lower.startsWith(`${label} `) || lower.startsWith(`${label}:`)) {
      const ok = keys.some((k) => Array.from(actorFeatures).some((f) => f.includes(k)) || knownFeatNames.has(k));
      return { matched: true, ok, reason: ok ? "" : `Requires ${clause}` };
    }
  }

  return { matched: false, ok: true, reason: "" };
}

function isAdvisoryNarrativeClause(clause) {
  return /\b(taint|depravity|corruption|region|patron|guild|order|special:|must be suffering|must be a member|must have been|must defeat|must kill|must make|must spend|must own|initiator level|maneuver|stance|meldshaper|essentia|bind\s+.*vestige|shadowcaster|mystery|mysteries|truenamer|utterance|invocation|eldritch blast)\b/i.test(clause);
}

export function evaluateFeatPrerequisites({ prereqText, abilities, bab, totalLevel, knownFeatNames, allFeatNames, featName, featType, actor, skillCatalog = {} }) {
  const epicFeat = isEpicFeatType(featType);
  const namedPrereq = /^giant'?s toughness$/i.test(String(featName || "").trim()) ? "Base Fort save bonus +8" : "";
  let raw = stripHlMarkup(prereqText);
  if ((!raw || raw.toLowerCase() === "none") && namedPrereq) raw = namedPrereq;
  if (!raw || raw.toLowerCase() === "none") {
    if (epicFeat && !isEpicLevelUnlocked(totalLevel)) {
      return { ok: false, reasons: [`Combined level ${EPIC_MIN_COMBINED_LEVEL}+ required (Epic feat)`], warnings: [] };
    }
    return { ok: true, reasons: [], warnings: [] };
  }
  if (namedPrereq && !/\bbase\s+fort/i.test(raw)) raw = `${raw}; ${namedPrereq}`;

  const reasons = [];
  const warnings = [];
  if (epicFeat && !isEpicLevelUnlocked(totalLevel)) {
    reasons.push(`Combined level ${EPIC_MIN_COMBINED_LEVEL}+ required (Epic feat)`);
  }
  const text = raw.toLowerCase();
  const safeAbilities = abilities || {};

  const abilityMatchers = [
    ["str", /\bstr(?:ength)?\s*([0-9]{1,2})\b/i],
    ["dex", /\bdex(?:terity)?\s*([0-9]{1,2})\b/i],
    ["con", /\bcon(?:stitution)?\s*([0-9]{1,2})\b/i],
    ["int", /\bint(?:elligence)?\s*([0-9]{1,2})\b/i],
    ["wis", /\bwis(?:dom)?\s*([0-9]{1,2})\b/i],
    ["cha", /\bcha(?:risma)?\s*([0-9]{1,2})\b/i]
  ];
  for (const [key, rx] of abilityMatchers) {
    const m = raw.match(rx);
    if (!m) continue;
    const need = Number(m[1]) || 0;
    const have = Number(safeAbilities[key]?.value) || 0;
    if (have < need) reasons.push(`${key.toUpperCase()} ${need}+ required`);
  }

  const babMatch = raw.match(/(?:base attack bonus|bab)\s*\+?\s*([0-9]+)/i);
  if (babMatch) {
    const needBab = Number(babMatch[1]) || 0;
    const haveBab = Number(bab) || 0;
    if (haveBab < needBab) reasons.push(`BAB +${needBab} required`);
  }

  const saveMatchers = [
    ["fort", /\bbase\s+fort(?:itude)?\s+save(?:\s+bonus)?\s*\+?\s*([0-9]+)/i, "Fort"],
    ["ref", /\bbase\s+ref(?:lex(?:es)?)?\s+save(?:\s+bonus)?\s*\+?\s*([0-9]+)/i, "Ref"],
    ["will", /\bbase\s+will\s+save(?:\s+bonus)?\s*\+?\s*([0-9]+)/i, "Will"],
  ];
  for (const [key, rx, label] of saveMatchers) {
    const match = raw.match(rx);
    if (!match) continue;
    const need = Number(match[1]) || 0;
    const save = actor?.system?.attributes?.savingThrows?.[key] || {};
    const have = Math.floor(Number(save.baseUsed ?? save.classBase ?? save.base) || 0);
    if (have < need) reasons.push(`Base ${label} save +${need} required`);
  }

  const charLevelMatch = raw.match(/\bcharacter level\s*([0-9]+)/i)
    || raw.match(/\b(?:must be )?at least\s+([0-9]+)(?:st|nd|rd|th)?\s+level\b/i)
    || raw.match(/\bmust be\s+([0-9]+)(?:st|nd|rd|th)?\s+level\b/i);
  if (charLevelMatch) {
    const needLvl = Number(charLevelMatch[1]) || 0;
    const haveLvl = Number(totalLevel) || 0;
    if (haveLvl < needLvl) reasons.push(`Level ${needLvl}+ required`);
  } else if (/\b(?:only be taken at 1st level|1st level only)\b/i.test(raw)) {
    const haveLvl = Number(totalLevel) || 0;
    if (haveLvl > 1) reasons.push("This feat may only be taken at 1st level");
  } else {
    const bareLevelMatch = raw.match(/(?:^|[;,]\s*)level\s*([0-9]+)/i);
    if (bareLevelMatch) {
      const needLvl = Number(bareLevelMatch[1]) || 0;
      const haveLvl = Number(totalLevel) || 0;
      if (haveLvl < needLvl) reasons.push(`Level ${needLvl}+ required`);
    }
  }

  const actorSkills = actor?.system?.skills || {};
  const skillLabelMap = buildSkillLabelMap(skillCatalog);
  const actorFeatures = new Set((actor?.items || []).map((i) => String(i.name || "").toLowerCase()));
  const actorRace = String(actor?.system?.details?.race || "").toLowerCase();
  const actorAlignment = String(actor?.system?.details?.alignment || "").toLowerCase();
  const spellClasses = Object.values(actor?.system?.spellcasting?.classes || {});
  const current = knownFeatNames || new Set();
  const actorClassLevels = applyDragontouchedSorcererEquivalence(getActorClassLevels(actor), {
    featType,
    knownFeatNames: current,
    actorFeatures,
    totalLevel
  });
  const allNames = allFeatNames || [];
  const selfName = String(featName || "").toLowerCase();

  const clauses = splitPrereqClauses(raw);

  // Evaluate feats per clause with word-boundary matching and OR-list support
  const featNamesLower = getCachedFeatNamesLower(allNames);
  const checkedFeats = new Set();
  for (const clause of clauses) {
    const cLower = clause.toLowerCase();
    if (/\b(ranks?|race|alignment|domain|level|save|speed|size|spellcaster|able to cast|ability to cast)\b/i.test(cLower) && !/\bfeat\b/i.test(cLower)) {
      continue;
    }
    const hits = [];
    for (const f of featNamesLower) {
      if (f.lower === selfName) continue;
      if (!cLower.includes(f.lower)) continue;
      if (hasWholePhrase(cLower, f.lower)) hits.push(f);
    }
    if (!hits.length) continue;
    // Remove shorter feat names that are substrings of a longer matched feat name in the same clause
    const maximal = hits.filter((h) => !hits.some((other) => other.lower.length > h.lower.length && other.lower.includes(h.lower)));
    const isOrClause = /\bor\b/i.test(cLower) && maximal.length > 1;
    if (isOrClause) {
      const anyMet = maximal.some((h) => hasFeatMatch(current, h.lower));
      if (!anyMet) reasons.push(`Requires feat: ${maximal.map((h) => h.orig).join(" or ")}`);
    } else {
      for (const h of maximal) {
        if (checkedFeats.has(h.lower)) continue;
        checkedFeats.add(h.lower);
        if (!hasFeatMatch(current, h.lower)) reasons.push(`Requires feat: ${h.orig}`);
      }
    }
  }

  reasons.push(...raceRequirementReasons(raw, clauses, actorRace));

  const alignmentPhrases = [
    "lawful good", "neutral good", "chaotic good",
    "lawful neutral", "true neutral", "chaotic neutral",
    "lawful evil", "neutral evil", "chaotic evil",
    "any nonlawful", "any non-lawful", "any nonchaotic", "any non-chaotic",
    "any nongood", "any non-good", "any nonevil", "any non-evil",
    "any lawful", "any chaotic", "any good", "any evil", "any neutral", "any alignment"
  ];
  const matchedAlignPhrases = alignmentPhrases.filter((phrase) => text.includes(phrase));
  if (matchedAlignPhrases.length) {
    const anyMatches = matchedAlignPhrases.some((phrase) => {
      const normalizedPhrase = phrase === "any alignment" ? "any" : phrase.replace(/non-/g, "non");
      return alignmentRequirementMatches(normalizedPhrase, actorAlignment);
    });
    if (!anyMatches) {
      reasons.push(`Alignment requirement: ${matchedAlignPhrases.join(" or ")}`);
    }
  }

  // Skill ranks (both "Spot 8 ranks" and "8 ranks in Spot")
  const featActorRegion = String(actor?.system?.details?.region || "");
  eachSkillRankRequirement(raw, (skillName, req) => {
    const have = getActorSkillRanks(actorSkills, skillLabelMap, skillName, featActorRegion);
    if (have < req) reasons.push(`${skillName} ${req} ranks required`);
  });

  const spokenMatch = raw.match(/\bspeak(?:ing)?\s+(two|three|four|five|six|\d+)\s+or more languages\b/i);
  if (spokenMatch) {
    const words = { two: 2, three: 3, four: 4, five: 5, six: 6 };
    const need = words[spokenMatch[1].toLowerCase()] || Number(spokenMatch[1]) || 0;
    const have = actorHasPolyglot(actor) ? need : actorLanguageList(actor).length;
    if (need > 0 && have < need) reasons.push(`Ability to speak ${need} or more languages required`);
  }

  for (const clause of clauses) {
    const sp = checkSpellcastingClause(clause, spellClasses, actor?.items);
    if (sp.matched) {
      if (!sp.ok) reasons.push(sp.reason);
      continue;
    }
    const ex = checkExtraVariableClause(clause, { actor, actorFeatures, knownFeatNames: current, actorClassLevels });
    if (ex.matched) {
      if (!ex.ok) reasons.push(ex.reason);
      continue;
    }
    if (/\b(creature type|subtype|must be)\b/i.test(clause)) {
      const typeMatch = clause.match(/\b(undead|construct|elemental|ooze|dragon|fey|giant|humanoid|outsider|plant|vermin|aberration|dragonblood|planetouched)\b/i);
      if (typeMatch) {
        const want = typeMatch[1].toLowerCase();
        const have = want === "dragonblood"
          ? actorHasDragonbloodSubtype(actor, current, actorFeatures)
          : `${actor?.system?.details?.creatureType || ""} ${actor?.system?.details?.creatureSubtype || ""} ${actor?.system?.details?.humanoidSubtype || ""} ${actor?.system?.traits?.type || ""} ${actor?.system?.traits?.subtype || ""}`.toLowerCase().includes(want);
        if (!have) reasons.push(`Creature type ${typeMatch[1]} required`);
        continue;
      }
    }
    const regional = checkRegionalFeatQualification(clause, actor);
    if (regional.matched) {
      if (!regional.ok) reasons.push(regional.reason);
      continue;
    }
    if (isAdvisoryNarrativeClause(clause)) {
      warnings.push(`Verify manually: ${clause}`);
    }
  }

  return { ok: reasons.length === 0, reasons, warnings };
}

function normalizeFeatureTable(rawFeatureData) {
  if (!rawFeatureData) return {};
  if (typeof rawFeatureData === "string") {
    try {
      return normalizeFeatureTable(JSON.parse(rawFeatureData));
    } catch {
      return {};
    }
  }
  if (Array.isArray(rawFeatureData)) {
    const table = {};
    for (const row of rawFeatureData) {
      if (!row) continue;
      const level = Number(row.level) || Number(row.lvl) || 0;
      if (!level) continue;
      const entries = Array.isArray(row.features) ? row.features : [row.feature || row.name].filter(Boolean);
      if (!entries.length) continue;
      table[level] = [...(table[level] || []), ...entries.map((e) => String(e).trim()).filter(Boolean)];
    }
    return table;
  }
  if (typeof rawFeatureData === "object") {
    const table = {};
    for (const [k, v] of Object.entries(rawFeatureData)) {
      const level = Number(k) || Number(v?.level) || 0;
      if (!level) continue;
      const entries = Array.isArray(v) ? v : Array.isArray(v?.features) ? v.features : [v?.feature || v?.name || v].filter(Boolean);
      table[level] = entries.map((e) => String(e).trim()).filter(Boolean);
    }
    return table;
  }
  return {};
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function stripProgressionCellHtml(value) {
  return String(value || "")
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTableRowCells(rowHtml) {
  const cells = [];
  const cellRe = /<t[dh]\b([^>]*?)(?:\/>|>([\s\S]*?)<\/t[dh]>)/gi;
  let match;
  while ((match = cellRe.exec(rowHtml)) !== null) {
    const attrs = match[1] || "";
    const inner = match[2] ?? "";
    const csMatch = attrs.match(/\bcolspan\s*=\s*['"]?(\d+)/i);
    const span = csMatch ? Math.max(1, parseInt(csMatch[1], 10)) : 1;
    cells.push(stripProgressionCellHtml(inner));
    for (let i = 1; i < span; i++) cells.push("");
  }
  return cells;
}

function parseExactOrdinalLevel(text) {
  const match = String(text || "").trim().match(/^(\d+)(?:st|nd|rd|th)?$/i);
  return match ? parseInt(match[1], 10) : 0;
}

function parseSpellLevelColumns(headerCells) {
  return headerCells
    .map((t, idx) => ({ t: t.toLowerCase().trim(), idx }))
    .filter(({ t }) => t === "0" || /^[0-9](?:st|nd|rd|th)?$/.test(t))
    .map(({ t, idx }) => ({ spellLevel: parseExactOrdinalLevel(t), idx }));
}

function isLevelHeaderCell(text) {
  return /^(?:class\s+)?level$/i.test(String(text || "").trim());
}

function rowIsSpellLevelHeader(row) {
  const cols = parseSpellLevelColumns(row);
  if (cols.length < 2) return false;
  return row.every((cell) => {
    const text = String(cell || "").trim();
    if (!text) return true;
    return text === "0" || /^[0-9](?:st|nd|rd|th)?$/i.test(text);
  });
}

function normalizeProgressionFeatureList(text) {
  const cleaned = stripProgressionCellHtml(text);
  if (!cleaned) return [];
  return cleaned
    .split(/,|;/)
    .map((part) => part.trim())
    .filter((part) => part && part !== "-" && part.toLowerCase() !== "none");
}

/**
 * Parse SRD HTML class description tables into `featuresByLevel` and `spellsPerDayByLevel`
 * (including `spellsKnown` when a separate "Spells Known" table is present).
 * Parses each `<table>` independently and preserves self-closing `<td/>` / `colspan` cells
 * so empty Special columns or subsequent reference tables never shift or overwrite levels.
 * @param {string} fullText
 * @returns {{ featuresByLevel: Record<number, string[]>, spellsPerDayByLevel: Record<number, { spellsPerDay?: Record<number, number>, spellsKnown?: Record<number, number> }> }}
 */
export function parseClassProgressionTables(fullText) {
  const html = String(fullText || "");
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((m) => m[1]);
  const featuresByLevel = {};
  const spellsPerDayByLevel = {};
  let foundMainTable = false;
  let foundKnownTable = false;

  for (const tableHtml of tables) {
    const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map((m) => parseTableRowCells(m[1]))
      .filter((r) => r.length > 0);
    if (!rows.length) continue;

    const mainHeaderIdx = rows.findIndex(
      (r) => r.some((t) => isLevelHeaderCell(t)) && r.some((t) => /^special$/i.test(t))
    );
    if (!foundMainTable && mainHeaderIdx >= 0) {
      foundMainTable = true;
      const header = rows[mainHeaderIdx];
      const specialCol = header.findIndex((t) => /^special$/i.test(t));
      let spellCols = parseSpellLevelColumns(header);
      let dataStart = mainHeaderIdx + 1;
      const nextRow = rows[mainHeaderIdx + 1];
      if (!spellCols.length && nextRow && rowIsSpellLevelHeader(nextRow) && specialCol >= 0) {
        spellCols = parseSpellLevelColumns(nextRow).map((col, index) => ({
          spellLevel: col.spellLevel,
          idx: specialCol + 1 + index,
        }));
        dataStart = mainHeaderIdx + 2;
      }
      for (const row of rows.slice(dataStart)) {
        const level = parseExactOrdinalLevel(row[0]);
        if (!level) continue;
        if (specialCol >= 0 && row[specialCol]) {
          const feats = normalizeProgressionFeatureList(row[specialCol]);
          if (feats.length) featuresByLevel[level] = feats;
        }
        if (spellCols.length) {
          const perDay = {};
          for (const col of spellCols) {
            const cell = row[col.idx] ?? "";
            if (!cell || cell === "-" || /^—+$/.test(cell)) continue;
            const n = parseInt(cell, 10);
            if (Number.isFinite(n)) perDay[col.spellLevel] = n;
          }
          if (Object.keys(perDay).length) {
            spellsPerDayByLevel[level] = { ...(spellsPerDayByLevel[level] || {}), spellsPerDay: perDay };
          }
        }
      }
      continue;
    }

    const banner = rows.slice(0, 3).map((r) => r.join(" ")).join(" ");
    const knownHeaderIdx = /spells\s+known/i.test(banner)
      ? rows.findIndex((r) => r.some((t) => isLevelHeaderCell(t)) && parseSpellLevelColumns(r).length > 0)
      : -1;
    if (!foundKnownTable && knownHeaderIdx >= 0) {
      foundKnownTable = true;
      const spellCols = parseSpellLevelColumns(rows[knownHeaderIdx]);
      for (const row of rows.slice(knownHeaderIdx + 1)) {
        const level = parseExactOrdinalLevel(row[0]);
        if (!level) continue;
        const known = {};
        for (const col of spellCols) {
          const cell = row[col.idx] ?? "";
          if (!cell || cell === "-" || /^—+$/.test(cell)) continue;
          const n = parseInt(cell, 10);
          if (Number.isFinite(n)) known[col.spellLevel] = n;
        }
        if (Object.keys(known).length) {
          spellsPerDayByLevel[level] = { ...(spellsPerDayByLevel[level] || {}), spellsKnown: known };
        }
      }
    }
  }

  return { featuresByLevel, spellsPerDayByLevel };
}

export function classDescriptionHtml(classSystem) {
  const raw = classSystem?.description;
  if (typeof raw === "string") return raw;
  if (!raw || typeof raw !== "object") return "";
  return String(raw.value ?? raw.content ?? raw.html ?? raw.text ?? "");
}

function parseProgressionBonus(cell) {
  const match = String(cell || "").replace(/[–—]/g, "-").match(/([+-]?\d+)/);
  return match ? Number(match[1]) : null;
}

function headerIndex(header, pattern) {
  return header.findIndex((cell) => pattern.test(String(cell || "").toLowerCase()));
}

function babTrackFromRows(byLevel) {
  const first = byLevel[1]?.bab;
  const second = byLevel[2]?.bab;
  const third = byLevel[3]?.bab;
  if (first === 1) return "high";
  if (first === 0 && second === 1 && third === 2) return "med";
  if (first === 0 && second === 1 && third === 1) return "low";
  if (first === 0 && second === 1) return "med";
  if (first === 0) return "low";
  return "";
}

function saveTrackFromRows(byLevel, key) {
  const first = byLevel[1]?.[key];
  const second = byLevel[2]?.[key];
  if (first != null) return first >= 2 ? "high" : "low";
  if (second != null) return second >= 3 ? "high" : "low";
  return "";
}

/**
 * Read BAB and save tracks from a class advancement table.
 * Works for 20-level base classes and shorter prestige tables.
 * @param {string} fullText
 * @returns {{ bab: string, saves: { fort: string, ref: string, will: string }, level1: object } | null}
 */
export function parseClassCombatProgressionFromDescription(fullText) {
  const html = String(fullText || "");
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((match) => match[1]);
  for (const tableHtml of tables) {
    const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map((match) => parseTableRowCells(match[1]))
      .filter((row) => row.length > 0);
    const headerIdx = rows.findIndex((row) => {
      const header = row.map((cell) => String(cell || "").toLowerCase());
      return header.some((cell) => /^(?:class\s+)?level$/.test(cell.trim()))
        && header.some((cell) => /base attack|\bbab\b/.test(cell));
    });
    if (headerIdx < 0) continue;
    const header = rows[headerIdx];
    const levelCol = headerIndex(header, /^(?:class\s+)?level$/);
    const babCol = headerIndex(header, /base attack|\bbab\b/);
    const fortCol = headerIndex(header, /fort/);
    const refCol = headerIndex(header, /\bref/);
    const willCol = headerIndex(header, /will/);
    if (levelCol < 0 || babCol < 0) continue;

    const byLevel = {};
    for (const row of rows.slice(headerIdx + 1)) {
      const level = parseExactOrdinalLevel(row[levelCol]);
      if (!level) continue;
      byLevel[level] = {
        bab: parseProgressionBonus(row[babCol]),
        fort: fortCol >= 0 ? parseProgressionBonus(row[fortCol]) : null,
        ref: refCol >= 0 ? parseProgressionBonus(row[refCol]) : null,
        will: willCol >= 0 ? parseProgressionBonus(row[willCol]) : null,
      };
    }
    const bab = babTrackFromRows(byLevel);
    const fort = saveTrackFromRows(byLevel, "fort");
    const ref = saveTrackFromRows(byLevel, "ref");
    const will = saveTrackFromRows(byLevel, "will");
    if (!bab || !fort || !ref || !will || !byLevel[1]) continue;
    return {
      bab,
      saves: { fort, ref, will },
      level1: byLevel[1],
    };
  }
  return null;
}

export function classProgressionIsStub(system = {}) {
  const bab = String(system.bab || "med").toLowerCase();
  const saves = system.saves || {};
  return bab === "med"
    && String(saves.fort || "low").toLowerCase() === "low"
    && String(saves.ref || "low").toLowerCase() === "low"
    && String(saves.will || "low").toLowerCase() === "low";
}

function progressionHasSpellSlots(spellsPerDayByLevel) {
  return Object.values(spellsPerDayByLevel || {}).some((row) => {
    const perDay = row?.spellsPerDay || row?.perDay || {};
    const known = row?.spellsKnown || row?.known || {};
    return [...Object.values(perDay), ...Object.values(known)].some((n) => Number(n) > 0);
  });
}

function plainClassText(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function inferSpellcastingAbility(text) {
  const must = text.match(/must have an? (Intelligence|Wisdom|Charisma) score/i);
  if (must) return must[1].slice(0, 3).toLowerCase();
  const based = text.match(/\b(Intelligence|Wisdom|Charisma)-based\b/i);
  if (based) return based[1].slice(0, 3).toLowerCase();
  return "";
}

function inferSpellcastingType(text) {
  if (/\bdivine spells\b|\bcasts divine\b/i.test(text)) return "Divine";
  if (/\barcane spells\b|\bcasts arcane\b/i.test(text)) return "Arcane";
  if (/\bdivine\b/i.test(text) && !/\barcane\b/i.test(text)) return "Divine";
  return "Arcane";
}

function inferSpellPreparation(text) {
  const named = preparationFromText(text);
  if (named) return named;
  if (/without preparing|like a sorcerer|spontaneous/i.test(text)) return "spontaneous";
  if (/\bprepares?\b[\s\S]{0,40}\bspells?\b|\bmust prepare\b/i.test(text)) return "prepared";
  return "";
}

/**
 * Fill blank class spellcasting, progression, and feature tables from the class rules text.
 * Leaves an already configured caster, including warlock and artificer, unchanged.
 * @param {string} name
 * @param {object} system
 * @returns {object}
 */
export function hydrateClassRulesFromDescription(name, system = {}) {
  if (!system || typeof system !== "object") return system;
  const html = classDescriptionHtml(system);
  if (!html.trim()) return system;
  const parsed = parseClassProgressionTables(html);
  const storedFeatures = normalizeFeatureTable(
    system.featuresByLevel || system.classFeaturesByLevel || system.classFeatures || system.features
  );
  if (!Object.keys(storedFeatures).length && Object.keys(parsed.featuresByLevel).length) {
    system.featuresByLevel = parsed.featuresByLevel;
  }

  const combat = parseClassCombatProgressionFromDescription(html);
  if (combat && classProgressionIsStub(system)) {
    system.bab = combat.bab;
    system.saves = { ...(system.saves || {}), ...combat.saves };
  }

  system.spellcasting ??= {};
  const sc = system.spellcasting;
  const type = String(sc.type || "").trim().toLowerCase();
  const text = plainClassText(html);
  if ((!type || type === "none") && progressionHasSpellSlots(parsed.spellsPerDayByLevel)) {
    sc.type = inferSpellcastingType(text);
    if (!String(sc.ability || "").trim()) sc.ability = inferSpellcastingAbility(text);
    if (!String(sc.spellLists || "").trim()) sc.spellLists = String(name || "").trim();
    const existing = sc.progression || sc.spellsPerDayByLevel;
    const empty = !existing || (typeof existing === "object" && !Object.keys(existing).length);
    if (empty) sc.progression = parsed.spellsPerDayByLevel;
    if (!String(sc.preparation || "").trim()) sc.preparation = inferSpellPreparation(text);
    if (/automatically knows? all the spells/i.test(text)) sc.knowsAllSpells = true;
  }
  return system;
}

/**
 * Apply special-class rules, then fill any class data still missing from the rules text.
 * @param {string} name
 * @param {object} system
 * @returns {object}
 */
export function hydrateClassSystem(name, system = {}) {
  hydrateSpecialClassSystem(name, system);
  return hydrateClassRulesFromDescription(name, system);
}

const CLASS_LEVEL_WORDS = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

/**
 * Build an attack item for a class feature whose rules text is a touch attack.
 * @param {string} className
 * @param {number} classLevel
 * @param {string} featureName
 * @param {object|string} classSystemOrDescription
 * @returns {object|null}
 */
export function classFeatureAttackItem(className, classLevel, featureName, classSystemOrDescription) {
  const html = typeof classSystemOrDescription === "string"
    ? classSystemOrDescription
    : classDescriptionHtml(classSystemOrDescription);
  const name = String(featureName || "").trim();
  if (!html || !name) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sectionMatch = html.match(new RegExp(`${escaped}\\s*(?:\\([^)]*\\))?\\s*:([\\s\\S]{0,900})`, "i"));
  const section = plainClassText(sectionMatch?.[1] || "");
  if (!section) return null;
  const touch = section.match(/\b(melee|ranged) touch attack\b/i);
  if (!touch) return null;
  const dice = section.match(/(\d+d\d+)/i);
  if (!dice) return null;
  const level = Math.max(1, Math.floor(Number(classLevel) || 1));
  const scale = section.match(/\+(\d+)\s+per\s+(\d+|two|three|four|five|six)\s+class levels/i);
  let bonus = 0;
  if (scale) {
    const step = CLASS_LEVEL_WORDS[String(scale[2]).toLowerCase()] || Number(scale[2]) || 0;
    if (step > 0) bonus = Math.floor(level / step) * (Number(scale[1]) || 0);
  }
  const damageFormula = bonus > 0 ? `${dice[1]}+${bonus}` : dice[1];
  const ranged = /^ranged$/i.test(touch[1]);
  const damageType = /negative energy/i.test(section) ? "negative energy" : "";
  return {
    name,
    type: "attack",
    img: "icons/svg/aura.svg",
    system: {
      description: `<p>${section}</p><p>Granted by ${className}.</p>`,
      weaponSubtype: ranged ? "rangedTouch" : "touch",
      damageFormula,
      damageType,
      attackMisc: 0,
      enhancement: 0,
      spellLike: true,
      proficient: true,
    },
  };
}

export function getClassFeatureGrants(classSystem, fromLevel, toLevel) {
  const start = Math.max(0, Number(fromLevel) || 0);
  const end = Math.max(start, Number(toLevel) || 0);
  let featureTable = normalizeFeatureTable(
    classSystem?.featuresByLevel
    || classSystem?.classFeaturesByLevel
    || classSystem?.classFeatures
    || classSystem?.features
  );
  if (!Object.keys(featureTable).length) {
    featureTable = parseClassProgressionTables(classDescriptionHtml(classSystem)).featuresByLevel;
  }
  const grants = [];
  for (let level = start + 1; level <= end; level++) {
    const entries = featureTable[level] || [];
    for (const name of entries) {
      grants.push({
        name,
        level,
        key: `${slugify(name)}@${level}`
      });
    }
  }
  return grants;
}

export function getSpellcastingProgression(classSystem, className, classLevel, actorSpellcasting = {}) {
  const spellcasting = classSystem?.spellcasting || {};
  const type = String(spellcasting.type || "none").toLowerCase();
  if (!type || type === "none" || type === "incarnum") return null;
  const profile = classCastingProfile({ name: className, system: classSystem });
  if (!profile.ownCaster) return null;

  const key = slugify(className) || "class";
  const level = Math.max(0, Number(classLevel) || 0);
  const existing = actorSpellcasting?.classes?.[key] || {};
  const progressionRaw = spellcasting.progression || spellcasting.spellsPerDayByLevel || {};
  const progression = typeof progressionRaw === "string" ? (() => {
    try { return JSON.parse(progressionRaw); } catch { return {}; }
  })() : progressionRaw;
  const levelRow = progression?.[level] || progression?.[String(level)]
    || (profile.lastLevel && level > profile.lastLevel ? progression[profile.lastLevel] : null) || {};

  return {
    key,
    data: {
      className,
      type,
      ability: castingAbility(spellcasting.ability) ? spellcasting.ability : profile.ability || existing.ability || spellcasting.ability || "",
      classLevel: level,
      casterLevel: baseCasterLevel(profile, level),
      spellsPerDay: levelRow.spellsPerDay || levelRow.perDay || existing.spellsPerDay || {},
      spellsKnown: levelRow.spellsKnown || levelRow.known || existing.spellsKnown || {}
    }
  };
}

export function normalizeClassRequirements(requirements) {
  if (requirements && typeof requirements === "object" && !Array.isArray(requirements)) return requirements;
  const text = String(requirements || "").trim();
  if (!text || text.toLowerCase() === "none") return {};
  return { req_special: text };
}

/** One context per synchronous burst of availability checks on the same actor. */
let prereqMemo = null;
function prereqContextFor(actor, knownFeatNames) {
  const items = actor?.items ? Array.from(actor.items) : [];
  const sig = `${[...(knownFeatNames || [])].join("|")}#${items.length}#${items.map((i) => (i?.type === "class" ? `${i.name}${i.system?.level}` : "")).join("")}`;
  if (prereqMemo && prereqMemo.actor === actor && prereqMemo.sig === sig && prereqMemo.rows === actor?.system?.spellcasting?.classes) return prereqMemo.ctx;
  const ctx = prereq.prereqContext(actor, knownFeatNames);
  prereqMemo = { actor, sig, ctx, rows: actor?.system?.spellcasting?.classes };
  queueMicrotask(() => { prereqMemo = null; });
  return ctx;
}

function skillFamilyRanks(actorSkills, family) {
  const out = [];
  for (const [key, skill] of Object.entries(actorSkills || {})) {
    const label = actorSkillLabel(key, skill).toLowerCase();
    const parent = String(key).split("--")[0];
    const parentLabel = String(CTSDND35.skills[skill?.parent || parent]?.label || "").toLowerCase();
    if (label.startsWith(family) || parentLabel.startsWith(family)) out.push(Number(skill?.ranks) || 0);
  }
  return out;
}

/** Race check shared by class availability and the wizard's race list. */
export function classRaceRequirementMet(reqRace, actorRace, identity = {}) {
  const text = cleanPrereqClause(reqRace);
  if (!text || text.toLowerCase() === "none") return { ok: true, warning: "" };
  const races = text.split(/\s+or\s+|,/i).map((r) => r.replace(/^or\s+/i, "").trim().toLowerCase()).filter(Boolean);
  const race = String(actorRace || "").toLowerCase();
  const generic = prereq.checkRace(text, { race, type: identity.creatureType || racialCreatureIdentity(race)?.creatureType || "", subtype: identity.creatureSubtype || "" });
  if (generic?.status === "verify" && races.some((r) => raceRequirementMatches(race, r))) return { ok: true, warning: "" };
  if (generic) return { ok: generic.status !== "fail", warning: generic.status === "verify" ? generic.reason : "" };
  return { ok: !races.length || races.some((r) => raceRequirementMatches(race, r)), warning: "" };
}

export function evaluateClassAvailability({ requirements = {}, actor = {}, knownFeatNames = new Set(), skillCatalog = {}, ignoreAlignmentRestrictions = false, totalLevel, source = "", classType = "" }) {
  requirements = normalizeClassRequirements(requirements);
  const reasons = [];
  const warnings = [];
  const record = (res) => {
    if (!res) return false;
    if (res.status === "fail" && !reasons.includes(res.reason)) reasons.push(res.reason);
    if (res.status === "verify" && !warnings.includes(res.reason)) warnings.push(res.reason);
    return true;
  };
  if (totalLevel !== undefined && isEpicClass({ requirements, source, classType }) && !isEpicLevelUnlocked(totalLevel)) {
    reasons.push(`Combined level ${EPIC_MIN_COMBINED_LEVEL}+ required (Epic class)`);
  }
  const details = actor?.system?.details || {};
  const race = String(details.race || "").toLowerCase();
  const babInfo = actor?.system?.attributes?.bab || {};
  const bab = (Number(babInfo.total) || 0) + (Number(babInfo.epic) || 0);
  const alignment = String(details.alignment || "").toLowerCase();
  const actorSkills = actor?.system?.skills || {};
  const skillLabelMap = buildSkillLabelMap(skillCatalog);
  const actorFeatures = new Set(Array.from(actor?.items || []).map((i) => String(i.name || "").toLowerCase()));
  const actorClassLevels = getActorClassLevels(actor);
  const actorRegion = String(details.region || "");
  let ctxMemo = null;
  const ctx = () => (ctxMemo ??= prereqContextFor(actor, knownFeatNames));
  const spellClasses = () => prereq.casterRows(ctx());
  const ranksOf = (name) => {
    const clean = String(name).trim().replace(/^(?:and|or)\s+/i, "");
    const direct = getActorSkillRanks(actorSkills, skillLabelMap, clean, actorRegion);
    const family = clean.toLowerCase().match(/^(craft|perform|profession|knowledge)\b/)?.[1];
    if (!family) return direct;
    if (clean.toLowerCase() === family) return Math.max(direct, 0, ...skillFamilyRanks(actorSkills, family));
    if (direct > 0 || family === "knowledge") return direct;
    // Ranks kept on the generic parent skill count toward a named specialty.
    return Math.max(0, ...Object.entries(actorSkills).filter(([k, s]) => actorSkillLabel(k, s).toLowerCase() === family).map(([, s]) => Number(s?.ranks) || 0));
  };

  const reqBab = Number(String(requirements.req_base_attack_bonus || "").match(/\d+/)?.[0]) || 0;
  if (reqBab > 0 && bab < reqBab) reasons.push(`BAB +${reqBab} required`);

  const checkRaceReq = (raw) => {
    const reqRace = cleanPrereqClause(raw);
    if (!reqRace || reqRace.toLowerCase() === "none") return;
    const res = classRaceRequirementMet(reqRace, race, { creatureType: details.creatureType || actor?.system?.traits?.type, creatureSubtype: details.creatureSubtype });
    if (!res.ok) reasons.push(`Race requirement: ${reqRace}`);
    if (res.warning) warnings.push(res.warning);
  };
  checkRaceReq(requirements.req_race);

  const featMet = (feat) => {
    if (hasFeatMatch(knownFeatNames, feat)) return { status: "ok" };
    return prereq.checkFeatGroup(feat, ctx()) || prereq.checkChoiceFeat(feat, ctx()) || { status: "fail", reason: `Requires feat: ${feat}` };
  };
  const checkFeatReq = (raw, prefix = "Requires feat") => {
    const reqFeat = prereq.splitFeatRequirement(stripHlMarkup(raw));
    if (!reqFeat || reqFeat.toLowerCase() === "none") return;
    const relabel = (res) => (res.status === "fail" ? { ...res, reason: res.reason.replace(/^Requires feat/, prefix) } : res);
    for (const rawClause of reqFeat.split(";")) {
      const clause = cleanPrereqClause(rawClause);
      if (!clause) continue;
      const whole = prereq.checkFeatGroup(clause, ctx());
      if (whole) { record(relabel(whole)); continue; }
      const parts = splitTopLevel(clause, ",").map(cleanPrereqClause).filter(Boolean);
      const outside = clause.replace(/\([^)]*\)/g, "");
      if (/\bor\b/i.test(outside) && !parts.some((p) => prereq.checkFeatGroup(p, ctx()))) {
        const opts = parts.flatMap((seg) => seg.split(/\s+or\s+/i)).map((o) => cleanPrereqClause(o.replace(/^or\s+/i, ""))).filter(Boolean);
        const results = opts.map(featMet);
        if (opts.length && !results.some((r) => r.status === "ok")) {
          if (results.some((r) => r.status === "verify")) warnings.push(`Verify manually: ${clause}`);
          else reasons.push(`${prefix}: ${clause}`);
        }
      } else {
        for (const feat of parts) record(relabel(featMet(feat)));
      }
    }
  };
  checkFeatReq(requirements.req_feat);

  const reqAlign = String(requirements.req_alignment || "").trim().toLowerCase();
  if (!ignoreAlignmentRestrictions && reqAlign && reqAlign !== "none") {
    if (!alignmentRequirementMatches(reqAlign.replace(/non-/g, "non"), alignment)) {
      reasons.push(`Alignment requirement: ${reqAlign}`);
    }
  }

  const checkSkillReq = (raw) => {
    const reqSkill = stripHlMarkup(raw);
    if (!reqSkill || reqSkill.toLowerCase() === "none") return;
    const grouped = prereq.checkSkillGroup(reqSkill, {
      ranksOf,
      familyRanks: (fam) => skillFamilyRanks(actorSkills, fam),
      allRanks: () => Object.values(actorSkills).map((s) => Number(s?.ranks) || 0),
    });
    grouped.results.forEach(record);
    eachSkillRankRequirement(grouped.rest, (skillName, req) => {
      const name = skillName.replace(/^(?:and|or)\s+/i, "");
      if (ranksOf(name) < req) reasons.push(`Skill requirement: ${name} ${req} ranks`);
    });
  };
  checkSkillReq(requirements.req_skill);

  const checkSpellReq = (raw) => {
    const reqSpells = stripHlMarkup(raw);
    if (!reqSpells || reqSpells.toLowerCase() === "none") return;
    const generic = prereq.checkSpells(reqSpells, ctx());
    if (generic) { generic.forEach(record); return; }
    for (const clause of splitPrereqClauses(reqSpells)) {
      const sp = checkSpellcastingClause(clause, spellClasses(), Array.from(actor?.items || []));
      if (sp.matched) {
        if (!sp.ok) reasons.push(sp.reason);
      } else if (!spellClasses().length) {
        reasons.push(`Spell requirement: ${clause}`);
      } else {
        warnings.push(`Verify spell requirement manually: ${clause}`);
      }
    }
  };
  checkSpellReq(requirements.req_spells);

  const checkPsiReq = (raw) => {
    const reqPsi = stripHlMarkup(raw);
    if (!reqPsi || reqPsi.toLowerCase() === "none") return;
    const generic = prereq.checkPsionics(reqPsi, ctx());
    if (generic) { generic.forEach(record); return; }
    const hasPsionics = ctx().casters.some((c) => c.kind === "psionic") || Array.from(actorFeatures).some((f) => f.includes("psionic"));
    if (!hasPsionics) reasons.push(`Psionics requirement: ${reqPsi}`);
    else warnings.push(`Verify manually: ${reqPsi}`);
  };

  const checkProfReq = (raw) => {
    const reqWeapon = cleanPrereqClause(raw);
    if (!reqWeapon || reqWeapon.toLowerCase() === "none") return;
    const clauses = reqWeapon.includes(";") ? reqWeapon.split(";") : [reqWeapon];
    for (const c of clauses.map(cleanPrereqClause).filter(Boolean)) {
      const ok = Array.from(actorFeatures).some((f) => f.includes(c.toLowerCase()))
        || hasFeatMatch(knownFeatNames, c)
        || Array.from(knownFeatNames).some((f) => f.includes(c.toLowerCase()));
      if (ok) continue;
      if (record(prereq.checkProficiency(c, ctx()))) continue;
      reasons.push(`Proficiency requirement: ${c}`);
    }
  };

  const checkLangReq = (raw) => {
    const reqLang = String(raw || "").trim();
    if (!reqLang || reqLang.toLowerCase() === "none") return;
    if (/\b(?:two|three|four|any|other|languages|able)\b/i.test(reqLang)) {
      warnings.push(`Verify manually: ${reqLang}`);
      return;
    }
    const missing = missingLanguageRequirements(actor, reqLang);
    if (missing.length) reasons.push(`Language requirement: ${reqLang}`);
  };

  const checkSpecialClause = (clause) => {
    if (!clause || prereq.isNoise(clause)) return;
    if (record(prereq.checkFeatGroup(clause, ctx()))) return;
    if (record(prereq.checkFeature(clause, ctx()))) return;
    if (/\bmanifest/i.test(clause) && prereq.checkPsionics(clause, ctx())?.every(record)) return;
    if (/^(?:must be )?(?:able|ability) to cast\b|caster level/i.test(clause) && !isAdvisoryNarrativeClause(clause)) {
      const generic = prereq.checkSpells(clause, ctx());
      if (generic) { generic.forEach(record); return; }
    }
    // Check if a structured requirement ended up in req_special
    const sp = checkSpellcastingClause(clause, spellClasses(), Array.from(actor?.items || []));
    if (sp.matched) { if (!sp.ok) reasons.push(sp.reason); return; }
    const regional = checkRegionalFeatQualification(clause, actor);
    if (regional.matched) { if (!regional.ok) reasons.push(regional.reason); return; }
    const member = /^must be an?\s+(?:member|worship|follower|servant|native|citizen|resident|priest|devotee|initiate)/i.test(clause);
    const ex = member ? { matched: false } : checkExtraVariableClause(clause, { actor, actorFeatures, knownFeatNames, actorClassLevels });
    if (ex.matched) {
      if (!ex.ok) {
        if (/^Requires class:/.test(ex.reason) && !isKnownClassName(ex.reason.slice(16))) warnings.push(`Verify manually: ${clause}`);
        else if (/\bor\b/i.test(clause) && /fly speed/i.test(clause)) warnings.push(`Verify manually: ${clause}`);
        else reasons.push(ex.reason);
      }
      return;
    }
    const babM = clause.match(/(?:base attack bonus|bab)\s*:?\s*\+?\s*([0-9]+)/i);
    if (babM) {
      const need = Number(babM[1]) || 0;
      if (bab < need) reasons.push(`BAB +${need} required`);
      return;
    }
    if (isAdvisoryNarrativeClause(clause)) {
      warnings.push(`Verify manually: ${clause}`);
      return;
    }
    const lower = clause.toLowerCase();
    const ok = Array.from(actorFeatures).some((f) => f.includes(lower)) || hasFeatMatch(knownFeatNames, lower);
    if (ok) return;
    if (/proficien/i.test(clause) && record(prereq.checkProficiency(clause, ctx()))) return;
    if (prereq.isNarrative(clause)) warnings.push(`Verify manually: ${clause}`);
    else reasons.push(`Special requirement: ${clause}`);
  };

  const reqSpecial = stripHlMarkup(requirements.req_special);
  if (reqSpecial && reqSpecial.toLowerCase() !== "none") {
    for (const section of prereq.splitSpecialSections(reqSpecial)) {
      const { kind, text } = section;
      if (/feat/.test(kind)) { checkFeatReq(text); continue; }
      if (/^spell/.test(kind)) { checkSpellReq(text); continue; }
      if (/psionic|manifest/.test(kind)) { checkPsiReq(text); continue; }
      if (/^skill/.test(kind)) { checkSkillReq(text); continue; }
      if (kind === "race") { checkRaceReq(text); continue; }
      if (/^language/.test(kind)) { checkLangReq(text); continue; }
      if (/proficiency/.test(kind)) { checkProfReq(text); continue; }
      if (kind === "base attack bonus") { checkSpecialClause(`Base attack bonus ${text}`); continue; }
      if (/^domain/.test(kind)) { checkSpecialClause(`${text.replace(/\s+domains?$/i, "")} domain`); continue; }
      if (/save/.test(kind)) {
        for (const m of text.matchAll(/(fort(?:itude)?|ref(?:lex)?|will)\s*(?:save)?\s*\+?(\d+)/gi)) checkSpecialClause(`Base ${m[1]} save +${m[2]}`);
        continue;
      }
      if (kind === "alignment") {
        if (!ignoreAlignmentRestrictions && !alignmentRequirementMatches(text.toLowerCase().replace(/non-/g, "non"), alignment)) reasons.push(`Alignment requirement: ${text}`);
        continue;
      }
      if (/patron|deity|region|gender|maneuver|invocation/.test(kind)) {
        warnings.push(`Verify manually: ${section.heading}: ${text}`);
        continue;
      }
      for (const sentence of text.split(/(?<=[a-z0-9)])\.\s+(?=[A-Z])/)) {
        const clauses = sentence.includes(";") || !prereq.isNarrative(sentence) || sentence.split(" ").length < 6
          ? splitPrereqClauses(sentence) : [cleanPrereqClause(sentence)];
        for (const clause of clauses) checkSpecialClause(clause);
      }
    }
  }

  checkLangReq(requirements.req_languages);
  checkPsiReq(requirements.req_psionics);
  checkProfReq(requirements.req_weapon_proficiency);
  checkFeatReq(requirements.req_epic_feat, "Epic feat requirement");

  return { ok: reasons.length === 0, reasons, warnings };
}

function isKnownClassName(text) {
  return /\b(?:barbarian|bard|cleric|druid|fighter|monk|paladin|ranger|rogue|sorcerer|wizard|adept|aristocrat|expert|warrior|commoner|psion|wilder|soulknife)\b/i.test(text);
}
