/**
 * Pure 3.5e SRD combat attack & damage resolution helpers.
 * No Foundry globals so everything can be unit-tested directly with Node.
 */

import { applyEnergyToDamage, buildWeaponDerived } from "./combat-rules.mjs";
import { CTSDND35 } from "./config.mjs";
import { applyDamageReduction, sneakDiceForClasses } from "./open-rules.mjs";
import { runRulesStage } from "./rules-extensions.mjs";
import { critImmuneType, hasPowerfulBuild } from "./phb-rest.mjs";
import { getSizeMods } from "./size-rules.mjs";
import { computeVitalityFromHp } from "./status-effects.mjs";
import { buildCriticalDamageFormula } from "./house-rules.mjs";
import { analyzeFeats, resolveRoundModifiers, resolveTwf } from "./table-combat.mjs";
import { applyLiveRangeToAttack, resolveAttackCombatRange } from "./weapon-range.mjs";
import { concealmentAgainst, deniedDexAgainst, immuneToCrits, isThrowableMelee, meleeAcPenalty, splitExtraDice } from "./combat-traits.mjs";

export const UNARMED_ATTACK_ID = "__unarmed__";

function truthy(value) {
  return value === true || value === "true";
}

/**
 * Format a signed attack modifier (e.g. "+5", "-1", "+0").
 * @param {number} n
 * @returns {string}
 */
export function formatSigned(n) {
  const v = Math.floor(Number(n) || 0);
  return v >= 0 ? `+${v}` : `${v}`;
}

/**
 * Classify a weapon/attack item's attack mode.
 * @param {object} system
 * @returns {{ key: string, isRanged: boolean, isTouch: boolean, isThrown: boolean, label: string }}
 */
export function classifyAttackMode(system = {}) {
  if (system.breathWeapon === true || system.breathWeapon === "true") {
    return { key: "breath", isRanged: true, isTouch: false, isThrown: false, label: "Breath" };
  }
  const raw = String(system.derived?.monster?.mode || system.weaponSubtype || system.attackType || system.actionType || "melee").trim();
  const lower = raw.toLowerCase();
  const isThrown = truthy(system.thrown) || lower.includes("thrown");
  const isTouch = lower === "touch" || lower === "rangedtouch" || lower === "rtouch" || lower === "mtouch" || lower.includes("touch");
  const isRanged =
    lower === "ranged" ||
    lower === "rangedtouch" ||
    lower === "rwak" ||
    lower === "rtouch" ||
    lower.includes("ranged") ||
    isThrown;

  if (isRanged && isTouch) return { key: "rangedTouch", isRanged: true, isTouch: true, isThrown, label: "Ranged Touch" };
  if (isTouch) return { key: "touch", isRanged: false, isTouch: true, isThrown: false, label: "Touch" };
  if (isThrown) return { key: "thrown", isRanged: true, isTouch: false, isThrown: true, label: "Thrown" };
  if (isRanged) return { key: "ranged", isRanged: true, isTouch: false, isThrown: false, label: "Ranged" };
  return { key: "melee", isRanged: false, isTouch: false, isThrown: false, label: "Melee" };
}

/**
 * Resolve the target's applicable AC and defensive traits for an incoming attack.
 * @param {object} targetSystem
 * @param {{ isRanged?: boolean, isTouch?: boolean, acMode?: "auto"|"normal"|"touch"|"flatFooted" }} [opts]
 */
