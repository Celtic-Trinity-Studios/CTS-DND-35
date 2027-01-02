/**
 * Special-case 3.5e classes whose magic does not use ordinary spell slots:
 * warlock invocations, artificer infusions, and incarnum meldshaping.
 * Pure functions so sheets, wizards, and tests share one path.
 */

import { CTSDND35 } from "./config.mjs";

export const INVOCATION_GRADES = Object.freeze(["least", "lesser", "greater", "dark"]);

const WARLOCK_INVOCATIONS_KNOWN = Object.freeze([
  0, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 7, 8, 8, 9, 10, 10, 11, 11, 12,
]);

const ARTIFICER_CRAFT_RESERVE = Object.freeze([
  0, 20, 40, 60, 80, 100, 150, 200, 250, 300, 400, 500, 700, 900, 1200, 1500, 2000, 2500, 3000, 4000, 5000,
]);

const ARTIFICER_INFUSIONS = Object.freeze({
  1: { 1: 2 },
  2: { 1: 3 },
  3: { 1: 3, 2: 1 },
  4: { 1: 3, 2: 2 },
  5: { 1: 3, 2: 3, 3: 1 },
  6: { 1: 3, 2: 3, 3: 2 },
  7: { 1: 3, 2: 3, 3: 2 },
  8: { 1: 3, 2: 3, 3: 3, 4: 1 },
  9: { 1: 3, 2: 3, 3: 3, 4: 2 },
  10: { 1: 3, 2: 3, 3: 3, 4: 2 },
  11: { 1: 3, 2: 3, 3: 3, 4: 2, 5: 1 },
  12: { 1: 3, 2: 3, 3: 3, 4: 2, 5: 2 },
  13: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 2 },
  14: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 1 },
  15: { 1: 4, 2: 4, 3: 3, 4: 3, 5: 3, 6: 2 },
  16: { 1: 4, 2: 4, 3: 4, 4: 3, 5: 3, 6: 2 },
  17: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 3, 6: 3 },
  18: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 3 },
  19: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 },
  20: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 },
});

const INCARNATE_TABLE = Object.freeze([
  null,
  { melds: 2, essentia: 1, binds: 0 },
  { melds: 3, essentia: 2, binds: 1 },
  { melds: 3, essentia: 3, binds: 1 },
  { melds: 4, essentia: 4, binds: 1 },
  { melds: 4, essentia: 5, binds: 1 },
  { melds: 4, essentia: 6, binds: 2 },
  { melds: 5, essentia: 7, binds: 2 },
  { melds: 5, essentia: 8, binds: 2 },
  { melds: 5, essentia: 9, binds: 2 },
  { melds: 6, essentia: 10, binds: 3 },
  { melds: 6, essentia: 11, binds: 3 },
  { melds: 6, essentia: 12, binds: 3 },
  { melds: 7, essentia: 13, binds: 3 },
  { melds: 7, essentia: 14, binds: 4 },
  { melds: 7, essentia: 16, binds: 4 },
  { melds: 8, essentia: 18, binds: 4 },
  { melds: 8, essentia: 20, binds: 4 },
  { melds: 8, essentia: 22, binds: 5 },
  { melds: 9, essentia: 24, binds: 5 },
  { melds: 9, essentia: 26, binds: 5 },
]);

const SOULBORN_TABLE = Object.freeze([
  null,
  { melds: 0, essentia: 0, binds: 0 },
  { melds: 0, essentia: 0, binds: 0 },
  { melds: 0, essentia: 0, binds: 0 },
  { melds: 1, essentia: 0, binds: 0 },
  { melds: 1, essentia: 0, binds: 0 },
  { melds: 1, essentia: 1, binds: 0 },
  { melds: 1, essentia: 1, binds: 0 },
  { melds: 2, essentia: 2, binds: 1 },
  { melds: 2, essentia: 2, binds: 1 },
  { melds: 2, essentia: 3, binds: 1 },
  { melds: 2, essentia: 3, binds: 1 },
  { melds: 3, essentia: 4, binds: 1 },
  { melds: 3, essentia: 4, binds: 1 },
  { melds: 3, essentia: 5, binds: 2 },
  { melds: 3, essentia: 5, binds: 2 },
  { melds: 4, essentia: 6, binds: 2 },
  { melds: 4, essentia: 7, binds: 2 },
  { melds: 4, essentia: 8, binds: 3 },
  { melds: 4, essentia: 9, binds: 3 },
  { melds: 5, essentia: 10, binds: 3 },
]);

