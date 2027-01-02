/**
 * Item targeting for artificer infusions.
 * Pure helpers so casts can find the equipped weapon, armor, or shield on a target.
 */

import { extractSpellHeaderFields } from "./spell-area.mjs";

function descriptionOf(spell) {
  const raw = spell?.system?.description ?? spell?.description ?? "";
  if (typeof raw === "string") return raw;
  return String(raw?.value ?? raw?.content ?? "");
}

function spellNameOf(spell) {
  return String(spell?.name || "").trim().toLowerCase();
}

/**
 * @param {object} spell
 * @returns {boolean}
 */
export function isArtificerInfusion(spell) {
  const sys = spell?.system || {};
  const preparation = String(sys.derived?.preparation || "").toLowerCase();
  const caster = String(sys.casterClass || sys.derived?.className || "").toLowerCase();
  const school = String(sys.school || "").toLowerCase();
  return preparation === "infusion" || caster === "artificer" || school === "infusion";
}

/**
 * What the infusion must be placed on.
 * @param {object} spell
 * @returns {{ kind: "weapon"|"armor"|"shield"|"armorOrShield"|"item"|"construct"|"creature", label: string }}
 */
export function infusionTargetNeed(spell) {
  const name = spellNameOf(spell);
  const headers = extractSpellHeaderFields(descriptionOf(spell));
  const target = `${headers.target || ""} ${headers.effect || ""}`.toLowerCase();

  if (/\bconstructs?\b/.test(target) || /^(repair|inflict)\b/.test(name)) {
    return { kind: "construct", label: "construct" };
  }
  if (/natural weapon/i.test(name)) return { kind: "creature", label: "creature" };
  if (/\bweapon\b/.test(target) || /\b(magic weapon|align weapon|weapon augmentation|keen edge)\b/.test(name)) {
    return { kind: "weapon", label: "weapon" };
  }
  if ((/\barmor\b/.test(target) && /\bshield\b/.test(target)) || /\bmagic vestment\b/.test(name) || /\barmor enhancement\b/.test(name)) {
    return { kind: "armorOrShield", label: "armor or shield" };
  }
  if (/\bshield\b/.test(target)) return { kind: "shield", label: "shield" };
  if (/\barmor\b/.test(target)) return { kind: "armor", label: "armor" };
  if (/\b(objects?|items?)\b/.test(target) || name === "light") {
    return { kind: "item", label: "item" };
  }
  return { kind: "creature", label: "creature" };
}

export function itemIsEquipped(item) {
  const equipped = item?.system?.equipped;
  if (item?.type === "weapon") return equipped !== false && equipped !== "false";
  return equipped === true || equipped === "true";
}

function itemMatchesNeed(item, kind) {
  const type = String(item?.type || "");
  const armorType = String(item?.system?.armorType || "").toLowerCase();
  if (kind === "weapon") return type === "weapon";
  if (kind === "shield") return type === "armor" && armorType === "shield";
  if (kind === "armor") return type === "armor" && armorType !== "shield";
  if (kind === "armorOrShield") return type === "armor";
  if (kind === "item") return type === "weapon" || type === "armor" || type === "equipment";
  return false;
}

/**
 * Gear the infusion can be placed on, equipped or not.
 * @param {Iterable<object>} items
 * @param {string} kind
 * @returns {object[]}
 */
export function listInfusionItems(items, kind) {
  return Array.from(items || []).filter((item) => itemMatchesNeed(item, kind));
}

/**
 * Prefer an equipped matching item. Armor is preferred over a shield when both qualify.
 * @param {Iterable<object>} items
 * @param {string} kind
 * @returns {{ item: object|null, owned: object[], equipped: object[] }}
 */
export function pickInfusionItem(items, kind) {
  const owned = listInfusionItems(items, kind);
  const equipped = owned.filter((item) => itemIsEquipped(item));
  const rank = (item) => {
    if (kind !== "armorOrShield") return 0;
    return String(item?.system?.armorType || "").toLowerCase() === "shield" ? 1 : 0;
  };
  const pool = [...equipped].sort((a, b) => rank(a) - rank(b) || String(a.name || "").localeCompare(String(b.name || "")));
  return { item: pool[0] || null, owned, equipped };
}

/**
 * Enhancement bonus granted by the common weapon and armor infusions.
 * @param {string} spellName
 * @param {number} casterLevel
 * @returns {number|null}
 */
export function infusionEnhancementBonus(spellName, casterLevel) {
  const name = String(spellName || "").trim().toLowerCase();
  const cl = Math.max(1, Math.floor(Number(casterLevel) || 1));
  if (name === "magic weapon") return 1;
  if (name === "magic weapon, greater" || name === "magic vestment") {
    return Math.min(5, Math.max(1, Math.floor(cl / 4)));
  }
  return null;
}

export function targetIsConstruct(actor) {
  const type = String(actor?.system?.details?.creatureType || actor?.system?.traits?.type || "").toLowerCase();
  const race = String(actor?.system?.details?.race || "").toLowerCase();
  return /\bconstruct\b/.test(type) || /\bwarforged\b/.test(race);
}
