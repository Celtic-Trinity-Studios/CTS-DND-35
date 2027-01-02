/**
 * Weapon reach and range for 3.5e attacks.
 * Melee reach weapons extend past the wielder's natural reach. Ranged weapons
 * use the printed range increment, including the maximum number of increments.
 */

import { rangeIncrementPenalty } from "./open-rules.mjs";
import { lookupWeaponCatalog, rangeIncrementFeet } from "./weapon-mode.mjs";

const REACH_WEAPON_RX =
  /\b(glaive|guisarme|ranseur|longspear|lance|halberd|fauchard|lucerne|spike(?:d)? chain|chain,? spiked|whip|kusari-?gama|chain spear)\b/i;
const ADJACENT_REACH_RX = /\b(spike(?:d)? chain|chain,? spiked|whip|kusari-?gama)\b/i;
const WHIP_RX = /\bwhip\b/i;
const THROWN_RX = /\b(dagger|dart|javelin|throwing axe|handaxe|club|shortspear|spear|trident|shuriken|net|bolas|light hammer)\b/i;
const DOUBLE_WEAPON_RX =
  /\b(quarterstaff|orc double axe|dire flail|gnome hooked hammer|two-bladed sword|dwarven urgosh|double (?:sword|axe|chain))\b/i;

function truthy(value) {
  return value === true || value === "true";
}

function actorNaturalReachFt(actor) {
  const raw = actor?.system?.traits?.reachFt;
  const n = Math.floor(Number(raw));
  if (raw === null || raw === undefined || raw === "" || !Number.isFinite(n)) return 5;
  return Math.max(0, n);
}

function weaponText(item) {
  const sys = item?.system || {};
  const desc = typeof sys.description === "object" ? sys.description?.value || "" : sys.description || "";
  return `${item?.name || ""} ${sys.properties || ""} ${desc}`;
}

function isNaturalOrUnarmed(item) {
  const sys = item?.system || {};
  return sys.weaponType === "natural" || truthy(sys.natural) || sys.weaponType === "unarmed" || /unarmed/i.test(String(item?.name || ""));
}

/**
 * @param {object} actor
 * @param {object} item
 * @returns {{ reachFt: number, minReachFt: number, threatens: boolean, reachWeapon: boolean }}
 */
export function weaponMeleeReach(actor, item) {
  const natural = actorNaturalReachFt(actor);
  const text = weaponText(item);
  const namedReach = REACH_WEAPON_RX.test(String(item?.system?.baseWeapon || item?.name || "")) || /\bhas reach\b/i.test(text) || /\breach weapon\b/i.test(text);
  if (!namedReach) {
    return { reachFt: natural || 5, minReachFt: 0, threatens: true, reachWeapon: false };
  }
  const whip = WHIP_RX.test(String(item?.name || "")) || /\bstrike opponents 15 feet\b/i.test(text);
  const adjacentOk = ADJACENT_REACH_RX.test(String(item?.system?.baseWeapon || item?.name || "")) || /\badjacent foe\b/i.test(text);
  const reachFt = whip ? Math.max(15, natural + 10) : Math.max(natural * 2, natural + 5);
  return {
    reachFt,
    minReachFt: adjacentOk ? 0 : natural + 5,
    threatens: !whip,
    reachWeapon: true,
  };
}

export function weaponRangeIncrementFt(item) {
  const sys = item?.system || {};
  if (sys.derived?.gearRange) return sys.derived.gearRange;
  return rangeIncrementFeet(sys.range) ?? rangeIncrementFeet(sys.rangeIncrement) ?? lookupWeaponCatalog(item?.name)?.range ?? null;
}

export function weaponIsThrown(item) {
  const sys = item?.system || {};
  if (truthy(sys.thrown) || sys.derived?.gearThrown) return true;
  const catalog = lookupWeaponCatalog(item?.name);
  if (catalog?.subtype === "melee" && catalog?.range) return true;
  return THROWN_RX.test(String(item?.name || "")) && catalog?.subtype !== "ranged";
}

export function weaponMaxRangeFt(item) {
  const increment = weaponRangeIncrementFt(item);
  if (!increment) return null;
  return increment * (weaponIsThrown(item) ? 5 : 10);
}

export function liveRangeIncrements(distanceFt, incrementFt) {
  const dist = Number(distanceFt);
  const increment = Number(incrementFt);
  if (!Number.isFinite(dist) || !Number.isFinite(increment) || increment <= 0) return 1;
  return Math.max(1, Math.ceil(dist / increment));
}

