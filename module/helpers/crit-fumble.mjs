/**
 * Pure 3.5e SRD Critical Hit & Fumble house-rule helpers.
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
import { buildCriticalDamageFormula } from "./house-rules.mjs";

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
export function resolveTargetDefenseForAttack(targetSystem = {}, itemSystem = {}, { crittingUndeadConstructs = false } = {}) {
  const finiteIntOr = (v, fb) => (v == null || v === "" || !Number.isFinite(Number(v)) ? fb : Math.floor(Number(v)));
  const attrs = targetSystem.attributes || {};
  const acData = attrs.ac || {};
  const normal = finiteIntOr(acData.normal, 10);
  const touch = finiteIntOr(acData.touch, normal);
  const flatFooted = finiteIntOr(acData.flatFooted, normal);
  const flatFootedTouch = finiteIntOr(acData.flatFootedTouch, touch - Math.max(0, normal - flatFooted));
  const prone = Boolean(acData.prone || targetSystem.details?.status?.conditions?.prone);
  const vsMelee = finiteIntOr(acData.vsMelee, prone ? normal - 4 : normal);
  const vsRanged = finiteIntOr(acData.vsRanged, prone ? normal + 4 : normal);
  const isFlat = truthy(attrs.combat?.flatFooted) || acData.dexMode === "loseBonus" || acData.dexMode === "helpless";

  const { isRanged, isTouch } = classifyAttackTargeting(itemSystem);

  let ac = normal;
  let acLabel = "AC";
  if (isTouch && isFlat) {
    ac = flatFootedTouch;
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
  if (prone && (isTouch || isFlat)) {
    ac += isRanged ? 4 : -4;
    acLabel += isRanged ? " (prone vs ranged)" : " (prone vs melee)";
  }

  const creatureType = targetSystem.details?.creatureType || targetSystem.traits?.type || "";
  const isUndeadOrConstruct = /\b(undead|construct)\b/i.test(String(creatureType));
  const typeImmune = critImmuneType(creatureType) && !(crittingUndeadConstructs && isUndeadOrConstruct);
  const critImmune = typeImmune || truthy(attrs.critImmune);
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
  { id: "bleeding-wound", title: "Bleeding Wound", effect: "Normal crit damage, plus the target takes 1d6 bleed damage at the start of each turn until healed (DC 15 Heal or any magical healing)." },
  { id: "bell-ringer", title: "Bell Ringer", effect: "Normal crit damage, and the target is stunned for 1 round (Fortitude save DC 10 + 1/2 attacker level + Str/Dex mod reduces to dazed)." },
  { id: "knockdown", title: "Knockdown", effect: "Normal crit damage, and the target is knocked prone (Reflex save DC 15 negates)." },
  { id: "disarming-strike", title: "Disarming Strike", effect: "Normal crit damage, and you may make an immediate free disarm attempt against the target without provoking an attack of opportunity." },
  { id: "hamstring", title: "Hamstring", effect: "Normal crit damage, and the target's base land speed is halved until it receives at least 1 point of magical healing or a DC 15 Heal check." },
  { id: "staggering-blow", title: "Staggering Blow", effect: "Normal crit damage, and the target is staggered for 1d4 rounds." },
  { id: "blinding-slash", title: "Blinding Slash", effect: "Normal crit damage, and the target is blinded for 1 round (dazzled for 1d4 rounds after)." },
  { id: "sundered-guard", title: "Sundered Guard", effect: "Normal crit damage, and the target takes a -4 penalty to AC until the start of your next turn." },
  { id: "pinpoint-strike", title: "Pinpoint Strike", effect: "Normal crit damage, plus deal an extra 1d10 precision damage." },
  { id: "winded", title: "Winded", effect: "Normal crit damage, and the target is fatigued for 1d4 minutes (or exhausted if already fatigued)." },
  { id: "ringing-ears", title: "Ringing Ears", effect: "Normal crit damage, and the target is deafened for 1d4 rounds (-4 initiative, 20% arcane spell failure with verbal components)." },
  { id: "off-balance-crit", title: "Off-Balance", effect: "Normal crit damage, and the target takes a -2 penalty on all attack rolls until the end of its next turn." },
  { id: "armor-gap", title: "Armor Gap", effect: "Normal crit damage, and this attack ignores the target's damage reduction (if any) and deals +1d6 extra damage." },
  { id: "intimidating-strike", title: "Intimidating Strike", effect: "Normal crit damage, and the target is shaken for 1d4 rounds (Will save DC 15 negates)." },
  { id: "numbing-blow", title: "Numbing Blow", effect: "Normal crit damage, and the target takes 1d2 points of Dexterity damage." },
  { id: "crushing-force", title: "Crushing Force", effect: "Normal crit damage, and the target takes 1d2 points of Strength damage." },
  { id: "opening-the-guard", title: "Opening the Guard", effect: "Normal crit damage, and the target provokes an attack of opportunity from one ally threatening it (your choice)." },
  { id: "deep-gash", title: "Deep Gash", effect: "Normal crit damage, and the target is sickened for 1d4 rounds from the pain." },
  { id: "momentum", title: "Momentum", effect: "Normal crit damage, and you gain a +2 morale bonus on attack rolls until the end of your next turn." },
  { id: "devastating-blow", title: "Devastating Blow", effect: "Increase your critical multiplier by +1 for this attack (e.g., ×2 becomes ×3)." },
]);

/**
 * Built-in Pathfinder-inspired Critical Fumble effects (used when no custom RollTable or Cards deck is selected).
 */
