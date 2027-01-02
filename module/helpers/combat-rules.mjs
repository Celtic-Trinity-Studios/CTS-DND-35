/**
 * 3.5e SRD combat, save, condition, and spellcasting helpers.
 * Pure functions so actor/item preparation and rolls share one path.
 */

import { computeThreatRange } from "./house-rules.mjs";
import { expandedThreat, rangeIncrementPenalty } from "./open-rules.mjs";
import { flurryPenalty, monkUnarmedDamage, weaponSizePenalty } from "./phb-rest.mjs";
import { getSizeLabel, resolveWeaponDamageSizes, scaleDamageFormula } from "./size-rules.mjs";
import { SRD_CLASS_PROGRESSION } from "./srd-class-progression.mjs";
import { isFinesseWeapon, metamagicProfile, schoolBonus, weaponChosen } from "./table-combat.mjs";
import { mountedAttackAdjustments } from "./mount-rules.mjs";
import { combineMultipliers, isMonkWeapon } from "./combat-traits.mjs";
import { saveAbilityFromText, spellDescription, spellMeta } from "./magic-meta.mjs";

/** Core classes whose compendium rows were imported as BAB medium / all saves low. */
export const CORE_CLASS_PROGRESSION = {
  barbarian: { bab: "high", fort: "high", ref: "low", will: "low", ability: "" },
  bard: { bab: "med", fort: "low", ref: "high", will: "high", ability: "cha" },
  cleric: { bab: "med", fort: "high", ref: "low", will: "high", ability: "wis" },
  druid: { bab: "med", fort: "high", ref: "low", will: "high", ability: "wis" },
  fighter: { bab: "high", fort: "high", ref: "low", will: "low", ability: "" },
  monk: { bab: "med", fort: "high", ref: "high", will: "high", ability: "" },
  paladin: { bab: "high", fort: "high", ref: "low", will: "low", ability: "wis" },
  ranger: { bab: "high", fort: "high", ref: "high", will: "low", ability: "wis" },
  rogue: { bab: "med", fort: "low", ref: "high", will: "low", ability: "" },
  sorcerer: { bab: "low", fort: "low", ref: "low", will: "high", ability: "cha" },
  wizard: { bab: "low", fort: "low", ref: "low", will: "high", ability: "int" },
};

const ABILITY_KEYS = {
  str: "str",
  strength: "str",
  dex: "dex",
  dexterity: "dex",
  con: "con",
  constitution: "con",
  int: "int",
  intelligence: "int",
  wis: "wis",
  wisdom: "wis",
  cha: "cha",
  charisma: "cha",
};

export function slugifyClassKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function normalizeAbilityKey(raw) {
  const key = ABILITY_KEYS[String(raw || "").trim().toLowerCase()];
  return key || "";
}

/**
 * Use stored BAB/saves unless the item still has the compendium stub.
 * Core and other SRD classes then take the printed class line.
 * @param {string} name
 * @param {object} system
 */
export function resolveClassCombatProgression(name, system = {}) {
  const storedBab = String(system.bab || "med").toLowerCase();
  const saves = system.saves || {};
  const fort = String(saves.fort || "low").toLowerCase();
  const ref = String(saves.ref || "low").toLowerCase();
  const will = String(saves.will || "low").toLowerCase();
  const stub = storedBab === "med" && fort === "low" && ref === "low" && will === "low";
  const key = String(name || "").trim().toLowerCase();
  const core = CORE_CLASS_PROGRESSION[key];
  const known = core || SRD_CLASS_PROGRESSION[key];
  if (stub && known) {
    return {
      bab: known.bab,
      saves: { fort: known.fort, ref: known.ref, will: known.will },
      ability: core?.ability || "",
      fromCore: true,
    };
  }
  return {
    bab: storedBab === "high" || storedBab === "low" || storedBab === "med" ? storedBab : "med",
    saves: {
      fort: fort === "high" ? "high" : "low",
      ref: ref === "high" ? "high" : "low",
      will: will === "high" ? "high" : "low",
    },
    ability: normalizeAbilityKey(system.spellcasting?.ability) || core?.ability || "",
    fromCore: false,
  };
}

/**
 * Extra attacks at BAB−5, BAB−10, … while the result is +1 or higher.
 * @param {number} bab
 * @returns {number[]}
 */
export function iterativeAttackBonuses(bab) {
  const start = Math.floor(Number(bab) || 0);
  const bonuses = [start];
  let next = start - 5;
  while (next >= 1) {
    bonuses.push(next);
    next -= 5;
  }
  return bonuses;
}

/**
 * Bonus spells of a given level from a high ability score (3.5e SRD Table 1–1).
 * @param {number} score
 * @param {number} spellLevel 1–9
 */
export function bonusSpellsForScore(score, spellLevel) {
  const level = Math.floor(Number(spellLevel) || 0);
  if (level <= 0) return 0;
  const s = Number(score);
  if (!Number.isFinite(s)) return 0;
  const mod = Math.floor((s - 10) / 2);
  if (mod < level) return 0;
  return 1 + Math.floor((mod - level) / 4);
}