function finiteIntOr(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function getTargetDefense(targetSystem = {}, opts = {}) {
  const attrs = targetSystem.attributes || {};
  const acData = attrs.ac || {};
  const normal = finiteIntOr(acData.normal, 10);
  const touch = finiteIntOr(acData.touch, normal);
  const flatFooted = finiteIntOr(acData.flatFooted, normal);
  const flatFootedTouch = finiteIntOr(acData.flatFootedTouch, touch - Math.max(0, normal - flatFooted));
  const prone = Boolean(acData.prone || targetSystem.details?.status?.conditions?.prone);
  const vsMelee = finiteIntOr(acData.vsMelee, prone ? normal - 4 : normal);
  const vsRanged = finiteIntOr(acData.vsRanged, prone ? normal + 4 : normal);
  const isFlatFlag = deniedDexAgainst(opts.target ?? targetSystem, opts.attacker ?? null, { isRanged: Boolean(opts.isRanged), distanceFt: opts.distanceFt ?? null });

  const mode = opts.acMode || "auto";
  let ac = normal;
  let acLabel = "AC";

  if (mode === "touch") {
    ac = touch;
    acLabel = "Touch AC";
  } else if (mode === "flatFooted") {
    ac = opts.isTouch ? flatFootedTouch : flatFooted;
    acLabel = opts.isTouch ? "Flat-Footed Touch AC" : "Flat-Footed AC";
  } else if (mode === "normal") {
    ac = normal;
    acLabel = "AC";
  } else {
    // Auto mode follows 3.5e SRD attack subtype and target conditions
    if (opts.isTouch && isFlatFlag) {
      ac = flatFootedTouch;
      acLabel = "Flat-Footed Touch AC";
    } else if (opts.isTouch) {
      ac = touch;
      acLabel = "Touch AC";
    } else if (isFlatFlag) {
      ac = flatFooted;
      acLabel = "Flat-Footed AC";
    } else if (prone) {
      ac = opts.isRanged ? vsRanged : vsMelee;
      acLabel = opts.isRanged ? "AC (prone vs ranged)" : "AC (prone vs melee)";
    }
    if (prone && (opts.isTouch || isFlatFlag)) {
      ac += opts.isRanged ? 4 : -4;
      acLabel += opts.isRanged ? " (prone vs ranged)" : " (prone vs melee)";
    }
    const held = opts.isRanged ? null : meleeAcPenalty(targetSystem);
    if (held?.value) {
      ac -= held.value;
      acLabel += ` (${held.label} −${held.value})`;
    }
  }

  const creatureType = targetSystem.details?.creatureType || targetSystem.traits?.type || "";
  const isUndeadOrConstruct = /\b(undead|construct)\b/i.test(String(creatureType));
  const typeImmune = critImmuneType(creatureType) && !(opts.crittingUndeadConstructs && isUndeadOrConstruct) && !attrs.subsystems?.loseImmunity?.includes("critical");
  const critImmune = typeImmune || truthy(attrs.critImmune) || immuneToCrits(targetSystem, opts);
  const fortification = Math.max(0, Math.min(100, Math.floor(Number(attrs.fortification) || 0)));
  const concealment = concealmentAgainst(opts.target ?? targetSystem, opts.attacker ?? null, opts.distanceFt ?? null);

  return {
    ac,
    acLabel,
    deniedDex: mode === "flatFooted" || (mode === "auto" && isFlatFlag),
    normal,
    touch,
    flatFooted,
    dr: !Array.isArray(attrs.dr) ? [] : attrs.subsystems?.drPenalty ? attrs.dr.map((r) => ({ ...r, amount: Math.max(0, (Number(r?.amount) || 0) - attrs.subsystems.drPenalty) })) : attrs.dr,
    energy: attrs.energy || {},
    fortification,
    critImmune,
    concealment,
  };
}

/**
 * Evaluate a single d20 attack roll against a target AC.
 * @param {object} params
 * @param {number} params.total
 * @param {number} params.natural
 * @param {number|null} params.targetAc  Pass null when rolling without a target.
 * @param {number} [params.threat]
 * @param {boolean} [params.critImmune]
 * @param {number} [params.concealmentPct]
 * @param {number|null} [params.concealmentRoll]
 */
export function evaluateAttackRoll({
  total,
  natural,
  targetAc = null,
  threat = 20,
  critImmune = false,
  concealmentPct = 0,
  concealmentRoll = null,
}) {
  const nat = Math.floor(Number(natural) || 0);
  const tot = Math.floor(Number(total) || 0);
  const isNat1 = nat === 1;
  const isNat20 = nat === 20;

  if (concealmentPct > 0 && concealmentRoll != null && concealmentRoll !== "" && Number.isFinite(Number(concealmentRoll)) && Math.floor(Number(concealmentRoll)) <= concealmentPct) {
    return {
      hit: false,
      missReason: "concealment",
      isThreat: false,
      isNat20,
      isNat1,
    };
  }

  if (isNat1) {
    return { hit: false, missReason: "fumble", isThreat: false, isNat20: false, isNat1: true };
  }

  let hit = true;
  let missReason = "";
  if (targetAc != null && targetAc !== "" && Number.isFinite(Number(targetAc))) {
    if (isNat20) {
      hit = true;
    } else if (tot >= Math.floor(Number(targetAc))) {
      hit = true;
    } else {
      hit = false;
      missReason = "ac";
    }
  }

  const threatMin = Math.min(20, Math.max(2, Math.floor(Number(threat) || 20)));
  const isThreat = hit && !isNat1 && nat >= threatMin && !critImmune;

  return { hit, missReason, isThreat, isNat20, isNat1 };
}

/**
 * Build an effective damage formula, optionally appending a flat bonus or multiplying for a crit.
 * In 3.5e SRD, precision dice (sneak attack) are not multiplied on a critical hit, while base
 * weapon dice and flat bonuses are; here we multiply the base formula terms cleanly by repeating
 * the whole roll when critical, matching standard tabletop rolling.
 * @param {string} baseFormula
 * @param {number} [bonusDamage]
 * @param {number} [multiplier]
 * @returns {string}
 */
export function composeDamageFormula(baseFormula, bonusDamage = 0, multiplier = 1, extraFormula = "", critDamageMode = "standard") {
  const base = String(baseFormula || "").trim();
  const bonus = Math.floor(Number(bonusDamage) || 0);
  const mult = Math.max(1, Math.floor(Number(multiplier) || 1));
  const extra = String(extraFormula || "").trim();

  let core = base && base !== "0" ? base : "";
  if (bonus !== 0) {
    if (core) core = `${core} ${bonus > 0 ? "+" : "-"} ${Math.abs(bonus)}`;
    else core = String(bonus);
  }
  const scaled = !core ? "" : mult <= 1 ? core : buildCriticalDamageFormula(core, mult, critDamageMode);
  if (scaled && extra && extra !== "0") return `${scaled} + ${extra}`;
  return scaled || (extra && extra !== "0" ? extra : "0");
}

/**
 * Damage formula for one weapon hit. On a critical hit, extra dice such as flaming
 * are rolled once, and a charge multiplier combines with the crit multiplier
 * (already folded into derived.multiplier).
 */
export function weaponDamageFormula(derived = {}, baseFormula = "", bonusDamage = 0, multiplier = 1, extraFormula = "", critDamageMode = "standard") {
  let base = String(baseFormula || "").trim();
  let extra = String(extraFormula || "").trim();
  if (multiplier > 1) {
    if (derived?.damageFormulaSingle && base === derived.damageFormulaNoSneak) base = derived.damageFormulaSingle;
    if (!derived?.multiplyAllDice) {
      const split = splitExtraDice(base);
      if (split.extra) {
        base = split.core;
        extra = extra && extra !== "0" ? `${split.extra} + ${extra}` : split.extra;
      }
    }
  }
  return composeDamageFormula(base, bonusDamage, multiplier, extra, critDamageMode);
}

/**
 * Apply target energy immunity/vulnerability/resistance and damage reduction.
 * @param {object} params
 * @param {number} params.rawAmount
 * @param {string} [params.damageType]
 * @param {object} [params.derived]
 * @param {object} [params.targetDefense]
 */
export function resolveIncomingDamage({ rawAmount, damageType = "", derived = {}, targetDefense = {} }) {
  const raw = Math.max(0, Math.floor(Number(rawAmount) || 0));
  const notes = [];
  const energyRes = applyEnergyToDamage(raw, damageType, targetDefense.energy || {});
  if (energyRes.note) notes.push(energyRes.note);

  const drRes = energyRes.isEnergy || derived.ignoreDr
    ? { amount: energyRes.amount, applied: 0, bypass: "" }
    : applyDamageReduction(energyRes.amount, {
        magic: Boolean(derived.magic),
        material: derived.material || "",
        alignment: derived.alignment || "",
        bypass: derived.bypass || [],
        damageType,
        dr: targetDefense.dr || [],
      });
  if (drRes.applied > 0) {
    notes.push(`DR ${drRes.applied}/${drRes.bypass || "—"}`);
  }

  const finalAmount = Math.max(0, Math.floor(Number(drRes.amount) || 0));
  return {
    rawAmount: raw,
    finalAmount,
    notes,
    energy: energyRes,
    drApplied: Math.max(0, Math.floor(Number(drRes.applied) || 0)),
    drBypass: drRes.bypass || "",
    afterEnergy: Math.max(0, Math.floor(Number(energyRes.amount) || 0)),
  };
}

/**
 * Compute HP patch for dealing lethal or nonlethal damage.
 * Lethal damage consumes manual temp HP first, then tracked tempSources, then HP.
 * Nonlethal damage adds to hp.nonlethal.
 * @param {{ hp: object, amount: number, nonlethal?: boolean }} params
 */
export function computeDamageApplication({ hp = {}, amount = 0, nonlethal = false }) {
  const dmg = Math.max(0, Math.floor(Number(amount) || 0));
  const curHp = Math.floor(Number(hp.value) || 0);
  const curTemp = Math.max(0, Math.floor(Number(hp.temp) || 0));
  const curNonlethal = Math.max(0, Math.floor(Number(hp.nonlethal) || 0));
  const curSources = Array.isArray(hp.tempSources)
    ? hp.tempSources.map((row) => ({ label: String(row?.label || ""), amount: Math.max(0, Math.floor(Number(row?.amount) || 0)) }))
    : [];

  if (dmg === 0) {
    return {
      previousHp: curHp,
      nextHp: curHp,
      tempAbsorbed: 0,
      hpLost: 0,
      nonlethalAdded: 0,
      patch: {},
    };
  }

  if (nonlethal) {
    const nextNonlethal = curNonlethal + dmg;
    return {
      previousHp: curHp,
      nextHp: curHp,
      tempAbsorbed: 0,
      hpLost: 0,
      nonlethalAdded: dmg,
      patch: {
        "system.attributes.hp.nonlethal": nextNonlethal,
      },
    };
  }

  let remaining = dmg;
  let tempAbsorbed = 0;
  let nextTemp = curTemp;
  if (nextTemp > 0 && remaining > 0) {
    const take = Math.min(nextTemp, remaining);
    nextTemp -= take;
    remaining -= take;
    tempAbsorbed += take;
  }

  let sourcesChanged = false;
  const nextSources = curSources.map((row) => ({ ...row }));
  for (const row of nextSources) {
    if (remaining <= 0) break;
    if (row.amount > 0) {
      const take = Math.min(row.amount, remaining);
      row.amount -= take;
      remaining -= take;
      tempAbsorbed += take;
      sourcesChanged = true;
    }
  }

  const nextHp = curHp - remaining;
  const patch = {
    "system.attributes.hp.value": nextHp,
  };
  if (nextTemp !== curTemp) patch["system.attributes.hp.temp"] = nextTemp;
  if (sourcesChanged) patch["system.attributes.hp.tempSources"] = nextSources;

  return {
    previousHp: curHp,
    nextHp,
    tempAbsorbed,
    hpLost: remaining,
    nonlethalAdded: 0,
    patch,
  };
}

/**
 * Build the fallback Unarmed Strike context for an actor without an unarmed item.
 * @param {object} actor
 */
function buildUnarmedDerived(actor) {
  const systemData = actor?.system || {};
  const attrs = systemData.attributes || {};
  const items = [...(actor?.items || [])];
  const feats = attrs.featProfile || analyzeFeats(items);
  const bab = Math.floor(Number(attrs.bab?.total) || 0);
  const round = resolveRoundModifiers(attrs.combat || {}, feats, bab);
  const sizeKey = systemData.traits?.effectiveSize || systemData.traits?.size || "med";
  const monkLevel = items.reduce(
    (sum, item) => sum + (item.type === "class" && /^monk\b/i.test(item.name || "") ? Math.floor(Number(item.system?.level) || 0) : 0),
    0,
  );
  const mods = {
    str: Math.floor(Number(systemData.abilities?.str?.mod) || 0),
    dex: Math.floor(Number(systemData.abilities?.dex?.mod) || 0),
    con: Math.floor(Number(systemData.abilities?.con?.mod) || 0),
    int: Math.floor(Number(systemData.abilities?.int?.mod) || 0),
    wis: Math.floor(Number(systemData.abilities?.wis?.mod) || 0),
    cha: Math.floor(Number(systemData.abilities?.cha?.mod) || 0),
  };

  const unarmedSystem = {
    weaponSubtype: "melee",
    weaponType: "unarmed",
    damageFormula: monkLevel > 0 ? "" : "1d3",
    damageSize: "med",
    damageType: "bludgeoning",
    nonlethal: monkLevel <= 0 && !items.some((item) => (item.type === "feat" || item.type === "feature") && /^improved unarmed strike$/i.test(String(item.name || "").trim())),
    proficient: true,
    light: true,
    critRange: 20,
    critMultiplier: 2,
  };

  if (actor?.ctsAttackContext) {
    const ctx = { ...actor.ctsAttackContext, itemName: "Unarmed Strike", itemType: "attack", rapidShot: false, manyshot: false, item: { name: "Unarmed Strike", type: "attack", system: unarmedSystem } };
    runRulesStage("itemAttackContext", actor, systemData, ctx);
    ctx.item.system.derived = buildWeaponDerived(unarmedSystem, ctx);
    runRulesStage("afterWeapon", actor, systemData, ctx.item);
    return { unarmedSystem, derived: ctx.item.system.derived };
  }

  const derived = buildWeaponDerived(unarmedSystem, {
    itemName: "Unarmed Strike",
    bab,
    strMod: mods.str,
    dexMod: mods.dex,
    mods,
    sizeAttack: getSizeMods(sizeKey).attack || 0,
    attackPenalty: attrs.attackRollPenalty || 0,
    meleeAttackPenalty: (feats.flawNoncombatant ? 2 : 0) - Math.trunc(Number(attrs.itemMeleeAttackBonus) || 0),
    rangedAttackPenalty: feats.flawShaky ? 2 : 0,
    damagePenalty: attrs.damageRollPenalty || 0,
    meleeDamageBonus: Math.trunc(Number(attrs.itemMeleeDamageBonus) || 0),
    cannotAttack: Boolean(attrs.conditionFlags?.cannotAttack),
    weaponFinesse: Boolean(feats.weaponFinesse),
    flanking: Boolean(round.flanking),
    higherGround: Boolean(round.higherGround),
    pointBlank: Boolean(round.pointBlank),
    rapidShot: false,
    powerAttack: round.powerAttack || 0,
    weaponFocus: feats.weaponFocus || [],
    greaterWeaponFocus: feats.greaterWeaponFocus || [],
    epicWeaponFocus: feats.epicWeaponFocus || [],
    weaponSpec: feats.weaponSpec || [],
    greaterWeaponSpec: feats.greaterWeaponSpec || [],
    epicWeaponSpec: feats.epicWeaponSpec || [],
    improvedCritical: feats.improvedCritical || [],
    manyshot: false,
    sneakDice: sneakDiceForClasses(items),
    sneakAttack: Boolean(attrs.combat?.sneakAttack),
    monkLevel,
    flurry: Boolean(attrs.combat?.flurry),
    underwater: Boolean(attrs.combat?.underwater),
    sizeKey,
    powerfulBuild: hasPowerfulBuild({
      race: systemData.details?.race || "",
      items,
    }),
    critImmune: false,
    ambidexterity: !!feats.ambidexterity,
    twf: resolveTwf(items, feats),
  });

  return { unarmedSystem, derived };
}

/**
 * Collect all available attacks for an actor (weapon + attack items, plus fallback Unarmed Strike).
 * @param {object} actor
 * @returns {Array<object>}
 */
export function collectAvailableAttacks(actor, { distanceFt = null } = {}) {
  if (!actor) return [];
  const items = [...(actor.items || [])];
  const rows = [];
  let hasUnarmed = false;

  for (const item of items) {
    if (item.type !== "weapon" && item.type !== "attack") continue;
    if (/unarmed/i.test(String(item.name || "")) || item.system?.weaponType === "unarmed") {
      hasUnarmed = true;
    }
    const derived = item.system?.derived;
    if (!derived?.attackBonuses?.length) continue;
    const breathWeapon = item.system?.breathWeapon === true
      || item.system?.breathWeapon === "true"
      || /breath weapon/i.test(String(item.name || ""));
    let mode = classifyAttackMode(breathWeapon ? { ...item.system, breathWeapon: true } : isThrowableMelee(item.system) ? { ...item.system, thrown: false } : item.system);
    const returning = truthy(item.system?.returning) || Boolean(derived.returning);
    const consumeAmmo = !returning && truthy(item.system?.consumeAmmo);
    const quantity = Math.max(0, Math.floor(Number(item.system?.quantity) || 0));
    const breathRange = Math.max(0, Math.floor(Number(item.system?.breath?.size || item.system?.range) || 0));
    const combatRange = resolveAttackCombatRange(actor, item, { distanceFt, isRanged: Boolean(mode.isRanged) });
    if (combatRange.thrownFromMelee) {
      mode = { ...mode, key: "thrown", isRanged: true, isThrown: true, label: "Thrown" };
    }
    const rangedAttack = applyLiveRangeToAttack({
      item,
      mode,
      attackBonuses: [...derived.attackBonuses],
      attackLabel: derived.attackLabel || derived.attackBonuses.map(formatSigned).join("/"),
      primaryBonus: derived.attackBonuses[0],
      notes: Array.isArray(derived.notes) ? [...derived.notes] : [],
      incrementFt: combatRange.incrementFt,
    }, distanceFt);

    rows.push({
      id: item.id || item._id,
      item,
      name: item.name,
      img: item.img || "icons/svg/sword.svg",
      itemType: item.type,
      isUnarmedFallback: false,
      mode,
      attackBonuses: [...(rangedAttack.attackBonuses || derived.attackBonuses)],
      attackLabel: rangedAttack.attackLabel || derived.attackLabel || derived.attackBonuses.map(formatSigned).join("/"),
      primaryBonus: rangedAttack.primaryBonus ?? derived.attackBonuses[0],
      primaryBonusLabel: formatSigned(rangedAttack.primaryBonus ?? derived.attackBonuses[0]),
      baseDamageFormula: derived.baseDamageFormula || derived.damageFormula || "0",
      damageFormula: derived.damageFormula || "0",
      damageType: derived.damageType || "",
      threat: derived.threat ?? 20,
      multiplier: derived.multiplier ?? 2,
      critLabel: "",
      nonlethal: Boolean(derived.nonlethal),
      notes: Array.isArray(rangedAttack.notes) ? [...rangedAttack.notes] : [],
      consumeAmmo,
      quantity,
      outOfAmmo: consumeAmmo && quantity <= 0,
      canFullAttack: derived.attackBonuses.length > 1,
      derived,
      rangeFt: breathWeapon && breathRange ? breathRange : combatRange.rangeFt,
      reachFt: combatRange.reachFt,
      minReachFt: combatRange.minReachFt,
      incrementFt: combatRange.incrementFt,
      breathWeapon,
      special: item.type === "attack",
    });
  }

  // Sort: weapons first (alphabetical), then attack items (alphabetical)
  rows.sort((a, b) => {
    if (a.itemType !== b.itemType) return a.itemType === "weapon" ? -1 : 1;
    return String(a.name).localeCompare(String(b.name));
  });

  if (!hasUnarmed) {
    const { unarmedSystem, derived } = buildUnarmedDerived(actor);
    rows.push({
      id: UNARMED_ATTACK_ID,
      item: null,
      name: "Unarmed Strike",
      img: "icons/skills/melee/unarmed-punch-fist.webp",
      itemType: "attack",
      isUnarmedFallback: true,
      mode: classifyAttackMode(unarmedSystem),
      attackBonuses: [...derived.attackBonuses],
      attackLabel: derived.attackLabel,
      primaryBonus: derived.attackBonuses[0],
      primaryBonusLabel: formatSigned(derived.attackBonuses[0]),
      baseDamageFormula: derived.baseDamageFormula || derived.damageFormula,
      damageFormula: derived.damageFormula,
      damageType: derived.damageType,
      threat: derived.threat,
      multiplier: derived.multiplier,
      critLabel: derived.threat < 20 ? `${derived.threat}–20/×${derived.multiplier}` : `20/×${derived.multiplier}`,
      nonlethal: Boolean(derived.nonlethal),
      notes: [...derived.notes],
      consumeAmmo: false,
      quantity: 1,
      outOfAmmo: false,
      canFullAttack: derived.attackBonuses.length > 1,
      derived,
      reachFt: resolveActorReachFt(actor),
      minReachFt: 0,
      special: false,
    });
  }

  // Fix critLabel formatting cleanly for all rows
  for (const row of rows) {
    row.critLabel = row.threat < 20 ? `${row.threat}–20/×${row.multiplier}` : `20/×${row.multiplier}`;
  }

  return rows;
}

/**
 * Edge-to-edge distance in feet between two tokens using 3.5e SRD 5-10-5 diagonals.
 * @param {object} a  { x, y, document: { width, height } }
 * @param {object} b  { x, y, document: { width, height } }
 * @param {number} gridSize
 * @param {number} gridDistanceFt
 * @returns {number|null}
 */
export function tokenDistanceFt(a, b, gridSize = 100, gridDistanceFt = 5) {
  if (!a || !b || !gridSize) return null;
  const feet = Number.isFinite(Number(gridDistanceFt)) && Number(gridDistanceFt) > 0 ? Number(gridDistanceFt) : 5;
  const ax = Math.round((a.x ?? a.document?.x ?? 0) / gridSize);
  const ay = Math.round((a.y ?? a.document?.y ?? 0) / gridSize);
  const aw = Math.max(1, Math.floor(Number(a.document?.width ?? a.width) || 1));
  const ah = Math.max(1, Math.floor(Number(a.document?.height ?? a.height) || aw));

  const bx = Math.round((b.x ?? b.document?.x ?? 0) / gridSize);
  const by = Math.round((b.y ?? b.document?.y ?? 0) / gridSize);
  const bw = Math.max(1, Math.floor(Number(b.document?.width ?? b.width) || 1));
  const bh = Math.max(1, Math.floor(Number(b.document?.height ?? b.height) || bw));

  const dx = bx >= ax + aw ? bx - (ax + aw) + 1 : ax >= bx + bw ? ax - (bx + bw) + 1 : 0;
  const dy = by >= ay + ah ? by - (ay + ah) + 1 : ay >= by + bh ? ay - (by + bh) + 1 : 0;
  const steps = Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2);
  return steps * feet;
}

