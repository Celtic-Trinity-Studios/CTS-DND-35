/**
 * Pure data definitions and transformation helpers for the CTS 3.5e SRD Item Wizard.
 * Kept free of Foundry globals so it can be unit-tested directly with Node.
 */

import {
  formatSpellClassLevelEntries,
  getSpellClassLevelEntries,
  normalizeCustomClassSpells,
  upsertSpellLevelInDescription,
} from "./spell-list.mjs";
import { resolveItemLightSource } from "./light-sources.mjs";
import { armorCheckPenaltyBaseMagnitude, armorSpellFailurePercent } from "./item-status.mjs";
import { getSizeIndex, getSizeKey, scaleDamageFormula } from "./size-rules.mjs";
import { normalizeWeaponSystem } from "./weapon-mode.mjs";

export const ITEM_WIZARD_TYPES = [
  {
    key: "weapon",
    label: "Weapon",
    icon: "fas fa-sword",
    defaultImg: "icons/svg/sword.svg",
    category: "Gear & Combat",
    summary: "Melee, ranged, thrown, or touch weapons with damage dice, threat range, enhancement, and combat flags.",
    packs: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
    physical: true,
    hasExtras: true,
    extrasLabel: "Properties",
  },
  {
    key: "armor",
    label: "Armor / Shield",
    icon: "fas fa-shield-alt",
    defaultImg: "icons/svg/shield.svg",
    category: "Gear & Combat",
    summary: "Light, medium, or heavy armor and shields with AC bonus, enhancement, max Dex, ACP, and spell failure.",
    packs: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
    physical: true,
    hasExtras: false,
  },
  {
    key: "equipment",
    label: "Equipment",
    icon: "fas fa-backpack",
    defaultImg: "icons/svg/item-bag.svg",
    category: "Gear & Combat",
    summary: "Adventuring gear, wondrous items, rings, amulets, tools, and slotted/unslotted equipment.",
    packs: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
    physical: true,
    hasExtras: false,
  },
  {
    key: "consumable",
    label: "Consumable",
    icon: "fas fa-flask",
    defaultImg: "icons/svg/potion.svg",
    category: "Gear & Combat",
    summary: "Potions, scrolls, alchemical items, rations, and other single-use or stackable supplies.",
    packs: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
    physical: true,
    hasExtras: false,
  },
  {
    key: "spell",
    label: "Spell",
    icon: "fas fa-book-spells",
    defaultImg: "icons/svg/book.svg",
    category: "Magic & Abilities",
    summary: "Arcane or divine spells (and powers) with level, school, saves, class spell lists, and metamagic toggles.",
    packs: ["cts-dnd-35.srd-spells", "cts-dnd-35.srd-powers"],
    physical: false,
    hasExtras: true,
    extrasLabel: "Lists & Meta",
  },
  {
    key: "feat",
    label: "Feat / Flaw",
    icon: "fas fa-medal",
    defaultImg: "icons/svg/upgrade.svg",
    category: "Magic & Abilities",
    summary: "General, Fighter, Metamagic, or other feats — or set Feat Type to 'flaw' for a character creation flaw.",
    packs: ["cts-dnd-35.srd-feats"],
    physical: false,
    hasExtras: false,
  },
  {
    key: "feature",
    label: "Feature",
    icon: "fas fa-sparkles",
    defaultImg: "icons/svg/aura.svg",
    category: "Magic & Abilities",
    summary: "Class features, racial traits, domain granted powers, and special abilities.",
    packs: ["cts-dnd-35.srd-domains"],
    physical: false,
    hasExtras: false,
  },
  {
    key: "buff",
    label: "Buff",
    icon: "fas fa-bolt",
    defaultImg: "icons/svg/light.svg",
    category: "Magic & Abilities",
    summary: "Toggleable temporary or ongoing numeric bonuses (AC, saves, BAB, initiative, speed, all skills).",
    packs: [],
    physical: false,
    hasExtras: false,
  },
  {
    key: "attack",
    label: "Attack",
    icon: "fas fa-crosshairs",
    defaultImg: "icons/svg/combat.svg",
    category: "Gear & Combat",
    summary: "Natural attacks, slam/claw/bite, rays, or special attacks that roll through the weapon pipeline.",
    packs: [],
    physical: false,
    hasExtras: false,
  },
  {
    key: "class",
    label: "Class",
    icon: "fas fa-chess-rook",
    defaultImg: "icons/svg/tower.svg",
    category: "Character & World",
    summary: "Base or prestige class defining Hit Die, skill points/level, BAB, saves, and spellcasting progression.",
    packs: ["cts-dnd-35.srd-classes"],
    physical: false,
    hasExtras: true,
    extrasLabel: "Custom Spells",
  },
  {
    key: "race",
    label: "Race",
    icon: "fas fa-users",
    defaultImg: "icons/svg/mystery-man.svg",
    category: "Character & World",
    summary: "Race record storing size category, land speed, and racial trait descriptions.",
    packs: [],
    physical: false,
    hasExtras: false,
  },
  {
    key: "template",
    label: "Template",
    icon: "fas fa-layer-group",
    defaultImg: "icons/svg/upgrade.svg",
    category: "Character & World",
    summary: "3.5e creature template (e.g. Half-Dragon, Lich, Vampire) that can be applied to or reverted from an actor.",
    packs: ["cts-dnd-35.srd-templates"],
    physical: false,
    hasExtras: false,
  },
  {
    key: "skill",
    label: "Skill",
    icon: "fas fa-book",
    defaultImg: "icons/svg/book.svg",
    category: "Character & World",
    summary: "Rules reference for a skill: key ability, trained-only use, armor check penalty, and what the skill does.",
    packs: ["cts-dnd-35.srd-skills"],
    physical: false,
    hasExtras: false,
  },
  {
    key: "faction",
    label: "Faction",
    icon: "fas fa-star",
    defaultImg: "icons/svg/star.svg",
    category: "Character & World",
    summary: "Organization or faction item granting a percentage discount or markup when buying gear.",
    packs: [],
    physical: false,
    hasExtras: false,
  },
  {
    key: "aura",
    label: "Aura",
    icon: "fas fa-circle-notch",
    defaultImg: "icons/svg/aura.svg",
    category: "Magic & Abilities",
    summary: "Radius effect around a creature, such as a paladin aura or a fear aura.",
    packs: [],
    physical: false,
    hasExtras: false,
  },
  {
    key: "enhancement",
    label: "Enhancement",
    icon: "fas fa-plus",
    defaultImg: "icons/svg/upgrade.svg",
    category: "Gear & Combat",
    summary: "Weapon or armor special ability such as flaming, keen, or fortification.",
    packs: [],
    physical: false,
    hasExtras: false,
  },
  {
    key: "material",
    label: "Material",
    icon: "fas fa-cube",
    defaultImg: "icons/svg/metal-bar.svg",
    category: "Gear & Combat",
    summary: "Special material such as adamantine, mithral, darkwood, alchemical silver, or cold iron.",
    packs: [],
    physical: false,
    hasExtras: false,
  },
];

