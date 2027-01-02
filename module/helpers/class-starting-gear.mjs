/**
 * Class rules that hand a character starting weapons, such as a samurai's
 * masterwork katana and wakizashi. Pure helpers stay free of Foundry globals.
 */

import { baseWeaponName, weaponDamageFormula } from "./item-wizard-data.mjs";
import { applyStartingGearSize } from "./starting-equipment.mjs";
import { normalizeWeaponSystem } from "./weapon-mode.mjs";

export const CLASS_STARTING_GEAR_FLAG = "classStartingGear";
export const GENERATED_WEAPON_PREFIX = "cts-generated-weapon:";

const WEAPON_ALIASES = Object.freeze({
  katana: {
    label: "Katana",
    baseKeys: ["katana", "bastard sword"],
    equivalent: "bastard sword",
    weaponType: "exotic",
    damageFormula: "1d10",
    damageType: "slashing",
    critRange: 19,
    critMultiplier: 2,
    weight: 6,
    price: 100,
    masterworkPrice: 400,
  },
  wakizashi: {
    label: "Wakizashi",
    baseKeys: ["wakizashi", "short sword"],
    equivalent: "short sword",
    weaponType: "martial",
    damageFormula: "1d6",
    damageType: "slashing",
    critRange: 19,
    critMultiplier: 2,
    weight: 3,
    price: 10,
    masterworkPrice: 300,
  },
});

function stripHtml(value) {
  if (value && typeof value === "object") {
    value = value.value ?? value.content ?? value.html ?? value.text ?? "";
  }
  return String(value || "").replace(/<[^>]+>/g, " ");
}

