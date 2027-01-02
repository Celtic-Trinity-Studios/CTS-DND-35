/**
 * Warlock eldritch blast and blast-shape attacks for the combat and casting screens.
 * Pure helpers so Node tests can cover attack lists without Foundry.
 */

import { buildWeaponDerived } from "./combat-rules.mjs";
import { classifyAttackMode, formatSigned } from "./combat-resolution.mjs";
import { getSizeMods } from "./size-rules.mjs";
import {
  classLevelsForSpecialClasses,
  isInvocationFeature,
  parseInvocationLabel,
  warlockEldritchBlast,
} from "./special-classes.mjs";
import { analyzeFeats, resolveRoundModifiers } from "./table-combat.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { blastSetup, blastPenetration, describeEssence, describeShape, invocationInfo, isInvocation } from "./warlock-essences.mjs";

export const ELDRITCH_BLAST_ATTACK_ID = "__eldritch_blast__";
export const HEALING_BLAST_ATTACK_ID = "__healing_blast__";
export const HIDEOUS_BLOW_ATTACK_ID = "__hideous_blow__";

export function actorItemList(actor) {
  const items = actor?.items;
  if (!items) return [];
  if (Array.isArray(items)) return items;
  try {
    return [...items];
  } catch {
    return [];
  }
}

export function warlockLevelOf(actor) {
  return classLevelsForSpecialClasses({ items: actorItemList(actor) }).warlock;
}

export function actorInvocations(actor) {
  return actorItemList(actor).filter((item) => {
    if (item?.type !== "spell" && item?.type !== "feature") return false;
    return Boolean(parseInvocationLabel(item.name) || isInvocationFeature(item));
  });
}

export function invocationBaseName(itemOrName) {
  const name = typeof itemOrName === "string" ? itemOrName : itemOrName?.name;
  const parsed = parseInvocationLabel(name);
  return String(parsed?.baseName || name || "")
    .replace(/\s*\(.*\)\s*$/, "")
    .trim()
    .toLowerCase();
}

export function knownBlastShapes(actor) {
  const shapes = new Set();
  for (const item of actorInvocations(actor)) {
    const parsed = parseInvocationLabel(item.name);
    if (parsed?.blastShape || /blast shape/i.test(String(item.name || ""))) {
      shapes.add(invocationBaseName(item));
    }
  }
  return shapes;
}

export function warlockBlastRangeFt(actor) {
  const stored = actor?.system?.rules?.subsystems?.warlock;
  if (stored?.shape !== undefined) return blastSetup(actor).range;
  return knownBlastShapes(actor).has("eldritch spear") ? 250 : 60;
}

/** Shape and essence for one blast, honoring an explicitly used invocation. */
export function warlockBlastSetup(actor, named = "") {
  const setup = blastSetup(actor, named);
  if (actor?.system?.rules?.subsystems?.warlock?.shape === undefined && !setup.shape) setup.range = warlockBlastRangeFt(actor);
  setup.srBonus = blastPenetration(actor, setup);
  return setup;
}

/** Attach spell resistance and essence riders so the Combat Window resolves them too. */
function attachBlastRiders(row, setup, { weapon = false } = {}) {
  const d = row.derived;
  const e = setup.essence;
  d.subBlast = { srCheck: setup.srCheck, srBonus: setup.srBonus, weapon };
  d.onHit = [...(d.onHit || [])];
  if (e?.rider) d.onHit.push({ kind: "sub", label: e.name, dc: setup.dc, level: setup.level, plan: e.rider });
  if (e?.extra?.length) {
    d.extraDamage = [...(d.extraDamage || []), ...e.extra.filter((x) => !x.also).map((x) => ({ formula: x.formula, type: e.type, label: e.name, vs: x.vs }))];
    for (const x of e.extra.filter((y) => y.also)) d.onHit.push({ kind: "sub", label: e.name, needs: [x.vs, x.also], plan: { hostile: true, damage: { formula: x.formula, type: e.type } } });
  }
  if (e) row.notes.push(`${e.name}: ${describeEssence(e) || "applied"}`);
}