/**
 * Melee reach in feet for combat checks. Missing values fall back to 5 ft.
 * @param {object|null} actor
 * @param {number} [fallback=5]
 * @returns {number}
 */
export function resolveActorReachFt(actor, fallback = 5) {
  const raw = actor?.system?.traits?.reachFt;
  const n = Math.floor(Number(raw));
  if (raw === null || raw === undefined || raw === "" || !Number.isFinite(n)) {
    return Math.max(0, Math.floor(Number(fallback) || 5));
  }
  return Math.max(5, n);
}

/**
 * Whether a melee attack cannot legally strike a target at the given distance.
 * Ranged attacks and missing distance (no target / no tokens) are never blocked.
 * @param {{ isRanged?: boolean, distanceFt?: number|null, reachFt?: number }} [opts]
 * @returns {boolean}
 */
export function isAttackOutOfReach({ isRanged = false, distanceFt = null, reachFt = 5, rangeFt = null, minReachFt = 0 } = {}) {
  if (distanceFt === null || distanceFt === undefined || distanceFt === "") return false;
  const dist = Number(distanceFt);
  if (!Number.isFinite(dist)) return false;
  if (isRanged) {
    if (rangeFt === null || rangeFt === undefined || rangeFt === "") return false;
    const range = Number(rangeFt);
    if (!Number.isFinite(range)) return false;
    return dist > range;
  }
  const reach = Number(reachFt);
  const reachLimit = Number.isFinite(reach) ? Math.max(0, reach) : 5;
  if (dist > reachLimit) return true;
  const minReach = Number(minReachFt);
  return Number.isFinite(minReach) && minReach > 0 && dist + 0.01 < minReach;
}