const TOTEMIST_TABLE = Object.freeze([
  null,
  { melds: 2, essentia: 1, binds: 0 },
  { melds: 3, essentia: 2, binds: 1 },
  { melds: 3, essentia: 2, binds: 1 },
  { melds: 4, essentia: 3, binds: 1 },
  { melds: 4, essentia: 3, binds: 1 },
  { melds: 4, essentia: 4, binds: 2 },
  { melds: 5, essentia: 5, binds: 2 },
  { melds: 5, essentia: 5, binds: 2 },
  { melds: 5, essentia: 6, binds: 2 },
  { melds: 6, essentia: 7, binds: 3 },
  { melds: 6, essentia: 8, binds: 3 },
  { melds: 6, essentia: 9, binds: 3 },
  { melds: 7, essentia: 10, binds: 3 },
  { melds: 7, essentia: 11, binds: 4 },
  { melds: 7, essentia: 12, binds: 4 },
  { melds: 8, essentia: 13, binds: 4 },
  { melds: 8, essentia: 14, binds: 4 },
  { melds: 8, essentia: 16, binds: 5 },
  { melds: 9, essentia: 18, binds: 5 },
  { melds: 9, essentia: 20, binds: 5 },
]);

const CHAKRA_UNLOCKS = Object.freeze({
  incarnate: [
    { level: 2, chakras: ["crown"] },
    { level: 4, chakras: ["feet", "hands"] },
    { level: 9, chakras: ["arms", "brow", "shoulders"] },
    { level: 14, chakras: ["throat", "waist"] },
    { level: 16, chakras: ["heart"] },
    { level: 19, chakras: ["soul"] },
  ],
  soulborn: [
    { level: 8, chakras: ["crown", "feet", "hands"] },
    { level: 14, chakras: ["arms", "brow", "shoulders"] },
    { level: 18, chakras: ["throat", "waist"] },
  ],
  totemist: [
    { level: 2, chakras: ["totem"] },
    { level: 5, chakras: ["crown", "feet", "hands"] },
    { level: 9, chakras: ["arms", "brow", "shoulders"] },
    { level: 14, chakras: ["throat", "waist"] },
    { level: 17, chakras: ["heart"] },
  ],
});

function meld(name, chakras, alignment = "") {
  return Object.freeze({ name, chakras: Object.freeze(chakras), alignment });
}

const MELDSHAPER_KINDS = Object.freeze(["incarnate", "soulborn", "totemist"]);
const CHAKRA_KEYS = Object.freeze(["crown", "feet", "hands", "arms", "brow", "shoulders", "throat", "waist", "heart", "soul", "totem"]);

function emptySoulmeldCatalog() {
  return { incarnate: [], soulborn: [], totemist: [] };
}

function importedSoulmeldCatalog() {
  CTSDND35.importedSoulmelds ??= emptySoulmeldCatalog();
  return CTSDND35.importedSoulmelds;
}

function parseChakraList(value) {
  const raw = Array.isArray(value) ? value.join(" ") : String(value || "");
  const found = [];
  for (const key of CHAKRA_KEYS) {
    if (new RegExp(`\\b${key}\\b`, "i").test(raw) && !found.includes(key)) found.push(key);
  }
  return found;
}

const soulmeldTexts = new Map();
const SOURCE_KINDS = { cHelpInr: "incarnate", cHelpSob: "soulborn", cHelpTtm: "totemist" };

/** Description of an imported soulmeld, kept for effect parsing. */
export function soulmeldText(name) {
  return soulmeldTexts.get(String(name || "").trim().toLowerCase()) || "";
}

