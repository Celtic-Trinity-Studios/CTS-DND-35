/**
 * CTS 3.5e SRD — Rest & Recovery Rules (Pure)
 * Computes HP, nonlethal, ability damage/burn, spell slots, power points,
 * turn undead uses, limited-use items, fatigue/exhaustion, and round trackers
 * for Short (1 hr), Night's (8 hr), and Complete Bed (24 hr) rests.
 */

import { naturalHealing } from "./phb-rest.mjs";

import { actorHitDice, runRestHooks } from "./rules-shared.mjs";

export const ABILITY_KEYS = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);

export const ABILITY_LABELS = Object.freeze({
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA",
});

export const REST_TYPES = Object.freeze({
  short: { id: "short", hours: 1, label: "Short Rest (1 hr)", isLong: false },
  night: { id: "night", hours: 8, label: "Night's Rest (8 hrs)", isLong: true },
  bed: { id: "bed", hours: 24, label: "Complete Bed Rest (24 hrs)", isLong: true },
});

export const REST_RULE_LABELS = Object.freeze({
  raw: "1 HP / level (RAW 3.5e)",
  double: "2 HP / level (Fast healing)",
  levelPlusCon: "Level + Con mod (min 1)",
  full: "Full HP (5e-style long rest)",
});

const SHORT_REST_USE_PERIODS = new Set(["sr", "short", "shortrest", "encounter", "enc"]);
const DAILY_REST_USE_PERIODS = new Set(["", "day", "daily", "lr", "long", "longrest", "rest", "night"]);

function int(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.floor(num) : fallback;
}

function posInt(value) {
  return Math.max(0, int(value, 0));
}

function asBool(value) {
  return value === true || value === "true";
}

function normalizeRestType(raw) {
  const key = String(raw || "night").trim().toLowerCase();
  return REST_TYPES[key] ? key : "night";
}