const TYPE_MAP = new Map(ITEM_WIZARD_TYPES.map((def) => [def.key, def]));

export function getItemTypeDef(type) {
  return TYPE_MAP.get(String(type || "").trim()) ?? ITEM_WIZARD_TYPES[0];
}

export function isValidItemType(type) {
  return TYPE_MAP.has(String(type || "").trim());
}

export function extractDescriptionHtml(raw) {
  if (typeof raw === "string") return raw;
  if (!raw || typeof raw !== "object") return "";
  return String(raw.value ?? raw.content ?? raw.html ?? raw.text ?? "");
}

function toBool(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return fallback;
}

function toNum(value, fallback = 0) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clonePlain(obj) {
  if (obj === null || obj === undefined) return obj;
  return JSON.parse(JSON.stringify(obj));
}

export function createDefaultSystem(type) {
  const key = isValidItemType(type) ? type : "equipment";
  switch (key) {
    case "weapon":
      return {
        description: "",
        quantity: 1,
        weight: 0,
        price: 0,
        weaponSubtype: "melee",
        weaponType: "simple",
        damageFormula: "1d6",
        damageType: "",
        enhancement: 0,
        attackMisc: 0,
        ability: "",
        rangeIncrements: 1,
        weaponSize: "med",
        damageSize: "med",
        sizeSteps: 0,
        material: "",
        alignment: "",
        properties: "",
        ammoDamage: "",
        critRange: 20,
        critMultiplier: 2,
        masterwork: false,
        double: false,
        returning: false,
        keen: false,
        magic: false,
        nonlethal: false,
        consumeAmmo: false,
        proficient: true,
        finesse: false,
        twoHanded: false,
        offHand: false,
        secondary: false,
        light: "",
      };
    case "armor":
      return {
        description: "",
        quantity: 1,
        weight: 0,
        price: 0,
        equipped: false,
        slot: "armor",
        armorType: "light",
        acBonus: 0,
        enhancement: 0,
        maxDex: null,
        speedPenalty: null,
        checkPenalty: 0,
        arcaneSpellFailure: 0,
      };
    case "equipment":
      return {
        description: "",
        quantity: 1,
        weight: 0,
        price: 0,
        slot: "",
        equipped: false,
        lightSource: { enabled: false, bright: 0, dim: 0, angle: 360 },
      };
    case "consumable":
      return {
        description: "",
        quantity: 1,
        weight: 0,
        price: 0,
      };
    case "spell":
      return {
        description: "",
        spellLevel: 0,
        school: "",
        casterClass: "",
        classLevels: "",
        castingTime: "1 standard action",
        range: { value: "" },
        save: { ability: "", dc: null, half: false },
        prepared: 0,
        metamagic: {
          heighten: 0,
          empower: "false",
          extend: "false",
          still: "false",
          silent: "false",
          quicken: "false",
        },
      };
    case "feat":
      return {
        description: "",
        featType: "General",
        prerequisites: "",
        selection: "",
      };
    case "feature":
      return {
        description: "",
        featureType: "class",
        classSource: "",
        source: "",
      };
    case "buff":
      return {
        description: "",
        active: false,
        modifiers: {
          ac: 0,
          dodge: 0,
          deflection: 0,
          fort: 0,
          ref: 0,
          will: 0,
          init: 0,
          bab: 0,
          grapple: 0,
          landSpeed: 0,
          allSkills: 0,
        },
      };
    case "attack":
      return {
        description: "",
        weaponSubtype: "melee",
        damageFormula: "1d6",
        damageType: "",
        attackMisc: 0,
        enhancement: 0,
      };
    case "class":
      return {
        description: "",
        level: 1,
        hitDie: "d8",
        skillRanksPerLevel: 2,
        bab: "med",
        saves: { fort: "low", ref: "low", will: "low" },
        spellcasting: {
          type: "",
          ability: "",
          spellLists: "",
          customSpells: [],
        },
      };
    case "race":
      return {
        description: "",
        size: "med",
        speed: 30,
      };
    case "template":
      return {
        description: "",
        templateKind: "inherited",
        crAdjustment: "",
        crDelta: 0,
        levelAdjustment: "",
        creatureType: "",
        naturalArmor: 0,
      };
    case "skill":
      return {
        description: "",
        source: "",
        skillKey: "",
        ability: "",
        trainedOnly: false,
        armorCheck: false,
        noCheck: false,
      };
    case "faction":
      return {
        description: "",
        gearPct: 0,
      };
    case "aura":
      return {
        description: "",
        active: false,
        radiusFt: 10,
        affects: "allies",
        saveAbility: "",
        saveDc: null,
        changes: [],
      };
    case "enhancement":
      return {
        description: "",
        bonus: 1,
        slot: "weapon",
        extraDamage: "",
      };
    case "material":
      return {
        description: "",
        materialKey: "",
        hardness: 0,
      };
    default:
      return { description: "" };
  }
}