function soulmeldHeader(doc, label) {
  const html = typeof doc?.system?.description === "string" ? doc.system.description : "";
  const m = new RegExp(`${label}(?:</[a-z]+>)?\\s*:\\s*(?:</[a-z]+>)?([^<\\n]*)`, "i").exec(html.slice(0, 600));
  return m ? m[1].trim() : "";
}

function soulmeldKindsFromDocument(doc) {
  const fromSource = SOURCE_KINDS[doc?.system?.classSource] || specialClassKind(doc?.system?.classSource);
  if (MELDSHAPER_KINDS.includes(fromSource) && !doc?.system?.meldClasses) return [fromSource];
  const text = `${soulmeldHeader(doc, "Class(?:es)?")} ${doc?.system?.meldClasses || ""} ${doc?.system?.classLevels || ""} ${doc?.system?.classes || ""}`.toLowerCase();
  const kinds = MELDSHAPER_KINDS.filter((kind) => text.includes(kind));
  return kinds.length ? kinds : [...MELDSHAPER_KINDS];
}

export function soulmeldFromDocument(doc) {
  if (!doc) return null;
  const featureType = String(doc.system?.featureType || doc.featureType || "").toLowerCase();
  const header = soulmeldHeader(doc, "Chakras?");
  const chakras = parseChakraList(doc.system?.chakras || doc.chakras || doc.system?.chakra || header);
  if (!header && !chakras.length && ["class", "domain", "racial"].includes(featureType) && /incarnum/i.test(String(doc.system?.source || ""))) return null;
  const looksLikeSoulmeld = featureType === "soulmeld" || chakras.length > 0 || /\bsoulmeld\b/i.test(String(doc.system?.description || doc.name || ""));
  if (!looksLikeSoulmeld) return null;
  const name = String(doc.name || "").trim();
  if (!name) return null;
  const descriptors = soulmeldHeader(doc, "Descriptors?").toLowerCase();
  const alignment = String(doc.system?.alignment || doc.alignment || (/good/.test(descriptors) && /evil/.test(descriptors) ? "" : descriptors)).trim().toLowerCase();
  return {
    name,
    chakras,
    alignment: /good|evil/.test(alignment) ? alignment.match(/good|evil/)[0] : "",
    kinds: soulmeldKindsFromDocument(doc),
  };
}

export const SPECIAL_CASE_CLASS_NAMES = Object.freeze(
  new Set(["incarnate", "soulborn", "totemist"]),
);

function clampLevel(level) {
  const n = Math.floor(Number(level) || 0);
  if (n < 1) return 0;
  return Math.min(20, n);
}

function classKey(name) {
  return String(name || "").trim().toLowerCase();
}

export function specialClassKind(name) {
  const key = classKey(name);
  if (key === "warlock" || key.startsWith("warlock ")) return "warlock";
  if (key === "artificer" || key.startsWith("artificer ")) return "artificer";
  if (key === "incarnate" || key.startsWith("incarnate ")) return "incarnate";
  if (key === "soulborn" || key.startsWith("soulborn ")) return "soulborn";
  if (key === "totemist" || key.startsWith("totemist ")) return "totemist";
  if (key === "dragonfire adept" || key.startsWith("dragonfire adept ")) return "dragonfire";
  if (key === "crusader" || key.startsWith("crusader ")) return "crusader";
  if (key === "swordsage" || key.startsWith("swordsage ")) return "swordsage";
  if (key === "warblade" || key.startsWith("warblade ")) return "warblade";
  if (key === "binder" || key.startsWith("binder ")) return "binder";
  if (key === "shadowcaster" || key.startsWith("shadowcaster ")) return "shadowcaster";
  if (key === "truenamer" || key.startsWith("truenamer ")) return "truenamer";
  return "";
}

export function isMartialAdeptClass(name) {
  const kind = specialClassKind(name);
  return kind === "crusader" || kind === "swordsage" || kind === "warblade";
}

export function isPactMagicClass(name) {
  const kind = specialClassKind(name);
  return kind === "binder" || kind === "shadowcaster" || kind === "truenamer";
}