function divineHealingWarlockRule() {
  if (!globalThis.game?.settings) return null;
  try {
    return getHouseRules().divineHealingWarlock === true;
  } catch {
    return null;
  }
}

export function warlockIsDivine(actor) {
  if (warlockLevelOf(actor) <= 0) return false;
  const chosen = actor?.system?.specialClasses?.warlock?.divine === true
    || actor?.system?.spellcasting?.warlock?.divine === true;
  const rule = divineHealingWarlockRule();
  if (rule === false) return false;
  if (rule === true) return chosen;
  const prepared = actor?.system?.specialClasses?.warlock;
  if (prepared && typeof prepared === "object" && prepared.divineAllowed === false) return false;
  return chosen;
}

/** Display name for the warlock's blast. Divine warlocks use Eldritch Heal. */
export function warlockBlastDisplayName(actor) {
  return warlockIsDivine(actor) ? "Eldritch Heal" : "Eldritch Blast";
}

export function isWarlockBlastName(itemOrName) {
  const base = invocationBaseName(itemOrName);
  return /^(eldritch blast|eldritch heal|healing blast)$/i.test(base);
}

export function warlockSpellCastKind(spell, actor = null) {
  if (!spell) return "";
  const divine = Boolean(actor && warlockIsDivine(actor));
  if (spell._warlockBlast === "heal" || spell.id === HEALING_BLAST_ATTACK_ID) return "heal";
  if (spell._warlockBlast === "damage" || spell.id === ELDRITCH_BLAST_ATTACK_ID) return divine ? "heal" : "blast";
  const base = invocationBaseName(spell);
  if (base === "hideous blow") return "hideous";
  const parsed = parseInvocationLabel(spell.name);
  if (parsed?.blastShape || parsed?.eldritchEssence) return divine ? "heal" : "blast";
  if (!parsed && actor && !spell._warlockBlast && warlockLevelOf(actor) > 0 && isInvocation(spell) && invocationInfo(spell).kind !== "invocation") return divine ? "heal" : "blast";
  if (actor && warlockLevelOf(actor) > 0 && isWarlockBlastName(base)) {
    return divine ? "heal" : "blast";
  }
  return "";
}

function attackContext(actor) {
  const systemData = actor?.system || {};
  const attrs = systemData.attributes || {};
  const items = actorItemList(actor);
  const feats = attrs.featProfile || analyzeFeats(items);
  const bab = Math.floor(Number(attrs.bab?.total) || 0);
  const round = resolveRoundModifiers(attrs.combat || {}, feats, bab);
  const sizeKey = systemData.traits?.effectiveSize || systemData.traits?.size || "med";
  const mods = {};
  for (const [key, ability] of Object.entries(systemData.abilities || {})) {
    mods[key] = Math.floor(Number(ability?.mod) || 0);
  }
  const buffAttack = Math.trunc(Number(attrs.buffAttackBonus) || 0);
  const buffRanged = Math.trunc(Number(attrs.buffRangedAttackBonus) || 0);
  return {
    bab,
    strMod: mods.str || 0,
    dexMod: mods.dex || 0,
    mods,
    sizeAttack: getSizeMods(sizeKey).attack || 0,
    attackPenalty: Math.floor(Number(attrs.attackRollPenalty) || 0) - buffAttack,
    meleeAttackPenalty: feats.flawNoncombatant ? 2 : 0,
    rangedAttackPenalty: (feats.flawShaky ? 2 : 0) - buffRanged,
    damagePenalty: Math.floor(Number(attrs.damageRollPenalty) || 0),
    pointBlank: Boolean(round.pointBlank),
    sizeKey,
    weaponFinesse: Boolean(feats.weaponFinesse),
    feats,
  };
}

function singleAttackDerived(derived) {
  const bonus = Math.floor(Number(derived?.attackBonuses?.[0]) || 0);
  return {
    ...derived,
    attackBonuses: [bonus],
    attackLabel: formatSigned(bonus),
  };
}