/**
 * Qualitative health label for targets the player doesn't own/observe.
 * @param {number} value
 * @param {number} max
 * @param {number} [nonlethal=0]
 * @returns {{ label: string, cssClass: string, pct: number }}
 */
export function describeHealthState(value, max, nonlethal = 0) {
  const hp = Math.floor(Number(value) || 0);
  const maxHp = Math.max(1, Math.floor(Number(max) || 0));
  const nl = Math.max(0, Math.floor(Number(nonlethal) || 0));
  const pct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
  if (hp <= -10) return { label: "Dead", cssClass: "dead", pct: 0 };
  if (hp < 0) return { label: "Dying", cssClass: "critical", pct: 0 };
  if (hp === 0) return { label: nl > 0 ? "Unconscious" : "Disabled", cssClass: "critical", pct: 0 };
  if (nl > hp) return { label: "Unconscious", cssClass: "critical", pct };
  if (nl === hp && nl > 0) return { label: "Staggered", cssClass: "critical", pct };
  if (pct <= 25) return { label: "Critical", cssClass: "critical", pct };
  if (pct <= 50) return { label: "Bloodied", cssClass: "bloodied", pct };
  if (pct < 100) return { label: "Wounded", cssClass: "wounded", pct };
  return { label: "Uninjured", cssClass: "healthy", pct: 100 };
}

