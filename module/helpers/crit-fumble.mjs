/**
 * Pure D&D 3.5 Critical Hit & Fumble house-rule helpers.
 * No Foundry globals so everything can be unit-tested directly with Node.
 *
 * Rules:
 * - Natural 20: Automatic critical hit (unless target is crit-immune or fortification negates).
 *   Roll a 2nd die (confirmation). If it hits the target's AC, draw a crit card / roll a crit table.
 *   If the 2nd die is also a natural 20, roll a 3rd die; if the 3rd die is a natural 20, auto-kill!
 *   (If the 3rd die is not a natural 20, the 2nd nat 20 still confirms the hit and draws the effect.)
 * - Natural 1: Automatic fumble and the attacker loses their turn (remaining iterative attacks are lost).
 *   Roll a 2nd die. If the total is strictly below the target's AC, draw a fumble card / roll a fumble table.
 */

import { critImmuneType } from "./phb-rest.mjs";

function truthy(value) {
  return value === true || value === "true";
}

/**
 * Determine if an attack item uses touch and/or ranged targeting.
 * @param {object} [itemSystem]
 * @returns {{ isRanged: boolean, isTouch: boolean }}
 */
export function classifyAttackTargeting(itemSystem = {}) {
  const raw = String(itemSystem.weaponSubtype || itemSystem.attackType || itemSystem.actionType || "melee").trim();
  const lower = raw.toLowerCase();
  const isThrown = truthy(itemSystem.thrown) || lower.includes("thrown");
  const isTouch =
    lower === "touch" ||
    lower === "rangedtouch" ||
    lower === "rtouch" ||
    lower === "mtouch" ||
    lower.includes("touch");
  const isRanged =
    lower === "ranged" ||
    lower === "rangedtouch" ||
    lower === "rwak" ||
    lower === "rtouch" ||
    lower.includes("ranged") ||
    isThrown;
  return { isRanged, isTouch };
}

/**
 * Resolve a target actor's applicable AC, crit immunity, and fortification for an attack.
 * @param {object} [targetSystem]
 * @param {object} [itemSystem]
 * @returns {{ ac: number, acLabel: string, critImmune: boolean, fortification: number }}
 */
export function resolveTargetDefenseForAttack(targetSystem = {}, itemSystem = {}) {
  const attrs = targetSystem.attributes || {};
  const acData = attrs.ac || {};
  const normal = Number.isFinite(Number(acData.normal)) ? Math.floor(Number(acData.normal)) : 10;
  const touch = Number.isFinite(Number(acData.touch)) ? Math.floor(Number(acData.touch)) : normal;
  const flatFooted = Number.isFinite(Number(acData.flatFooted)) ? Math.floor(Number(acData.flatFooted)) : normal;
  const prone = Boolean(acData.prone || targetSystem.details?.status?.conditions?.prone);
  const vsMelee = Number.isFinite(Number(acData.vsMelee)) ? Math.floor(Number(acData.vsMelee)) : (prone ? normal - 4 : normal);
  const vsRanged = Number.isFinite(Number(acData.vsRanged)) ? Math.floor(Number(acData.vsRanged)) : (prone ? normal + 4 : normal);
  const isFlat = truthy(attrs.combat?.flatFooted) || acData.dexMode === "loseBonus" || acData.dexMode === "helpless";

  const { isRanged, isTouch } = classifyAttackTargeting(itemSystem);

  let ac = normal;
  let acLabel = "AC";
  if (isTouch && isFlat) {
    ac = Math.min(touch, flatFooted);
    acLabel = "Flat-Footed Touch AC";
  } else if (isTouch) {
    ac = touch;
    acLabel = "Touch AC";
  } else if (isFlat) {
    ac = flatFooted;
    acLabel = "Flat-Footed AC";
  } else if (prone) {
    ac = isRanged ? vsRanged : vsMelee;
    acLabel = isRanged ? "AC (prone vs ranged)" : "AC (prone vs melee)";
  }

  const creatureType = targetSystem.details?.creatureType || targetSystem.traits?.type || "";
  const critImmune = critImmuneType(creatureType) || truthy(attrs.critImmune);
  const fortification = Math.max(0, Math.min(100, Math.floor(Number(attrs.fortification) || 0)));

  return { ac, acLabel, critImmune, fortification };
}

/**
 * Evaluate the natural 20 confirmation (and optional 3rd die auto-kill) sequence.
 * @param {object} params
 * @param {number} params.confirmNatural  Natural d20 result on the 2nd (confirmation) roll.
 * @param {number} params.confirmTotal    Total result (d20 + bonus) on the 2nd roll.
 * @param {number|null} [params.targetAc] Applicable target AC, or null if no target selected.
 * @param {number|null} [params.thirdNatural] Natural d20 result on the 3rd roll (when confirmNatural === 20).
 * @returns {{
 *   isCritical: boolean,
 *   needsThirdDie: boolean,
 *   autoKill: boolean,
 *   drawEffect: boolean,
 *   needsManualConfirm: boolean,
 *   confirmStatus: "triple20"|"double20"|"hit"|"miss"|"unknown"
 * }}
 */
