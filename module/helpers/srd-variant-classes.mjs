/**
 * Mechanics for variant classes after they are imported.
 * Full variant-class writeups are private table content and are not shipped.
 */

export const SRD_VARIANT_CLASSES = Object.freeze([
  { name: "Cloistered Cleric", variantOf: "Cleric" },
  { name: "Paladin of Freedom", variantOf: "Paladin" },
  { name: "Paladin of Slaughter", variantOf: "Paladin" },
  { name: "Paladin of Tyranny", variantOf: "Paladin" },
  { name: "Urban Ranger", variantOf: "Ranger" },
  { name: "Battle Sorcerer", variantOf: "Sorcerer" },
  { name: "Bardic Sage", variantOf: "Bard" },
  { name: "Divine Bard", variantOf: "Bard" },
  { name: "Savage Bard", variantOf: "Bard" },
  { name: "Thug", variantOf: "Fighter" },
  { name: "Martial Rogue", variantOf: "Rogue" },
  { name: "Wilderness Rogue", variantOf: "Rogue" },
  { name: "Martial Wizard", variantOf: "Wizard" },
  { name: "Domain Wizard", variantOf: "Wizard" },
  { name: "Totem Barbarian", variantOf: "Barbarian" },
  { name: "Druidic Avenger", variantOf: "Druid" },
]);

export const SRD_VARIANT_CLASS_NAMES = Object.freeze(
  new Set(SRD_VARIANT_CLASSES.map((c) => c.name.toLowerCase()))
);

/**
 * Return true if a class choice or Item document is a variant class.
 * @param {object} cls
 * @returns {boolean}
 */
export function isVariantClass(cls) {
  if (!cls) return false;
  if (cls.system?.isVariant === true || cls.isVariant === true) return true;
  const ct = String(cls.system?.classType ?? cls.classType ?? "").toLowerCase();
  return /\bvariant\b/.test(ct);
}

const SRD_VARIANT_PARENT_BY_NAME = new Map(
  SRD_VARIANT_CLASSES.map((entry) => [entry.name.toLowerCase(), entry.variantOf])
);

/**
 * Strip HTML from a class description for labeling checks.
 * @param {object|string|null|undefined} clsOrDescription
 * @returns {string}
 */