function on(conditions, key) {
  return conditions?.[key] === true;
}

/**
 * Numeric condition effects. Fear conditions do not stack with each other.
 * Exhausted replaces fatigued. Pinned includes grappled. Helpless replaces “lose Dex bonus”.
 * @param {object} conditions
 */
export function summarizeConditions(conditions = {}) {
  const notes = [];
  let strPen = 0;
  let dexPen = 0;
  let checkPenalty = 0;
  let attackExtra = 0;
  let damagePenalty = 0;
  let acPenalty = 0;
  let dexMode = "normal";
  let speedHalves = 0;
  let verbalFail = 0;
  let cannotAttack = false;
  let prone = false;

  if (on(conditions, "exhausted")) {
    strPen += 6;
    dexPen += 6;
    speedHalves += 1;
    notes.push("Exhausted: −6 Str and Dex, speed halved");
  } else if (on(conditions, "fatigued")) {
    strPen += 2;
    dexPen += 2;
    notes.push("Fatigued: −2 Str and Dex");
  }

  if (on(conditions, "grappled") || on(conditions, "pinned")) {
    dexPen += 4;
    notes.push("Grappled: −4 Dex");
  }
  if (on(conditions, "pinned")) notes.push("Pinned: −4 AC vs melee");
  if (on(conditions, "entangled")) {
    dexPen += 4;
    attackExtra += 2;
    speedHalves += 1;
    notes.push("Entangled: −2 attack, −4 Dex, speed halved");
  }
  if (on(conditions, "restrained")) {
    dexPen += 4;
    attackExtra += 2;
    notes.push("Restrained: −2 attack, −4 Dex");
  }

  if (on(conditions, "panicked") || on(conditions, "frightened") || on(conditions, "shaken")) {
    checkPenalty += 2;
    notes.push("Fear: −2 on attacks, saves, skills, and ability checks");
  }
  if (on(conditions, "sickened") && !on(conditions, "nauseated")) {
    checkPenalty += 2;
    damagePenalty += 2;
    notes.push("Sickened: −2 on attacks, weapon damage, saves, skills, and ability checks");
  }
  if (on(conditions, "dazzled")) {
    attackExtra += 1;
    notes.push("Dazzled: −1 on attacks");
  }

  if (on(conditions, "nauseated")) {
    cannotAttack = true;
    notes.push("Nauseated: only a move action");
  }
  if (on(conditions, "dazed")) {
    cannotAttack = true;
    notes.push("Dazed: no actions");
  }

  if (on(conditions, "dead")) {
    dexMode = "helpless";
    cannotAttack = true;
    notes.push("Dead: creature is slain");
  }
  const helpless =
    on(conditions, "helpless") ||
    on(conditions, "unconscious") ||
    on(conditions, "paralyzed") ||
    on(conditions, "petrified");
  if (helpless && !on(conditions, "dead")) {
    dexMode = "helpless";
    cannotAttack = true;
    notes.push("Helpless: AC uses Dex 0 (−5), −4 AC vs melee");
  } else if (!on(conditions, "dead") && (on(conditions, "blinded") || on(conditions, "stunned") || on(conditions, "cowering"))) {
    dexMode = "loseBonus";
    acPenalty += 2;
    notes.push("Loses Dexterity bonus to AC and takes −2 AC");
  }
  if (on(conditions, "stunned")) {
    cannotAttack = true;
    notes.push("Stunned: no actions");
  }
  if (on(conditions, "cowering")) {
    cannotAttack = true;
    notes.push("Cowering: frozen in fear, no actions");
  }
  if (on(conditions, "blinded")) {
    speedHalves += 1;
    notes.push("Blinded: moves at half speed, 50% miss chance");
  }
  if (on(conditions, "prone")) {
    prone = true;
    notes.push("Prone: −4 melee attack, −4 AC vs melee, +4 AC vs ranged");
  }
  if (on(conditions, "slowed")) {
    speedHalves += 1;
    notes.push("Slowed: land speed halved");
  }
  if (on(conditions, "deafened")) {
    verbalFail = 20;
    notes.push("Deafened: −4 initiative, +20% failure on spells with verbal components");
  }
  if (on(conditions, "fascinated")) {
    cannotAttack = true;
    notes.push("Fascinated: no actions until the fascination ends");
  }
  if (on(conditions, "confused")) notes.push("Confused: roll 1d100 for the round's action");
  if (on(conditions, "dying") || on(conditions, "unconscious")) {
    cannotAttack = true;
    notes.push("Dying or unconscious: no actions");
  }
  if (on(conditions, "disabled") || on(conditions, "staggered")) {
    notes.push("Disabled or staggered: a single move or standard action, not both");
  }
  if (on(conditions, "invisible")) notes.push("Invisible: +2 attack, target loses Dex to AC, 50% concealment");
  if (on(conditions, "incorporeal")) notes.push("Incorporeal: immune to nonmagical attacks, 50% miss chance against corporeal magic attacks");

  return {
    meleeAttackPenalty: prone ? 4 : 0,
    meleeAcPenalty: (helpless && !on(conditions, "dead")) || on(conditions, "pinned") ? 4 : 0,
    initPenalty: on(conditions, "deafened") ? 4 : 0,
    missChance: on(conditions, "blinded") ? 50 : 0,
    strPen,
    dexPen,
    checkPenalty,
    attackPenalty: checkPenalty + attackExtra,
    damagePenalty,
    acPenalty,
    dexMode,
    speedHalves,
    verbalFail,
    cannotAttack,
    prone,
    notes,
  };
}