/**
 * Combat limits for one weapon or attack item.
 * @param {object} actor
 * @param {object} item
 * @param {{ distanceFt?: number|null, isRanged?: boolean }} [opts]
 */
/**
 * Melee reach, or thrown range when a melee weapon with a range increment
 * is used past the wielder's melee reach.
 */
export function resolveAttackCombatRange(actor, item, { distanceFt = null, isRanged = false } = {}) {
  if (isRanged) return { ...resolveWeaponCombatRange(actor, item, { distanceFt, isRanged: true }), thrownFromMelee: false };
  const melee = resolveWeaponCombatRange(actor, item, { distanceFt, isRanged: false });
  const thrown = resolveWeaponCombatRange(actor, item, { distanceFt, isRanged: true });
  const dist = Number(distanceFt);
  if (thrown.rangeFt && Number.isFinite(dist) && dist > melee.reachFt) {
    return { ...thrown, reachFt: melee.reachFt, minReachFt: 0, thrownFromMelee: true };
  }
  return { ...melee, thrownFromMelee: false };
}

export function resolveWeaponCombatRange(actor, item, { distanceFt = null, isRanged = false } = {}) {
  if (isRanged) {
    const incrementFt = weaponRangeIncrementFt(item);
    const maxRangeFt = weaponMaxRangeFt(item);
    const increments = distanceFt == null ? Math.max(1, Math.floor(Number(item?.system?.rangeIncrements) || 1)) : liveRangeIncrements(distanceFt, incrementFt || 0);
    return {
      reachFt: actorNaturalReachFt(actor) || 5,
      minReachFt: 0,
      rangeFt: maxRangeFt,
      incrementFt,
      increments,
      threatens: false,
    };
  }
  const melee = weaponMeleeReach(actor, item);
  return {
    ...melee,
    rangeFt: null,
    incrementFt: null,
    increments: 1,
  };
}

export function threateningReachFt(actor) {
  const natural = actorNaturalReachFt(actor) || 5;
  let best = natural;
  for (const item of actor?.items || []) {
    if (item?.type !== "weapon") continue;
    if (item.system?.equipped === false || item.system?.equipped === "false") continue;
    if (isNaturalOrUnarmed(item)) continue;
    const melee = weaponMeleeReach(actor, item);
    if (melee.threatens) best = Math.max(best, melee.reachFt);
  }
  return best;
}

export function isDoubleWeapon(item) {
  if (truthy(item?.system?.double)) return true;
  return DOUBLE_WEAPON_RX.test(String(item?.system?.baseWeapon || item?.name || ""));
}

/**
 * Recompute a ranged attack's increment penalty from the live target distance.
 * Sheet totals keep the weapon's stored Range increments when no target is set.
 */
export function applyLiveRangeToAttack(attack, distanceFt) {
  if (!attack?.mode?.isRanged || distanceFt == null || !attack.incrementFt) return attack;
  const live = liveRangeIncrements(distanceFt, attack.incrementFt);
  const stored = Math.max(1, Math.floor(Number(attack.item?.system?.rangeIncrements) || 1));
  const delta = rangeIncrementPenalty(live) - rangeIncrementPenalty(stored);
  const notes = (attack.notes || []).filter((note) => !/^Range increment\b/i.test(String(note)));
  if (live > 1) notes.push(`Range increment ${live}: −${rangeIncrementPenalty(live)}`);
  if (!delta && live === stored) return { ...attack, notes, increments: live };
  const attackBonuses = (attack.attackBonuses || []).map((bonus) => bonus - delta);
  return {
    ...attack,
    attackBonuses,
    attackLabel: attackBonuses.map((bonus) => (bonus >= 0 ? `+${bonus}` : `${bonus}`)).join("/"),
    primaryBonus: attackBonuses[0],
    notes,
    increments: live,
  };
}

export function wieldsTwoWeaponsOrDouble(items = []) {
  const weapons = [...items].filter((item) => {
    if (item?.type !== "weapon") return false;
    if (item.system?.equipped === false || item.system?.equipped === "false") return false;
    if (isNaturalOrUnarmed(item)) return false;
    const subtype = String(item.system?.weaponSubtype || "melee").toLowerCase();
    return !subtype.includes("ranged");
  });
  if (weapons.some((item) => isDoubleWeapon(item))) return true;
  return weapons.length >= 2;
}