export function evaluateNat20Sequence({
  confirmNatural,
  confirmTotal,
  targetAc = null,
  thirdNatural = null,
}) {
  const cNat = Math.floor(Number(confirmNatural) || 0);
  const cTot = Math.floor(Number(confirmTotal) || 0);
  const hasTarget = targetAc != null && Number.isFinite(Number(targetAc));
  const ac = hasTarget ? Math.floor(Number(targetAc)) : null;

  if (cNat === 20) {
    if (thirdNatural == null) {
      return {
        isCritical: true,
        needsThirdDie: true,
        autoKill: false,
        drawEffect: false,
        needsManualConfirm: false,
        confirmStatus: "double20",
      };
    }
    const tNat = Math.floor(Number(thirdNatural) || 0);
    if (tNat === 20) {
      return {
        isCritical: true,
        needsThirdDie: false,
        autoKill: true,
        drawEffect: false,
        needsManualConfirm: false,
        confirmStatus: "triple20",
      };
    }
    // 2nd die was a natural 20 (always confirms a hit), so draw the crit effect even without a target AC.
    return {
      isCritical: true,
      needsThirdDie: false,
      autoKill: false,
      drawEffect: true,
      needsManualConfirm: false,
      confirmStatus: "double20",
    };
  }

  if (!hasTarget) {
    return {
      isCritical: true,
      needsThirdDie: false,
      autoKill: false,
      drawEffect: false,
      needsManualConfirm: cNat !== 1,
      confirmStatus: cNat === 1 ? "miss" : "unknown",
    };
  }

  const hit = cNat !== 1 && cTot >= ac;
  return {
    isCritical: true,
    needsThirdDie: false,
    autoKill: false,
    drawEffect: hit,
    needsManualConfirm: false,
    confirmStatus: hit ? "hit" : "miss",
  };
}

/**
 * Evaluate the natural 1 fumble confirmation sequence.
 * @param {object} params
 * @param {number} params.confirmTotal    Total result (d20 + bonus) on the 2nd roll.
 * @param {number|null} [params.targetAc] Applicable target AC, or null if no target selected.
 * @returns {{
 *   isFumble: boolean,
 *   losesTurn: boolean,
 *   drawEffect: boolean,
 *   needsManualConfirm: boolean,
 *   confirmStatus: "belowAc"|"saved"|"unknown"
 * }}
 */
export function evaluateNat1Sequence({ confirmTotal, targetAc = null }) {
  const cTot = Math.floor(Number(confirmTotal) || 0);
  const hasTarget = targetAc != null && Number.isFinite(Number(targetAc));
  if (!hasTarget) {
    return {
      isFumble: true,
      losesTurn: true,
      drawEffect: false,
      needsManualConfirm: true,
      confirmStatus: "unknown",
    };
  }

  const ac = Math.floor(Number(targetAc));
  const below = cTot < ac;
  return {
    isFumble: true,
    losesTurn: true,
    drawEffect: below,
    needsManualConfirm: false,
    confirmStatus: below ? "belowAc" : "saved",
  };
}

/**
 * Built-in Pathfinder-inspired Critical Hit effects (used when no custom RollTable or Cards deck is selected).
 */
export const BUILTIN_CRIT_EFFECTS = Object.freeze([
  { title: "Bleeding Wound", effect: "Normal crit damage, plus the target takes 1d6 bleed damage at the start of each turn until healed (DC 15 Heal or any magical healing)." },
  { title: "Bell Ringer", effect: "Normal crit damage, and the target is stunned for 1 round (Fortitude save DC 10 + 1/2 attacker level + Str/Dex mod reduces to dazed)." },
  { title: "Knockdown", effect: "Normal crit damage, and the target is knocked prone (Reflex save DC 15 negates)." },
  { title: "Disarming Strike", effect: "Normal crit damage, and you may make an immediate free disarm attempt against the target without provoking an attack of opportunity." },
  { title: "Hamstring", effect: "Normal crit damage, and the target's base land speed is halved until it receives at least 1 point of magical healing or a DC 15 Heal check." },
  { title: "Staggering Blow", effect: "Normal crit damage, and the target is staggered for 1d4 rounds." },
  { title: "Blinding Slash", effect: "Normal crit damage, and the target is blinded for 1 round (dazzled for 1d4 rounds after)." },
  { title: "Sundered Guard", effect: "Normal crit damage, and the target takes a -4 penalty to AC until the start of your next turn." },
  { title: "Pinpoint Strike", effect: "Normal crit damage, plus deal an extra 1d10 precision damage." },
  { title: "Winded", effect: "Normal crit damage, and the target is fatigued for 1d4 minutes (or exhausted if already fatigued)." },
  { title: "Ringing Ears", effect: "Normal crit damage, and the target is deafened for 1d4 rounds (-4 initiative, 20% arcane spell failure with verbal components)." },
  { title: "Off-Balance", effect: "Normal crit damage, and the target takes a -2 penalty on all attack rolls until the end of its next turn." },
  { title: "Armor Gap", effect: "Normal crit damage, and this attack ignores the target's damage reduction (if any) and deals +1d6 extra damage." },
  { title: "Intimidating Strike", effect: "Normal crit damage, and the target is shaken for 1d4 rounds (Will save DC 15 negates)." },
  { title: "Numbing Blow", effect: "Normal crit damage, and the target takes 1d2 points of Dexterity damage." },
  { title: "Crushing Force", effect: "Normal crit damage, and the target takes 1d2 points of Strength damage." },
  { title: "Opening the Guard", effect: "Normal crit damage, and the target provokes an attack of opportunity from one ally threatening it (your choice)." },
  { title: "Deep Gash", effect: "Normal crit damage, and the target is sickened for 1d4 rounds from the pain." },
  { title: "Momentum", effect: "Normal crit damage, and you gain a +2 morale bonus on attack rolls until the end of your next turn." },
  { title: "Devastating Blow", effect: "Increase your critical multiplier by +1 for this attack (e.g., ×2 becomes ×3)." },
]);