function truthy(value) {
  return value === true || value === "true";
}

function damageFormulaFromItem(system) {
  if (typeof system.damageFormula === "string" && system.damageFormula.trim()) return system.damageFormula.trim();
  if (Array.isArray(system.damage?.parts) && system.damage.parts.length) {
    const parts = system.damage.parts.map((part) => String(part?.[0] || "").trim()).filter(Boolean);
    if (parts.length) return parts.join(" + ");
  }
  if (typeof system.damage === "string" && system.damage.trim()) return system.damage.trim();
  return "";
}

/**
 * @param {object} system weapon or attack item system
 * @param {object} ctx actor attack context
 */
export function buildWeaponDerived(system = {}, ctx = {}) {
  const subtype = String(system.weaponSubtype || system.attackType || system.actionType || "melee").toLowerCase();
  const thrown = truthy(system.thrown) || subtype.includes("thrown");
  const ranged = subtype.includes("ranged") || subtype === "rwak" || subtype === "rtouch" || thrown;
  const finesse = truthy(system.finesse) || (!!ctx.weaponFinesse && isFinesseWeapon(system, ctx.itemName));
  const twoHanded = truthy(system.twoHanded);
  const offHand = truthy(system.offHand);
  const natural = system.weaponType === "natural" || truthy(system.natural);
  const spellLike = truthy(system.spellLike);
  const breathWeapon = truthy(system.breathWeapon) || /breath weapon/i.test(String(ctx.itemName || ""));
  const secondary = truthy(system.secondary);
  const proficient = system.proficient !== false && system.proficient !== "false" && !ctx.nonproficient;

  const mods = ctx.mods || {};
  const override = normalizeAbilityKey(system.ability);
  let atkAbility = ranged ? Number(ctx.dexMod) || 0 : Number(ctx.strMod) || 0;
  if (!ranged && finesse && (Number(ctx.dexMod) || 0) > atkAbility) atkAbility = Number(ctx.dexMod) || 0;
  if (override && mods[override] != null) atkAbility = Number(mods[override]) || 0;

  const enhancement = Math.floor(Number(system.effectiveEnhancement ?? system.enhancement) || 0);
  const broken = system.broken === true || system.broken === "true";
  const misc = Math.floor(Number(system.attackMisc ?? (typeof system.attackBonus === "number" ? system.attackBonus : 0)) || 0);
  const bab = Math.floor(Number(ctx.bab) || 0);
  const sizeAttack = Math.floor(Number(ctx.sizeAttack) || 0);
  const attackPenalty = Math.floor(Number(ctx.attackPenalty) || 0);
  const meleeAttackPenalty = Math.floor(Number(ctx.meleeAttackPenalty) || 0);
  const rangedAttackPenalty = Math.floor(Number(ctx.rangedAttackPenalty) || 0);
  const rangeAttackPenalty = ranged ? rangedAttackPenalty : meleeAttackPenalty;
  const nonprof = proficient ? 0 : 4;
  const sizeFit = weaponSizePenalty(ctx.sizeKey || "med", system.weaponSize || ctx.sizeKey || "med", {
    powerfulBuild: Boolean(ctx.powerfulBuild),
  });
  const masterwork = (system.masterwork === true || system.masterwork === "true") && (enhancement <= 0 || ctx.stackAllBonuses) ? 1 : 0;
  let full = bab + atkAbility + sizeAttack + enhancement + masterwork + misc - attackPenalty - rangeAttackPenalty - nonprof - sizeFit.penalty;
  if (broken) full -= 2;

  let attackBonuses;
  if (breathWeapon) attackBonuses = [0];
  else if (natural || spellLike) attackBonuses = [secondary ? full - 5 : full];
  else if (offHand) attackBonuses = [full];
  else attackBonuses = iterativeAttackBonuses(bab).map((iter) => full - bab + iter);

  const str = Number(ctx.strMod) || 0;
  let damageAbility = 0;
  if (spellLike || breathWeapon) {
    damageAbility = 0;
  } else if (!ranged || thrown) {
    if (offHand || secondary) damageAbility = str > 0 ? Math.floor(str / 2) : str;
    else if (twoHanded) damageAbility = str > 0 ? Math.floor(str * 1.5) : str;
    else damageAbility = str;
  }
  damageAbility += enhancement;
  damageAbility -= Math.floor(Number(ctx.damagePenalty) || 0);
  if (!ranged && !spellLike) damageAbility += Math.trunc(Number(ctx.meleeDamageBonus) || 0);
  if (ranged && !spellLike) damageAbility += Math.trunc(Number(ctx.rangedDamageBonus) || 0);
  if (broken) damageAbility -= 2;

  const notes = [];
  if (broken) notes.push("Broken −2 attack and damage");
  if (ctx.nonproficient) notes.push("Not proficient −4");
  if (!ranged && ctx.proneAttack) notes.push("Prone −4");
  if (Array.isArray(ctx.combatNotes)) notes.push(...ctx.combatNotes);
  const unarmed = /unarmed/i.test(String(ctx.itemName || "")) || system.weaponType === "unarmed";
  if (sizeFit.note) notes.push(sizeFit.note);
  if (ctx.underwater && !natural && !/pierc/i.test(String(system.damageType || ""))) {
    notes.push("Underwater: half damage unless the attack is piercing");
  }
  const mountedAdj = mountedAttackAdjustments({
    mounted: !!ctx.mounted,
    gait: ctx.mountGait || "still",
    charging: !!ctx.mountCharging,
    ranged,
    weaponName: ctx.itemName,
    weaponSystem: system,
    mountedArchery: !!ctx.mountedArchery,
    spiritedCharge: !!ctx.spiritedCharge,
  });
  if (mountedAdj.attack) {
    notes.push(...mountedAdj.notes.filter((note) => /Mounted/.test(note)));
  }
  let situational = Math.floor(Number(ctx.situationalAttack) || 0);
  if (!ranged && ctx.flanking) {
    situational += 2;
    notes.push("Flanking +2");
  }
  if (!ranged && ctx.higherGround) {
    situational += 1;
    notes.push("Higher ground +1");
  }
  if (ranged && ctx.pointBlank) {
    situational += 1;
    damageAbility += 1;
    notes.push("Point Blank Shot +1");
  }
  if (weaponChosen(ctx.itemName, ctx.weaponFocus)) {
    situational += 1;
    notes.push("Weapon Focus +1");
  }
  if (weaponChosen(ctx.itemName, ctx.greaterWeaponFocus)) {
    situational += 1;
    notes.push("Greater Weapon Focus +1");
  }
  if (weaponChosen(ctx.itemName, ctx.epicWeaponFocus)) {
    situational += 2;
    notes.push("Epic Weapon Focus +2");
  }
  if (weaponChosen(ctx.itemName, ctx.weaponSpec)) {
    damageAbility += 2;
    notes.push("Weapon Specialization +2");
  }
  if (weaponChosen(ctx.itemName, ctx.greaterWeaponSpec)) {
    damageAbility += 2;
    notes.push("Greater Weapon Specialization +2");
  }
  if (weaponChosen(ctx.itemName, ctx.epicWeaponSpec)) {
    damageAbility += 4;
    notes.push(ranged ? "Epic Weapon Specialization +4 within 30 ft." : "Epic Weapon Specialization +4");
  }
  const power = !ranged ? Math.max(0, Math.floor(Number(ctx.powerAttack) || 0)) : 0;
  if (power) {
    situational -= power;
    damageAbility += twoHanded ? power * 2 : power;
    notes.push(`Power Attack −${power} attack, +${twoHanded ? power * 2 : power} damage`);
  }

  const doubleWeapon = system.double === true || system.double === "true";
  let twf = ctx.twf || (doubleWeapon ? { primary: 4, off: 4, extra: 0, light: true } : null);
  if (twf && !ctx.twf && ctx.ambidexterity) {
    twf = {
      ...twf,
      primary: Math.max(0, twf.primary - 2),
      off: Math.max(0, twf.off - 2),
      ambidexterity: true,
    };
  }
  if (twf && !natural) {
    if (offHand) {
      const base = full - twf.off + situational;
      attackBonuses = [base];
      if (twf.extra >= 1) attackBonuses.push(base - 5);
      if (twf.extra >= 2) attackBonuses.push(base - 10);
      notes.push(`Off-hand −${twf.off}`);
      if (twf.ambidexterity) notes.push("Ambidexterity +2");
    } else if (!secondary) {
      attackBonuses = attackBonuses.map((bonus) => bonus - twf.primary + situational);
      notes.push(doubleWeapon ? `Double weapon −${twf.primary}` : `Two-weapon fighting −${twf.primary}`);
      if (doubleWeapon) {
        attackBonuses.push(full - twf.off + situational);
        notes.push("Double weapon off-hand end");
      }
      if (twf.ambidexterity) notes.push("Ambidexterity +2");
    } else {
      attackBonuses = attackBonuses.map((bonus) => bonus + situational);
    }
  } else {
    attackBonuses = attackBonuses.map((bonus) => bonus + situational);
  }

  if (ctx.underwater && !natural && !/pierc/i.test(String(system.damageType || ""))) {
    attackBonuses = attackBonuses.map((bonus) => bonus - 2);
  }
  if (mountedAdj.attack) {
    attackBonuses = attackBonuses.map((bonus) => bonus + mountedAdj.attack);
  }
  if (ctx.flurry && ctx.monkLevel && !natural && !spellLike && isMonkWeapon(system, ctx.itemName)) {
    const pen = flurryPenalty(ctx.monkLevel);
    const monk = Math.floor(Number(ctx.monkLevel) || 0);
    const flurryBab = Math.max(bab, bab + monk - Math.floor((monk * 3) / 4));
    const top = attackBonuses[0] + (flurryBab - bab) - pen;
    attackBonuses = iterativeAttackBonuses(flurryBab).map((iter) => top - flurryBab + iter);
    const extraAttacks = Number(ctx.monkLevel) >= 11 ? 2 : 1;
    for (let k = 0; k < extraAttacks; k++) attackBonuses.unshift(attackBonuses[0]);
    notes.push(`Flurry −${pen}, ${extraAttacks === 2 ? "two extra attacks" : "extra attack"}`);
  }
  if (ctx.rapidShot && ranged && !natural && !offHand) {
    attackBonuses = attackBonuses.map((bonus) => bonus - 2);
    attackBonuses.unshift(attackBonuses[0]);
    notes.push("Rapid Shot −2, extra attack");
  }
  if (ranged && ctx.manyshot) {
    notes.push("Manyshot: extra arrows use this attack roll and their own damage");
  }

  const increments = Math.max(1, Math.floor(Number(system.rangeIncrements) || 1));
  if (ranged && increments > 1) {
    const rangePen = rangeIncrementPenalty(increments);
    attackBonuses = attackBonuses.map((bonus) => bonus - rangePen);
    notes.push(`Range increment ${increments}: −${rangePen}`);
  }

  const sneakDice = Math.max(0, Math.floor(Number(ctx.sneakDice) || 0));
  const { baseDamageSize, targetSize } = resolveWeaponDamageSizes(system, ctx, { isAttackItem: ctx.itemType === "attack" });
  const monkFormula = unarmed && ctx.monkLevel ? monkUnarmedDamage(ctx.monkLevel, targetSize) : "";
  if (monkFormula) notes.push(`Monk unarmed ${monkFormula}`);
  const rawBaseFormula = monkFormula || damageFormulaFromItem(system);
  const baseFormula = monkFormula ? monkFormula : scaleDamageFormula(rawBaseFormula, baseDamageSize, targetSize);
  if (!monkFormula && baseFormula && rawBaseFormula && baseFormula !== rawBaseFormula) {
    notes.push(`Size damage: ${rawBaseFormula} → ${baseFormula} (${getSizeLabel(baseDamageSize)} → ${getSizeLabel(targetSize)})`);
  }
  let damageFormulaNoSneak = baseFormula;
  if (damageAbility) damageFormulaNoSneak = baseFormula ? `${baseFormula} + ${damageAbility}` : String(damageAbility);
  if (!damageFormulaNoSneak) damageFormulaNoSneak = "0";
  const damageFormulaSingle = damageFormulaNoSneak;
  const chargeMultiplier = damageFormulaNoSneak !== "0" ? Math.max(1, mountedAdj.damageMultiplier || 1) : 1;
  if (chargeMultiplier > 1) {
    damageFormulaNoSneak = `(${damageFormulaNoSneak})*${mountedAdj.damageMultiplier}`;
    notes.push(...mountedAdj.notes.filter((note) => /damage/i.test(note)));
  }
  const sneakNow = ctx.sneakAttack && sneakDice && (!ranged || ctx.pointBlank || ctx.within30);
  const sneakDamageFormula = sneakNow ? `${sneakDice}d6` : "";
  const damageFormula = sneakDamageFormula ? `${damageFormulaNoSneak} + ${sneakDamageFormula}` : damageFormulaNoSneak;

  const threatSource = system.critRange != null && system.critRange !== "" ? system.critRange : system.critical?.range;
  const multiplierSource = system.critMultiplier != null && system.critMultiplier !== "" ? system.critMultiplier : system.critical?.multiplier;
  const rawThreat = Math.min(20, Math.max(1, Math.floor(Number(threatSource) || 20)));
  const keen = truthy(system.keen) || String(ctx.itemName || "").toLowerCase().includes("keen");
  const improvedCritical = weaponChosen(ctx.itemName, ctx.improvedCritical);
  const threat = computeThreatRange(rawThreat, {
    keen,
    improvedCritical,
    stack: Boolean(ctx.stackKeenAndImprovedCrit),
  });
  if (threat < rawThreat) notes.push(`Threat ${threat}–20`);
  const multiplier = combineMultipliers(Math.max(2, Math.floor(Number(multiplierSource) || 2)), chargeMultiplier);
  if (ctx.sneakAttack && sneakDice && !ranged) {
    notes.push(`Sneak attack +${sneakDice}d6`);
  } else if (ctx.sneakAttack && sneakDice && ranged && (ctx.pointBlank || ctx.within30)) {
    notes.push(`Sneak attack +${sneakDice}d6 (point-blank)`);
  }
  const damageType = String(system.damageType || system.damage?.parts?.[0]?.[1] || "");
  const saveAbility = String(system.save?.ability || "ref").toLowerCase();
  const saveAbbr = saveAbility.startsWith("fort") ? "Fort" : saveAbility.startsWith("will") ? "Will" : "Ref";
  const saveDc = system.save?.dc != null && system.save?.dc !== "" ? Math.floor(Number(system.save.dc)) : null;
  const breathArea = system.breath?.shape && system.breath?.size
    ? `${Math.floor(Number(system.breath.size) || 0)} ft. ${system.breath.shape}`
    : "";
  const attackLabel = breathWeapon
    ? [saveDc != null && Number.isFinite(saveDc) ? `${saveAbbr} DC ${saveDc}` : "Breath", breathArea].filter(Boolean).join(" · ")
    : attackBonuses.map((n) => (n >= 0 ? `+${n}` : `${n}`)).join("/");

  const propsStr = String(system.properties || "");
  return {
    attackBonuses,
    attackLabel,
    baseDamageFormula: baseFormula || "0",
    damageFormulaNoSneak,
    ...(chargeMultiplier > 1 ? { damageFormulaSingle, chargeMultiplier } : {}),
    ...(spellLike || breathWeapon ? { multiplyAllDice: true } : {}),
    sneakDamageFormula,
    damageFormula,
    damageType,
    threat,
    multiplier,
    magic: enhancement > 0 || truthy(system.magic) || /\b(ghost|holy|unholy|axiomatic|anarchic)\b/i.test(propsStr),
    material: String(system.material || "").toLowerCase(),
    alignment: String(system.alignment || system.weaponAlignment || (/\bunholy\b/i.test(propsStr) ? "evil" : /\bholy\b/i.test(propsStr) ? "good" : /\baxiomatic\b/i.test(propsStr) ? "lawful" : /\banarchic\b/i.test(propsStr) ? "chaotic" : "")).toLowerCase(),
    nonlethal: truthy(system.nonlethal),
    critImmune: !!ctx.critImmune,
    cannotAttack: !!ctx.cannotAttack,
    proficient,
    notes,
  };
}