export function isMeldshaperClass(name) {
  const kind = specialClassKind(name);
  return kind === "incarnate" || kind === "soulborn" || kind === "totemist";
}

export function warlockInvocationsKnown(level) {
  return WARLOCK_INVOCATIONS_KNOWN[clampLevel(level)] || 0;
}

export function warlockMaxInvocationGrade(level) {
  const lvl = clampLevel(level);
  if (lvl >= 16) return "dark";
  if (lvl >= 11) return "greater";
  if (lvl >= 6) return "lesser";
  if (lvl >= 1) return "least";
  return "";
}

export function warlockMaxInvocationLevel(level) {
  const grade = warlockMaxInvocationGrade(level);
  if (grade === "dark") return 9;
  if (grade === "greater") return 6;
  if (grade === "lesser") return 4;
  if (grade === "least") return 2;
  return -1;
}

const WARLOCK_BLAST_DICE = Object.freeze([
  0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9,
]);

export function warlockEldritchBlast(level) {
  const lvl = clampLevel(level);
  if (!lvl) return null;
  const dice = WARLOCK_BLAST_DICE[lvl] || 1;
  const spellLevel = Math.min(9, Math.max(1, Math.floor(lvl / 2) || 1));
  return {
    dice,
    damage: `${dice}d6`,
    rangeFt: 60,
    spellLevel,
    casterLevel: lvl,
  };
}

export function healingBlastEffect(creatureType = "") {
  const type = String(creatureType || "").toLowerCase();
  if (/\b(construct|object)\b/.test(type)) return "none";
  if (/\bundead\b/.test(type)) return "damage";
  return "heal";
}

export function warlockDamageReduction(level) {
  const lvl = clampLevel(level);
  if (lvl >= 19) return 5;
  if (lvl >= 15) return 4;
  if (lvl >= 11) return 3;
  if (lvl >= 7) return 2;
  if (lvl >= 3) return 1;
  return 0;
}

export function warlockEnergyResistance(level) {
  const lvl = clampLevel(level);
  if (lvl >= 20) return 10;
  if (lvl >= 10) return 5;
  return 0;
}

export function warlockFiendishResilience(level) {
  const lvl = clampLevel(level);
  if (lvl >= 18) return 5;
  if (lvl >= 13) return 2;
  if (lvl >= 8) return 1;
  return 0;
}

