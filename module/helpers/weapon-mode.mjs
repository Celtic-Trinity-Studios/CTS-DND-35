/**
 * Melee vs ranged classification for 3.5e weapons.
 * A printed range increment does not make a melee weapon ranged: daggers,
 * spears, and throwing axes stay melee weapons that can also be thrown.
 */

import { SRD_WEAPON_CATALOG } from "./srd-weapon-catalog.mjs";

const CLASS_WEAPON_CATALOG = {
  katana: { subtype: "melee", weaponType: "exotic", damageFormula: "1d10", damageType: "slashing", range: null },
  wakizashi: { subtype: "melee", weaponType: "martial", damageFormula: "1d6", damageType: "slashing", range: null },
  wakazashi: { subtype: "melee", weaponType: "martial", damageFormula: "1d6", damageType: "slashing", range: null },
};

const RANGED_NAME_RE =
  /\b(crossbow|longbow|shortbow|greatbow|bow|sling|blowgun|firearm|pistol|musket|rifle|shuriken|javelin|dart)\b/i;

const MELEE_NAME_RE =
  /\b(sword|axe|mace|hammer|spear|glaive|halberd|ranseur|rapier|katana|wakizashi|wakazashi|dagger|club|staff|quarterstaff|flail|pick|scythe|sickle|lance|trident|nunchaku|kama|sai|siangham|kukri|falchion|scimitar|bastard|morningstar|guisarme|lucerne|fauchard|whip|gauntlet|unarmed|cutlass|falchion)\b/i;