/**
 * Format a plain-text narrative combat sentence for chat:
 *   "Name attacks Target with Weapon and ..."
 * @param {object} params
 * @returns {string}
 */
export function formatCombatChatSentence({
  attackerName = "Attacker",
  targetName = "",
  weaponName = "an attack",
  outOfAmmo = false,
  hit = false,
  hasTarget = false,
  autoKilled = false,
  confirmedCrit = false,
  multiplier = 2,
  swingFumbled = false,
  missReason = "",
  damageSummary = "",
  rollTotal = 0,
}) {
  const lead = targetName
    ? `${attackerName} attacks ${targetName} with ${weaponName} and `
    : `${attackerName} attacks with ${weaponName} and `;

  if (outOfAmmo) return `${lead}is out of ammunition.`;

  if (!hasTarget) {
    if (swingFumbled) return `${lead}fumbles, losing their turn!`;
    if (missReason === "fumble") return `${lead}rolls a natural 1.`;
    return damageSummary
      ? `${lead}rolls ${rollTotal} (${damageSummary} damage).`
      : `${lead}rolls ${rollTotal}.`;
  }

  if (hit) {
    if (autoKilled) {
      return `${lead}slays ${targetName || "the target"} outright!`;
    }
    if (confirmedCrit) {
      return damageSummary
        ? `${lead}scores a critical hit (×${multiplier}) for ${damageSummary} damage!`
        : `${lead}scores a critical hit (×${multiplier})!`;
    }
    return damageSummary
      ? `${lead}hits for ${damageSummary} damage!`
      : `${lead}hits!`;
  }

  if (missReason === "concealment") return `${lead}misses due to concealment.`;
  if (missReason === "incorporeal") return `${lead}passes harmlessly through.`;
  if (missReason === "deflected") return `${lead}has the shot deflected.`;
  if (swingFumbled) return `${lead}fumbles, losing their turn!`;
  if (missReason === "fumble") return `${lead}critically misses (natural 1).`;
  return `${lead}misses.`;
}

