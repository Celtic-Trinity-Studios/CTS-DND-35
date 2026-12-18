/**
 * Pure view-model helpers for dynamic per-class tabs and header class/level
 * summaries on the character sheet.
 */

import {
  normalizeAbilityKey,
  resolveClassCombatProgression,
  slugifyClassKey,
} from "./combat-rules.mjs";
import { CTSDND35 } from "./config.mjs";
import { getClassFeatureGrants, normalizeClassSkillKeys } from "./progression-rules.mjs";

const BAB_RATE_LABELS = {
  high: "High (1/lvl)",
  med: "Medium (3/4)",
  low: "Low (1/2)",
};

const SAVE_RATE_LABELS = {
  high: "Good",
  low: "Poor",
};

/**
 * Stable primary tab identifier for an embedded class item.
 * @param {string} itemId
 * @returns {string}
 */
export function classTabId(itemId) {
  return `class-${String(itemId ?? "").trim()}`;
}

function pickClassIcon(spellType) {
  const t = String(spellType || "").toLowerCase();
  if (t.includes("arcane")) return "fas fa-hat-wizard";
  if (t.includes("divine")) return "fas fa-sun";
  if (t.includes("psionic")) return "fas fa-brain";
  if (t && t !== "none") return "fas fa-magic";
  return "fas fa-shield-alt";
}

function fallbackClassSkills(rawClassSkills) {
  const parts = Array.isArray(rawClassSkills)
    ? rawClassSkills
    : String(rawClassSkills ?? "").split(/,|;/);
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const label = String(part ?? "").replace(/\s+/g, " ").trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key: "", label });
  }
  return out;
}

function groupUpcomingFeatures(grants) {
  const byLevel = new Map();
  for (const grant of grants || []) {
    const lvl = Math.max(0, Math.floor(Number(grant?.level) || 0));
    const name = String(grant?.name || "").trim();
    if (!lvl || !name) continue;
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    const bucket = byLevel.get(lvl);
    if (!bucket.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
      bucket.push(name);
    }
  }
  return [...byLevel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, names]) => ({ level, names, summary: names.join(", ") }));
}

function findSpellcastingSummary(summaryRows, className, classKey) {
  const lowerName = className.toLowerCase();
  return (Array.isArray(summaryRows) ? summaryRows : []).find((row) => {
    if (!row || row.key === "combined") return false;
    if (row.key && classKey && row.key === classKey) return true;
    return String(row.className || "").trim().toLowerCase() === lowerName;
  }) || null;
}

/**
 * Build sorted view-model entries for each class item on an actor.
 * @param {{
 *   classes?: object[],
 *   features?: object[],
 *   spellcastingSummary?: object[],
 *   config?: typeof CTSDND35,
 * }} [options]
 * @returns {object[]}
 */
