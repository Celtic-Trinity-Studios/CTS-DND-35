/** Combat feats read from an actor's feats and features. */

import { actorHitDice } from "./rules-shared.mjs";
import { classLevelOf, featKey, int, plainText } from "./combat-traits.mjs";

const FEATS = {
  cleave: "cleave",
  greatCleave: "great cleave",
  mobility: "mobility",
  springAttack: "spring attack",
  shotOnTheRun: "shot on the run",
  whirlwind: "whirlwind attack",
  stunningFist: "stunning fist",
  improvedStunningFist: "improved stunning fist",
  deflectArrows: "deflect arrows",
  snatchArrows: "snatch arrows",
  improvedUnarmed: "improved unarmed strike",
  preciseShot: "precise shot",
  improvedPreciseShot: "improved precise shot",
  dodge: "dodge",
  improvedFeint: "improved feint",
  improvedGrapple: "improved grapple",
  improvedTrip: "improved trip",
  improvedDisarm: "improved disarm",
  improvedSunder: "improved sunder",
  improvedBullRush: "improved bull rush",
  improvedOverrun: "improved overrun",
  combatReflexes: "combat reflexes",
  improvedCombatReflexes: "improved combat reflexes",
  blindFight: "blind fight",
  pointBlankShot: "point blank shot",
  rideByAttack: "ride by attack",
  combatArchery: "combat archery",
};
const BY_NAME = new Map(Object.entries(FEATS).map(([k, v]) => [v, k]));

export function combatFeatItem(actor, key) {
  const want = FEATS[key];
  for (const item of actor?.items ?? []) {
    if ((item?.type === "feat" || item?.type === "feature") && featKey(String(item.name).replace(/\s*\([^)]*\)\s*$/, "")) === want) return item;
  }
  return null;
}

export function combatFeats(actor) {
  const cached = actor?.system?.attributes?.combatFeats;
  if (cached) return cached;
  return readCombatFeats(actor);
}

export function readCombatFeats(actor) {
  const out = {};
  for (const item of actor?.items ?? []) {
    if (item?.type !== "feat" && item?.type !== "feature") continue;
    const key = BY_NAME.get(featKey(String(item.name).replace(/\s*\([^)]*\)\s*$/, "")));
    if (key) out[key] = true;
  }
  const monk = classLevelOf(actor, "monk");
  if (monk > 0) out.improvedUnarmed = true;
  if (out.greatCleave) out.cleave = true;
  if (out.snatchArrows) out.deflectArrows = true;
  if (out.improvedPreciseShot) out.preciseShot = true;
  if (out.improvedCombatReflexes) out.combatReflexes = true;
  return out;
}

/** Stunning Fist uses per day and save DC. */
export function stunningFistProfile(actor) {
  const feats = combatFeats(actor);
  if (!feats.stunningFist) return null;
  const monk = classLevelOf(actor, "monk");
  const total = Math.max(monk, actorHitDice(actor));
  const max = monk + Math.floor(Math.max(0, total - monk) / 4);
  const wis = int(actor?.system?.abilities?.wis?.mod);
  return { max, dc: 10 + Math.floor(total / 2) + wis + (feats.improvedStunningFist ? 2 : 0) };
}

/** True when the Improved Grapple item already adds its +4 through item bonuses. */
export function grappleFeatAlreadyCounted(actor) {
  const item = combatFeatItem(actor, "improvedGrapple");
  if (!item) return true;
  if (Object.values(item.system?.changes || {}).some((c) => c?.key === "grapple")) return true;
  if (int(item.system?.modifiers?.grapple)) return true;
  return /\+4\s+(?:\w+\s+)?bonus on (?:all )?grapple checks/i.test(plainText(item.system?.description));
}