/** Turn a stored weapon size such as "Large" into the dropdown key "lg". */
export function canonicalWeaponSize(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const index = getSizeIndex(raw);
  return index >= 0 ? getSizeKey(index) : raw;
}

/** True when two stored sizes name the same category, including "Large" and "lg". */
export function sameWeaponSize(a, b) {
  return canonicalWeaponSize(a) === canonicalWeaponSize(b);
}

/** Damage written on a weapon, including SRD items that only store `damage.parts`. */
export function weaponDamageFormula(system = {}) {
  const formula = String(system?.damageFormula ?? "").trim();
  if (formula) return formula;
  const parts = Array.isArray(system?.damage?.parts) ? system.damage.parts : [];
  return parts.map((part) => String(part?.[0] ?? "").trim()).filter(Boolean).join(" + ");
}

/** Strip size and enhancement prefixes so "Large Greatsword" matches "Greatsword". */
export function baseWeaponName(name) {
  return String(name || "")
    .replace(/^\+\d+\s+/, "")
    .replace(/^(?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal(?:\s*\+\s*\d+)?)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Rewrite a weapon's damage, damage size, and weight for a new weapon size.
 * Damage scales from the size the written formula belongs to. Weight doubles
 * or halves for each size category.
 * @param {object} system
 * @param {string} nextSize
 * @returns {{ weaponSize: string, damageSize: string, damageFormula: string, weight: number }}
 */
export function resizeWeaponStats(system = {}, nextSize = "") {
  const weaponSize = canonicalWeaponSize(nextSize);
  const formula = weaponDamageFormula(system);
  const fromSize = canonicalWeaponSize(system.damageSize || system.weaponSize || "med") || "med";
  const weightFrom = canonicalWeaponSize(system.damageSize || system.weaponSize || "med") || "med";
  const weight = Math.max(0, Number(system.weight) || 0);
  if (!weaponSize) {
    return {
      weaponSize: "",
      damageSize: fromSize,
      damageFormula: formula,
      weight,
    };
  }
  const fromIdx = getSizeIndex(weightFrom);
  const toIdx = getSizeIndex(weaponSize);
  const scaledWeight = fromIdx >= 0 && toIdx >= 0 && weight
    ? Math.round(weight * (2 ** (toIdx - fromIdx)) * 100) / 100
    : weight;
  return {
    weaponSize,
    damageSize: weaponSize,
    damageFormula: formula ? scaleDamageFormula(formula, fromSize, weaponSize) : "",
    weight: scaledWeight,
  };
}

function catalogCrit(catalog, key, fallback) {
  const nested = key === "critRange" ? catalog?.critical?.range : catalog?.critical?.multiplier;
  const value = Number(catalog?.[key] ?? nested);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Stats to write when the weapon size dropdown changes.
 * A blank damage formula is filled from `catalog` first, then scaled.
 * A damage formula the user just typed is kept, and only the size fields change.
 *
 * @param {object} system current weapon system data
 * @param {string} nextSize dropdown value, or "" for Match wielder
 * @param {{ submittedFormula?: string|null, submittedWeight?: number|null, catalog?: object|null }} [options]
 */
export function weaponSizeChangePatch(system = {}, nextSize = "", options = {}) {
  const catalog = options.catalog && typeof options.catalog === "object" ? options.catalog : null;
  const working = { ...system };
  const currentFormula = weaponDamageFormula(working);
  let filledFromCatalog = false;

  if (!currentFormula && catalog) {
    working.damageFormula = weaponDamageFormula(catalog);
    working.damageSize = canonicalWeaponSize(catalog.damageSize || catalog.weaponSize || catalog.size || "med") || "med";
    if (!Number(working.weight) && Number(catalog.weight)) working.weight = Number(catalog.weight);
    if (!String(working.damageType || "").trim()) {
      working.damageType = String(catalog.damageType || catalog.damage?.parts?.[0]?.[1] || "");
    }
    filledFromCatalog = Boolean(working.damageFormula);
  } else if (!String(working.damageFormula || "").trim() && currentFormula) {
    working.damageFormula = currentFormula;
  }

  const submittedFormula = options.submittedFormula == null ? null : String(options.submittedFormula).trim();
  const storedFormula = String(system.damageFormula ?? "").trim();
  const targetPreview = canonicalWeaponSize(nextSize);
  const scaledPreview = targetPreview ? resizeWeaponStats(working, targetPreview).damageFormula : weaponDamageFormula(working);
  const userEditedFormula = submittedFormula != null
    && submittedFormula !== storedFormula
    && submittedFormula !== currentFormula
    && submittedFormula !== String(working.damageFormula || "").trim()
    && submittedFormula !== String(scaledPreview || "").trim();

  const submittedWeight = options.submittedWeight == null ? null : Number(options.submittedWeight);
  const userEditedWeight = submittedWeight != null
    && Number.isFinite(submittedWeight)
    && submittedWeight !== (Number(system.weight) || 0);

  const targetSize = canonicalWeaponSize(nextSize);
  const critRange = filledFromCatalog && Number(system.critRange || 20) === 20
    ? catalogCrit(catalog, "critRange", Number(system.critRange) || 20)
    : Number(system.critRange) || 20;
  const critMultiplier = filledFromCatalog && Number(system.critMultiplier || 2) === 2
    ? catalogCrit(catalog, "critMultiplier", Number(system.critMultiplier) || 2)
    : Number(system.critMultiplier) || 2;

  if (!targetSize) {
    return {
      weaponSize: "",
      damageSize: canonicalWeaponSize(working.damageSize || system.weaponSize || "med") || "med",
      damageFormula: userEditedFormula ? submittedFormula : (weaponDamageFormula(working) || currentFormula),
      damageType: String(working.damageType || system.damageType || ""),
      weight: userEditedWeight ? submittedWeight : (Number(working.weight) || 0),
      critRange,
      critMultiplier,
    };
  }

  if (userEditedFormula) {
    return {
      weaponSize: targetSize,
      damageSize: targetSize,
      damageFormula: submittedFormula,
      damageType: String(working.damageType || system.damageType || ""),
      weight: userEditedWeight ? submittedWeight : (Number(working.weight) || 0),
      critRange,
      critMultiplier,
    };
  }

  const resized = resizeWeaponStats(working, targetSize);
  return {
    weaponSize: resized.weaponSize,
    damageSize: resized.damageSize,
    damageFormula: resized.damageFormula,
    damageType: String(working.damageType || system.damageType || ""),
    weight: userEditedWeight ? submittedWeight : resized.weight,
    critRange,
    critMultiplier,
  };
}

export function createBlankDraft(type = "weapon", { folder = "" } = {}) {
  const def = getItemTypeDef(type);
  return {
    name: "",
    type: def.key,
    img: def.defaultImg,
    folder: String(folder || ""),
    descriptionIsObject: false,
    extraSystem: {},
    system: createDefaultSystem(def.key),
    spellClassEntries: [],
    customClassSpells: [],
    sourceTemplateName: "",
    sourceTemplateUuid: "",
  };
}

/**
 * Hydrate a wizard draft from a plain item object (either an existing document or a template).
 * Preserves unknown/extra `system` keys (e.g. SRD `damage.parts`) in `extraSystem` so cloning or
 * editing never silently destroys data outside the wizard's form fields.
 */
export function hydrateDraftFromItem(itemData, { folder = "", isTemplate = false, sourceUuid = "" } = {}) {
  const type = isValidItemType(itemData?.type) ? itemData.type : "equipment";
  const def = getItemTypeDef(type);
  const rawSys = clonePlain(itemData?.system ?? {});
  const defaults = createDefaultSystem(type);
  const descIsObj = Boolean(rawSys.description && typeof rawSys.description === "object");
  const descHtml = extractDescriptionHtml(rawSys.description);

  const system = { ...defaults };

  if (def.physical) {
    system.quantity = Math.max(0, Math.floor(toNum(rawSys.quantity, 1)));
    system.weight = Math.max(0, toNum(rawSys.weight, 0));
    system.price = Math.max(0, toNum(rawSys.price, 0));
  }

  if (type === "weapon") {
    system.weaponSubtype = String(rawSys.weaponSubtype || (rawSys.actionType === "rwak" ? "ranged" : "melee"));
    system.weaponType = String(rawSys.weaponType || "simple");
    system.damageFormula = weaponDamageFormula(rawSys);
    normalizeWeaponSystem(itemData?.name, system);
    if (!system.damageFormula) system.damageFormula = weaponDamageFormula(system);
    system.damageType = String(rawSys.damageType || rawSys.damage?.parts?.[0]?.[1] || system.damageType || "");
    system.enhancement = Math.floor(toNum(rawSys.enhancement, 0));
    system.attackMisc = Math.floor(toNum(rawSys.attackMisc, 0));
    system.ability = String(rawSys.ability ?? "");
    system.rangeIncrements = Math.max(1, Math.floor(toNum(rawSys.rangeIncrements, 1)));
    system.weaponSize = canonicalWeaponSize(rawSys.weaponSize ?? "med");
    system.damageSize = canonicalWeaponSize(rawSys.damageSize ?? (system.weaponSize || "med"));
    system.sizeSteps = Math.trunc(toNum(rawSys.sizeSteps, 0));
    system.material = String(rawSys.material ?? "");
    system.alignment = String(rawSys.alignment ?? "");
    system.properties = String(rawSys.properties ?? "");
    system.ammoDamage = String(rawSys.ammoDamage ?? "");
    system.critRange = Math.min(20, Math.max(1, Math.floor(toNum(rawSys.critRange, 20))));
    system.critMultiplier = Math.max(2, Math.floor(toNum(rawSys.critMultiplier, 2)));
    system.masterwork = toBool(rawSys.masterwork, false);
    system.double = toBool(rawSys.double, false);
    system.returning = toBool(rawSys.returning, false);
    system.keen = toBool(rawSys.keen, false);
    system.magic = toBool(rawSys.magic, false);
    system.nonlethal = toBool(rawSys.nonlethal, false);
    system.consumeAmmo = toBool(rawSys.consumeAmmo, false);
    system.proficient = toBool(rawSys.proficient, true);
    system.finesse = toBool(rawSys.finesse, false);
    system.twoHanded = toBool(rawSys.twoHanded, false);
    system.offHand = toBool(rawSys.offHand, false);
    system.secondary = toBool(rawSys.secondary, false);
    system.light = rawSys.light === true || rawSys.light === "true"
      ? "true"
      : rawSys.light === false || rawSys.light === "false"
        ? "false"
        : "";
  } else if (type === "armor") {
    system.equipped = toBool(rawSys.equipped, false);
    system.slot = String(rawSys.slot ?? (rawSys.armorType === "shield" ? "shield" : "armor"));
    system.armorType = String(rawSys.armorType || "light");
    system.acBonus = Math.floor(toNum(rawSys.acBonus, 0));
    system.enhancement = Math.max(0, Math.floor(toNum(rawSys.enhancement, 0)));
    system.maxDex = toNullableNum(rawSys.maxDex);
    system.speedPenalty = toNullableNum(rawSys.speedPenalty);
    system.checkPenalty = armorCheckPenaltyBaseMagnitude(rawSys);
    system.arcaneSpellFailure = armorSpellFailurePercent(rawSys);
  } else if (type === "equipment") {
    system.slot = String(rawSys.slot ?? "");
    system.equipped = toBool(rawSys.equipped, false);
    system.lightSource = {
      enabled: toBool(rawSys.lightSource?.enabled, false),
      bright: Math.max(0, toNum(rawSys.lightSource?.bright, 0)),
      dim: Math.max(0, toNum(rawSys.lightSource?.dim, 0)),
      angle: Math.min(360, Math.max(1, toNum(rawSys.lightSource?.angle, 360))),
    };
    const detectedLight = resolveItemLightSource({
      name: itemData?.name,
      type,
      system: { ...rawSys, description: descHtml, lightSource: rawSys.lightSource },
    });
    if (detectedLight && rawSys.lightSource?.enabled !== false && rawSys.lightSource?.enabled !== "false") {
      system.lightSource = {
        enabled: true,
        bright: detectedLight.bright,
        dim: detectedLight.dim,
        angle: detectedLight.angle,
      };
    }
  } else if (type === "spell") {
    system.spellLevel = Math.min(9, Math.max(0, Math.floor(toNum(rawSys.spellLevel, 0))));
    system.school = String(rawSys.school ?? "");
    system.casterClass = String(rawSys.casterClass ?? "");
    system.classLevels = String(rawSys.classLevels ?? "");
    system.castingTime = String(rawSys.castingTime ?? "");
    system.range = { value: String(rawSys.range?.value ?? (typeof rawSys.range === "string" ? rawSys.range : "")) };
    system.save = {
      ability: String(rawSys.save?.ability ?? ""),
      dc: toNullableNum(rawSys.save?.dc),
      half: toBool(rawSys.save?.half, false),
    };
    system.prepared = Math.max(0, Math.floor(toNum(rawSys.prepared, 0)));
    const mm = rawSys.metamagic ?? {};
    system.metamagic = {
      heighten: Math.max(0, Math.floor(toNum(mm.heighten, 0))),
      empower: toBool(mm.empower, false) ? "true" : "false",
      extend: toBool(mm.extend, false) ? "true" : "false",
      still: toBool(mm.still, false) ? "true" : "false",
      silent: toBool(mm.silent, false) ? "true" : "false",
      quicken: toBool(mm.quicken, false) ? "true" : "false",
    };
  } else if (type === "feat") {
    system.featType = String(rawSys.featType ?? "General");
    system.prerequisites = String(rawSys.prerequisites ?? "");
    system.selection = String(rawSys.selection ?? "");
  } else if (type === "feature") {
    system.featureType = String(rawSys.featureType ?? "class");
    system.classSource = String(rawSys.classSource ?? "");
    system.source = String(rawSys.source ?? "");
  } else if (type === "buff") {
    system.active = toBool(rawSys.active, false);
    const mods = rawSys.modifiers ?? {};
    system.modifiers = {};
    for (const k of Object.keys(defaults.modifiers)) {
      system.modifiers[k] = Math.floor(toNum(mods[k], 0));
    }
  } else if (type === "attack") {
    system.weaponSubtype = String(rawSys.weaponSubtype || "melee");
    system.damageFormula = String(rawSys.damageFormula ?? "");
    system.damageType = String(rawSys.damageType ?? "");
    system.attackMisc = Math.floor(toNum(rawSys.attackMisc, 0));
    system.enhancement = Math.floor(toNum(rawSys.enhancement, 0));
  } else if (type === "class") {
    system.level = Math.max(0, Math.floor(toNum(rawSys.level, 1)));
    system.hitDie = String(rawSys.hitDie || "d8");
    system.skillRanksPerLevel = Math.max(0, Math.floor(toNum(rawSys.skillRanksPerLevel, 2)));
    system.bab = String(rawSys.bab || "med");
    system.saves = {
      fort: String(rawSys.saves?.fort || "low"),
      ref: String(rawSys.saves?.ref || "low"),
      will: String(rawSys.saves?.will || "low"),
    };
    const sc = rawSys.spellcasting ?? {};
    system.spellcasting = {
      ...sc,
      type: String(sc.type ?? ""),
      ability: String(sc.ability ?? ""),
      spellLists: String(sc.spellLists ?? ""),
      customSpells: normalizeCustomClassSpells(sc.customSpells),
    };
  } else if (type === "race") {
    system.size = String(rawSys.size ?? "med");
    system.speed = Math.max(0, Math.floor(toNum(rawSys.speed, 30)));
  } else if (type === "template") {
    system.templateKind = String(rawSys.templateKind ?? "inherited");
    system.crAdjustment = String(rawSys.crAdjustment ?? "");
    system.crDelta = Math.trunc(toNum(rawSys.crDelta, 0));
    system.levelAdjustment = String(rawSys.levelAdjustment ?? "");
    system.creatureType = String(rawSys.creatureType ?? "");
    system.naturalArmor = Math.trunc(toNum(rawSys.naturalArmor, 0));
  } else if (type === "skill") {
    system.source = String(rawSys.source ?? "");
    system.skillKey = String(rawSys.skillKey ?? "");
    system.ability = String(rawSys.ability ?? "");
    system.trainedOnly = toBool(rawSys.trainedOnly, false);
    system.armorCheck = toBool(rawSys.armorCheck, false);
    system.noCheck = toBool(rawSys.noCheck, false);
  } else if (type === "faction") {
    system.gearPct = toNum(rawSys.gearPct, 0);
  }

  system.description = descHtml;

  // Preserve any extra keys on rawSys that aren't explicitly modeled in defaults (skip derived).
  const extraSystem = {};
  for (const [k, v] of Object.entries(rawSys)) {
    if (k === "derived" || k === "appliedProgression") continue;
    if (!(k in defaults)) extraSystem[k] = v;
  }

  const spellClassEntries = type === "spell" ? getSpellClassLevelEntries({ system: rawSys }) : [];
  const customClassSpells =
    type === "class" ? normalizeCustomClassSpells(rawSys.spellcasting?.customSpells) : [];

  const resolvedFolder =
    typeof itemData?.folder === "string"
      ? itemData.folder
      : itemData?.folder?.id ?? itemData?.folder?._id ?? "";

  return {
    name: String(itemData?.name ?? ""),
    type,
    img: String(itemData?.img || def.defaultImg),
    folder: isTemplate ? String(folder || "") : String(resolvedFolder || folder || ""),
    descriptionIsObject: descIsObj,
    extraSystem,
    system,
    spellClassEntries,
    customClassSpells,
    sourceTemplateName: isTemplate ? String(itemData?.name ?? "") : "",
    sourceTemplateUuid: isTemplate ? String(sourceUuid || itemData?.uuid || "") : "",
  };
}

export function getWizardSteps(type, { isEdit = false } = {}) {
  const def = getItemTypeDef(type);
  const raw = [];
  if (!isEdit) {
    raw.push({ id: "type", label: "Type" });
  }
  raw.push({ id: "identity", label: "Identity" });
  raw.push({ id: "details", label: "Details" });
  if (def.hasExtras) {
    raw.push({ id: "extras", label: def.extrasLabel || "Properties" });
  }
  raw.push({ id: "description", label: "Description" });
  raw.push({ id: "review", label: isEdit ? "Save" : "Review" });
  return raw.map((step, idx) => ({ ...step, number: idx + 1 }));
}

export function validateDraft(draft) {
  const errors = [];
  if (!isValidItemType(draft?.type)) {
    errors.push("Please select a valid item type.");
  }
  if (!String(draft?.name ?? "").trim()) {
    errors.push("Please enter a name for this item.");
  }
  return { valid: errors.length === 0, errors };
}

export function buildItemPayload(draft, { isEdit = false, includeFolder = true } = {}) {
  const def = getItemTypeDef(draft.type);
  const sys = clonePlain(draft.system ?? createDefaultSystem(def.key));
  const extra = clonePlain(draft.extraSystem ?? {});
  const merged = { ...extra, ...sys };

  if (def.physical) {
    merged.quantity = Math.max(0, Math.floor(toNum(merged.quantity, 1)));
    merged.weight = Math.max(0, toNum(merged.weight, 0));
    merged.price = Math.max(0, toNum(merged.price, 0));
  }

  let descHtml = String(merged.description ?? "");

  if (def.key === "spell") {
    const entries = Array.isArray(draft.spellClassEntries) ? draft.spellClassEntries : [];
    merged.classLevels = formatSpellClassLevelEntries(entries);
    if (entries.length || /level:/i.test(descHtml)) {
      descHtml = upsertSpellLevelInDescription(descHtml, entries);
    }
    merged.spellLevel = Math.min(9, Math.max(0, Math.floor(toNum(merged.spellLevel, 0))));
    merged.prepared = Math.max(0, Math.floor(toNum(merged.prepared, 0)));
    merged.save = {
      ...(merged.save && typeof merged.save === "object" ? merged.save : {}),
      ability: String(merged.save?.ability ?? ""),
      dc: toNullableNum(merged.save?.dc),
      half: toBool(merged.save?.half, false),
    };
    merged.range = {
      ...(merged.range && typeof merged.range === "object" ? merged.range : {}),
      value: String(merged.range?.value ?? ""),
    };
    const mm = merged.metamagic ?? {};
    merged.metamagic = {
      ...mm,
      heighten: Math.max(0, Math.floor(toNum(mm.heighten, 0))),
      empower: toBool(mm.empower, false) ? "true" : "false",
      extend: toBool(mm.extend, false) ? "true" : "false",
      still: toBool(mm.still, false) ? "true" : "false",
      silent: toBool(mm.silent, false) ? "true" : "false",
      quicken: toBool(mm.quicken, false) ? "true" : "false",
    };
  } else if (def.key === "class") {
    merged.level = Math.max(0, Math.floor(toNum(merged.level, 1)));
    merged.skillRanksPerLevel = Math.max(0, Math.floor(toNum(merged.skillRanksPerLevel, 2)));
    merged.spellcasting = {
      ...(merged.spellcasting && typeof merged.spellcasting === "object" ? merged.spellcasting : {}),
      type: String(merged.spellcasting?.type ?? ""),
      ability: String(merged.spellcasting?.ability ?? ""),
      spellLists: String(merged.spellcasting?.spellLists ?? ""),
      customSpells: normalizeCustomClassSpells(draft.customClassSpells ?? merged.spellcasting?.customSpells),
    };
  } else if (def.key === "armor") {
    merged.maxDex = toNullableNum(merged.maxDex);
    merged.speedPenalty = toNullableNum(merged.speedPenalty);
    merged.acBonus = Math.floor(toNum(merged.acBonus, 0));
    merged.enhancement = Math.max(0, Math.floor(toNum(merged.enhancement, 0)));
    merged.checkPenalty = armorCheckPenaltyBaseMagnitude(merged);
    merged.acp = merged.checkPenalty;
    merged.arcaneSpellFailure = armorSpellFailurePercent(merged);
    merged.spellFailure = merged.arcaneSpellFailure;
    merged.equipped = toBool(merged.equipped, false);
  } else if (def.key === "weapon") {
    merged.enhancement = Math.floor(toNum(merged.enhancement, 0));
    merged.attackMisc = Math.floor(toNum(merged.attackMisc, 0));
    merged.rangeIncrements = Math.max(1, Math.floor(toNum(merged.rangeIncrements, 1)));
    merged.critRange = Math.min(20, Math.max(1, Math.floor(toNum(merged.critRange, 20))));
    merged.critMultiplier = Math.max(2, Math.floor(toNum(merged.critMultiplier, 2)));
    for (const flag of [
      "masterwork",
      "double",
      "returning",
      "keen",
      "magic",
      "nonlethal",
      "consumeAmmo",
      "proficient",
      "finesse",
      "twoHanded",
      "offHand",
      "secondary",
    ]) {
      merged[flag] = toBool(merged[flag], flag === "proficient");
    }
    merged.light =
      merged.light === "true" || merged.light === true
        ? "true"
        : merged.light === "false" || merged.light === false
          ? "false"
          : "";
    if (String(merged.damageFormula || "").trim()) {
      const damageType = String(merged.damageType || merged.damage?.parts?.[0]?.[1] || "");
      merged.damage = {
        ...(merged.damage && typeof merged.damage === "object" ? merged.damage : {}),
        parts: [[String(merged.damageFormula).trim(), damageType]],
      };
    }
  } else if (def.key === "equipment") {
    merged.equipped = toBool(merged.equipped, false);
    merged.lightSource = {
      enabled: toBool(merged.lightSource?.enabled, false),
      bright: Math.max(0, toNum(merged.lightSource?.bright, 0)),
      dim: Math.max(0, toNum(merged.lightSource?.dim, 0)),
      angle: Math.min(360, Math.max(1, toNum(merged.lightSource?.angle, 360))),
    };
    const detectedLight = resolveItemLightSource({
      name: draft.name,
      type: "equipment",
      system: { description: descHtml },
    });
    if (!merged.lightSource.enabled && merged.lightSource.bright <= 0 && merged.lightSource.dim <= 0 && !detectedLight) {
      delete merged.lightSource;
    }
  } else if (def.key === "buff") {
    merged.active = toBool(merged.active, false);
    const mods = merged.modifiers ?? {};
    for (const k of Object.keys(mods)) mods[k] = Math.floor(toNum(mods[k], 0));
    merged.modifiers = mods;
  } else if (def.key === "attack") {
    merged.attackMisc = Math.floor(toNum(merged.attackMisc, 0));
    merged.enhancement = Math.floor(toNum(merged.enhancement, 0));
  } else if (def.key === "race") {
    merged.speed = Math.max(0, Math.floor(toNum(merged.speed, 30)));
  } else if (def.key === "template") {
    merged.crDelta = Math.trunc(toNum(merged.crDelta, 0));
    merged.naturalArmor = Math.trunc(toNum(merged.naturalArmor, 0));
  } else if (def.key === "faction") {
    merged.gearPct = toNum(merged.gearPct, 0);
  }

  merged.description = draft.descriptionIsObject ? { value: descHtml } : descHtml;

  const payload = {
    name: String(draft.name ?? "").trim(),
    img: String(draft.img || def.defaultImg),
    system: merged,
  };

  if (!isEdit) payload.type = def.key;
  if (includeFolder) payload.folder = draft.folder ? String(draft.folder) : null;

  return payload;
}

export function buildReviewSections(draft, { folderName = "", actorName = "" } = {}) {
  const def = getItemTypeDef(draft.type);
  const s = draft.system ?? {};
  const sections = [];

  const identityRows = [
    { label: "Name", value: String(draft.name || "—").trim() || "—" },
    { label: "Type", value: def.label },
  ];
  if (actorName) {
    identityRows.push({ label: "Destination", value: `Actor: ${actorName}` });
  } else {
    identityRows.push({ label: "Folder", value: folderName || "Top level (World Items)" });
  }
  if (def.physical) {
    identityRows.push({ label: "Price", value: `${toNum(s.price, 0)} gp` });
    identityRows.push({ label: "Weight", value: `${toNum(s.weight, 0)} lb` });
    identityRows.push({ label: "Quantity", value: String(Math.max(0, Math.floor(toNum(s.quantity, 1)))) });
  }
  sections.push({ title: "Identity", rows: identityRows });

  const detailRows = [];
  if (def.key === "weapon") {
    detailRows.push({ label: "Mode / Type", value: `${s.weaponSubtype || "melee"} · ${s.weaponType || "simple"}` });
    detailRows.push({ label: "Damage", value: `${s.damageFormula || "—"}${s.damageType ? ` ${s.damageType}` : ""}` });
    detailRows.push({ label: "Critical", value: `${s.critRange ?? 20}–20 / ×${s.critMultiplier ?? 2}` });
    if (toNum(s.enhancement, 0)) detailRows.push({ label: "Enhancement", value: `+${s.enhancement}` });
    if (toNum(s.attackMisc, 0)) detailRows.push({ label: "Attack misc", value: `${s.attackMisc >= 0 ? "+" : ""}${s.attackMisc}` });
    if (s.ability) detailRows.push({ label: "Ability override", value: String(s.ability).toUpperCase() });
    if (s.weaponSize) detailRows.push({ label: "Size", value: s.weaponSize });
    if (s.material) detailRows.push({ label: "Material", value: s.material });
    if (s.alignment) detailRows.push({ label: "Alignment", value: s.alignment });
    if (s.properties) detailRows.push({ label: "Properties", value: s.properties });
    const flags = [];
    if (toBool(s.masterwork)) flags.push("Masterwork");
    if (toBool(s.magic)) flags.push("Magic");
    if (toBool(s.keen)) flags.push("Keen");
    if (toBool(s.finesse)) flags.push("Finesse");
    if (toBool(s.twoHanded)) flags.push("Two-handed");
    if (toBool(s.offHand)) flags.push("Off-hand");
    if (toBool(s.secondary)) flags.push("Secondary");
    if (toBool(s.double)) flags.push("Double");
    if (toBool(s.returning)) flags.push("Returning");
    if (toBool(s.nonlethal)) flags.push("Nonlethal");
    if (toBool(s.consumeAmmo)) flags.push("Spends ammo");
    if (!toBool(s.proficient, true)) flags.push("Not proficient (−4)");
    if (s.light === "true") flags.push("Light");
    if (s.light === "false") flags.push("Not light");
    if (flags.length) detailRows.push({ label: "Flags", value: flags.join(", ") });
  } else if (def.key === "armor") {
    detailRows.push({ label: "Type / Slot", value: `${s.armorType || "light"} · ${s.slot || "armor"}` });
    detailRows.push({ label: "AC Bonus", value: `+${toNum(s.acBonus, 0)}${toNum(s.enhancement, 0) ? ` (+${s.enhancement} enh)` : ""}` });
    detailRows.push({ label: "Max Dex", value: s.maxDex === null || s.maxDex === "" ? "No cap" : String(s.maxDex) });
    detailRows.push({ label: "Check Penalty", value: String(toNum(s.checkPenalty, 0)) });
    detailRows.push({ label: "Spell Failure", value: `${toNum(s.arcaneSpellFailure, 0)}%` });
    detailRows.push({ label: "Speed Penalty", value: s.speedPenalty === null || s.speedPenalty === "" ? "Auto" : `${s.speedPenalty} ft` });
    detailRows.push({ label: "Equipped", value: toBool(s.equipped) ? "Yes" : "No" });
  } else if (def.key === "equipment") {
    detailRows.push({ label: "Body slot", value: s.slot || "—" });
    detailRows.push({ label: "Equipped", value: toBool(s.equipped) ? "Yes" : "No" });
    if (toBool(s.lightSource?.enabled) || toNum(s.lightSource?.dim, 0) > 0 || toNum(s.lightSource?.bright, 0) > 0) {
      detailRows.push({
        label: "Light source",
        value: `${toNum(s.lightSource?.bright, 0)} ft bright / ${toNum(s.lightSource?.dim, 0)} ft shadowy`,
      });
    }
  } else if (def.key === "spell") {
    detailRows.push({ label: "Level", value: String(toNum(s.spellLevel, 0)) });
    detailRows.push({ label: "School", value: s.school || "—" });
    if (s.casterClass) detailRows.push({ label: "Caster class", value: s.casterClass });
    detailRows.push({ label: "Casting time", value: s.castingTime || "—" });
    detailRows.push({ label: "Range", value: s.range?.value || "—" });
    detailRows.push({
      label: "Save",
      value: s.save?.ability
        ? `${s.save.ability}${s.save.dc != null && s.save.dc !== "" ? ` (DC ${s.save.dc})` : ""}${toBool(s.save.half) ? ", half" : ""}`
        : "From description",
    });
    if (toNum(s.prepared, 0)) detailRows.push({ label: "Prepared", value: String(s.prepared) });
    const entries = draft.spellClassEntries ?? [];
    detailRows.push({
      label: "Class lists",
      value: entries.length ? formatSpellClassLevelEntries(entries) : "None",
    });
  } else if (def.key === "feat") {
    detailRows.push({ label: "Feat type", value: s.featType || "General" });
    detailRows.push({ label: "Prerequisites", value: s.prerequisites || "None" });
    if (s.selection) detailRows.push({ label: "Choice", value: s.selection });
  } else if (def.key === "feature") {
    detailRows.push({ label: "Feature type", value: s.featureType || "—" });
    if (s.classSource) detailRows.push({ label: "Class source", value: s.classSource });
    if (s.source) detailRows.push({ label: "Source", value: s.source });
  } else if (def.key === "buff") {
    detailRows.push({ label: "Active", value: toBool(s.active) ? "Yes" : "No" });
    const nonZero = Object.entries(s.modifiers ?? {})
      .filter(([, v]) => toNum(v, 0) !== 0)
      .map(([k, v]) => `${k} ${toNum(v) >= 0 ? "+" : ""}${toNum(v)}`);
    detailRows.push({ label: "Modifiers", value: nonZero.length ? nonZero.join(", ") : "None" });
  } else if (def.key === "attack") {
    detailRows.push({ label: "Mode", value: s.weaponSubtype || "melee" });
    detailRows.push({ label: "Damage", value: `${s.damageFormula || "—"}${s.damageType ? ` ${s.damageType}` : ""}` });
    if (toNum(s.enhancement, 0)) detailRows.push({ label: "Enhancement", value: `+${s.enhancement}` });
    if (toNum(s.attackMisc, 0)) detailRows.push({ label: "Attack misc", value: `${s.attackMisc >= 0 ? "+" : ""}${s.attackMisc}` });
  } else if (def.key === "class") {
    detailRows.push({ label: "Level / HD", value: `Lv ${toNum(s.level, 1)} · ${s.hitDie || "d8"}` });
    detailRows.push({ label: "Skills / level", value: String(toNum(s.skillRanksPerLevel, 2)) });
    detailRows.push({ label: "BAB", value: s.bab || "med" });
    detailRows.push({
      label: "Saves (F/R/W)",
      value: `${s.saves?.fort || "low"} / ${s.saves?.ref || "low"} / ${s.saves?.will || "low"}`,
    });
    if (s.spellcasting?.type || s.spellcasting?.ability) {
      detailRows.push({
        label: "Spellcasting",
        value: `${s.spellcasting?.type || "—"} (${s.spellcasting?.ability || "—"})`,
      });
    }
    if (s.spellcasting?.spellLists) {
      detailRows.push({ label: "Base spell lists", value: s.spellcasting.spellLists });
    }
    const custom = draft.customClassSpells ?? [];
    if (custom.length) {
      detailRows.push({ label: "Custom spells", value: `${custom.length} added` });
    }
  } else if (def.key === "race") {
    detailRows.push({ label: "Size", value: s.size || "med" });
    detailRows.push({ label: "Land speed", value: `${toNum(s.speed, 30)} ft` });
  } else if (def.key === "template") {
    detailRows.push({ label: "Kind", value: s.templateKind || "inherited" });
    if (s.creatureType) detailRows.push({ label: "Type", value: s.creatureType });
    if (s.crAdjustment) detailRows.push({ label: "CR", value: s.crAdjustment });
    if (s.levelAdjustment) detailRows.push({ label: "LA", value: s.levelAdjustment });
  } else if (def.key === "skill") {
    detailRows.push({ label: "Key ability", value: s.ability ? String(s.ability).toUpperCase() : "None" });
    detailRows.push({ label: "Trained only", value: toBool(s.trainedOnly) ? "Yes" : "No" });
    detailRows.push({ label: "Armor check penalty", value: toBool(s.armorCheck) ? "Yes" : "No" });
    if (s.source) detailRows.push({ label: "Source", value: s.source });
  } else if (def.key === "faction") {
    const pct = toNum(s.gearPct, 0);
    detailRows.push({ label: "Gear price %", value: `${pct >= 0 ? "+" : ""}${pct}%` });
  }

  if (detailRows.length) sections.push({ title: "Details", rows: detailRows });
  return sections;
}

export function stripHtmlToSnippet(html, maxLen = 140) {
  const text = String(html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}