export function normalizeWeaponKey(name) {
  let key = String(name || "")
    .toLowerCase()
    .replace(/^\+\d+\s+/, "")
    .replace(/^(?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)\s+/i, "")
    .replace(/^(?:masterwork|mwk)\s+/i, "")
    .replace(/[^a-z0-9, ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const comma = key.match(/^([^,]+),\s*(.+)$/);
  if (comma) key = `${comma[2]} ${comma[1]}`.trim();
  if (key === "short") key = "short sword";
  if (key === "bastard") key = "bastard sword";
  return key;
}

export function rangeIncrementFeet(range) {
  if (range == null || range === "") return null;
  if (typeof range === "object") return rangeIncrementFeet(range.value ?? range.range ?? "");
  const text = String(range).trim();
  if (!text || /^(?:-|--|—|none|n\/a)$/i.test(text)) return null;
  if (/\blb\b/i.test(text)) return null;
  const match = text.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const feet = Number(match[1]);
  return Number.isFinite(feet) && feet > 0 ? feet : null;
}

export function weaponLooksRanged(name) {
  const key = normalizeWeaponKey(name);
  if (!key) return false;
  if (/\bcrossbow\b/.test(key) || /\bbow\b/.test(key)) return true;
  return RANGED_NAME_RE.test(key) && !/\b(?:handaxe|throwing axe)\b/.test(key);
}

export function weaponLooksMelee(name) {
  const key = normalizeWeaponKey(name);
  if (!key || weaponLooksRanged(name)) return false;
  if (/\bspring loaded\b/.test(key)) return false;
  if (key === "katana" || key === "wakizashi" || key === "wakazashi" || key === "ranseur") return true;
  if (/spear$/.test(key) || /lance$/.test(key)) return true;
  return MELEE_NAME_RE.test(key);
}

/**
 * @param {string} subcategory
 * @param {string|number|object|null} rangeIncrement
 * @returns {"melee"|"ranged"}
 */
export function weaponSubtypeFromEquipmentRow(subcategory, rangeIncrement) {
  const sub = String(subcategory || "").toLowerCase();
  if (sub.includes("ranged")) return "ranged";
  if (sub.includes("melee") || sub.includes("unarmed")) return "melee";
  return rangeIncrementFeet(rangeIncrement) ? "ranged" : "melee";
}

export function lookupWeaponCatalog(name) {
  const key = normalizeWeaponKey(name);
  return CLASS_WEAPON_CATALOG[key] || SRD_WEAPON_CATALOG[key] || null;
}

function currentDamageFormula(system) {
  if (typeof system.damageFormula === "string" && system.damageFormula.trim()) return system.damageFormula.trim();
  if (Array.isArray(system.damage?.parts)) {
    return system.damage.parts.map((part) => String(part?.[0] || "").trim()).filter(Boolean).join(" + ");
  }
  return "";
}

/**
 * Repair a weapon whose stored attack mode disagrees with the weapon itself.
 * Leaves touch attacks unchanged. Fills missing SRD damage when the name matches.
 * @param {string} name
 * @param {object} system
 * @returns {object}
 */
export function normalizeWeaponSystem(name, system = {}) {
  if (!system || typeof system !== "object") return system;
  const subtype = String(system.weaponSubtype || system.attackType || system.actionType || "").toLowerCase();
  if (subtype.includes("touch")) return system;

  const catalog = lookupWeaponCatalog(name);
  const range = rangeIncrementFeet(system.range) ?? rangeIncrementFeet(system.rangeIncrement) ?? catalog?.range ?? null;
  const rawRange = system.range?.value ?? system.range ?? system.rangeIncrement ?? "";
  const explicitNoRange = /^(?:-|--|—|none|n\/a)$/i.test(String(rawRange).trim());
  const looksRanged = weaponLooksRanged(name) || catalog?.subtype === "ranged";
  const looksMelee = weaponLooksMelee(name) || catalog?.subtype === "melee";
  let next = subtype.includes("ranged") || subtype === "rwak" ? "ranged" : subtype.includes("thrown") ? "thrown" : (subtype || "melee");

  if (catalog?.subtype === "melee" || catalog?.subtype === "ranged") next = catalog.subtype;
  else if (looksRanged) next = "ranged";
  else if (looksMelee && next === "ranged") next = "melee";
  else if (next === "ranged" && explicitNoRange && !looksRanged) next = "melee";

  if (next === "thrown") next = (looksRanged || catalog?.subtype === "ranged") ? "ranged" : "melee";
  system.weaponSubtype = next;
  if (next === "melee" && String(system.actionType || "").toLowerCase() === "rwak") system.actionType = "mwak";
  if (next === "ranged" && String(system.actionType || "").toLowerCase() === "mwak") system.actionType = "rwak";

  if (catalog && !currentDamageFormula(system)) {
    system.damageFormula = catalog.damageFormula;
    if (!String(system.damageType || "").trim() && catalog.damageType) system.damageType = catalog.damageType;
    system.damage = { parts: [[catalog.damageFormula, catalog.damageType || ""]] };
  }
  if (catalog?.range && rangeIncrementFeet(system.range) == null) {
    system.range = { value: catalog.range, units: "ft" };
  }
  if (catalog?.weaponType && (!system.weaponType || system.weaponType === "simple")) {
    system.weaponType = catalog.weaponType;
  }
  const storedCrit = Number(system.critical?.range ?? system.critRange);
  if (Number.isFinite(storedCrit) && storedCrit > 0 && storedCrit < 18) {
    system.critical = { ...(system.critical || {}), range: 20, multiplier: Number(system.critical?.multiplier) || storedCrit || 2 };
    if (system.critRange != null) system.critRange = 20;
  }
  return system;
}

export function gearHasWeaponDamage(system = {}) {
  return Boolean(currentDamageFormula(system || {}));
}

/**
 * True when an imported gear record is a catalog weapon stored as equipment.
 * Magic items with a longer unique name stay equipment.
 * @param {string} name
 * @param {string} [type]
 * @returns {boolean}
 */
export function isMisfiledCatalogWeapon(name, type = "equipment") {
  const kind = String(type || "").trim().toLowerCase();
  if (kind && kind !== "equipment" && kind !== "item") return false;
  return Boolean(lookupWeaponCatalog(name));
}

/**
 * Build weapon system data from a gear record, filling SRD damage when missing.
 * @param {string} name
 * @param {object} [system]
 * @returns {object}
 */
export function weaponSystemFromGear(name, system = {}) {
  const source = system && typeof system === "object" ? system : {};
  const hadDamage = gearHasWeaponDamage(source);
  const next = {
    description: "",
    quantity: 1,
    weight: 0,
    price: 0,
    weaponSubtype: "melee",
    weaponType: "simple",
    damageFormula: "",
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
    ...source,
  };
  if (!hadDamage) {
    next.damageFormula = "";
    if (next.damage) next.damage = { parts: [] };
  }
  return normalizeWeaponSystem(name, next);
}