/**
 * Built-in Pathfinder-inspired Critical Fumble effects (used when no custom RollTable or Cards deck is selected).
 */
export const BUILTIN_FUMBLE_EFFECTS = Object.freeze([
  { title: "Dropped Weapon", effect: "You lose your grip and drop your weapon in your square (or a random adjacent square if ranged/thrown)." },
  { title: "Stumbled", effect: "You lose your footing and fall prone in your current square." },
  { title: "Wide Open", effect: "You provoke an attack of opportunity from one threatening foe of the GM's choice." },
  { title: "Off-Balance", effect: "You take a -2 penalty on all attack rolls until the end of your next turn." },
  { title: "Overextended", effect: "You take a -4 penalty to AC until the start of your next turn." },
  { title: "Twisted Wrist", effect: "You strain your weapon arm and take a -2 penalty to melee and ranged damage rolls for 1 minute (or until healed)." },
  { title: "Self-Strike", effect: "Your blow glances back into you — roll your weapon's base damage (without Str bonus) and apply half to yourself." },
  { title: "Tangled Footing", effect: "Your speed is halved on your next turn as you recover your stance." },
  { title: "Dazed Moment", effect: "The wild swing rattles you; you are flat-footed until the start of your next turn." },
  { title: "Weapon Wedged", effect: "Your weapon snags or jams. Freeing it requires a move action (or a DC 12 Strength check)." },
  { title: "Pulled Muscle", effect: "You are fatigued until you rest for 1 minute or receive any magical healing." },
  { title: "Blinded by Sweat", effect: "You are dazzled (-1 on attack rolls and sight-based checks) for 1d4 rounds." },
  { title: "Broken Grip", effect: "You must spend a swift or move action to readjust your weapon before you can attack with it again." },
  { title: "Spinning Wildly", effect: "You are sickened (-2 on attacks, weapon damage, saves, skills) for 1 round." },
  { title: "Friendly Fire?", effect: "If an ally is adjacent to your target (or in your line of fire), make a single attack roll at -4 against them; otherwise you are merely flat-footed until your next turn." },
  { title: "Snapped Strap", effect: "Your shield or armor shifts awkwardly — -2 penalty to AC until you spend a move action to adjust it." },
  { title: "Bad Footing", effect: "You stumble 5 feet in a random direction (provoking attacks of opportunity as normal if moving out of a threatened square)." },
  { title: "Jarring Miss", effect: "You strike something hard instead; take 1d4 nonlethal damage." },
  { title: "Clumsy Follow-Through", effect: "Your target gains a +2 bonus on its next attack roll against you before the end of its next turn." },
  { title: "Damaged Edge / String", effect: "Your weapon takes a -1 penalty on attack and damage rolls until repaired or re-strung (1 minute out of combat). For natural weapons, take 1d6 nonlethal damage instead." },
]);

/**
 * Pick an entry from the built-in crit or fumble list using a 1-based roll index.
 * @param {"crit"|"fumble"} kind
 * @param {number} rollIndex  1-based index (e.g. 1..20)
 * @returns {{ title: string, effect: string, index: number, total: number }}
 */
export function pickBuiltinEffect(kind, rollIndex) {
  const list = kind === "fumble" ? BUILTIN_FUMBLE_EFFECTS : BUILTIN_CRIT_EFFECTS;
  const total = list.length;
  const clamped = Math.max(1, Math.min(total, Math.floor(Number(rollIndex) || 1)));
  return { ...list[clamped - 1], index: clamped, total };
}

/**
 * Build a repeated damage formula for a critical multiplier (e.g. "1d8 + 3" × 2 -> "(1d8 + 3) + (1d8 + 3)").
 * @param {string} baseFormula
 * @param {number} multiplier
 * @returns {string}
 */
export function multiplyDamageFormula(baseFormula, multiplier = 2) {
  const core = String(baseFormula || "").trim();
  const mult = Math.max(1, Math.floor(Number(multiplier) || 1));
  if (!core || core === "0") return "0";
  if (mult <= 1) return core;
  return Array.from({ length: mult }, () => `(${core})`).join(" + ");
}