function attackRow({ id, name, img, modeSystem, derived, notes, rangeFt, healingBlast = false, ignoreDr = false }) {
  const mode = classifyAttackMode(modeSystem);
  const clean = singleAttackDerived(derived);
  if (ignoreDr) clean.ignoreDr = true;
  return {
    id,
    item: null,
    name,
    img,
    itemType: "attack",
    isUnarmedFallback: false,
    warlock: true,
    healingBlast,
    rangeFt,
    mode,
    attackBonuses: [...clean.attackBonuses],
    attackLabel: clean.attackLabel,
    primaryBonus: clean.attackBonuses[0],
    primaryBonusLabel: formatSigned(clean.attackBonuses[0]),
    baseDamageFormula: clean.baseDamageFormula || clean.damageFormula || "0",
    damageFormula: clean.damageFormula || "0",
    damageType: clean.damageType || "",
    threat: clean.threat ?? 20,
    multiplier: clean.multiplier ?? 2,
    critLabel: (clean.threat ?? 20) < 20 ? `${clean.threat}–20/×${clean.multiplier ?? 2}` : `20/×${clean.multiplier ?? 2}`,
    nonlethal: false,
    notes: [...notes, ...(Array.isArray(clean.notes) ? clean.notes : [])],
    consumeAmmo: false,
    quantity: 1,
    outOfAmmo: false,
    canFullAttack: false,
    derived: clean,
  };
}

function bestMeleeSource(actor) {
  let best = null;
  for (const item of actorItemList(actor)) {
    if (item?.type !== "weapon" && item?.type !== "attack") continue;
    const mode = classifyAttackMode(item.system || {});
    if (mode.isRanged) continue;
    const derived = item.system?.derived;
    if (!derived?.attackBonuses?.length) continue;
    const bonus = Math.floor(Number(derived.attackBonuses[0]) || 0);
    if (!best || bonus > best.bonus) {
      best = {
        bonus,
        name: item.name || "Melee attack",
        derived,
        damageFormula: derived.damageFormula || "0",
        damageType: derived.damageType || "",
      };
    }
  }
  if (best) return best;

  const ctx = attackContext(actor);
  const derived = buildWeaponDerived(
    {
      weaponSubtype: "melee",
      weaponType: "unarmed",
      damageFormula: "1d3",
      damageType: "bludgeoning",
      proficient: true,
      critRange: 20,
      critMultiplier: 2,
    },
    { ...ctx, itemName: "Unarmed Strike" },
  );
  return {
    bonus: Math.floor(Number(derived.attackBonuses?.[0]) || 0),
    name: "Unarmed Strike",
    derived,
    damageFormula: derived.damageFormula || "1d3",
    damageType: derived.damageType || "bludgeoning",
  };
}

/**
 * Synthetic attack rows for a warlock: Eldritch Blast or Eldritch Heal, plus Hideous Blow.
 * @param {object} actor
 * @returns {Array<object>}
 */