export const BUILTIN_FUMBLE_EFFECTS = Object.freeze([
  { id: "dropped-weapon", title: "Dropped Weapon", effect: "You lose your grip and drop your weapon in your square (or a random adjacent square if ranged/thrown)." },
  { id: "stumbled", title: "Stumbled", effect: "You lose your footing and fall prone in your current square." },
  { id: "wide-open", title: "Wide Open", effect: "You provoke an attack of opportunity from one threatening foe of the GM's choice." },
  { id: "off-balance-fumble", title: "Off-Balance", effect: "You take a -2 penalty on all attack rolls until the end of your next turn." },
  { id: "overextended", title: "Overextended", effect: "You take a -4 penalty to AC until the start of your next turn." },
  { id: "twisted-wrist", title: "Twisted Wrist", effect: "You strain your weapon arm and take a -2 penalty to melee and ranged damage rolls for 1 minute (or until healed)." },
  { id: "self-strike", title: "Self-Strike", effect: "Your blow glances back into you — roll your weapon's base damage (without Str bonus) and apply half to yourself." },
  { id: "tangled-footing", title: "Tangled Footing", effect: "Your speed is halved on your next turn as you recover your stance." },
  { id: "dazed-moment", title: "Dazed Moment", effect: "The wild swing rattles you; you are flat-footed until the start of your next turn." },
  { id: "weapon-wedged", title: "Weapon Wedged", effect: "Your weapon snags or jams. Freeing it requires a move action (or a DC 12 Strength check)." },
  { id: "pulled-muscle", title: "Pulled Muscle", effect: "You are fatigued until you rest for 1 minute or receive any magical healing." },
  { id: "blinded-by-sweat", title: "Blinded by Sweat", effect: "You are dazzled (-1 on attack rolls and sight-based checks) for 1d4 rounds." },
  { id: "broken-grip", title: "Broken Grip", effect: "You must spend a swift or move action to readjust your weapon before you can attack with it again." },
  { id: "spinning-wildly", title: "Spinning Wildly", effect: "You are sickened (-2 on attacks, weapon damage, saves, skills) for 1 round." },
  { id: "friendly-fire", title: "Friendly Fire?", effect: "If an ally is adjacent to your target (or in your line of fire), make a single attack roll at -4 against them; otherwise you are merely flat-footed until your next turn." },
  { id: "snapped-strap", title: "Snapped Strap", effect: "Your shield or armor shifts awkwardly — -2 penalty to AC until you spend a move action to adjust it." },
  { id: "bad-footing", title: "Bad Footing", effect: "You stumble 5 feet in a random direction (provoking attacks of opportunity as normal if moving out of a threatened square)." },
  { id: "jarring-miss", title: "Jarring Miss", effect: "You strike something hard instead; take 1d4 nonlethal damage." },
  { id: "clumsy-follow-through", title: "Clumsy Follow-Through", effect: "Your target gains a +2 bonus on its next attack roll against you before the end of its next turn." },
  { id: "damaged-edge", title: "Damaged Edge / String", effect: "Your weapon takes a -1 penalty on attack and damage rolls until repaired or re-strung (1 minute out of combat). For natural weapons, take 1d6 nonlethal damage instead." },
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
export function multiplyDamageFormula(baseFormula, multiplier = 2, critDamageMode = "standard") {
  return buildCriticalDamageFormula(baseFormula, multiplier, critDamageMode);
}

export const RANDOM_DIRECTIONS = Object.freeze(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);

/**
 * Map a 1..8 roll to a compass direction.
 * @param {number} roll
 * @returns {string}
 */
export function directionFromD8(roll) {
  const idx = Math.max(1, Math.min(8, Math.floor(Number(roll) || 1))) - 1;
  return RANDOM_DIRECTIONS[idx];
}

/**
 * Compute Self-Strike damage (half of rolled base weapon damage, rounded down).
 * @param {number} rolledBaseDamage
 * @returns {number}
 */
export function computeSelfStrikeDamage(rolledBaseDamage) {
  const raw = Math.max(0, Math.floor(Number(rolledBaseDamage) || 0));
  return Math.floor(raw / 2);
}

/**
 * Check whether an attack/weapon is a natural weapon or unarmed strike.
 * @param {object} [itemSystem]
 * @param {string} [itemName]
 * @returns {boolean}
 */
export function isNaturalOrUnarmedWeapon(itemSystem = {}, itemName = "") {
  if (truthy(itemSystem.natural) || truthy(itemSystem.isUnarmedFallback)) return true;
  const wType = String(itemSystem.weaponType || "").trim().toLowerCase();
  if (wType === "natural" || wType === "unarmed") return true;
  if (/\bunarmed\b/i.test(String(itemName || ""))) return true;
  return false;
}

/**
 * Extract a weapon's base damage dice formula (without Str / flat damage bonuses).
 * @param {object} [itemSystem]
 * @param {object} [derived]
 * @returns {string}
 */
export function extractBaseDamageFormula(itemSystem = {}, derived = {}) {
  const fromDerived = String(derived?.baseDamageFormula || "").trim();
  if (fromDerived && fromDerived !== "0") return fromDerived;

  const part = String(itemSystem?.damage?.parts?.[0]?.[0] || "").trim();
  if (part && part !== "0") return part;

  const direct = String(
    itemSystem?.damageFormula ||
      (typeof itemSystem?.damage === "string" ? itemSystem.damage : "") ||
      itemSystem?.damageDice ||
      ""
  ).trim();
  if (direct && direct !== "0") return direct;

  // Last resort: strip trailing flat numeric modifiers from full derived damage formula
  const full = String(derived?.damageFormula || "").trim();
  if (!full || full === "0") return "1d3";
  const stripped = full.replace(/\s*[+-]\s*-?\d+(?!\s*[d\d])/gi, "").trim();
  return stripped || "1d3";
}

/**
 * Compute attacker level/HD for save DCs like Bell Ringer.
 * @param {object} [attacker]  Actor-like object ({ system, items }) or system object.
 * @returns {number}
 */
export function resolveAttackerLevel(attacker = {}) {
  const system = attacker?.system ?? attacker ?? {};
  const detailsLevel = Math.floor(Number(system.details?.level?.value ?? system.details?.level) || 0);
  if (detailsLevel > 0) return detailsLevel;

  let classTotal = 0;
  const items = attacker?.items ?? [];
  for (const item of items) {
    if (item?.type === "class") {
      classTotal += Math.max(0, Math.floor(Number(item.system?.level) || 0));
    }
  }
  const racialHd = Math.max(0, Math.floor(Number(system.details?.racialHd) || 0));
  const combined = classTotal + racialHd;
  if (combined > 0) return combined;

  const bab = Math.max(0, Math.floor(Number(system.attributes?.bab?.total) || 0));
  return Math.max(1, bab);
}

/**
 * Compute Bell Ringer Fortitude save DC: 10 + floor(level / 2) + attack ability mod (Str/Dex).
 * @param {object} [attacker]
 * @param {boolean} [isRanged]
 * @returns {number}
 */
export function computeBellRingerDc(attacker = {}, isRanged = false) {
  const system = attacker?.system ?? attacker ?? {};
  const level = resolveAttackerLevel(attacker);
  const strMod = Math.floor(Number(system.abilities?.str?.mod) || 0);
  const dexMod = Math.floor(Number(system.abilities?.dex?.mod) || 0);
  const mod = isRanged ? dexMod : Math.max(strMod, dexMod);
  return 10 + Math.floor(level / 2) + mod;
}

/**
 * Aggregate active automated crit/fumble modifiers stored on an actor.
 * @param {Array<object>} [effects]
 * @returns {{
 *   acBonus: number,
 *   attackBonus: number,
 *   damageBonus: number,
 *   speedHalves: number,
 *   flatFooted: boolean,
 *   notes: string[]
 * }}
 */
export function summarizeCritFumbleModifiers(effects = []) {
  let acBonus = 0;
  let attackBonus = 0;
  let damageBonus = 0;
  let speedHalves = 0;
  let flatFooted = false;
  const notes = [];

  if (!Array.isArray(effects)) {
    return { acBonus, attackBonus, damageBonus, speedHalves, flatFooted, notes };
  }

  for (const entry of effects) {
    if (!entry || typeof entry !== "object") continue;
    acBonus += Math.floor(Number(entry.acBonus) || 0);
    attackBonus += Math.floor(Number(entry.attackBonus) || 0);
    damageBonus += Math.floor(Number(entry.damageBonus) || 0);
    if (entry.speedHalf) speedHalves += 1;
    if (entry.flatFooted) flatFooted = true;
    const title = String(entry.title || "").trim();
    const note = String(entry.note || "").trim();
    if (title || note) {
      const roundsStr =
        entry.roundsLeft != null && Number.isFinite(Number(entry.roundsLeft))
          ? ` (${Math.max(1, Math.floor(Number(entry.roundsLeft)))}r)`
          : "";
      notes.push(note ? `${title}${roundsStr}: ${note}` : `${title}${roundsStr}`);
    }
  }

  return { acBonus, attackBonus, damageBonus, speedHalves, flatFooted, notes };
}

/**
 * Advance automated crit/fumble effects at the start of a combatant's turn.
 * - mode "self": collects bleed formulas on this actor and decrements `tickOn === "self"` entries.
 * - mode "source": decrements `tickOn === "source"` entries matching `sourceActorUuid`.
 * @param {Array<object>} [effects]
 * @param {{ mode?: "self"|"source", sourceActorUuid?: string|null }} [opts]
 * @returns {{
 *   nextEffects: Array<object>,
 *   changed: boolean,
 *   expired: Array<object>,
 *   bleeds: Array<{ title: string, formula: string }>,
 *   followUpConditions: Array<{ key: string, rounds: number, title: string }>
 * }}
 */
export function tickCritFumbleEffectsOnTurnStart(effects = [], { mode = "self", sourceActorUuid = null } = {}) {
  if (!Array.isArray(effects) || !effects.length) {
    return { nextEffects: [], changed: false, expired: [], bleeds: [], followUpConditions: [] };
  }

  const nextEffects = [];
  const expired = [];
  const bleeds = [];
  const followUpConditions = [];
  let changed = false;

  for (const entry of effects) {
    if (!entry || typeof entry !== "object") {
      changed = true;
      continue;
    }

    if (mode === "self" && entry.bleedFormula) {
      bleeds.push({ title: entry.title || "Bleed", formula: String(entry.bleedFormula) });
    }

    const shouldTick =
      (mode === "self" && entry.tickOn === "self") ||
      (mode === "source" && entry.tickOn === "source" && sourceActorUuid && entry.sourceActorUuid === sourceActorUuid);

    if (shouldTick && entry.roundsLeft != null && Number.isFinite(Number(entry.roundsLeft))) {
      const nextRounds = Math.floor(Number(entry.roundsLeft)) - 1;
      changed = true;
      if (nextRounds <= 0) {
        expired.push(entry);
        if (entry.onExpireCondition?.key) {
          followUpConditions.push({
            key: String(entry.onExpireCondition.key),
            rounds: Math.max(1, Math.floor(Number(entry.onExpireCondition.rounds) || 1)),
            title: entry.title || "",
          });
        }
        continue;
      }
      nextEffects.push({ ...entry, roundsLeft: nextRounds });
    } else {
      nextEffects.push(entry);
    }
  }

  return { nextEffects, changed, expired, bleeds, followUpConditions };
}

/**
 * Remove automated crit/fumble effects flagged with `clearOnHeal` when an actor receives healing.
 * @param {Array<object>} [effects]
 * @returns {{ nextEffects: Array<object>, cleared: Array<object>, clearedConditions: string[] }}
 */
export function clearHealClearedEffects(effects = []) {
  if (!Array.isArray(effects) || !effects.length) {
    return { nextEffects: [], cleared: [], clearedConditions: [] };
  }
  const nextEffects = [];
  const cleared = [];
  const clearedConditions = [];
  for (const entry of effects) {
    if (entry?.clearOnHeal) {
      cleared.push(entry);
      if (entry.clearsCondition) clearedConditions.push(String(entry.clearsCondition));
    } else if (entry) {
      nextEffects.push(entry);
    }
  }
  return { nextEffects, cleared, clearedConditions };
}
