/**
 * Pure rules for action economy, initiative reordering, surprise, and splash weapons.
 */

import { compareCombatants } from "./combat-xp.mjs";
import { creatureTags } from "./rules-shared.mjs";
import { int, truthy } from "./combat-traits.mjs";

const C = "system.attributes.combat";
const S = "system.rules.combat";

/**
 * Spend an action. `kind`: standard | full | move | attack.
 * "attack" is one swing: the first costs the standard action, and a later swing
 * in the same turn upgrades that to a full attack.
 * @returns {{ patch: object, warning: string }}
 */
export function planActionSpend(combat = {}, kind = "standard", { turnKey = "", lastAttackTurn = "", surprise = false } = {}) {
  const standard = combat.standardLeft !== false && combat.standardLeft !== "false";
  const move = combat.moveLeft !== false && combat.moveLeft !== "false";
  const patch = {};
  let warning = "";
  if (kind === "move") {
    if (move && !(surprise && !standard)) patch[`${C}.moveLeft`] = false;
    else if (standard) patch[`${C}.standardLeft`] = false;
    else warning = "No move action left this turn.";
    return { patch, warning };
  }
  if (kind === "full") {
    if (surprise) warning = "Only one standard or move action is allowed in a surprise round.";
    else if (!standard || !move) warning = "A full-round action needs both the standard and move actions.";
    if (standard) patch[`${C}.standardLeft`] = false;
    if (move) patch[`${C}.moveLeft`] = false;
    return { patch, warning };
  }
  if (standard) {
    if (surprise && !move) warning = "Only one standard or move action is allowed in a surprise round.";
    patch[`${C}.standardLeft`] = false;
    if (kind === "attack" && turnKey) patch[`${S}.attackTurn`] = turnKey;
    return { patch, warning };
  }
  if (kind === "attack" && turnKey && lastAttackTurn === turnKey && move && !surprise) {
    patch[`${C}.moveLeft`] = false;
    patch[`${S}.fullTurn`] = turnKey;
    return { patch, warning };
  }
  return { patch, warning: "No standard action left this turn." };
}

/** Initiative that places `mover` directly before `anchor` in the order. */
export function initiativeBefore(turns, anchor, mover) {
  const others = turns.filter((c) => c.id !== mover.id && Number.isFinite(c.initiative));
  const base = Number.isFinite(anchor.initiative) ? anchor.initiative : 0;
  const idx = others.findIndex((c) => c.id === anchor.id);
  const prev = idx > 0 ? others[idx - 1].initiative : base + 1;
  return base + (prev - base) / 2;
}

/** Initiative that places `mover` directly after `anchor`. */
export function initiativeAfter(turns, anchor, mover) {
  const others = turns.filter((c) => c.id !== mover.id && Number.isFinite(c.initiative));
  const base = Number.isFinite(anchor.initiative) ? anchor.initiative : 0;
  const idx = others.findIndex((c) => c.id === anchor.id);
  const next = idx >= 0 && others[idx + 1] ? others[idx + 1].initiative : base - 1;
  return base - (base - next) / 2;
}

/** Index of a combatant once its initiative changes. */
export function indexAfterMove(turns, moverId, initiative) {
  const list = turns.map((c) => (c.id === moverId ? { id: c.id, actor: c.actor, initiative } : c));
  list.sort(compareCombatants);
  return list.findIndex((c) => c.id === moverId);
}

/** Whether a combatant sits out the surprise round. */
export function sitsOutSurprise(combatant, surprise) {
  return Boolean(surprise?.active) && !(surprise.aware || []).includes(combatant?.id);
}

export function firstAwareIndex(turns, surprise, skip = () => false) {
  return turns.findIndex((c) => !sitsOutSurprise(c, surprise) && !skip(c));
}

/* ---------------- Splash weapons ---------------- */

export const SPLASH_WEAPONS = [
  { key: "fire", label: "Alchemist's fire", rx: /alchemist'?s fire/i, direct: "1d6", splash: 1, type: "fire", burn: true },
  { key: "acid", label: "Acid", rx: /^(?:(?:flask|vial) of )?acid(?:\s*[,(]?\s*(?:flask|vial)\)?)?$/i, direct: "1d6", splash: 1, type: "acid" },
  { key: "holy", label: "Holy water", rx: /holy water/i, direct: "2d4", splash: 1, type: "holy", holy: true },
  { key: "tanglefoot", label: "Tanglefoot bag", rx: /tanglefoot/i, direct: "", splash: 0, type: "", entangle: true },
  { key: "thunderstone", label: "Thunderstone", rx: /thunderstone/i, direct: "", splash: 0, type: "sonic", burst: 10 },
];

export function splashWeaponFor(item) {
  if (!item || !["equipment", "consumable", "weapon"].includes(item.type)) return null;
  const name = String(item.name || "").replace(/[’`]/g, "'").trim();
  if (/^(?:potion|scroll|wand|staff|ring|rod)\b/i.test(name)) return null;
  return SPLASH_WEAPONS.find((w) => w.rx.test(name)) || null;
}

export function splashHarms(weapon, target) {
  if (!weapon.holy) return true;
  const tags = creatureTags(target);
  return tags.includes("undead") || (tags.includes("outsider") && tags.includes("evil"));
}

/** Ranged touch attack bonus for a thrown splash weapon. */
export function splashAttackBonus(actor, distanceFt = 10) {
  const s = actor?.system || {};
  const at = s.attributes || {};
  const inc = Math.max(1, Math.ceil((Number(distanceFt) || 10) / 10));
  const size = { fine: 8, dim: 4, tiny: 2, sm: 1, med: 0, lg: -1, huge: -2, grg: -4, col: -8 }[s.traits?.effectiveSize || s.traits?.size || "med"] || 0;
  const pbs = (at.combatFeats?.pointBlankShot || at.featProfile?.pointBlankShot) && (Number(distanceFt) || 10) <= 30 ? 1 : 0;
  return { bonus: int(at.bab?.total) + int(s.abilities?.dex?.mod) + size - int(at.attackRollPenalty) - 2 * (inc - 1) + pbs, increments: inc, pbs };
}

const DIRS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
/** Deviation of a missed splash weapon. */
export function splashDeviation(d8, increments = 1) {
  return { direction: DIRS[(Math.max(1, int(d8)) - 1) % 8], squares: Math.max(1, int(increments)) };
}

/** Rounds to store so a condition applied off-turn still covers the target's next `n` turns. */
export function offTurnRounds(n, isTargetsTurn) {
  return n + (isTargetsTurn ? 0 : 1);
}

export function castsProvoking(spell) {
  const s = spell?.system || {};
  const time = String(s.castingTime || s.time || s.activation?.type || "");
  if (/swift|immediate|free/i.test(time)) return false;
  if (truthy(s.quickened) || /quicken/i.test(JSON.stringify(s.metamagic || ""))) return false;
  return true;
}