export function inferSaveAbility(system = {}) {
  const explicit = String(system.save?.ability || system.saveAbility || "").toLowerCase();
  if (explicit.startsWith("fort")) return "fort";
  if (explicit.startsWith("ref")) return "ref";
  if (explicit.startsWith("will")) return "will";
  const stored = String(system.saveText || system.save?.text || "").trim();
  if (stored) return saveAbilityFromText(stored);
  const desc = spellDescription(system);
  const cell = /Saving Throw:\s*(?:<\/[^>]+>|<br\s*\/?>|\s|<td[^>]*>)*([^<\n]+)/i.exec(desc);
  const plain = desc.replace(/<[^>]+>/g, " ");
  const blob = String(cell?.[1] || plain.match(/Saving Throw:\s*([^\n]+)/i)?.[1] || "").toLowerCase();
  if (blob) {
    const found = saveAbilityFromText(blob);
    if (found) return found;
    if (cell || blob.includes("none")) return "";
    if (blob.includes("fort")) return "fort";
    if (blob.includes("ref")) return "ref";
    return "";
  }
  return desc || system.srdName ? saveAbilityFromText(spellMeta(system).save) : "";
}

function spellMetamagicProfile(system) {
  const meta = { ...metamagicProfile(system) };
  const mm = system.metamagic || {};
  for (const [k, cost] of [["maximize", 3], ["enlarge", 1], ["widen", 3]]) {
    meta[k] = mm[k] === true || mm[k] === "true";
    if (meta[k]) meta.slotIncrease += cost;
  }
  return meta;
}

