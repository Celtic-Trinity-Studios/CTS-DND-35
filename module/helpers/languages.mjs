/**
 * 3.5e SRD languages, Speak Language, and literacy.
 * Pure helpers so wizards, sheets, and tests can share the same rules.
 */

import { CTSDND35 } from "./config.mjs";

export const SPEAK_LANGUAGE_KEY = "spl";
export const LITERACY_SKILL_POINT_COST = 2;
export const SECRET_LANGUAGES = ["Druidic"];
export const ANY_BONUS_LANGUAGE = "Any";

/** Core SRD languages and alphabets, used when a literate character reads or writes. */
export const LANGUAGE_ALPHABETS = {
  Abyssal: "Infernal",
  Aquan: "Elven",
  Auran: "Draconic",
  Celestial: "Celestial",
  Common: "Common",
  Draconic: "Draconic",
  Druidic: "Druidic",
  Dwarven: "Dwarven",
  Elven: "Elven",
  Giant: "Dwarven",
  Gnome: "Dwarven",
  Goblin: "Dwarven",
  Gnoll: "Common",
  Halfling: "Common",
  Ignan: "Draconic",
  Infernal: "Infernal",
  Orc: "Dwarven",
  Sylvan: "Elven",
  Terran: "Dwarven",
  Undercommon: "Elven",
};

const DEFAULT_RACIAL_LANGUAGES = {
  automatic: ["Common"],
  bonus: [ANY_BONUS_LANGUAGE],
};

/** Racial automatic and bonus languages. Bonus "Any" means any language except secret ones. */
export const RACIAL_LANGUAGES = {
  human: { automatic: ["Common"], bonus: [ANY_BONUS_LANGUAGE] },
  dwarf: { automatic: ["Common", "Dwarven"], bonus: ["Giant", "Gnome", "Goblin", "Orc", "Terran", "Undercommon"] },
  elf: { automatic: ["Common", "Elven"], bonus: ["Draconic", "Gnoll", "Gnome", "Goblin", "Orc", "Sylvan"] },
  gnome: { automatic: ["Common", "Gnome"], bonus: ["Draconic", "Dwarven", "Elven", "Giant", "Goblin", "Orc"] },
  halfElf: { automatic: ["Common", "Elven"], bonus: [ANY_BONUS_LANGUAGE] },
  halfOrc: { automatic: ["Common", "Orc"], bonus: ["Draconic", "Giant", "Gnoll", "Goblin", "Abyssal"] },
  halfling: { automatic: ["Common", "Halfling"], bonus: ["Dwarven", "Elven", "Gnome", "Goblin", "Orc"] },
  aasimar: { automatic: ["Common", "Celestial"], bonus: ["Draconic", "Dwarven", "Elven", "Gnome", "Halfling", "Sylvan"] },
  tiefling: { automatic: ["Common", "Infernal"], bonus: ["Draconic", "Dwarven", "Elven", "Gnome", "Goblin", "Orc"] },
  drow: { automatic: ["Common", "Elven", "Undercommon"], bonus: ["Abyssal", "Aquan", "Draconic", "Drow Sign Language", "Gnome", "Goblin"] },
  duergar: { automatic: ["Common", "Dwarven", "Undercommon"], bonus: ["Draconic", "Giant", "Goblin", "Orc", "Terran"] },
  svirfneblin: { automatic: ["Common", "Gnome", "Undercommon"], bonus: ["Draconic", "Dwarven", "Elven", "Giant", "Goblin", "Orc", "Terran"] },
  goblin: { automatic: ["Common", "Goblin"], bonus: ["Draconic", "Elven", "Giant", "Gnoll", "Orc"] },
  hobgoblin: { automatic: ["Common", "Goblin"], bonus: ["Draconic", "Dwarven", "Giant", "Infernal", "Orc"] },
  kobold: { automatic: ["Common", "Draconic"], bonus: ["Undercommon"] },
  spellscale: { automatic: ["Common", "Draconic"], bonus: ["Dwarven", "Elven", "Gnome", "Halfling"] },
  draconianBaaz: { automatic: ["Common"], bonus: ["Goblin", "Nerakese", "Ogre"] },
  draconianKapak: { automatic: ["Common"], bonus: ["Goblin", "Nerakese", "Ogre"] },
  draconianBozak: { automatic: ["Common"], bonus: ["Draconic", "Goblin", "Nerakese", "Nordmaarian", "Ogre"] },
  orc: { automatic: ["Common", "Orc"], bonus: ["Dwarven", "Giant", "Gnoll", "Goblin", "Undercommon"] },
  lizardfolk: { automatic: ["Common", "Draconic"], bonus: ["Aquan", "Goblin", "Orc"] },
  gnoll: { automatic: ["Common", "Gnoll"], bonus: ["Draconic", "Elven", "Goblin", "Orc"] },
  minotaur: { automatic: ["Common"], bonus: ["Giant", "Goblin", "Orc"] },
  centaur: { automatic: ["Common", "Elven", "Sylvan"], bonus: ["Gnome", "Halfling"] },
  githyanki: { automatic: ["Common"], bonus: ["Draconic", "Infernal"] },
  githzerai: { automatic: ["Common"], bonus: ["Draconic"] },
  elan: { automatic: ["Common"], bonus: [ANY_BONUS_LANGUAGE] },
  halfGiant: { automatic: ["Common", "Giant"], bonus: ["Draconic", "Dwarven", "Goblin", "Ignan", "Terran"] },
  warforged: { automatic: ["Common"], bonus: [ANY_BONUS_LANGUAGE] },
  changeling: { automatic: ["Common"], bonus: [ANY_BONUS_LANGUAGE] },
  shifter: { automatic: ["Common"], bonus: ["Elven", "Gnome", "Halfling", "Sylvan"] },
  kalashtar: { automatic: ["Common", "Quori"], bonus: ["Draconic", "Dwarven", "Elven", "Gnome", "Halfling"] },
  goliath: { automatic: ["Common", "Gol-Kaa"], bonus: ["Draconic", "Giant", "Orc"] },
  catfolk: { automatic: ["Common"], bonus: ["Elven", "Gnoll", "Gnome", "Goblin", "Halfling", "Sylvan"] },
  genasiAir: { automatic: ["Common", "Auran"], bonus: ["Aquan", "Ignan", "Terran"] },
  genasiEarth: { automatic: ["Common", "Terran"], bonus: ["Aquan", "Auran", "Ignan"] },
  genasiFire: { automatic: ["Common", "Ignan"], bonus: ["Aquan", "Auran", "Terran"] },
  genasiWater: { automatic: ["Common", "Aquan"], bonus: ["Auran", "Ignan", "Terran"] },
};

