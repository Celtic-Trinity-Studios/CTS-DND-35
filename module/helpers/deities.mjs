/**
 * Deity catalog helpers for character creation and the actor sheet.
 */

import { CTSDND35 } from "./config.mjs";
import { DEITY_CATALOG } from "./deities-data.mjs";

export const DEITY_CUSTOM_VALUE = "__custom__";

export const DEITY_SETTING_ORDER = [
  "core",
  "forgotten-realms",
  "eberron",
  "dragonlance",
  "greyhawk",
  "dark-sun",
  "ghostwalk",
  "historical",
  "racial",
  "other",
];

export const DEITY_SETTING_LABELS = {
  core: "Core",
  "forgotten-realms": "Forgotten Realms",
  eberron: "Eberron",
  dragonlance: "Dragonlance",
  greyhawk: "Greyhawk",
  "dark-sun": "Dark Sun",
  ghostwalk: "Ghostwalk",
  historical: "Historical",
  racial: "Racial & planar",
  other: "Other",
};

export const DEITY_ALIGNMENT_ORDER = ["lg", "ng", "cg", "ln", "tn", "cn", "le", "ne", "ce"];

export const DEITY_SORT_CHOICES = [
  { key: "setting", label: "Setting" },
  { key: "alignment", label: "Alignment" },
  { key: "name", label: "Name" },
];

const ALIGNMENT_SHORT = {
  lg: "LG",
  ng: "NG",
  cg: "CG",
  ln: "LN",
  tn: "N",
  cn: "CN",
  le: "LE",
  ne: "NE",
  ce: "CE",
};