/**
 * @param {object} spellSystem
 * @param {object[]} summary spellcasting.summary rows
 * @param {object} actorSystem
 */
export function buildSpellDerived(spellSystem = {}, summary = [], actorSystem = {}) {
  const level = Math.max(0, Math.floor(Number(spellSystem.spellLevel) || 0));
  const want = String(spellSystem.casterClass || "").trim().toLowerCase();
  let caster = null;
  if (want) {
    caster = summary.find((row) => row.key === want || String(row.className || "").toLowerCase() === want) || null;
  }
  if (!caster) {
    const slotTotal = (row) => {
      const slots = Array.isArray(row.perDay) ? row.perDay : [];
      const hit = slots.find((slot) => Number(slot?.level) === level);
      return Number(hit?.total) || 0;
    };
    const capable = summary.filter((row) => slotTotal(row) > 0 || row.preparation === "invocation" || row.atWill);
    caster = capable.sort((a, b) => (b.casterLevel || 0) - (a.casterLevel || 0))[0] || summary[0] || null;
  }
  const abilityMod = Number(caster?.abilityMod) || 0;
  const meta = spellMetamagicProfile(spellSystem);
  const dcLevel = level + meta.heighten;
  const invocation = caster?.preparation === "invocation" || String(caster?.type || "").toLowerCase() === "invocation";
  const infusion = caster?.preparation === "infusion" || String(caster?.type || "").toLowerCase() === "infusion";
  const focus = invocation || infusion ? 0 : schoolBonus(spellSystem.school, actorSystem.attributes?.featProfile);
  const changeTotals = actorSystem.attributes?.changeTotals || {};
  const computedDc = 10 + dcLevel + abilityMod + focus + Math.trunc(Number(changeTotals.spellDc) || 0) + Math.trunc(Number(caster?.dcBonus) || 0);
  const override = spellSystem.save?.dc;
  const dc = override != null && override !== "" && Number.isFinite(Number(override)) ? Math.floor(Number(override)) : computedDc;
  const saveAbility = inferSaveAbility(spellSystem);
  const divineInvocation = invocation && caster?.divine === true;
  const arcane = (String(caster?.type || "").toLowerCase().includes("arcane") || invocation) && !divineInvocation;
  const verbal = spellSystem.components?.verbal !== false && !meta.silent;
  const somatic = spellSystem.components?.somatic !== false && !meta.still;
  const lightAsf = /^(bard|warlock)\b/i.test(String(caster?.className || caster?.key || "")) ? Math.floor(Number(actorSystem.spellcasting?.lightArmorAsf) || 0) : 0;
  const armorAsf = arcane && somatic && !infusion ? Math.max(0, Math.floor(Number(actorSystem.spellcasting?.arcaneSpellFailureTotal) || 0) - lightAsf) : 0;
  const deaf = verbal ? Math.max(0, Math.floor(Number(actorSystem.attributes?.conditionFlags?.verbalFail) || 0)) : 0;
  const failureChance = Math.min(100, armorAsf + deaf);
  const preparedRaw = spellSystem.prepared;
  const prepared = preparedRaw === true || preparedRaw === "true" ? 1 : Math.max(0, Math.floor(Number(preparedRaw) || 0));
  const negativeLevels = Math.max(0, Math.floor(Number(actorSystem.attributes?.negativeLevels) || 0));
  const forbidden = String(actorSystem.spellcasting?.forbiddenSchools || "").toLowerCase();
  const school = String(spellSystem.school || "").toLowerCase();
  const forbiddenHit = !!school && forbidden.split(/[,/]/).some((part) => part.trim() && school.includes(part.trim()));
  const spellLikeCaster = want === "spell-like" || String(caster?.type || "").toLowerCase() === "spell-like";
  const listedCasterLevel = spellLikeCaster ? Math.max(0, Math.floor(Number(spellSystem.casterLevel) || 0)) : 0;
  return {
    dc: caster || (override != null && override !== "") ? dc : null,
    casterLevel: Math.max(0, (listedCasterLevel || Number(caster?.casterLevel) || 0) - negativeLevels),
    className: caster?.className || "",
    classKey: caster?.key || "",
    ability: caster?.ability || "",
    saveAbility,
    failureChance,
    arcane,
    slotLevel: level + meta.slotIncrease,
    prepared,
    preparation: caster?.preparation || "",
    spellPenetration: Math.floor(Number(actorSystem.attributes?.featProfile?.spellPenetration) || 0) + Math.trunc(Number(changeTotals.spellPenetration) || 0),
    empower: meta.empower,
    maximize: meta.maximize,
    quicken: meta.quicken,
    concentrationDc: 15 + level + meta.slotIncrease,
    halfOnSave: truthy(spellSystem.save?.half) || (saveAbility && /\bhalf\b/i.test(spellMeta(spellSystem).save)) || /half damage/i.test(String(spellSystem.description || "")),
    forbiddenSchool: forbiddenHit,
    grappledSomatic: !!(actorSystem.details?.status?.conditions?.grappled && somatic),
  };
}