export function parseInvocationLabel(name) {
  const raw = String(name || "").trim();
  const match = raw.match(/\((Least|Lesser|Greater|Dark);\s*(\d+)(?:st|nd|rd|th)?/i);
  if (!match) return null;
  return {
    grade: match[1].toLowerCase(),
    level: Math.max(1, Math.min(9, Number(match[2]) || 1)),
    blastShape: /blast shape/i.test(raw),
    eldritchEssence: /eldritch essence/i.test(raw),
    baseName: raw.replace(/\s*\(.*\)\s*$/, "").trim() || raw,
  };
}

export function isInvocationFeature(item) {
  if (!item) return false;
  if (parseInvocationLabel(item.name)) return true;
  if (String(item.system?.featureType || item.featureType || "").trim().toLowerCase() === "invocation") return true;
  const blob = `${item.name || ""} ${item.system?.classSource || ""} ${item.system?.description || ""}`;
  return /\binvocation\b/i.test(blob) && /\b(least|lesser|greater|dark)\b/i.test(blob);
}

export function artificerCraftReserve(level) {
  return ARTIFICER_CRAFT_RESERVE[clampLevel(level)] || 0;
}

export function artificerInfusionsPerDay(level) {
  return { ...(ARTIFICER_INFUSIONS[clampLevel(level)] || {}) };
}

export function artificerInfusionProgression() {
  const progression = {};
  for (let level = 1; level <= 20; level++) {
    progression[level] = { spellsPerDay: artificerInfusionsPerDay(level) };
  }
  return progression;
}

export function warlockInvocationProgression() {
  const progression = {};
  for (let level = 1; level <= 20; level++) {
    const known = warlockInvocationsKnown(level);
    const maxLevel = warlockMaxInvocationLevel(level);
    progression[level] = {
      spellsKnown: maxLevel > 0 ? { [maxLevel]: known } : {},
      spellsPerDay: {},
    };
  }
  return progression;
}

export function essentiaCapacity(characterLevel) {
  const lvl = Math.max(1, Math.floor(Number(characterLevel) || 1));
  if (lvl >= 18) return 4;
  if (lvl >= 12) return 3;
  if (lvl >= 6) return 2;
  return 1;
}

function meldTable(kind) {
  if (kind === "incarnate") return INCARNATE_TABLE;
  if (kind === "soulborn") return SOULBORN_TABLE;
  if (kind === "totemist") return TOTEMIST_TABLE;
  return null;
}

export function meldshaperProfile(kind, classLevel, { conScore = 10, characterLevel = classLevel } = {}) {
  const table = meldTable(kind);
  const lvl = clampLevel(classLevel);
  if (!table || !lvl) return null;
  const row = table[lvl];
  const con = Math.floor(Number(conScore) || 10);
  const conLimit = Math.max(0, con - 10);
  const meldCap = Math.min(row.melds, conLimit);
  const meldshaperLevel = kind === "soulborn" ? Math.floor(lvl / 2) : lvl;
  const ability = kind === "incarnate" ? "wis" : kind === "soulborn" ? "cha" : "con";
  return {
    kind,
    classLevel: lvl,
    meldshaperLevel,
    soulmelds: row.melds,
    soulmeldLimit: meldCap,
    essentia: row.essentia,
    binds: row.binds,
    capacity: essentiaCapacity(characterLevel),
    ability,
    chakras: unlockedChakras(kind, lvl),
  };
}

export function unlockedChakras(kind, classLevel) {
  const lvl = clampLevel(classLevel);
  const rows = CHAKRA_UNLOCKS[kind] || [];
  const out = [];
  for (const row of rows) {
    if (lvl >= row.level) out.push(...row.chakras);
  }
  return out;
}

const ALIGNMENT_LABELS = Object.freeze({
  lg: "lawful good",
  ng: "neutral good",
  cg: "chaotic good",
  ln: "lawful neutral",
  tn: "true neutral",
  cn: "chaotic neutral",
  le: "lawful evil",
  ne: "neutral evil",
  ce: "chaotic evil",
});

export function alignmentAllowsSoulmeld(entryAlignment, actorAlignment = "") {
  const needed = String(entryAlignment || "").trim().toLowerCase();
  if (!needed) return true;
  const raw = String(actorAlignment || "").trim().toLowerCase();
  if (!raw) return true;
  const label = ALIGNMENT_LABELS[raw] || raw;
  return new RegExp(`\\b${needed}\\b`).test(label);
}

export function soulmeldsForClass(kind, alignment = "") {
  const list = importedSoulmeldCatalog()[kind] || [];
  return list.filter((entry) => alignmentAllowsSoulmeld(entry.alignment, alignment));
}

export function findSoulmeld(kind, name) {
  const key = String(name || "").trim().toLowerCase();
  return (importedSoulmeldCatalog()[kind] || []).find((entry) => entry.name.toLowerCase() === key) || null;
}

export function registerImportedSoulmeldDocuments(docs) {
  const catalog = emptySoulmeldCatalog();
  let added = 0;
  const entries = (docs || []).map((doc) => [doc, soulmeldFromDocument(doc)]).filter(([, e]) => e);
  // When real soulmeld entries exist, skip features that merely mention soulmelds.
  const strict = entries.some(([doc]) => soulmeldHeader(doc, "Chakras?"));
  for (const [doc, entry] of entries) {
    if (strict && !entry.chakras.length) continue;
    if (typeof doc.system?.description === "string" && doc.system.description) soulmeldTexts.set(entry.name.toLowerCase(), doc.system.description);
    for (const kind of entry.kinds) {
      if (!catalog[kind]) continue;
      if (catalog[kind].some((row) => row.name.toLowerCase() === entry.name.toLowerCase())) continue;
      catalog[kind].push(meld(entry.name, entry.chakras, entry.alignment));
      added += 1;
    }
  }
  CTSDND35.importedSoulmelds = catalog;
  return added;
}

export async function registerImportedSoulmelds() {
  const { getCompendiumItemDocuments } = await import("./compendium-packs.mjs");
  const { mergeChoiceListsWithWorld } = await import("./spell-list.mjs");
  const packDocs = await getCompendiumItemDocuments(game.packs, { itemType: "feature" });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "feature" || doc?.system?.featureType === "soulmeld");
  return registerImportedSoulmeldDocuments(mergeChoiceListsWithWorld(packDocs, worldDocs));
}