const CLASS_LANGUAGE_RULES = [
  { match: /\bcleric\b/i, bonus: ["Abyssal", "Celestial", "Infernal"] },
  { match: /\bdruid\b/i, bonus: ["Sylvan"], automatic: ["Druidic"] },
  { match: /\bwizard\b/i, bonus: ["Draconic"] },
];

const ILLITERATE_CLASS_RX = /\b(barbarian|totem barbarian|savage bard)\b/i;

export function isSpeakLanguageKey(key) {
  return String(key || "") === SPEAK_LANGUAGE_KEY;
}

export function normalizeLanguageName(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function languageKey(value) {
  return normalizeLanguageName(value).toLowerCase();
}

export function parseLanguageList(value) {
  if (Array.isArray(value)) {
    return uniqueLanguages(value);
  }
  return uniqueLanguages(String(value || "").split(/[,;/]/));
}

export function uniqueLanguages(list) {
  const seen = new Set();
  const out = [];
  for (const raw of list || []) {
    const name = normalizeLanguageName(raw);
    if (!name) continue;
    const key = languageKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function formatLanguageList(list) {
  return uniqueLanguages(list).join(", ");
}

export function isSecretLanguage(name) {
  return SECRET_LANGUAGES.some((secret) => languageKey(secret) === languageKey(name));
}

export function raceKeyFromLabel(label) {
  const needle = languageKey(label);
  if (!needle) return "";
  if (needle === "custom") return "custom";
  for (const [key, def] of Object.entries(CTSDND35.races || {})) {
    if (languageKey(key) === needle || languageKey(def?.label) === needle) return key;
  }
  return "";
}

function raceDefinitionFor(raceKeyOrLabel) {
  const raw = String(raceKeyOrLabel || "").trim();
  if (!raw) return null;
  if (CTSDND35.races?.[raw]) return { key: raw, def: CTSDND35.races[raw] };
  const key = raceKeyFromLabel(raw);
  if (key && CTSDND35.races?.[key]) return { key, def: CTSDND35.races[key] };
  return null;
}

function languageProfileFromRaceDefinition(def) {
  const automatic = parseLanguageList(def?.automaticLanguages);
  const bonusText = String(def?.bonusLanguages || "").trim();
  if (!automatic.length && !bonusText) return null;
  const bonus = /\bany\b/i.test(bonusText)
    ? [ANY_BONUS_LANGUAGE]
    : parseLanguageList(bonusText);
  return {
    automatic: automatic.length ? automatic : ["Common"],
    bonus: bonus.length ? bonus : [ANY_BONUS_LANGUAGE],
  };
}

const RACIAL_LANGUAGE_LABELS = Object.freeze({
  "draconian baaz": "draconianBaaz",
  "draconian kapak": "draconianKapak",
  "draconian bozak": "draconianBozak",
  "half giant": "halfGiant",
  "air genasi": "genasiAir",
  "earth genasi": "genasiEarth",
  "fire genasi": "genasiFire",
  "water genasi": "genasiWater",
});

function racialLanguageKey(raceKeyOrLabel) {
  const raw = String(raceKeyOrLabel || "").trim();
  if (!raw) return "";
  if (RACIAL_LANGUAGES[raw]) return raw;
  const needle = languageKey(raw);
  for (const key of Object.keys(RACIAL_LANGUAGES)) {
    if (languageKey(key) === needle) return key;
  }
  return RACIAL_LANGUAGE_LABELS[needle] || "";
}

export function racialLanguageProfile(raceKeyOrLabel) {
  const raw = String(raceKeyOrLabel || "").trim();
  const languageKeyName = racialLanguageKey(raw);
  if (languageKeyName && RACIAL_LANGUAGES[languageKeyName]) return RACIAL_LANGUAGES[languageKeyName];
  const resolved = raceDefinitionFor(raw);
  if (resolved?.key && RACIAL_LANGUAGES[resolved.key]) return RACIAL_LANGUAGES[resolved.key];
  const labelKey = raceKeyFromLabel(resolved?.def?.label || raw);
  if (labelKey && RACIAL_LANGUAGES[labelKey]) return RACIAL_LANGUAGES[labelKey];
  return languageProfileFromRaceDefinition(resolved?.def) || DEFAULT_RACIAL_LANGUAGES;
}

export function classNamesFrom(source) {
  if (!source) return [];
  if (Array.isArray(source)) {
    return source.map((entry) => (typeof entry === "string" ? entry : entry?.name)).filter(Boolean);
  }
  if (Array.isArray(source.items)) {
    return source.items.filter((item) => item?.type === "class").map((item) => item.name).filter(Boolean);
  }
  return [];
}

export function classLanguageRules(classNames) {
  const bonus = [];
  const automatic = [];
  for (const name of classNames || []) {
    for (const rule of CLASS_LANGUAGE_RULES) {
      if (!rule.match.test(String(name || ""))) continue;
      bonus.push(...(rule.bonus || []));
      automatic.push(...(rule.automatic || []));
    }
  }
  return {
    bonus: uniqueLanguages(bonus),
    automatic: uniqueLanguages(automatic),
  };
}

export function classGrantsIlliteracy(className, features = []) {
  if (ILLITERATE_CLASS_RX.test(String(className || ""))) return true;
  return (features || []).some((feature) => /illiteracy/i.test(String(feature?.name || feature || "")));
}

export function actorStartsIlliterate(classNames, featuresByClass = {}) {
  const names = classNames || [];
  if (!names.length) return false;
  const literateClass = names.some((name) => !classGrantsIlliteracy(name, featuresByClass[name] || []));
  if (literateClass) return false;
  return names.some((name) => classGrantsIlliteracy(name, featuresByClass[name] || []));
}

export function intelligenceModifier(score) {
  return Math.floor(((Number(score) || 10) - 10) / 2);
}

/** Bonus languages at 1st level equal the starting Intelligence modifier, minimum 0. */
export function bonusLanguageSlots(intScore) {
  return Math.max(0, intelligenceModifier(intScore));
}

export function languageCatalog() {
  const extra = [
    "Drow Sign Language",
    "Gol-Kaa",
    "Quori",
  ];
  return uniqueLanguages([...(CTSDND35.languages || []), ...extra]).sort((a, b) => a.localeCompare(b));
}

export function bonusLanguageOptions({ raceKey, classNames, known = [] } = {}) {
  const racial = racialLanguageProfile(raceKey);
  const classRules = classLanguageRules(classNames);
  const knownKeys = new Set(uniqueLanguages(known).map(languageKey));
  const any = (racial.bonus || []).some((name) => languageKey(name) === languageKey(ANY_BONUS_LANGUAGE));
  const pool = any
    ? languageCatalog().filter((name) => !isSecretLanguage(name))
    : uniqueLanguages([...(racial.bonus || []), ...classRules.bonus]);
  return pool.filter((name) => !knownKeys.has(languageKey(name)));
}

export function speakLanguageOptions({ known = [], grantedSecret = [] } = {}) {
  const knownKeys = new Set(uniqueLanguages(known).map(languageKey));
  const granted = new Set(uniqueLanguages(grantedSecret).map(languageKey));
  return languageCatalog().filter((name) => {
    if (knownKeys.has(languageKey(name))) return false;
    if (isSecretLanguage(name) && !granted.has(languageKey(name))) return false;
    return true;
  });
}

export function automaticLanguagesFor({ raceKey, classNames } = {}) {
  const racial = racialLanguageProfile(raceKey);
  const classRules = classLanguageRules(classNames);
  return uniqueLanguages([...(racial.automatic || []), ...classRules.automatic]);
}

export function speakLanguagePointCost(isClassSkill, ranks, { crossClassCost1 = false } = {}) {
  const count = Math.max(0, Math.floor(Number(ranks) || 0));
  if (count === 0) return 0;
  if (isClassSkill || crossClassCost1) return count;
  return count * 2;
}

export function speakLanguageRankCap(totalLevel, isClassSkill, { crossClassFullCap = false } = {}) {
  const classCap = (Number(totalLevel) || 0) + 3;
  if (isClassSkill || crossClassFullCap) return classCap;
  return Math.floor(classCap / 2);
}

export function speakLanguageRankStep(currentRanks, cap) {
  const current = Math.max(0, Math.floor(Number(currentRanks) || 0));
  return current < (Number(cap) || 0) ? 1 : 0;
}

export function isMasterLinguistName(name) {
  return /^master linguist\b/i.test(String(name || "").trim());
}

export function actorMasterLinguistFeat(actor) {
  return (actor?.items || []).find((item) => item?.type === "feat" && isMasterLinguistName(item.name)) || null;
}

export function actorHasMasterLinguist(actor) {
  return Boolean(actorMasterLinguistFeat(actor));
}

export function namesIncludeMasterLinguist(names) {
  return (names || []).some((name) => isMasterLinguistName(name));
}

/** One language for the level the feat is taken, then one more each later level. */
export function masterLinguistSlots({ hasFeat, characterLevel, takenAtLevel } = {}) {
  if (!hasFeat) return 0;
  const level = Math.max(0, Math.floor(Number(characterLevel) || 0));
  if (level < 1) return 0;
  const takenRaw = Math.floor(Number(takenAtLevel) || 0);
  const taken = Math.max(1, Math.min(level, takenRaw > 0 ? takenRaw : level));
  return level - taken + 1;
}

export function masterLinguistTakenLevel(actor, build = null) {
  const saved = normalizeLanguageBuild(build || actor?.system?.details?.languageBuild);
  if (saved.masterLinguistTakenLevel > 0) return saved.masterLinguistTakenLevel;
  const feat = actorMasterLinguistFeat(actor);
  const flagged = Math.floor(Number(feat?.flags?.["cts-dnd-35"]?.takenAtLevel) || 0);
  if (flagged > 0) return flagged;
  const level = Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
  return level > 0 ? level : 1;
}

export function emptyLanguageBuild() {
  return { bonus: [], learned: [], masterLinguist: [], extra: [], literacyBought: false, masterLinguistTakenLevel: 0 };
}

export function normalizeLanguageBuild(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const taken = Math.max(0, Math.floor(Number(src.masterLinguistTakenLevel) || 0));
  return {
    bonus: uniqueLanguages(src.bonus),
    learned: uniqueLanguages(src.learned),
    masterLinguist: uniqueLanguages(src.masterLinguist),
    extra: uniqueLanguages(src.extra),
    literacyBought: src.literacyBought === true || src.literacyBought === "true",
    masterLinguistTakenLevel: taken,
  };
}

export function composeKnownLanguages({
  raceKey,
  classNames,
  bonus = [],
  learned = [],
  masterLinguist = [],
  extra = [],
} = {}) {
  return uniqueLanguages([
    ...automaticLanguagesFor({ raceKey, classNames }),
    ...bonus,
    ...learned,
    ...masterLinguist,
    ...extra,
  ]);
}

export function actorLanguageList(actor) {
  const details = actor?.system?.details || {};
  const fromDetails = parseLanguageList(details.languages);
  if (fromDetails.length) return fromDetails;
  const traits = actor?.system?.traits?.languages;
  if (Array.isArray(traits) && traits.length) return parseLanguageList(traits);
  return parseLanguageList(traits);
}

export function actorKnowsLanguage(actor, language) {
  const needed = languageKey(language);
  if (!needed) return true;
  if (actorHasPolyglot(actor)) return true;
  return actorLanguageList(actor).some((name) => languageKey(name) === needed || languageKey(name).includes(needed));
}

export function actorHasPolyglot(actor) {
  return (actor?.items || []).some((item) => item?.type === "feat" && /^polyglot\b/i.test(String(item.name || "")));
}

export function languageRequirementList(reqLang) {
  return parseLanguageList(String(reqLang || "").replace(/\band\b/gi, ","));
}

export function missingLanguageRequirements(actor, reqLang) {
  const needed = languageRequirementList(reqLang);
  if (!needed.length || languageKey(reqLang) === "none") return [];
  return needed.filter((name) => !actorKnowsLanguage(actor, name));
}

export function resizeLanguagePicks(picks, count) {
  const wanted = Math.max(0, Math.floor(Number(count) || 0));
  const next = [];
  const seen = new Set();
  for (const raw of picks || []) {
    if (next.length >= wanted) break;
    const name = normalizeLanguageName(raw);
    const key = languageKey(name);
    if (name && seen.has(key)) {
      next.push("");
      continue;
    }
    if (name) seen.add(key);
    next.push(name);
  }
  while (next.length < wanted) next.push("");
  return next;
}

export function filledLanguagePicks(picks) {
  return uniqueLanguages((picks || []).filter(Boolean));
}

export function languageBuildPatch({
  raceKey,
  classNames,
  bonus = [],
  learned = [],
  masterLinguist = [],
  extra = [],
  literate,
  literacyBought = false,
  masterLinguistTakenLevel = 0,
} = {}) {
  const build = normalizeLanguageBuild({
    bonus,
    learned,
    masterLinguist,
    extra,
    literacyBought,
    masterLinguistTakenLevel,
  });
  const languages = composeKnownLanguages({
    raceKey,
    classNames,
    bonus: build.bonus,
    learned: build.learned,
    masterLinguist: build.masterLinguist,
    extra: build.extra,
  });
  return {
    "system.details.languages": formatLanguageList(languages),
    "system.details.languageBuild": build,
    "system.details.literate": literate !== false,
  };
}

function takeAssignedLanguages(preferred, pool, count, blockedKeys, fillFromPool) {
  const picks = [];
  const used = new Set(blockedKeys);
  const poolKeys = new Set(pool.map(languageKey));
  for (const raw of preferred || []) {
    if (picks.length >= count) break;
    const name = normalizeLanguageName(raw);
    const key = languageKey(name);
    if (!name || used.has(key) || !poolKeys.has(key)) continue;
    used.add(key);
    picks.push(name);
  }
  if (fillFromPool) {
    for (const name of pool) {
      if (picks.length >= count) break;
      const key = languageKey(name);
      if (!key || used.has(key)) continue;
      used.add(key);
      picks.push(name);
    }
  }
  return { picks, used };
}

/**
 * Assign known languages into locked slot groups for the sheet and wizards.
 * Saved picks win; leftover known languages fill any still-empty slots.
 */
export function reconcileLanguageSlots({
  known = [],
  automatic = [],
  bonusSlots = 0,
  learnedSlots = 0,
  masterSlots = 0,
  build = {},
} = {}) {
  const saved = normalizeLanguageBuild(build);
  const automaticList = uniqueLanguages(automatic);
  const automaticKeys = new Set(automaticList.map(languageKey));
  const knownList = uniqueLanguages(known);
  const pool = knownList.filter((name) => !automaticKeys.has(languageKey(name)));
  const fillFromPool = !(saved.bonus.length || saved.learned.length || saved.masterLinguist.length || saved.extra.length);
  const bonus = takeAssignedLanguages(saved.bonus, pool, Math.max(0, bonusSlots), automaticKeys, fillFromPool);
  const learned = takeAssignedLanguages(saved.learned, pool, Math.max(0, learnedSlots), bonus.used, fillFromPool);
  const master = takeAssignedLanguages(saved.masterLinguist, pool, Math.max(0, masterSlots), learned.used, fillFromPool);
  const extra = uniqueLanguages([
    ...saved.extra.filter((name) => pool.some((knownName) => languageKey(knownName) === languageKey(name))),
    ...pool.filter((name) => !master.used.has(languageKey(name))),
  ]).filter((name) => !master.used.has(languageKey(name)));
  return {
    automatic: automaticList,
    bonus: bonus.picks,
    learned: learned.picks,
    masterLinguist: master.picks,
    extra,
  };
}

function languageSlotRows({ group, label, picks, slots, optionNames, canEdit, gmOverride }) {
  const rows = [];
  const resized = resizeLanguagePicks(picks, slots);
  for (let slot = 0; slot < resized.length; slot += 1) {
    const selected = resized[slot] || "";
    const locked = Boolean(selected) && !gmOverride;
    rows.push({
      group,
      slot,
      label: `${label} ${slot + 1}`,
      selected,
      locked,
      editable: Boolean(canEdit) && !locked,
      options: languagePickRows(
        [selected],
        uniqueLanguages([selected, ...(optionNames || [])]),
      )[0].options,
    });
  }
  return rows;
}

export function buildActorLanguageSheet({
  actor,
  canEdit = false,
  isGM = false,
  gmOverride = false,
} = {}) {
  const raceKey = raceKeyFromLabel(actor?.system?.details?.race) || actor?.system?.details?.race;
  const classNames = classNamesFrom(actor);
  const automatic = automaticLanguagesFor({ raceKey, classNames });
  const intScore = Number(actor?.system?.abilities?.int?.effective ?? actor?.system?.abilities?.int?.value) || 10;
  const bonusSlots = bonusLanguageSlots(intScore);
  const learnedSlots = Math.max(0, Math.floor(Number(actor?.system?.skills?.[SPEAK_LANGUAGE_KEY]?.ranks) || 0));
  const hasFeat = actorHasMasterLinguist(actor);
  const characterLevel = Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
  const takenAtLevel = hasFeat ? masterLinguistTakenLevel(actor) : 0;
  const masterSlots = masterLinguistSlots({ hasFeat, characterLevel, takenAtLevel });
  const saved = normalizeLanguageBuild(actor?.system?.details?.languageBuild);
  const known = uniqueLanguages([
    ...automatic,
    ...actorLanguageList(actor),
    ...saved.bonus,
    ...saved.learned,
    ...saved.masterLinguist,
    ...saved.extra,
  ]);
  const assigned = reconcileLanguageSlots({
    known,
    automatic,
    bonusSlots,
    learnedSlots,
    masterSlots,
    build: saved,
  });
  const override = Boolean(isGM && gmOverride);
  const knownNow = uniqueLanguages([
    ...assigned.automatic,
    ...assigned.bonus,
    ...assigned.learned,
    ...assigned.masterLinguist,
    ...assigned.extra,
  ]);
  const bonusRows = languageSlotRows({
    group: "bonus",
    label: "Bonus language",
    picks: assigned.bonus,
    slots: bonusSlots,
    optionNames: bonusLanguageOptions({ raceKey, classNames, known: knownNow }),
    canEdit,
    gmOverride: override,
  });
  const learnedRows = languageSlotRows({
    group: "learned",
    label: "Speak Language",
    picks: assigned.learned,
    slots: learnedSlots,
    optionNames: speakLanguageOptions({
      known: knownNow,
      grantedSecret: automatic.filter((name) => languageKey(name) === "druidic"),
    }),
    canEdit,
    gmOverride: override,
  });
  const masterRows = languageSlotRows({
    group: "masterLinguist",
    label: "Master Linguist",
    picks: assigned.masterLinguist,
    slots: masterSlots,
    optionNames: speakLanguageOptions({
      known: knownNow,
      grantedSecret: automatic.filter((name) => languageKey(name) === "druidic"),
    }),
    canEdit,
    gmOverride: override,
  });
  const openSlots = [...bonusRows, ...learnedRows, ...masterRows].filter((row) => !row.selected).length;
  const literate = actor?.system?.details?.literate === true || actor?.system?.details?.literate === "true";
  return {
    known: knownNow,
    automatic: assigned.automatic,
    automaticLabel: formatLanguageList(assigned.automatic) || "Common",
    automaticHint: raceLanguageSummary(raceKey),
    bonusSlots,
    learnedSlots,
    masterSlots,
    hasMasterLinguist: hasFeat,
    masterLinguistTakenLevel: takenAtLevel,
    bonusRows,
    learnedRows,
    masterRows,
    extra: assigned.extra,
    openSlots,
    literate,
    canEdit: Boolean(canEdit),
    isGM: Boolean(isGM),
    gmOverride: override,
    canOverride: Boolean(canEdit && isGM),
    addOptions: speakLanguageOptions({
      known: knownNow,
      grantedSecret: automatic.filter((name) => languageKey(name) === "druidic"),
    }),
    assigned,
  };
}

export function applyLanguageSlotChoice(sheet, { group, slot, name } = {}) {
  const build = normalizeLanguageBuild({
    ...sheet.assigned,
    literacyBought: sheet.assigned?.literacyBought,
    masterLinguistTakenLevel: sheet.masterLinguistTakenLevel,
    extra: sheet.extra,
  });
  const key = group === "masterLinguist" ? "masterLinguist" : group;
  if (!["bonus", "learned", "masterLinguist"].includes(key)) return null;
  const slots = key === "bonus" ? sheet.bonusSlots : key === "learned" ? sheet.learnedSlots : sheet.masterSlots;
  const picks = resizeLanguagePicks(build[key], slots);
  const index = Math.max(0, Math.floor(Number(slot) || 0));
  if (index >= picks.length) return null;
  const nextName = normalizeLanguageName(name);
  if (nextName) {
    const taken = uniqueLanguages([
      ...sheet.automatic,
      ...build.bonus,
      ...build.learned,
      ...build.masterLinguist,
      ...build.extra,
    ]).some((entry) => languageKey(entry) === languageKey(nextName) && languageKey(entry) !== languageKey(picks[index]));
    if (taken) return null;
  }
  picks[index] = nextName;
  build[key] = filledLanguagePicks(picks);
  return build;
}

export function describeSpeakLanguage(actor) {
  const languages = actorLanguageList(actor);
  const literate = actor?.system?.details?.literate === true || actor?.system?.details?.literate === "true";
  const ranks = Math.floor(Number(actor?.system?.skills?.[SPEAK_LANGUAGE_KEY]?.ranks) || 0);
  const known = languages.length ? languages.join(", ") : "none listed";
  const literacy = literate ? "can read and write every language spoken" : "illiterate: speaks but cannot read or write";
  return `Speak Language has no check. Known languages: ${known}. Literacy: ${literacy}. Speak Language ranks: ${ranks}.`;
}

export function languagePickRows(picks, optionNames) {
  return (picks || []).map((selected, slot) => {
    const selectedKey = languageKey(selected);
    const options = uniqueLanguages([selected, ...(optionNames || [])])
      .filter(Boolean)
      .map((name) => ({ name, selected: languageKey(name) === selectedKey }));
    return { slot, index: slot + 1, selected: selected || "", options };
  });
}

export function buildLanguageStepContext({
  raceKey,
  classNames,
  intScore,
  bonusPicks = [],
  learnedPicks = [],
  learnedSlots = 0,
  masterPicks = [],
  masterSlots = 0,
  literacyBought = false,
  alreadyLiterate = false,
  bonusSlots = null,
} = {}) {
  const automatic = automaticLanguagesFor({ raceKey, classNames });
  const classRules = classLanguageRules(classNames);
  const slots = bonusSlots == null ? bonusLanguageSlots(intScore) : Math.max(0, Math.floor(Number(bonusSlots) || 0));
  const bonus = resizeLanguagePicks(bonusPicks, slots);
  const learned = resizeLanguagePicks(learnedPicks, learnedSlots);
  const master = resizeLanguagePicks(masterPicks, masterSlots);
  const knownBase = uniqueLanguages([...automatic, ...filledLanguagePicks(bonus), ...filledLanguagePicks(learned)]);
  const startsIlliterate = actorStartsIlliterate(classNames);
  const literate = alreadyLiterate || !startsIlliterate || literacyBought;
  return {
    automatic,
    automaticLabel: formatLanguageList(automatic) || "Common",
    automaticHint: raceLanguageSummary(raceKey),
    classBonusLabel: formatLanguageList(classRules.bonus),
    bonusSlots: slots,
    bonusFilled: filledLanguagePicks(bonus).length,
    bonusRows: languagePickRows(
      bonus,
      bonusLanguageOptions({ raceKey, classNames, known: automatic }),
    ).map((row) => ({
      ...row,
      options: languagePickRows(
        [row.selected],
        bonusLanguageOptions({
          raceKey,
          classNames,
          known: uniqueLanguages([...automatic, ...filledLanguagePicks(bonus).filter((name) => languageKey(name) !== languageKey(row.selected))]),
        }),
      )[0].options,
    })),
    learnedSlots,
    learnedFilled: filledLanguagePicks(learned).length,
    learnedRows: languagePickRows(
      learned,
      speakLanguageOptions({ known: uniqueLanguages([...knownBase, ...filledLanguagePicks(learned)]) }),
    ).map((row) => ({
      ...row,
      options: languagePickRows(
        [row.selected],
        speakLanguageOptions({
          known: uniqueLanguages([
            ...knownBase,
            ...filledLanguagePicks(learned).filter((name) => languageKey(name) !== languageKey(row.selected)),
          ]),
          grantedSecret: automatic,
        }),
      )[0].options,
    })),
    masterSlots,
    masterFilled: filledLanguagePicks(master).length,
    masterRows: languagePickRows(
      master,
      speakLanguageOptions({ known: uniqueLanguages([...knownBase, ...filledLanguagePicks(master)]) }),
    ).map((row) => ({
      ...row,
      options: languagePickRows(
        [row.selected],
        speakLanguageOptions({
          known: uniqueLanguages([
            ...automatic,
            ...filledLanguagePicks(bonus),
            ...filledLanguagePicks(learned),
            ...filledLanguagePicks(master).filter((name) => languageKey(name) !== languageKey(row.selected)),
          ]),
          grantedSecret: automatic,
        }),
      )[0].options,
    })),
    startsIlliterate,
    canBuyLiteracy: startsIlliterate && !alreadyLiterate,
    literacyBought: literacyBought === true,
    literate,
    bonus,
    learned,
    master,
  };
}

export function languageSelectionError(step, { requireBonus = true, requireLearned = true, requireMaster = true } = {}) {
  if (requireBonus && step.bonusFilled < step.bonusSlots) {
    return `Choose ${step.bonusSlots} bonus language${step.bonusSlots === 1 ? "" : "s"} from Intelligence.`;
  }
  if (requireLearned && step.learnedFilled < step.learnedSlots) {
    return `Choose a language for each Speak Language rank (${step.learnedFilled}/${step.learnedSlots}).`;
  }
  if (requireMaster && (step.masterSlots || 0) > 0 && (step.masterFilled || 0) < step.masterSlots) {
    return `Choose a language for each Master Linguist slot (${step.masterFilled || 0}/${step.masterSlots}).`;
  }
  return "";
}

export function raceLanguageSummary(raceKeyOrLabel) {
  const profile = racialLanguageProfile(raceKeyOrLabel);
  const automatic = formatLanguageList(profile.automatic) || "Common";
  const bonus = (profile.bonus || []).some((name) => languageKey(name) === languageKey(ANY_BONUS_LANGUAGE))
    ? "Any (except secret languages such as Druidic)"
    : formatLanguageList(profile.bonus) || "None";
  return `Automatic languages: ${automatic}. Bonus languages: ${bonus}.`;
}