export function buildClassTabEntries({
  classes = [],
  features = [],
  spellcastingSummary = [],
  config = CTSDND35,
} = {}) {
  const safeClasses = Array.isArray(classes) ? classes : [];
  const safeFeatures = Array.isArray(features) ? features : [];
  const skillsCatalog = config?.skills || CTSDND35.skills;
  const babTables = config?.babProgression || CTSDND35.babProgression;
  const saveTables = config?.saveProgression || CTSDND35.saveProgression;

  const entries = safeClasses.map((cls) => {
    const sys = cls?.system || {};
    const id = String(cls?._id ?? cls?.id ?? "").trim();
    const name = String(cls?.name || "Class").trim() || "Class";
    const lowerName = name.toLowerCase();
    const level = Math.max(0, Math.floor(Number(sys.level) || 0));
    const hitDie = String(sys.hitDie || "d8").trim() || "d8";
    const rawSkillRanks = sys.skillRanksPerLevel;
    const skillRanksPerLevel = rawSkillRanks === "" || rawSkillRanks === null || rawSkillRanks === undefined
      ? 2
      : Math.max(0, Math.floor(Number(rawSkillRanks) || 0));
    const source = String(sys.source || "").trim();

    const progression = resolveClassCombatProgression(name, sys);
    const levelIdx = level > 0 ? Math.min(level, 20) - 1 : -1;
    const bab = levelIdx >= 0 ? (babTables[progression.bab]?.[levelIdx] ?? 0) : 0;
    const fort = levelIdx >= 0 ? (saveTables[progression.saves.fort]?.[levelIdx] ?? 0) : 0;
    const ref = levelIdx >= 0 ? (saveTables[progression.saves.ref]?.[levelIdx] ?? 0) : 0;
    const will = levelIdx >= 0 ? (saveTables[progression.saves.will]?.[levelIdx] ?? 0) : 0;

    // Embedded feature items belonging to this class
    const ownedFeatures = safeFeatures
      .filter((feat) => {
        const fSys = feat?.system || {};
        const classSource = String(fSys.classSource || "").trim().toLowerCase();
        if (classSource) return classSource === lowerName;
        const featType = String(fSys.featureType || "").trim().toLowerCase();
        const featSource = String(fSys.source || "").trim().toLowerCase();
        return featType === "class" && featSource === lowerName;
      })
      .map((feat) => ({
        _id: String(feat._id ?? feat.id ?? ""),
        name: String(feat.name || "Feature").trim() || "Feature",
        img: feat.img || "icons/svg/book.svg",
      }));

    const ownedNames = new Set(ownedFeatures.map((f) => f.name.toLowerCase()));
    const unlockedGrants = getClassFeatureGrants(sys, 0, level).filter(
      (grant) => !ownedNames.has(String(grant.name || "").trim().toLowerCase()),
    );
    const upcomingFeatures = groupUpcomingFeatures(getClassFeatureGrants(sys, level, 20));

    // Class skills
    const normalizedKeys = normalizeClassSkillKeys(sys.classSkills, skillsCatalog);
    const classSkills = normalizedKeys.length
      ? normalizedKeys
          .map((key) => ({ key, label: skillsCatalog[key]?.label || key }))
          .sort((a, b) => a.label.localeCompare(b.label))
      : fallbackClassSkills(sys.classSkills);

    // Spellcasting info
    const rawSpellType = String(sys.spellcasting?.type || "").trim();
    const classKey = slugifyClassKey(name) || "class";
    const summaryRow = findSpellcastingSummary(spellcastingSummary, name, classKey);
    const hasSpellType = rawSpellType.length > 0 && rawSpellType.toLowerCase() !== "none";
    let spellcasting = null;
    if (hasSpellType || summaryRow) {
      const ability = summaryRow?.ability || normalizeAbilityKey(sys.spellcasting?.ability) || progression.ability || "";
      const type = summaryRow?.type || (hasSpellType ? rawSpellType : "") || "spellcaster";
      const customSpells = Array.isArray(sys.spellcasting?.customSpells) ? sys.spellcasting.customSpells : [];
      spellcasting = {
        key: summaryRow?.key || classKey,
        type,
        ability,
        abilityLabel: ability ? ability.toUpperCase() : "",
        abilityMod: summaryRow?.abilityMod ?? null,
        casterLevel: summaryRow?.casterLevel ?? level,
        preparation: summaryRow?.preparation || "",
        perDay: Array.isArray(summaryRow?.perDay) ? summaryRow.perDay : [],
        spellLists: String(sys.spellcasting?.spellLists || "").trim(),
        customSpellCount: customSpells.length,
      };
    }

    const rawAlign = String(sys.requirements?.req_alignment || "").trim();
    const alignmentReq = rawAlign && !/^none$/i.test(rawAlign) ? rawAlign : "";

    const rawDescription = typeof sys.description === "object"
      ? String(sys.description?.value ?? "")
      : String(sys.description ?? "");
    const hasDescription = rawDescription.trim().length > 0;
    const hasFeatures = ownedFeatures.length > 0 || unlockedGrants.length > 0;

    return {
      id,
      tabId: classTabId(id),
      name,
      img: cls?.img || "icons/svg/book.svg",
      icon: pickClassIcon(spellcasting?.type || rawSpellType),
      level,
      hitDie,
      skillRanksPerLevel,
      source,
      alignmentReq,
      bab,
      babRate: progression.bab,
      babLabel: BAB_RATE_LABELS[progression.bab] || BAB_RATE_LABELS.med,
      fort,
      fortLabel: SAVE_RATE_LABELS[progression.saves.fort] || SAVE_RATE_LABELS.low,
      ref,
      refLabel: SAVE_RATE_LABELS[progression.saves.ref] || SAVE_RATE_LABELS.low,
      will,
      willLabel: SAVE_RATE_LABELS[progression.saves.will] || SAVE_RATE_LABELS.low,
      progressionFromCore: Boolean(progression.fromCore),
      ownedFeatures,
      unlockedGrants,
      upcomingFeatures,
      hasFeatures,
      classSkills,
      spellcasting,
      rawDescription,
      enrichedDescription: "",
      hasDescription,
      openDescriptionByDefault: hasDescription && !hasFeatures && classSkills.length === 0,
    };
  });

  entries.sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id);
  });

  return entries;
}

/**
 * Format a compact single-line summary of class levels, e.g. "Fighter 4 / Rogue 2".
 * @param {Array<{ name?: string, level?: number }>} classTabs
 * @returns {string}
 */
export function formatClassLevelSummary(classTabs) {
  if (!Array.isArray(classTabs) || !classTabs.length) return "";
  return classTabs
    .map((entry) => `${String(entry?.name || "Class").trim() || "Class"} ${Math.max(0, Math.floor(Number(entry?.level) || 0))}`)
    .join(" / ");
}