/**
 * Parse a user-entered manual die/damage value (e.g. from physical dice rolled outside Foundry).
 * Returns null when blank or not a finite number; otherwise returns an integer clamped to [min, max].
 * @param {string|number|null|undefined} raw
 * @param {{ min?: number, max?: number }} [bounds]
 * @returns {number|null}
 */
export function parseManualRollValue(raw, { min = 0, max = Infinity } = {}) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  const intVal = Math.floor(num);
  return Math.min(max, Math.max(min, intVal));
}

/**
 * Determine whether a Combatant document represents the given attacker (token or actor).
 * Prefers tokenId when both sides have one so unlinked duplicate tokens are distinguished accurately.
 * @param {object|null|undefined} combatant
 * @param {{ actorId?: string|null, actorUuid?: string|null, tokenId?: string|null }} [attacker]
 * @returns {boolean}
 */
export function isCombatantForAttacker(combatant, { actorId = null, actorUuid = null, tokenId = null } = {}) {
  if (!combatant) return false;
  if (combatant.tokenId && tokenId) {
    return combatant.tokenId === tokenId;
  }
  if (combatant.actor?.uuid && actorUuid) {
    return combatant.actor.uuid === actorUuid;
  }
  if (combatant.actorId && actorId) {
    return combatant.actorId === actorId;
  }
  return false;
}