let soulmeldLoad = null;
let soulmeldWaiting = null;

/**
 * Finding soulmelds means reading every feature's description, so wait until
 * an actor actually has meldshaper levels before downloading them.
 */
export function deferImportedSoulmelds() {
  soulmeldWaiting ??= new Set();
}

function requestImportedSoulmelds(actor) {
  if (!soulmeldWaiting) return;
  soulmeldWaiting.add(actor);
  soulmeldLoad ??= registerImportedSoulmelds()
    .catch((err) => {
      console.warn("CTS 3.5e SRD | Unable to load imported soulmelds.", err);
      return 0;
    })
    .then((added) => {
      const actors = [...soulmeldWaiting];
      soulmeldWaiting = null;
      if (!added) return;
      for (const waiting of actors) {
        waiting.prepareData?.();
        if (waiting._sheet?.rendered) waiting._sheet.render(false);
      }
    });
}

export function warlockInvocationPickGain(fromLevel, toLevel) {
  return Math.max(0, warlockInvocationsKnown(toLevel) - warlockInvocationsKnown(fromLevel));
}

export function invocationChoiceData(doc, className = "Warlock") {
  const parsed = parseInvocationLabel(doc?.name);
  if (!parsed && !isInvocationFeature(doc)) return null;
  const level = parsed?.level || Math.max(1, Math.floor(Number(doc?.system?.spellLevel) || 1));
  return {
    uuid: doc.uuid,
    name: doc.name,
    source: doc.system?.source || "",
    spellLevel: level,
    classLevels: `${className} ${level}`,
    invocation: true,
    grade: parsed?.grade || "",
    description: typeof doc.system?.description === "string" ? doc.system.description : "",
  };
}

export function infusionItemData({ name, level = 1, uuid = "", description = "" } = {}) {
  return {
    name: String(name || "Infusion").trim() || "Infusion",
    type: "spell",
    img: "icons/svg/explosion.svg",
    system: {
      description: description || `<p>Artificer infusion.</p>`,
      source: "Artificer",
      spellLevel: Math.max(1, Math.min(6, Math.floor(Number(level) || 1))),
      classLevels: `Artificer ${Math.max(1, Math.min(6, Math.floor(Number(level) || 1)))}`,
      school: "infusion",
      casterClass: "Artificer",
      components: { verbal: false, somatic: false, material: false },
      uuidHint: uuid || "",
    },
  };
}

export function soulmeldSaveDc({ essentia = 0, abilityMod = 0 } = {}) {
  return 10 + Math.max(0, Math.floor(Number(essentia) || 0)) + Math.floor(Number(abilityMod) || 0);
}

function progressionLooksEmpty(progression) {
  if (!progression || typeof progression !== "object") return true;
  return Object.keys(progression).length === 0;
}

/**
 * Fill missing special-class spellcasting and requirement data on a class system object.
 * Safe to call repeatedly. Does not overwrite a progression table that is already present,
 * except when a warlock was imported as a non-caster.
 */