export function plainClassDescription(clsOrDescription) {
  const raw = typeof clsOrDescription === "string"
    ? clsOrDescription
    : (clsOrDescription?.system?.description ?? clsOrDescription?.description ?? "");
  return String(raw || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * True when the class name is exactly "{Base} Variant" with no subtitle
 * (dndtools' label for UA simple feature-swap pages).
 * @param {string} name
 * @returns {boolean}
 */
export function isBareNamedClassVariant(name) {
  const raw = String(name || "").trim();
  if (!raw || /Variant\s*:/i.test(raw)) return false;
  return /^.+\s+Variant$/i.test(raw);
}

/**
 * Generic dndtools labels like "Druid Variant" / "Fighter Variant".
 * These are not named variant classes (Druidic Avenger, Cloistered Cleric, …)
 * and should never appear as subclasses in the wizards.
 * @param {object} cls
 * @returns {boolean}
 */
export function isIncompleteClassVariantShell(cls) {
  if (!cls || !isBareNamedClassVariant(cls.name)) return false;
  const key = String(cls.name || "").trim().toLowerCase();
  if (SRD_VARIANT_CLASS_NAMES.has(key) || SRD_VARIANT_PARENT_BY_NAME.has(key)) return false;
  return true;
}

/**
 * Find the base class a variant belongs under.
 * Uses the stored parent, the known variant list, then the class name or rules text.
 * Generic bare "X Variant" labels are never treated as subclasses.
 * @param {string} name
 * @param {string} [description]
 * @returns {string}
 */
export function inferClassVariantParent(name, description = "") {
  const known = SRD_VARIANT_PARENT_BY_NAME.get(String(name || "").trim().toLowerCase());
  if (known) return known;
  // dndtools "Druid Variant" / "Fighter Variant" pages — never auto-nest.
  if (isBareNamedClassVariant(name)) return "";

  const plain = plainClassDescription(description);
  const described = plain.match(/\bvariant(?:\s+character)?\s+class\s+of\s+(?:the\s+)?([A-Za-z][A-Za-z'\/ -]{1,40})/i)
    || plain.match(/\bvariant\s+of\s+(?:the\s+)?([A-Za-z][A-Za-z'\/ -]{1,40})/i);
  if (described) {
    const parent = described[1].replace(/\s+(class|from|in|for)\b.*$/i, "").trim();
    if (parent) return parent;
  }

  const raw = String(name || "").trim();
  const variantName = raw.match(/^(.+?)\s+Variant(?:\s*:.*)?$/i);
  if (variantName) {
    const parent = variantName[1].trim();
    if (/^sorcerer\s*\/\s*wizard$/i.test(parent)) return "Wizard";
    return parent;
  }
  const labeled = raw.match(/^.+\s+\(variant\s+([^)]+)\)$/i);
  if (labeled) return labeled[1].trim();
  return "";
}

/**
 * Resolve whether a class is a variant and which base class it nests under.
 * Imported copies that lost `variantOf` still nest when the name or text identifies the parent.
 * Generic bare "X Variant" labels are ignored even if the importer stamped variant fields.
 * @param {object} cls
 * @returns {{ isVariant: boolean, variantOf: string }}
 */
export function resolveClassVariant(cls) {
  if (isIncompleteClassVariantShell(cls)) return { isVariant: false, variantOf: "" };
  const storedParent = String(cls?.variantOf ?? cls?.system?.variantOf ?? "").trim();
  if (storedParent && isVariantClass(cls)) return { isVariant: true, variantOf: storedParent };
  const classType = String(cls?.system?.classType ?? cls?.classType ?? "");
  if (/\bprestige\b/i.test(classType)) return { isVariant: false, variantOf: "" };
  const parent = storedParent || inferClassVariantParent(cls?.name, cls?.system?.description ?? cls?.description ?? "");
  if (!parent) return { isVariant: isVariantClass(cls), variantOf: storedParent };
  return { isVariant: true, variantOf: parent };
}

/**
 * Copy a missing variant parent onto a class document or index entry.
 * @param {object} target
 * @param {{ isVariant?: boolean, variantOf?: string }} [link]
 * @returns {object}
 */
export function applyClassVariantLink(target, link = null) {
  if (!target || isIncompleteClassVariantShell(target)) return target;
  const resolved = link?.variantOf ? link : resolveClassVariant(target);
  if (!resolved?.variantOf) return target;
  const system = target.system && typeof target.system === "object" ? target.system : target;
  if (!String(system.variantOf || "").trim()) system.variantOf = resolved.variantOf;
  system.isVariant = true;
  const classType = String(system.classType || "");
  if (!/\bvariant\b/i.test(classType) && !/\bprestige\b/i.test(classType)) {
    system.classType = classType ? `${classType}, variant` : "base, variant";
  }
  if (target.system && typeof target.system === "object") target.system = system;
  return target;
}

/**
 * Clone a spellcasting progression map `{ [classLvl]: { spellsPerDay: { [spellLvl]: count } } }`
 * and optionally apply a delta (e.g. `-1` for Battle Sorcerer) to each positive entry.
 * @param {object} baseProgression
 * @param {number} [delta=0]
 * @returns {object}
 */
export function deriveVariantSpellProgression(baseProgression = {}, delta = 0) {
  const d = Math.trunc(Number(delta) || 0);
  const out = {};
  for (const [lvlKey, row] of Object.entries(baseProgression || {})) {
    const src = row?.spellsPerDay || row?.perDay || {};
    const spellsPerDay = {};
    for (const [spKey, count] of Object.entries(src)) {
      const n = Number(count);
      if (!Number.isFinite(n)) continue;
      spellsPerDay[spKey] = Math.max(0, n + d);
    }
    out[lvlKey] = { spellsPerDay };
  }
  return out;
}

/**
 * Group a list of annotated class entries so variant classes nest under their
 * parent (`variantOf`) class as subclasses. Variants whose parent is not
 * present in `classes` remain top-level entries with `isOrphanVariant: true`.
 *
 * @param {Array<object>} classes
 * @param {object} [options]
 * @param {string} [options.searchQuery=""]
 * @param {Set<string>|Record<string, boolean>} [options.expandedParents]
 * @param {string} [options.activeUuid=""]
 * @param {Set<string>} [options.selectedUuids]
 * @returns {Array<object>}
 */
export function groupClassesWithVariants(
  classes,
  { searchQuery = "", expandedParents = null, activeUuid = "", selectedUuids = null } = {}
) {
  const q = String(searchQuery || "").trim().toLowerCase();
  const isExpanded = (uuid) => {
    if (!expandedParents || !uuid) return false;
    return expandedParents instanceof Set ? expandedParents.has(uuid) : Boolean(expandedParents[uuid]);
  };
  const isSelected = (uuid) => Boolean(uuid && selectedUuids instanceof Set && selectedUuids.has(uuid));

  const mains = [];
  const mainsByName = new Map();
  const variants = [];

  for (const cls of classes || []) {
    if (!cls) continue;
    // Drop empty dndtools "X Variant" shells so they never nest or clutter the list.
    if (isIncompleteClassVariantShell(cls)) continue;
    const link = resolveClassVariant(cls);
    const variantOf = link.variantOf;
    if (link.isVariant && variantOf) {
      if (!String(cls.variantOf ?? cls.system?.variantOf ?? "").trim()) cls.variantOf = variantOf;
      cls.isVariant = true;
      variants.push({ cls, parentKey: variantOf.toLowerCase() });
    } else {
      mains.push(cls);
      const key = String(cls.name || "").trim().toLowerCase();
      if (key && !mainsByName.has(key)) mainsByName.set(key, cls);
    }
  }

  const variantsByParentUuid = new Map();
  const orphans = [];
  for (const { cls, parentKey } of variants) {
    const parent = mainsByName.get(parentKey);
    if (parent) {
      const list = variantsByParentUuid.get(parent.uuid) || [];
      list.push(cls);
      variantsByParentUuid.set(parent.uuid, list);
    } else {
      orphans.push(cls);
    }
  }

  const grouped = [];
  for (const main of mains) {
    const allSubs = (variantsByParentUuid.get(main.uuid) || []).sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""))
    );
    const mainMatches = !q || String(main.name || "").toLowerCase().includes(q);
    const matchingSubs = q
      ? allSubs.filter((s) => String(s.name || "").toLowerCase().includes(q))
      : allSubs;

    if (q && !mainMatches && matchingSubs.length === 0) continue;

    const visibleSubs = q && !mainMatches ? matchingSubs : allSubs;
    const hasActiveOrSelectedSub = visibleSubs.some(
      (s) => (activeUuid && s.uuid === activeUuid) || isSelected(s.uuid)
    );
    const expanded =
      visibleSubs.length > 0 &&
      (isExpanded(main.uuid) || hasActiveOrSelectedSub || (Boolean(q) && matchingSubs.length > 0));

    grouped.push({
      ...main,
      variants: visibleSubs,
      variantCount: allSubs.length,
      hasVariants: allSubs.length > 0,
      expanded,
    });
  }

  for (const orphan of orphans) {
    if (q && !String(orphan.name || "").toLowerCase().includes(q)) continue;
    grouped.push({
      ...orphan,
      variants: [],
      variantCount: 0,
      hasVariants: false,
      expanded: false,
      isOrphanVariant: true,
    });
  }

  grouped.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  return grouped;
}