export function buildWarlockAttackRows(actor, named = "") {
  const level = warlockLevelOf(actor);
  const blast = warlockEldritchBlast(level);
  if (!blast) return [];

  const ctx = attackContext(actor);
  const divine = warlockIsDivine(actor);
  const setup = divine ? null : warlockBlastSetup(actor, named);
  const shape = setup?.shape || null;
  const rangeFt = setup ? setup.range : warlockBlastRangeFt(actor);
  const blastName = warlockBlastDisplayName(actor);
  const blastType = setup?.essence?.type || "";
  const blastSystem = {
    weaponSubtype: shape?.melee ? "touch" : "rangedTouch",
    damageFormula: blast.damage,
    damageType: blastType,
    proficient: true,
    critRange: 20,
    critMultiplier: 2,
  };
  const blastDerived = buildWeaponDerived(blastSystem, { ...ctx, itemName: blastName });
  const rows = [
    attackRow({
      id: ELDRITCH_BLAST_ATTACK_ID,
      name: blastName,
      img: divine ? "icons/svg/heal.svg" : "icons/svg/explosion.svg",
      modeSystem: blastSystem,
      derived: blastDerived,
      notes: divine
        ? [`Ranged touch, ${rangeFt} ft`, `Heals ${blast.damage}`]
        : [shape && describeShape(shape) ? `${shape.name}: ${describeShape(shape)}` : `Ranged touch, ${rangeFt} ft`, `${blast.damage} ${blastType || "eldritch"}`],
      rangeFt,
      healingBlast: divine,
      ignoreDr: true,
    }),
  ];
  if (setup) {
    if (blastType) { rows[0].damageType = blastType; rows[0].derived.damageType = blastType; }
    attachBlastRiders(rows[0], setup);
  }

  if (knownBlastShapes(actor).has("hideous blow") || shape?.weapon) {
    const melee = bestMeleeSource(actor);
    const damageFormula = `${melee.damageFormula} + ${blast.damage}`;
    const derived = {
      ...melee.derived,
      damageFormula,
      damageFormulaNoSneak: melee.derived?.damageFormulaNoSneak
        ? `${melee.derived.damageFormulaNoSneak} + ${blast.damage}`
        : damageFormula,
      baseDamageFormula: melee.derived?.baseDamageFormula || melee.damageFormula,
    };
    rows.push(
      attackRow({
        id: HIDEOUS_BLOW_ATTACK_ID,
        name: "Hideous Blow",
        img: "icons/svg/sword.svg",
        modeSystem: { weaponSubtype: "melee" },
        derived,
        notes: [`Melee attack with ${melee.name}`, `Plus ${blast.damage} eldritch blast`],
        rangeFt: null,
      }),
    );
    rows[rows.length - 1].damageType = melee.damageType;
    rows[rows.length - 1].derived.damageType = melee.damageType;
    rows[rows.length - 1].damageParts = [
      {
        key: "weapon",
        label: melee.name,
        formula: melee.derived?.damageFormulaNoSneak || melee.damageFormula || "0",
        sneakFormula: melee.derived?.sneakDamageFormula || "",
        damageType: melee.damageType || "",
        derived: melee.derived || {},
        ignoreDr: Boolean(melee.derived?.ignoreDr),
        group: "weapon",
      },
      {
        key: "blast",
        label: "Eldritch blast",
        formula: blast.damage || "0",
        sneakFormula: "",
        damageType: blastType,
        derived: { ignoreDr: true, magic: true },
        ignoreDr: true,
        group: "blast",
      },
    ];
    if (setup) attachBlastRiders(rows[rows.length - 1], setup, { weapon: true });
  }

  return rows;
}

export function appendWarlockAttacks(actor, rows = []) {
  return [...rows, ...buildWarlockAttackRows(actor)];
}

export function buildWarlockCastEntries(actor) {
  const level = warlockLevelOf(actor);
  const blast = warlockEldritchBlast(level);
  if (!blast) return [];
  const divine = warlockIsDivine(actor);
  const setup = divine ? null : warlockBlastSetup(actor);
  const rangeFt = setup ? setup.range : warlockBlastRangeFt(actor);
  const blastName = warlockBlastDisplayName(actor);
  return [
    {
      id: ELDRITCH_BLAST_ATTACK_ID,
      name: blastName,
      img: divine ? "icons/svg/heal.svg" : "icons/svg/explosion.svg",
      type: "spell",
      _warlockBlast: divine ? "heal" : "damage",
      system: {
        spellLevel: blast.spellLevel,
        school: "invocation",
        casterClass: "Warlock",
        castingTime: "1 standard action",
        range: { value: `${rangeFt} ft` },
        description: divine
          ? `<p>Eldritch heal automatically affects a creature within ${rangeFt} ft. It heals a living creature for ${blast.damage}, deals that damage to undead, and has no effect on constructs or objects. Equivalent spell level ${blast.spellLevel}, caster level ${blast.casterLevel}.</p>`
          : `<p>Eldritch blast is a ${rangeFt} ft ranged touch attack that deals ${blast.damage}. Equivalent spell level ${blast.spellLevel}, caster level ${blast.casterLevel}.${setup.label ? ` Active: ${setup.label}.` : ""}</p>`,
        derived: {
          preparation: "invocation",
          casterLevel: blast.casterLevel,
          dc: null,
          className: "Warlock",
          classKey: "warlock",
          slotLevel: blast.spellLevel,
        },
      },
    },
  ];
}