function plainText(value) {
  return stripHtml(value).replace(/&nbsp;/gi, " ").replace(/&mdash;|&#8212;/gi, "—").replace(/\s+/g, " ").trim();
}

/** Normalize "Sword, bastard", "Bastard Sword", and size prefixes to one key. */
export function weaponLookupKey(name) {
  let key = baseWeaponName(name).toLowerCase().replace(/^(?:masterwork|mwk)\s+/i, "");
  const comma = key.match(/^([^,]+),\s*(.+)$/);
  if (comma) key = `${comma[2]} ${comma[1]}`.trim();
  if (key === "short") key = "short sword";
  if (key === "bastard") key = "bastard sword";
  return key;
}

function titleCaseWeapon(name) {
  const key = weaponLookupKey(name);
  if (WEAPON_ALIASES[key]) return WEAPON_ALIASES[key].label;
  return key.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function cleanGearPhrase(fragment) {
  return String(fragment || "")
    .replace(/[—–].*$/, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/^(?:a|an|the|two|three|four)\s+/i, "")
    .replace(/^(?:masterwork|mwk)\s+/i, "")
    .replace(/\b(?:weapons?|blades?)\b/gi, " ")
    .replace(/[^a-z0-9' -]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Weapons a class says the character begins play with.
 * @param {string|object} description
 * @returns {Array<{ name: string, key: string, masterwork: boolean, equivalent: string }>}
 */
export function parseClassStartingGear(description) {
  const text = plainText(description);
  if (!text) return [];
  const grants = [];
  const seen = new Set();
  const re = /\bbegin(?:s)? play with\s+([^.]+)/gi;
  let match;
  while ((match = re.exec(text))) {
    const sentence = match[1];
    if (/\b(companion|animal|familiar|mount|selected from|chosen from|following list)/i.test(sentence)) continue;
    const masterwork = /\bmasterwork\b/i.test(sentence);
    const parts = sentence.split(/\s*(?:,| and )\s*/i);
    for (const part of parts) {
      const cleaned = cleanGearPhrase(part);
      const key = weaponLookupKey(cleaned);
      if (!key || seen.has(key)) continue;
      if (!WEAPON_ALIASES[key] && key.split(" ").length > 4) continue;
      seen.add(key);
      grants.push({
        name: titleCaseWeapon(key),
        key,
        masterwork: masterwork || /\bmasterwork\b/i.test(part),
        equivalent: equivalentFromText(text, key),
      });
    }
  }
  return grants;
}

function equivalentFromText(text, key) {
  const alias = WEAPON_ALIASES[key];
  const label = alias?.label || key;
  const re = new RegExp(`${label}\\s*\\((?:a|an|the)?\\s*(masterwork\\s+)?([^)]+)\\)`, "i");
  const match = text.match(re);
  if (match) return weaponLookupKey(match[2]);
  return alias?.equivalent || "";
}

/**
 * Katana and wakizashi named by a class, even when the class does not hand them out for free.
 * @param {string|object} description
 * @returns {Array<{ name: string, key: string, masterwork: boolean, equivalent: string }>}
 */
export function weaponsNamedInClassText(description) {
  const text = plainText(description);
  if (!text) return [];
  const found = [];
  for (const [key, alias] of Object.entries(WEAPON_ALIASES)) {
    if (!new RegExp(`\\b${alias.label}\\b`, "i").test(text)) continue;
    const parenthetical = text.match(new RegExp(`${alias.label}\\s*\\((?:a|an|the)?\\s*(masterwork\\s+)?([^)]+)\\)`, "i"));
    found.push({
      name: alias.label,
      key,
      masterwork: Boolean(parenthetical?.[1]) || new RegExp(`masterwork\\s+${alias.label}`, "i").test(text),
      equivalent: parenthetical ? weaponLookupKey(parenthetical[2]) : alias.equivalent,
    });
  }
  return found;
}

export function generatedWeaponUuid(key) {
  return `${GENERATED_WEAPON_PREFIX}${weaponLookupKey(key)}`;
}

export function isGeneratedWeaponUuid(uuid) {
  return String(uuid || "").startsWith(GENERATED_WEAPON_PREFIX);
}

export function generatedWeaponKey(uuid) {
  return isGeneratedWeaponUuid(uuid) ? weaponLookupKey(String(uuid).slice(GENERATED_WEAPON_PREFIX.length)) : "";
}

function catalogWeapon(catalog, key) {
  const want = weaponLookupKey(key);
  for (const doc of catalog || []) {
    if (String(doc?.type || "") !== "weapon") continue;
    if (weaponLookupKey(doc.name) === want) return doc;
  }
  return null;
}

function systemOf(doc) {
  return doc?.system || doc || {};
}

function weaponPrice(doc) {
  return Math.max(0, Number(systemOf(doc).price) || 0);
}

/**
 * Build a weapon item from a catalog weapon, an equivalent base weapon, or the built-in fallback.
 * @param {object} grant
 * @param {Iterable<object>} catalog
 * @param {string} [size]
 */
export function buildClassWeaponItem(grant, catalog = [], size = "") {
  const key = weaponLookupKey(grant?.key || grant?.name);
  const alias = WEAPON_ALIASES[key];
  const named = catalogWeapon(catalog, key);
  const equivalentKey = grant?.equivalent || alias?.equivalent || "";
  const equivalent = !named && equivalentKey ? catalogWeapon(catalog, equivalentKey) : null;
  const source = named || equivalent;
  const sourceSystem = systemOf(source);
  const borrowed = Boolean(equivalent && !named);
  const masterwork = grant?.masterwork === true || sourceSystem.masterwork === true;
  const damageFormula = weaponDamageFormula(sourceSystem) || alias?.damageFormula || "1d6";
  const damageType = borrowed
    ? (alias?.damageType || sourceSystem.damageType || sourceSystem.damage?.parts?.[0]?.[1] || "")
    : (sourceSystem.damageType || sourceSystem.damage?.parts?.[0]?.[1] || alias?.damageType || "");
  let price = source ? weaponPrice(source) : (alias?.price || 0);
  if (masterwork && sourceSystem.masterwork !== true) {
    price = !source && alias?.masterworkPrice ? alias.masterworkPrice : price + 300;
  } else if (masterwork && !source && alias?.masterworkPrice) {
    price = alias.masterworkPrice;
  }
  const data = {
    name: grant?.name || alias?.label || titleCaseWeapon(key),
    type: "weapon",
    img: source?.img || "icons/svg/sword.svg",
    system: {
      description: sourceSystem.description || `<p>${grant?.name || alias?.label || "Weapon"}.</p>`,
      source: sourceSystem.source || "",
      quantity: 1,
      weight: borrowed ? (alias?.weight || Number(sourceSystem.weight) || 0) : (Number(sourceSystem.weight) || alias?.weight || 0),
      price,
      weaponSubtype: sourceSystem.weaponSubtype || "melee",
      weaponType: sourceSystem.weaponType && sourceSystem.weaponType !== "simple"
        ? sourceSystem.weaponType
        : (alias?.weaponType || sourceSystem.weaponType || "martial"),
      damageFormula,
      damageType,
      damage: { parts: [[damageFormula, damageType]] },
      enhancement: 0,
      weaponSize: sourceSystem.weaponSize || "med",
      damageSize: sourceSystem.damageSize || sourceSystem.weaponSize || "med",
      critRange: Number(sourceSystem.critRange || sourceSystem.critical?.range) || alias?.critRange || 20,
      critMultiplier: Number(sourceSystem.critMultiplier || sourceSystem.critical?.multiplier) || alias?.critMultiplier || 2,
      masterwork,
      proficient: true,
      equipped: false,
    },
  };
  if (named) data.system.description = sourceSystem.description || data.system.description;
  normalizeWeaponSystem(data.name, data.system);
  if (alias) data.system.weaponSubtype = "melee";
  if (size) applyStartingGearSize(data, size);
  return data;
}

export function classWeaponCatalogRow(grant, catalog = []) {
  const item = buildClassWeaponItem(grant, catalog);
  return {
    uuid: generatedWeaponUuid(grant.key || grant.name),
    name: item.name,
    type: "weapon",
    typeLabel: "Weapon",
    img: item.img,
    source: item.system.source || "",
    price: Number(item.system.price) || 0,
    weight: Number(item.system.weight) || 0,
    equipmentType: "",
    weaponSize: item.system.weaponSize || "med",
    damageSize: item.system.damageSize || "med",
    damageFormula: item.system.damageFormula || "",
    damageType: item.system.damageType || "",
    itemSize: item.system.weaponSize || "med",
    description: plainText(item.system.description),
    generated: true,
    grantKey: weaponLookupKey(grant.key || grant.name),
    masterwork: grant.masterwork === true,
    equivalent: grant.equivalent || "",
  };
}

/**
 * Add class-named weapons that are missing from a merchant or picker catalog.
 * @param {Array<object>} rows
 * @param {Array<string|object>} descriptions
 * @param {Iterable<object>} catalog
 */
export function appendMissingClassWeapons(rows, descriptions, catalog = []) {
  const list = Array.isArray(rows) ? rows : [];
  const present = new Set(list.filter((row) => row?.type === "weapon").map((row) => weaponLookupKey(row.name)));
  const grants = [];
  const seen = new Set();
  for (const description of descriptions || []) {
    for (const grant of [...parseClassStartingGear(description), ...weaponsNamedInClassText(description)]) {
      if (seen.has(grant.key) || present.has(grant.key)) continue;
      seen.add(grant.key);
      grants.push(grant);
    }
  }
  for (const grant of grants) list.push(classWeaponCatalogRow(grant, catalog));
  return list;
}

async function loadWeaponCatalog() {
  const packs = globalThis.game?.packs;
  if (!packs) return Array.from(globalThis.game?.items ?? []).filter((doc) => doc.type === "weapon");
  const { getCompendiumItemDocuments } = await import("./compendium-packs.mjs");
  const packDocs = await getCompendiumItemDocuments(packs, {
    itemType: "weapon",
    preferredIds: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
  });
  const worldDocs = Array.from(globalThis.game?.items ?? []).filter((doc) => doc.type === "weapon");
  return [...packDocs, ...worldDocs];
}

function ownedWeaponKeys(actor) {
  return new Set(
    actor.items
      .filter((item) => item.type === "weapon")
      .map((item) => weaponLookupKey(item.name))
  );
}

/**
 * Give a character the weapons its class says it begins play with.
 * Safe to call again: each class grant is recorded and is not repeated.
 * @param {Actor} actor
 * @returns {Promise<Array<{ id: string, name: string, type: string, created: boolean, previousQty: number, addedQty: number }>>}
 */
export async function grantClassStartingGear(actor) {
  if (!actor?.items) return [];
  if (!actor.isOwner && !globalThis.game?.user?.isGM) return [];
  const classes = actor.items.filter((item) => item.type === "class" && (Number(item.system?.level) || 0) > 0);
  if (!classes.length) return [];

  const granted = new Set(actor.getFlag?.("cts-dnd-35", CLASS_STARTING_GEAR_FLAG) || []);
  const pending = [];
  for (const cls of classes) {
    for (const grant of parseClassStartingGear(cls.system?.description)) {
      const stamp = `${String(cls.name || "").trim().toLowerCase()}:${grant.key}`;
      if (granted.has(stamp)) continue;
      pending.push({ grant, stamp });
    }
  }
  if (!pending.length) return [];

  const catalog = await loadWeaponCatalog();
  const owned = ownedWeaponKeys(actor);
  const size = actor.system?.traits?.size || "med";
  const creates = [];
  for (const entry of pending) {
    granted.add(entry.stamp);
    if (owned.has(entry.grant.key)) continue;
    owned.add(entry.grant.key);
    creates.push(buildClassWeaponItem(entry.grant, catalog, size));
  }
  const gear = [];
  if (creates.length) {
    const created = await actor.createEmbeddedDocuments("Item", creates);
    for (const item of created || []) {
      gear.push({
        id: item.id,
        name: item.name,
        type: item.type,
        created: true,
        previousQty: 0,
        addedQty: 1,
      });
    }
  }
  await actor.setFlag("cts-dnd-35", CLASS_STARTING_GEAR_FLAG, [...granted]);
  return gear;
}