function readPreparedCount(spell) {
  const sys = spell?.system || {};
  const raw = sys.derived?.prepared ?? sys.prepared;
  if (raw === true || raw === "true") return 1;
  return Math.max(0, Math.floor(Number(raw) || 0));
}

function readSpellSlotLevel(spell) {
  const sys = spell?.system || {};
  const level = Math.max(0, Math.floor(Number(sys.spellLevel) || 0));
  if (sys.derived?.slotLevel != null && Number.isFinite(Number(sys.derived.slotLevel))) {
    return Math.max(0, Math.floor(Number(sys.derived.slotLevel)));
  }
  return Math.max(0, level + spellMetamagicProfile(sys).slotIncrease);
}

function spellBelongsToCasterRow(spell, row, singleCaster) {
  const sys = spell?.system || {};
  const dKey = String(sys.derived?.classKey || "").trim();
  if (dKey && dKey !== "combined") return dKey === row.key;
  const explicit = String(sys.casterClass || "").trim();
  if (explicit) {
    return slugifyClassKey(explicit) === row.key || explicit.toLowerCase() === String(row.className || "").trim().toLowerCase();
  }
  return singleCaster;
}

/**
 * Compute prepared-spell slot allowance for a single spell on an actor.
 * Shared by the actor sheet, Spellcasting Window, class tabs, and Item preUpdate.
 *
 * @param {{ spell: object, allSpells?: object[], summary?: object[] }} [opts]
 */