function normalizeKey(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function activeDeityCatalog() {
  const imported = Array.isArray(CTSDND35.importedDeities) ? CTSDND35.importedDeities : [];
  const seen = new Set(DEITY_CATALOG.map((deity) => deity.name.toLowerCase()));
  const extra = imported.filter((deity) => {
    const key = String(deity?.name || "").trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...DEITY_CATALOG, ...extra];
}

export function findDeity(name) {
  const key = normalizeKey(name);
  if (!key) return null;
  return activeDeityCatalog().find((deity) => deity.name.toLowerCase() === key) || null;
}

function parseDeityAlignments(text) {
  const raw = String(text || "").toLowerCase();
  const found = [];
  const pairs = [
    ["lawful good", "lg"], ["neutral good", "ng"], ["chaotic good", "cg"],
    ["lawful neutral", "ln"], ["true neutral", "tn"], ["chaotic neutral", "cn"],
    ["lawful evil", "le"], ["neutral evil", "ne"], ["chaotic evil", "ce"],
  ];
  for (const [label, key] of pairs) {
    if (raw.includes(label) && !found.includes(key)) found.push(key);
  }
  return found;
}

export function deityFromDocument(doc) {
  const featureType = String(doc?.system?.featureType || doc?.featureType || "").toLowerCase();
  if (featureType && featureType !== "deity") return null;
  if (!featureType && doc?.type && doc.type !== "feature") return null;
  const name = String(doc?.name || "").trim();
  if (!name) return null;
  const alignments = Array.isArray(doc?.system?.alignments)
    ? doc.system.alignments
    : parseDeityAlignments(doc?.system?.alignment || doc?.system?.description || "");
  const settings = Array.isArray(doc?.system?.settings) && doc.system.settings.length
    ? doc.system.settings
    : ["other"];
  return { name, alignments, settings };
}

export function registerImportedDeityDocuments(docs) {
  CTSDND35.importedDeities ??= [];
  const existing = new Set(activeDeityCatalog().map((deity) => deity.name.toLowerCase()));
  let added = 0;
  for (const doc of docs || []) {
    const deity = deityFromDocument(doc);
    if (!deity) continue;
    const key = deity.name.toLowerCase();
    if (existing.has(key)) continue;
    CTSDND35.importedDeities.push(deity);
    existing.add(key);
    added += 1;
  }
  return added;
}

export async function registerImportedDeities() {
  const { getCompendiumItemDocuments } = await import("./compendium-packs.mjs");
  const { mergeChoiceListsWithWorld } = await import("./spell-list.mjs");
  const isDeity = (doc) => String(doc?.system?.featureType || "").toLowerCase() === "deity";
  // Pick deities from the index so login never downloads every class feature.
  const packDocs = await getCompendiumItemDocuments(game.packs, {
    itemType: "feature",
    fields: ["system.featureType"],
    filter: isDeity,
    filterKey: "deity",
  });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "feature");
  const deities = mergeChoiceListsWithWorld(packDocs, worldDocs).filter(isDeity);
  return registerImportedDeityDocuments(deities);
}

export function deitySettingLabel(key) {
  return DEITY_SETTING_LABELS[key] || DEITY_SETTING_LABELS.other;
}

export function deityAlignmentLabel(key) {
  return CTSDND35.alignments[key] || "Unlisted";
}

export function formatDeityAlignments(deity) {
  const keys = Array.isArray(deity?.alignments) ? deity.alignments.filter(Boolean) : [];
  if (!keys.length) return "Unlisted";
  return keys.map((key) => ALIGNMENT_SHORT[key] || key.toUpperCase()).join("/");
}

export function formatDeitySettings(deity) {
  const keys = Array.isArray(deity?.settings) ? deity.settings.filter(Boolean) : [];
  if (!keys.length) return deitySettingLabel("other");
  return keys.map((key) => deitySettingLabel(key)).join(", ");
}

export function primaryDeitySetting(deity) {
  const keys = Array.isArray(deity?.settings) ? deity.settings : [];
  return DEITY_SETTING_ORDER.find((key) => keys.includes(key)) || "other";
}

export function primaryDeityAlignment(deity) {
  const keys = Array.isArray(deity?.alignments) ? deity.alignments : [];
  return DEITY_ALIGNMENT_ORDER.find((key) => keys.includes(key)) || "unknown";
}

function normalizeSettingFilter(value) {
  const key = String(value ?? "all");
  return key === "all" || DEITY_SETTING_LABELS[key] ? key : "all";
}

function normalizeAlignmentFilter(value) {
  const key = String(value ?? "all");
  if (key === "all" || key === "unknown") return key;
  return DEITY_ALIGNMENT_ORDER.includes(key) ? key : "all";
}

function normalizeSort(value) {
  const key = String(value ?? "setting");
  return DEITY_SORT_CHOICES.some((choice) => choice.key === key) ? key : "setting";
}

function deityMatchesFilters(deity, setting, alignment) {
  if (setting !== "all" && !(deity.settings || []).includes(setting)) return false;
  if (alignment === "unknown") return !(deity.alignments || []).length;
  if (alignment !== "all" && !(deity.alignments || []).includes(alignment)) return false;
  return true;
}

function optionLabel(deity, sort) {
  const alignments = formatDeityAlignments(deity);
  const settings = formatDeitySettings(deity);
  if (sort === "alignment") return `${deity.name} (${settings})`;
  if (sort === "setting") return `${deity.name} (${alignments})`;
  return `${deity.name} (${alignments}; ${settings})`;
}

function groupSettingKey(deity, settingFilter) {
  if (settingFilter !== "all" && (deity.settings || []).includes(settingFilter)) return settingFilter;
  return primaryDeitySetting(deity);
}

function groupAlignmentKey(deity, alignmentFilter) {
  if (alignmentFilter === "unknown") return "unknown";
  if (alignmentFilter !== "all" && (deity.alignments || []).includes(alignmentFilter)) return alignmentFilter;
  return primaryDeityAlignment(deity);
}

function compareDeities(a, b, sort, settingFilter, alignmentFilter) {
  if (sort === "setting") {
    const settingCmp = DEITY_SETTING_ORDER.indexOf(groupSettingKey(a, settingFilter)) - DEITY_SETTING_ORDER.indexOf(groupSettingKey(b, settingFilter));
    if (settingCmp) return settingCmp;
  } else if (sort === "alignment") {
    const alignA = groupAlignmentKey(a, alignmentFilter);
    const alignB = groupAlignmentKey(b, alignmentFilter);
    const orderA = alignA === "unknown" ? DEITY_ALIGNMENT_ORDER.length : DEITY_ALIGNMENT_ORDER.indexOf(alignA);
    const orderB = alignB === "unknown" ? DEITY_ALIGNMENT_ORDER.length : DEITY_ALIGNMENT_ORDER.indexOf(alignB);
    if (orderA !== orderB) return orderA - orderB;
  }
  return a.name.localeCompare(b.name);
}

function groupDeities(list, sort, settingFilter, alignmentFilter) {
  if (sort === "name") {
    return [{
      key: "all",
      label: "",
      options: list.map((deity) => ({
        value: deity.name,
        label: optionLabel(deity, sort),
        selected: false,
      })),
    }];
  }

  /** @type {Map<string, { key: string, label: string, options: object[] }>} */
  const groups = new Map();
  for (const deity of list) {
    const key = sort === "alignment" ? groupAlignmentKey(deity, alignmentFilter) : groupSettingKey(deity, settingFilter);
    const label = sort === "alignment"
      ? (key === "unknown" ? "Unlisted alignment" : deityAlignmentLabel(key))
      : deitySettingLabel(key);
    if (!groups.has(key)) groups.set(key, { key, label, options: [] });
    groups.get(key).options.push({
      value: deity.name,
      label: optionLabel(deity, sort),
      selected: false,
    });
  }
  return [...groups.values()];
}

/**
 * Build dropdown context for deity selection.
 * @param {object} [options]
 * @param {string} [options.current]
 * @param {string} [options.setting]
 * @param {string} [options.alignment]
 * @param {string} [options.sort]
 * @param {boolean} [options.customMode]
 * @param {boolean} [options.compact]
 * @param {boolean} [options.hideLabel]
 * @param {string} [options.label]
 * @param {boolean} [options.disabled]
 */
export function buildDeityPicker(options = {}) {
  const current = String(options.current ?? "").trim();
  const matched = findDeity(current);
  const customMode = options.customMode === true || (Boolean(current) && !matched);
  const setting = normalizeSettingFilter(options.setting);
  const alignment = normalizeAlignmentFilter(options.alignment);
  const sort = normalizeSort(options.sort);

  const catalog = activeDeityCatalog();
  let list = catalog.filter((deity) => deityMatchesFilters(deity, setting, alignment));
  if (matched && !list.some((deity) => deity.name === matched.name)) {
    list = [matched, ...list];
  }
  list = [...list].sort((a, b) => compareDeities(a, b, sort, setting, alignment));

  const groups = groupDeities(list, sort, setting, alignment);
  for (const group of groups) {
    for (const option of group.options) {
      option.selected = !customMode && matched?.name === option.value;
    }
  }

  const presentSettings = new Set(catalog.flatMap((deity) => deity.settings || []));
  const settingChoices = [
    { key: "all", label: "All settings", selected: setting === "all" },
    ...DEITY_SETTING_ORDER.filter((key) => presentSettings.has(key)).map((key) => ({
      key,
      label: deitySettingLabel(key),
      selected: setting === key,
    })),
  ];
  const alignmentChoices = [
    { key: "all", label: "All alignments", selected: alignment === "all" },
    ...DEITY_ALIGNMENT_ORDER.map((key) => ({
      key,
      label: deityAlignmentLabel(key),
      selected: alignment === key,
    })),
    { key: "unknown", label: "Unlisted alignment", selected: alignment === "unknown" },
  ];
  const sortChoices = DEITY_SORT_CHOICES.map((choice) => ({
    ...choice,
    selected: sort === choice.key,
  }));

  return {
    current,
    setting,
    alignment,
    sort,
    compact: options.compact === true,
    hideLabel: options.hideLabel === true,
    label: String(options.label || "Deity (optional)"),
    disabled: options.disabled === true,
    customMode,
    customSelected: customMode,
    showCustom: customMode,
    customValue: customMode ? current : "",
    selectedName: matched?.name || (customMode ? current : ""),
    detail: matched
      ? `${formatDeityAlignments(matched)} · ${formatDeitySettings(matched)}`
      : (customMode && current ? "Custom deity" : ""),
    groups,
    settingChoices,
    alignmentChoices,
    sortChoices,
    matchCount: list.length,
  };
}

export { DEITY_CATALOG };