const SKIP_TURN_CONDITIONS = new Set(["dead", "unconscious", "dying"]);
const SKIP_TURN_VITALITIES = new Set(["dead", "unconscious", "dying", "stable"]);

/**
 * Determine whether a combatant should be skipped when advancing turns because they
 * are defeated, dead, unconscious, or dying (including nonlethal unconsciousness).
 * Disabled (0 HP, 0 nonlethal) and staggered (nonlethal === HP) combatants can still act.
 * @param {object|null|undefined} combatant
 * @returns {boolean}
 */
export function isCombatantTurnSkipped(combatant) {
  if (!combatant) return true;
  if (combatant.isDefeated || combatant.defeated) return true;

  const actor = combatant.actor;
  if (!actor) return false;

  const statuses = actor.statuses;
  if (statuses && typeof statuses.has === "function") {
    for (const key of SKIP_TURN_CONDITIONS) {
      if (statuses.has(key)) return true;
    }
  }

  const status = actor.system?.details?.status;
  const conditions = status?.conditions;
  if (conditions && typeof conditions === "object") {
    for (const key of SKIP_TURN_CONDITIONS) {
      if (truthy(conditions[key])) return true;
    }
  }

  const vitality = String(status?.vitality || "").toLowerCase();
  if (SKIP_TURN_VITALITIES.has(vitality)) return true;

  const hp = actor.system?.attributes?.hp;
  if (hp && typeof hp === "object") {
    const computed = computeVitalityFromHp({
      hpValue: hp.value,
      hpMax: hp.max,
      nonlethal: hp.nonlethal,
      creatureType: actor.system?.details?.creatureType || "",
      currentVitality: vitality || "normal",
    });
    if (SKIP_TURN_VITALITIES.has(computed.vitality)) return true;
    if (computed.conditions.some((c) => SKIP_TURN_CONDITIONS.has(c))) return true;
  }

  return false;
}

/**
 * Find the next turn index in `turns` after `currentTurn` that is not skipped.
 * Wraps to index 0 (`wrapped: true`) if no later combatant is active.
 * If only `currentTurn` is active, returns `{ turn: currentTurn, wrapped: true, skippedCount }`.
 * Returns `null` if `turns` is empty or every combatant is skipped.
 * @param {Array<object>} turns
 * @param {number|null|undefined} currentTurn
 * @param {(combatant: object) => boolean} [shouldSkip]
 * @returns {{ turn: number, wrapped: boolean, skippedCount: number } | null}
 */
export function findNextActiveTurn(turns, currentTurn, shouldSkip = isCombatantTurnSkipped) {
  if (!Array.isArray(turns) || turns.length === 0) return null;
  const len = turns.length;
  const start = Number.isInteger(currentTurn) && currentTurn >= 0 && currentTurn < len ? currentTurn : -1;

  let skippedCount = 0;
  for (let offset = 1; offset <= len; offset++) {
    const idx = (start + offset) % len;
    if (!shouldSkip(turns[idx])) {
      return {
        turn: idx,
        wrapped: start >= 0 && idx <= start,
        skippedCount,
      };
    }
    skippedCount++;
  }
  return null;
}