export function getPreparedSpellAllowance({ spell, allSpells = [], summary = [] } = {}) {
  const sys = spell?.system || {};
  const spellId = String(spell?.id ?? spell?._id ?? "");
  const slotLevel = readSpellSlotLevel(spell);
  const currentPrepared = readPreparedCount(spell);
  const rows = (Array.isArray(summary) ? summary : []).filter((r) => r && r.key !== "combined");
  const dKey = String(sys.derived?.classKey || "").trim();
  const explicit = String(sys.casterClass || "").trim();
  let row = null;
  if (dKey && dKey !== "combined") {
    row = rows.find((r) => r.key === dKey) || null;
  }
  if (!row && explicit) {
    const slug = slugifyClassKey(explicit);
    const lower = explicit.toLowerCase();
    row = rows.find((r) => r.key === slug || String(r.className || "").trim().toLowerCase() === lower) || null;
  }
  if (!row && rows.length === 1) {
    row = rows[0];
  }
  if (!row || row.preparation !== "prepared" || row.key === "spell-like" || String(row.type || "").toLowerCase() === "spell-like") {
    return {
      enforced: false,
      classKey: "",
      className: "",
      slotLevel,
      maxSlots: 0,
      currentPrepared,
      otherPrepared: 0,
      totalPrepared: currentPrepared,
      canPrepareMore: true,
    };
  }
  const slotRow = (Array.isArray(row.perDay) ? row.perDay : []).find((s) => Number(s?.level) === slotLevel);
  const maxSlots = Math.max(0, Math.floor(Number(slotRow?.total) || 0));
  const singleCaster = rows.length === 1;
  let otherPrepared = 0;
  for (const other of Array.isArray(allSpells) ? allSpells : []) {
    if (!other || other === spell) continue;
    if (other.type && other.type !== "spell") continue;
    const otherId = String(other.id ?? other._id ?? "");
    if (spellId && otherId && otherId === spellId) continue;
    if (!spellBelongsToCasterRow(other, row, singleCaster)) continue;
    if (readSpellSlotLevel(other) !== slotLevel) continue;
    otherPrepared += readPreparedCount(other);
  }
  const totalPrepared = otherPrepared + currentPrepared;
  return {
    enforced: true,
    classKey: row.key || "",
    className: row.className || "",
    slotLevel,
    maxSlots,
    currentPrepared,
    otherPrepared,
    totalPrepared,
    canPrepareMore: totalPrepared < maxSlots,
  };
}