export function hydrateSpecialClassSystem(name, system = {}) {
  const kind = specialClassKind(name);
  if (!kind || !system || typeof system !== "object") return system;
  system.spellcasting ??= {};
  const sc = system.spellcasting;

  if (kind === "warlock" || kind === "dragonfire") {
    sc.type = "invocation";
    sc.ability = sc.ability || "cha";
    sc.spellLists = sc.spellLists || (kind === "warlock" ? "Warlock" : "Dragonfire Adept");
    if (progressionLooksEmpty(sc.progression)) sc.progression = warlockInvocationProgression();
    if (kind === "warlock") {
      const align = String(system.requirements?.req_alignment || "").trim().toLowerCase();
      if (!align || align === "chaotic, evil" || align === "chaotic,evil") {
        system.requirements ??= {};
        system.requirements.req_alignment = "any";
      }
    }
  }

  if (kind === "artificer") {
    sc.type = "infusion";
    sc.ability = sc.ability || "int";
    sc.spellLists = sc.spellLists || "Artificer";
    if (progressionLooksEmpty(sc.progression)) sc.progression = artificerInfusionProgression();
  }

  if (kind === "incarnate" || kind === "soulborn" || kind === "totemist") {
    sc.type = "incarnum";
    sc.ability = kind === "incarnate" ? "wis" : kind === "soulborn" ? "cha" : "con";
    sc.spellLists = sc.spellLists || name;
  }

  return system;
}

export function preparationForSpecialClass(name, type = "") {
  const kind = specialClassKind(name);
  const casting = String(type || "").toLowerCase();
  if (kind === "warlock" || kind === "dragonfire" || casting === "invocation") return "invocation";
  if (kind === "artificer" || casting === "infusion") return "infusion";
  if (isMeldshaperClass(name) || casting === "incarnum") return "incarnum";
  return "";
}

export function invocationSpellItemData(source, className = "Warlock") {
  const parsed = parseInvocationLabel(source?.name) || { level: Number(source?.system?.spellLevel) || 1, grade: "least" };
  const description = source?.system?.description || source?.description || "";
  return {
    name: source?.name || "Invocation",
    type: "spell",
    img: source?.img || "icons/svg/daze.svg",
    system: {
      description,
      source: source?.system?.source || "",
      spellLevel: parsed.level,
      classLevels: `${className} ${parsed.level}`,
      school: "invocation",
      casterClass: className,
      components: { verbal: false, somatic: true, material: false },
      save: source?.system?.save || {},
      range: source?.system?.range || { value: "" },
    },
  };
}

export function classLevelsForSpecialClasses(actor) {
  const levels = {
    warlock: 0, artificer: 0, incarnate: 0, soulborn: 0, totemist: 0, dragonfire: 0,
    crusader: 0, swordsage: 0, warblade: 0, binder: 0, shadowcaster: 0, truenamer: 0,
  };
  for (const item of actor?.items || []) {
    if (item?.type !== "class") continue;
    const kind = specialClassKind(item.name);
    if (!kind) continue;
    levels[kind] += Math.max(0, Math.floor(Number(item.system?.level) || 0));
  }
  return levels;
}

export function shapedSoulmelds(actorSystem = {}) {
  const rows = actorSystem?.incarnum?.shaped;
  return Array.isArray(rows) ? rows : [];
}

export function essentiaInvested(shaped = []) {
  return shaped.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row?.essentia) || 0)), 0);
}

