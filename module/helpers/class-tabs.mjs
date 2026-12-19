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
import { classHasDomainSpellSlots, collectDomainSpellRows, getDomainAllowanceForClass, isDomainItem, resolveDomainData } from "./domains.mjs";
import { getClassFeatureGrants, normalizeClassSkillKeys } from "./progression-rules.mjs";
import { isVariantClass } from "./srd-variant-classes.mjs";
import { preparationForClass } from "./table-combat.mjs";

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
 *   spells?: object[],
 *   spellcastingSummary?: object[],
 *   config?: typeof CTSDND35,
 * }} [options]
 * @returns {object[]}
 */
export function buildClassTabEntries({
  classes = [],
  features = [],
  spells = [],
  spellcastingSummary = [],
  config = CTSDND35,
} = {}) {
  const safeClasses = Array.isArray(classes) ? classes : [];
  const safeFeatures = Array.isArray(features) ? features : [];
  const safeSpells = Array.isArray(spells) ? spells : [];
  const skillsCatalog = config?.skills || CTSDND35.skills;
  const schoolsCatalog = config?.spellSchools || CTSDND35.spellSchools || {};
  const babTables = config?.babProgression || CTSDND35.babProgression;
  const saveTables = config?.saveProgression || CTSDND35.saveProgression;

  const casterClassCount = safeClasses.reduce((count, cls) => {
    const raw = String(cls?.system?.spellcasting?.type || "").trim();
    const clsName = String(cls?.name || "").trim();
    const clsKey = slugifyClassKey(clsName) || "class";
    const hasType = raw.length > 0 && raw.toLowerCase() !== "none";
    const hasRow = Boolean(findSpellcastingSummary(spellcastingSummary, clsName, clsKey));
    return count + (hasType || hasRow ? 1 : 0);
  }, 0);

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
    const domainAllowance = getDomainAllowanceForClass(cls, level);
    const hasDomainSlots = classHasDomainSpellSlots(cls);
    const ownedFeatures = safeFeatures
      .filter((feat) => {
        if (isDomainItem(feat)) return false;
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

    const ownedDomains = domainAllowance > 0
      ? safeFeatures
          .filter(isDomainItem)
          .map((dom) => {
            const data = resolveDomainData(dom, skillsCatalog);
            return {
              _id: String(dom._id ?? dom.id ?? ""),
              name: String(dom.name || "Domain").trim() || "Domain",
              img: dom.img || "icons/svg/aura.svg",
              grantedPower: data.grantedPower,
              domainSpells: data.domainSpells,
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name))
      : [];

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
      const resolvedKey = summaryRow?.key || classKey;
      const ability = summaryRow?.ability || normalizeAbilityKey(sys.spellcasting?.ability) || progression.ability || "";
      const type = summaryRow?.type || (hasSpellType ? rawSpellType : "") || "spellcaster";
      const preparation = summaryRow?.preparation || preparationForClass(name, type) || "";
      const isPrepared = preparation === "prepared";
      const isSpontaneous = preparation === "spontaneous";
      const customSpells = Array.isArray(sys.spellcasting?.customSpells) ? sys.spellcasting.customSpells : [];
      const rawPerDay = Array.isArray(summaryRow?.perDay) ? summaryRow.perDay : [];

      const matchingSpells = safeSpells.filter((spell) => {
        const sSys = spell?.system || {};
        const derived = sSys.derived || {};
        const dKey = String(derived.classKey || "").trim();
        if (dKey && dKey !== "combined") return dKey === resolvedKey;
        const explicit = String(sSys.casterClass || "").trim();
        if (explicit) {
          return slugifyClassKey(explicit) === resolvedKey || explicit.toLowerCase() === lowerName;
        }
        return casterClassCount <= 1;
      });

      const preparedByLevel = new Map();
      const grouped = new Map();
      let totalPrepared = 0;

      for (const spell of matchingSpells) {
        const sSys = spell?.system || {};
        const derived = sSys.derived || {};
        const spellLevel = Math.max(0, Math.floor(Number(sSys.spellLevel) || 0));
        const slotLevel = Math.max(0, Math.floor(Number(derived.slotLevel ?? spellLevel) || 0));
        const rawPrep = derived.prepared ?? sSys.prepared;
        const prepared = rawPrep === true || rawPrep === "true"
          ? 1
          : Math.max(0, Math.floor(Number(rawPrep) || 0));
        if (prepared > 0) {
          preparedByLevel.set(slotLevel, (preparedByLevel.get(slotLevel) || 0) + prepared);
          totalPrepared += prepared;
        }
        const schoolRaw = String(sSys.school || "").trim();
        const school = schoolsCatalog[schoolRaw.toLowerCase()] || schoolRaw;
        const dc = derived.dc != null ? Math.floor(Number(derived.dc)) : null;
        const entry = {
          _id: String(spell?._id ?? spell?.id ?? ""),
          name: String(spell?.name || "Spell").trim() || "Spell",
          img: spell?.img || "icons/svg/daze.svg",
          level: spellLevel,
          slotLevel,
          hasMetamagicSlot: slotLevel !== spellLevel,
          school,
          dc,
          prepared,
          hasPrepared: prepared > 0,
          forbiddenSchool: Boolean(derived.forbiddenSchool),
        };
        if (!grouped.has(spellLevel)) grouped.set(spellLevel, []);
        grouped.get(spellLevel).push(entry);
      }

      const perDay = rawPerDay.map((slot) => {
        const lvl = Math.max(0, Math.floor(Number(slot?.level) || 0));
        const total = Math.max(0, Math.floor(Number(slot?.total) || 0));
        const preparedCount = preparedByLevel.get(lvl) || 0;
        return {
          ...slot,
          preparedCount,
          overPrepared: isPrepared && total > 0 && preparedCount > total,
        };
      });

      const slotMap = new Map(perDay.map((s) => [Math.max(0, Math.floor(Number(s.level) || 0)), s]));
      const spellGroups = [...grouped.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([lvl, list]) => {
          list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
          for (const entry of list) {
            const entrySlot = slotMap.get(entry.slotLevel);
            const maxForSlot = Math.max(0, Math.floor(Number(entrySlot?.total) || 0));
            const prepForSlot = preparedByLevel.get(entry.slotLevel) || 0;
            entry.canPrepareMore = !isPrepared || prepForSlot < maxForSlot;
            entry.preparePlusTitle = !isPrepared
              ? ""
              : maxForSlot <= 0
                ? `No level ${entry.slotLevel} slots available at this class level`
                : prepForSlot >= maxForSlot
                  ? `All ${maxForSlot} level ${entry.slotLevel} slot${maxForSlot === 1 ? "" : "s"} prepared`
                  : "Prepare (memorize) one copy";
          }
          const slotRow = slotMap.get(lvl);
          const slotTotal = Math.max(0, Math.floor(Number(slotRow?.total) || 0));
          const preparedTotal = preparedByLevel.get(lvl) || 0;
          return {
            level: lvl,
            label: lvl === 0 ? "Level 0 (Cantrips / Orisons)" : `Level ${lvl}`,
            preparedTotal,
            slotTotal,
            hasSlots: slotTotal > 0,
            overPrepared: isPrepared && slotTotal > 0 && preparedTotal > slotTotal,
            dc: slotRow?.dc ?? null,
            spells: list,
          };
        });

      const isWizard = lowerName === "wizard" || lowerName.startsWith("wizard ");
      const spellsHeading = isPrepared
        ? (isWizard ? "Spellbook & Preparation" : "Prepared Spells")
        : isSpontaneous
          ? "Spells Known"
          : "Spells";

      spellcasting = {
        key: resolvedKey,
        type,
        ability,
        abilityLabel: ability ? ability.toUpperCase() : "",
        abilityMod: summaryRow?.abilityMod ?? null,
        casterLevel: summaryRow?.casterLevel ?? level,
        preparation,
        isPrepared,
        isSpontaneous,
        perDay,
        spellLists: String(sys.spellcasting?.spellLists || "").trim(),
        customSpellCount: customSpells.length,
        spellsHeading,
        spellGroups,
        spellCount: matchingSpells.length,
        hasSpells: matchingSpells.length > 0,
        totalPrepared,
      };
    }

    const rawAlign = String(sys.requirements?.req_alignment || "").trim();
    const alignmentReq = rawAlign && !/^none$/i.test(rawAlign) ? rawAlign : "";

    const rawDescription = typeof sys.description === "object"
      ? String(sys.description?.value ?? "")
      : String(sys.description ?? "");
    const hasDescription = rawDescription.trim().length > 0;
    const hasFeatures = ownedFeatures.length > 0 || unlockedGrants.length > 0;
    const variantOf = String(sys.variantOf || "").trim();
    const isVariant = isVariantClass(cls);
    const maxCastableLevel = spellcasting?.perDay?.reduce(
      (m, s) => (Number(s.total) > 0 || Number(s.base) > 0 ? Math.max(m, Number(s.level) || 0) : m),
      0
    ) ?? 0;
    const domainSpellRows = ownedDomains.length > 0 && maxCastableLevel > 0
      ? collectDomainSpellRows(
          ownedDomains.map((d) => ({ name: d.name, system: { grantedPower: d.grantedPower, domainSpells: d.domainSpells } })),
          maxCastableLevel
        )
      : [];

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
      isVariant,
      variantOf,
      domainAllowance,
      hasDomainSlots,
      ownedDomains,
      domainSpellRows,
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