/**
 * Clamp a requested prepared count against a spell's class/level slot allowance.
 * Decreasing an already over-prepared count is always allowed so players can step down cleanly.
 */
export function clampPreparedSpellCount(requested, allowance) {
  const next = Math.max(0, Math.floor(Number(requested) || 0));
  if (!allowance?.enforced) return next;
  if (next <= allowance.currentPrepared) return next;
  const maxForSpell = Math.max(0, allowance.maxSlots - allowance.otherPrepared);
  return Math.max(allowance.currentPrepared, Math.min(next, maxForSpell));
}

/**
 * Tooltip / warning message when a prepared spell slot level is full or unavailable.
 */
export function formatPreparedLimitMessage(allowance) {
  if (!allowance?.enforced || allowance.canPrepareMore) return "Prepare (memorize) one copy";
  if (allowance.maxSlots <= 0) {
    return `No level ${allowance.slotLevel} slots available at this class level`;
  }
  return `All ${allowance.maxSlots} level ${allowance.slotLevel} slot${allowance.maxSlots === 1 ? "" : "s"} prepared`;
}

const ENERGY_KEYS = ["fire", "cold", "acid", "electricity", "sonic"];

/**
 * @param {number} amount
 * @param {string} damageType
 * @param {object} energy
 */
export function applyEnergyToDamage(amount, damageType, energy = {}) {
  const type = String(damageType || "").toLowerCase();
  const hit = ENERGY_KEYS.find((key) => type.includes(key));
  const raw = Math.max(0, Math.floor(Number(amount) || 0));
  if (!hit) {
    return {
      amount: raw,
      note: "",
      isEnergy: false,
      rawAmount: raw,
      energyKey: "",
      immune: false,
      vulnerable: false,
      afterVulnerability: raw,
      resistance: 0,
    };
  }
  if (energy.immune?.[hit]) {
    return {
      amount: 0,
      note: `Immune to ${hit}`,
      isEnergy: true,
      rawAmount: raw,
      energyKey: hit,
      immune: true,
      vulnerable: false,
      afterVulnerability: raw,
      resistance: 0,
    };
  }
  let next = raw;
  let note = "";
  const vulnerable = Boolean(energy.vulnerable?.[hit]);
  if (vulnerable) {
    next = Math.floor(next * 1.5);
    note = `${hit} vulnerability`;
  }
  const afterVulnerability = next;
  const resist = Math.max(0, Math.floor(Number(energy.resist?.[hit]) || 0));
  if (resist) {
    next = Math.max(0, next - resist);
    note = note ? `${note}, resistance ${resist}` : `${hit} resistance ${resist}`;
  }
  return {
    amount: next,
    note,
    isEnergy: true,
    rawAmount: raw,
    energyKey: hit,
    immune: false,
    vulnerable,
    afterVulnerability,
    resistance: resist,
  };
}