function shouldRestoreItemUses(per, isLong) {
  const period = String(per ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (SHORT_REST_USE_PERIODS.has(period)) return true;
  if (isLong && DAILY_REST_USE_PERIODS.has(period)) return true;
  return false;
}

/**
 * Determine whether the given user can trigger a rest on this actor.
 * @param {object | null | undefined} actor
 * @param {{ isGM?: boolean }} [opts]
 * @returns {boolean}
 */
export function canActorRest(actor, { isGM = false } = {}) {
  if (!actor) return false;
  if (actor.type !== "character" && actor.type !== "npc") return false;
  return Boolean(actor.isOwner || isGM);
}

/**
 * Build a complete rest plan and Foundry update payloads for an actor.
 * @param {object} actorData Actor document or plain `{ name, type, system, items, statuses }` snapshot.
 * @param {object} [options]
 * @param {"short"|"night"|"bed"} [options.restType="night"]
 * @param {boolean} [options.longTermCare=false]
 * @param {string} [options.restHealingRule="raw"]
 * @param {boolean} [options.healHp=true]
 * @param {boolean} [options.healAbilities=true]
 * @param {boolean} [options.resetResources=true]
 * @param {boolean} [options.clearFatigue=true]
 */
export function computeRestPlan(actorData, options = {}) {
  const restType = normalizeRestType(options.restType);
  const meta = REST_TYPES[restType];
  const isLong = meta.isLong;
  const hours = meta.hours;
  const longTermCare = isLong && Boolean(options.longTermCare);
  const restHealingRule = REST_RULE_LABELS[options.restHealingRule] ? options.restHealingRule : "raw";
  const healHpOpt = options.healHp !== false;
  const healAbilitiesOpt = options.healAbilities !== false;
  const resetResourcesOpt = options.resetResources !== false;
  const clearFatigueOpt = options.clearFatigue !== false;

  const system = actorData?.system ?? {};
  const details = system.details ?? {};
  const attributes = system.attributes ?? {};
  const hpObj = attributes.hp ?? {};
  const abilitiesObj = system.abilities ?? {};
  const conditions = details.status?.conditions ?? {};
  const statuses = actorData?.statuses;

  const isDead = Boolean(asBool(conditions.dead) || statuses?.has?.("dead"));
  const level = Math.max(1, int(details.level?.value, 1), actorHitDice(actorData));
  const conMod = int(abilitiesObj.con?.mod, 0);
  const curHp = int(hpObj.value, 0);
  const maxHp = posInt(hpObj.max);
  const curNonlethal = posInt(hpObj.nonlethal);

  const actorPatch = {};
  const itemUpdates = [];
  const summaryLines = [];

  const plan = {
    restType,
    restLabel: meta.label,
    hours,
    isLong,
    longTermCare,
    isDead,
    level,
    hp: {
      previous: curHp,
      next: curHp,
      max: maxHp,
      healed: 0,
      rule: restHealingRule,
      ruleLabel: REST_RULE_LABELS[restHealingRule],
      potential: 0,
    },
    nonlethal: {
      previous: curNonlethal,
      next: curNonlethal,
      removed: 0,
    },
    abilities: [],
    abilityPotential: 0,
    spellSlots: {
      totalRestored: 0,
      byClass: [],
    },
    hasPreparedCaster: false,
    powerPoints: {
      previous: posInt(system.spellcasting?.powerPointsCurrent),
      next: posInt(system.spellcasting?.powerPointsCurrent),
      max: posInt(system.spellcasting?.powerPoints),
      restored: 0,
    },
    turning: {
      previous: posInt(attributes.turning?.expended),
      next: posInt(attributes.turning?.expended),
      pool: posInt(attributes.turning?.pool),
      restored: 0,
    },
    conditions: {
      cleared: [],
      added: [],
    },
    combatReset: false,
    itemUses: [],
    actorPatch,
    itemUpdates,
    hasChanges: false,
    summaryLines,
  };

  if (isDead) {
    return plan;
  }

  // 1. HP & nonlethal healing
  const bedMult = restType === "bed" ? 2 : 1;
  const nat = isLong
    ? naturalHealing(level, longTermCare, { rule: restHealingRule, conMod, hpMax: maxHp })
    : { hp: 0, ability: 0 };
  const potentialHp = isLong
    ? (restHealingRule === "full" ? Math.max(0, maxHp) : nat.hp * bedMult)
    : 0;
  const potentialAbility = isLong ? nat.ability * bedMult : 0;

  plan.hp.potential = potentialHp;
  plan.abilityPotential = potentialAbility;

  if (healHpOpt) {
    if (isLong && maxHp > 0 && curHp < maxHp && potentialHp > 0) {
      const nextHp = Math.min(maxHp, curHp + potentialHp);
      const healed = Math.max(0, nextHp - curHp);
      if (healed > 0) {
        plan.hp.next = nextHp;
        plan.hp.healed = healed;
        actorPatch["system.attributes.hp.value"] = nextHp;
        summaryLines.push(`HP: +${healed} (${curHp} → ${nextHp} / ${maxHp})`);
      }
    }

    // 3.5e SRD p. 146: nonlethal damage heals at 1 HP per hour per character level.
    const nonlethalHeal = level * hours;
    if (curNonlethal > 0 && nonlethalHeal > 0) {
      const nextNl = Math.max(0, curNonlethal - nonlethalHeal);
      const removed = curNonlethal - nextNl;
      if (removed > 0) {
        plan.nonlethal.next = nextNl;
        plan.nonlethal.removed = removed;
        actorPatch["system.attributes.hp.nonlethal"] = nextNl;
        summaryLines.push(`Nonlethal: −${removed} (${curNonlethal} → ${nextNl})`);
      }
    }
  }

  // 2. Ability damage & ability burn (ability drain and aging are NOT healed by rest)
  if (healAbilitiesOpt && isLong && potentialAbility > 0) {
    const abilParts = [];
    for (const key of ABILITY_KEYS) {
      const abil = abilitiesObj[key];
      if (!abil) continue;
      const dmgBefore = posInt(abil.damage);
      const burnBefore = posInt(abil.burn);
      const dmgAfter = Math.max(0, dmgBefore - potentialAbility);
      const burnAfter = Math.max(0, burnBefore - potentialAbility);
      const dmgHealed = dmgBefore - dmgAfter;
      const burnHealed = burnBefore - burnAfter;
      if (dmgHealed > 0 || burnHealed > 0) {
        plan.abilities.push({
          key,
          label: ABILITY_LABELS[key],
          damageBefore: dmgBefore,
          damageAfter: dmgAfter,
          damageHealed: dmgHealed,
          burnBefore: burnBefore,
          burnAfter: burnAfter,
          burnHealed: burnHealed,
        });
        if (dmgHealed > 0) {
          actorPatch[`system.abilities.${key}.damage`] = dmgAfter;
          abilParts.push(`${ABILITY_LABELS[key]} dmg −${dmgHealed}`);
        }
        if (burnHealed > 0) {
          actorPatch[`system.abilities.${key}.burn`] = burnAfter;
          abilParts.push(`${ABILITY_LABELS[key]} burn −${burnHealed}`);
        }
      }
    }
    if (abilParts.length) {
      summaryLines.push(`Abilities: ${abilParts.join(", ")}`);
    }
  }

  // 3. Spell slots, power points, turn undead, and limited-use items
  const summaryRows = Array.isArray(system.spellcasting?.summary) ? system.spellcasting.summary : [];
  plan.hasPreparedCaster = summaryRows.some(
    (row) => row && row.key !== "combined" && String(row.preparation || "").toLowerCase() === "prepared"
  );

  if (resetResourcesOpt) {
    if (isLong) {
      const storedClasses = system.spellcasting?.classes ?? {};
      const classNameByKey = new Map();
      for (const row of summaryRows) {
        if (row?.key && row.key !== "combined") {
          classNameByKey.set(row.key, row.className || row.key);
        }
      }
      for (const [classKey, clsData] of Object.entries(storedClasses)) {
        if (classKey === "combined" || !clsData || typeof clsData !== "object") continue;
        const expendedMap = clsData.expended && typeof clsData.expended === "object" ? clsData.expended : {};
        const domainMap = clsData.domainExpended && typeof clsData.domainExpended === "object" ? clsData.domainExpended : {};
        const levels = [];
        for (const [lvl, rawExp] of Object.entries(expendedMap)) {
          const exp = posInt(rawExp);
          if (exp <= 0) continue;
          actorPatch[`system.spellcasting.classes.${classKey}.expended.${lvl}`] = 0;
          levels.push({ level: int(lvl, 0), restored: exp });
          plan.spellSlots.totalRestored += exp;
        }
        for (const [lvl, rawExp] of Object.entries(domainMap)) {
          const exp = posInt(rawExp);
          if (exp <= 0) continue;
          actorPatch[`system.spellcasting.classes.${classKey}.domainExpended.${lvl}`] = 0;
          levels.push({ level: int(lvl, 0), restored: exp, domain: true });
          plan.spellSlots.totalRestored += exp;
        }
        if (levels.length) {
          levels.sort((a, b) => a.level - b.level);
          plan.spellSlots.byClass.push({
            key: classKey,
            className: clsData.className || classNameByKey.get(classKey) || classKey,
            levels,
          });
        }
      }
      if (plan.spellSlots.totalRestored > 0) {
        summaryLines.push(
          `Spell slots: ${plan.spellSlots.totalRestored} restored`
        );
      }

      if (system.spellcasting?.warlock?.resilienceUsed) {
        actorPatch["system.spellcasting.warlock.resilienceUsed"] = false;
        summaryLines.push("Fiendish resilience: ready again");
      }

      // Psionic power points
      const ppMax = plan.powerPoints.max;
      const ppCur = plan.powerPoints.previous;
      if (ppMax > 0 && ppCur < ppMax) {
        plan.powerPoints.next = ppMax;
        plan.powerPoints.restored = ppMax - ppCur;
        actorPatch["system.spellcasting.powerPointsCurrent"] = ppMax;
        summaryLines.push(`Power points: +${plan.powerPoints.restored} (${ppCur} → ${ppMax})`);
      }

      // Turn / rebuke undead
      const turnExp = plan.turning.previous;
      if (turnExp > 0) {
        plan.turning.next = 0;
        plan.turning.restored = turnExp;
        actorPatch["system.attributes.turning.expended"] = 0;
        summaryLines.push(`Turn Undead: ${turnExp} use${turnExp === 1 ? "" : "s"} restored`);
      }
    }

    // Optional limited-use items (system.uses = { value, max, per })
    const items = Array.isArray(actorData?.items)
      ? actorData.items
      : typeof actorData?.items?.[Symbol.iterator] === "function"
        ? Array.from(actorData.items)
        : [];
    for (const item of items) {
      const uses = item?.system?.uses;
      if (!uses || typeof uses !== "object") continue;
      const max = posInt(uses.max);
      if (max <= 0) continue;
      const cur = posInt(uses.value);
      if (cur >= max) continue;
      if (!shouldRestoreItemUses(uses.per, isLong)) continue;
      const id = item.id ?? item._id;
      if (!id) continue;
      itemUpdates.push({ _id: id, "system.uses.value": max });
      plan.itemUses.push({
        id,
        name: item.name || "Item",
        previous: cur,
        next: max,
        max,
        restored: max - cur,
      });
    }
    if (plan.itemUses.length) {
      summaryLines.push(
        `Item uses: ${plan.itemUses.map((u) => `${u.name} (+${u.restored})`).join(", ")}`
      );
    }
  }

  // 4. Fatigue & exhaustion (3.5e SRD p. 308–309)
  if (clearFatigueOpt) {
    const isExhausted = Boolean(asBool(conditions.exhausted) || statuses?.has?.("exhausted"));
    const isFatigued = Boolean(asBool(conditions.fatigued) || statuses?.has?.("fatigued"));
    if (isLong) {
      if (isExhausted) {
        actorPatch["system.details.status.conditions.exhausted"] = false;
        plan.conditions.cleared.push("Exhausted");
      }
      if (isFatigued) {
        actorPatch["system.details.status.conditions.fatigued"] = false;
        plan.conditions.cleared.push("Fatigued");
      }
    } else if (isExhausted) {
      // 1 hour of complete rest downgrades exhausted -> fatigued.
      actorPatch["system.details.status.conditions.exhausted"] = false;
      plan.conditions.cleared.push("Exhausted");
      if (!isFatigued) {
        actorPatch["system.details.status.conditions.fatigued"] = true;
        plan.conditions.added.push("Fatigued");
      }
    }
    if (plan.conditions.cleared.length || plan.conditions.added.length) {
      if (plan.conditions.added.length) {
        summaryLines.push(`Conditions: Exhausted → Fatigued`);
      } else {
        summaryLines.push(`Conditions cleared: ${plan.conditions.cleared.join(", ")}`);
      }
    }
  }

  // 5. Combat round / action trackers
  const combat = attributes.combat ?? {};
  const combatChanges = {};
  if (posInt(combat.aooSpent) > 0) combatChanges["system.attributes.combat.aooSpent"] = 0;
  if (combat.standardLeft === false || combat.standardLeft === "false") {
    combatChanges["system.attributes.combat.standardLeft"] = true;
  }
  if (combat.moveLeft === false || combat.moveLeft === "false") {
    combatChanges["system.attributes.combat.moveLeft"] = true;
  }
  if (combat.swiftLeft === false || combat.swiftLeft === "false") {
    combatChanges["system.attributes.combat.swiftLeft"] = true;
  }
  if (asBool(combat.delayed)) combatChanges["system.attributes.combat.delayed"] = false;
  if (asBool(combat.readied)) combatChanges["system.attributes.combat.readied"] = false;
  if (asBool(combat.teleported)) combatChanges["system.attributes.combat.teleported"] = false;

  if (Object.keys(combatChanges).length) {
    Object.assign(actorPatch, combatChanges);
    plan.combatReset = true;
    summaryLines.push("Combat action trackers reset");
  }

  runRestHooks(actorData, plan, options);

  plan.hasChanges = Object.keys(actorPatch).length > 0 || itemUpdates.length > 0;
  return plan;
}