export function buildSpecialClassState(actor, systemData = {}) {
  const levels = classLevelsForSpecialClasses(actor);
  const characterLevel = Math.max(
    0,
    Math.floor(Number(systemData.details?.level?.value) || 0),
    Object.values(levels).reduce((sum, n) => sum + n, 0),
  );
  const alignment = String(systemData.details?.alignment || "");
  const state = {
    warlock: null,
    artificer: null,
    meldshapers: [],
    martialAdepts: [],
    pactMagic: [],
    essentiaPool: 0,
    essentiaCapacity: essentiaCapacity(characterLevel || 1),
  };

  if (levels.warlock > 0) {
    const stored = systemData.spellcasting?.warlock || {};
    state.warlock = {
      level: levels.warlock,
      invocationsKnown: warlockInvocationsKnown(levels.warlock),
      maxGrade: warlockMaxInvocationGrade(levels.warlock),
      maxLevel: warlockMaxInvocationLevel(levels.warlock),
      blast: warlockEldritchBlast(levels.warlock),
      dr: warlockDamageReduction(levels.warlock),
      energyResist: warlockEnergyResistance(levels.warlock),
      energyTypes: Array.isArray(stored.energyTypes) ? stored.energyTypes.slice(0, 2) : [],
      resilience: warlockFiendishResilience(levels.warlock),
      resilienceUsed: stored.resilienceUsed === true,
      detectMagic: levels.warlock >= 2,
      deceiveItem: levels.warlock >= 4,
      divine: stored.divine === true,
    };
  }

  if (levels.artificer > 0) {
    const stored = systemData.spellcasting?.craftReserve || {};
    const max = artificerCraftReserve(levels.artificer);
    const current = Number(stored.level) === levels.artificer
      ? Math.max(0, Math.floor(Number(stored.current) || 0))
      : max;
    state.artificer = {
      level: levels.artificer,
      craftReserveMax: max,
      craftReserve: Math.min(max + Math.max(0, Math.floor(Number(systemData.rules?.subsystems?.art?.retained) || 0)), current),
      infusions: artificerInfusionsPerDay(levels.artificer),
      itemCasterLevel: levels.artificer + 2,
    };
  }

  const conScore = systemData.abilities?.con?.effective ?? systemData.abilities?.con?.value ?? 10;
  for (const kind of ["incarnate", "soulborn", "totemist"]) {
    if (!levels[kind]) continue;
    requestImportedSoulmelds(actor);
    const profile = meldshaperProfile(kind, levels[kind], { conScore, characterLevel: characterLevel || levels[kind] });
    if (!profile) continue;
    state.meldshapers.push({
      ...profile,
      className: kind[0].toUpperCase() + kind.slice(1),
      soulmeldChoices: soulmeldsForClass(kind, alignment),
    });
    state.essentiaPool += profile.essentia;
  }

  const shaped = shapedSoulmelds(systemData);
  state.shaped = shaped;
  state.essentiaInvested = essentiaInvested(shaped);
  state.essentiaFree = Math.max(0, state.essentiaPool - state.essentiaInvested);

  const storedSpecial = systemData.specialClasses || {};
  for (const kind of ["crusader", "swordsage", "warblade"]) {
    if (!levels[kind]) continue;
    const stored = storedSpecial[kind] || {};
    state.martialAdepts.push({
      kind,
      className: kind[0].toUpperCase() + kind.slice(1),
      level: levels[kind],
      maneuversKnown: Array.isArray(stored.maneuversKnown) ? stored.maneuversKnown : [],
      maneuversReadied: Array.isArray(stored.maneuversReadied) ? stored.maneuversReadied : [],
      maneuversExpended: Array.isArray(stored.maneuversExpended) ? stored.maneuversExpended : [],
      stancesKnown: Array.isArray(stored.stancesKnown) ? stored.stancesKnown : [],
    });
  }
  for (const kind of ["binder", "shadowcaster", "truenamer"]) {
    if (!levels[kind]) continue;
    const stored = storedSpecial[kind] || {};
    state.pactMagic.push({
      kind,
      className: kind[0].toUpperCase() + kind.slice(1),
      level: levels[kind],
      known: Array.isArray(stored.known) ? stored.known : [],
      active: Array.isArray(stored.active) ? stored.active : [],
    });
  }
  return state;
}

export function applySpecialClassDefenses(systemData, special) {
  if (!special?.warlock) return;
  const dr = special.warlock.dr;
  if (dr > 0) {
    systemData.attributes.dr ??= [];
    const already = systemData.attributes.dr.some((row) => String(row?.bypass || "").toLowerCase() === "cold iron" && Number(row?.amount) >= dr);
    if (!already) systemData.attributes.dr.push({ amount: dr, bypass: "cold iron", source: "Warlock" });
  }
  const resist = special.warlock.energyResist;
  if (resist > 0) {
    systemData.attributes.energy ??= { resist: {}, immune: {} };
    systemData.attributes.energy.resist ??= {};
    for (const type of special.warlock.energyTypes || []) {
      const key = String(type || "").toLowerCase();
      if (!key) continue;
      const current = Math.max(0, Math.floor(Number(systemData.attributes.energy.resist[key]) || 0));
      systemData.attributes.energy.resist[key] = Math.max(current, resist);
    }
  }
}

