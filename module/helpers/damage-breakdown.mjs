/**
 * Damage roll breakdown and mitigation text for combat logs and chat.
 * Pure helpers so Node tests can cover the wording without Foundry.
 */

import { applyEnergyToDamage } from "./combat-rules.mjs";
import { resolveIncomingDamage } from "./combat-resolution.mjs";

function int(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function titleCase(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isRollTermObject(value) {
  return Boolean(value) && typeof value === "object";
}

function describeNestedTerms(terms) {
  if (!Array.isArray(terms)) return "";
  return terms.map((child) => describeRollTerm(child)).filter(Boolean).join(" ");
}

/**
 * Describe one Foundry roll term, including nested dice.
 * Critical hits wrap each multiplied copy in a ParentheticalTerm, whose `term`
 * is the formula string and whose evaluated dice live on `roll.terms`.
 * @param {object} term
 * @returns {string}
 */
export function describeRollTerm(term) {
  if (!term || typeof term !== "object") return "";
  if (Array.isArray(term.results) && (term.faces || term.number) && !Array.isArray(term.rolls)) {
    const active = term.results.filter((row) => row && row.active !== false && !row.discarded);
    const values = active.map((row) => row.result);
    const count = Math.floor(Number(term.number) || values.length || 0);
    const faces = term.faces ? `d${term.faces}` : "";
    const label = `${count || values.length || ""}${faces}`.trim();
    if (!values.length) return label;
    return `${label} [${values.join(", ")}]`;
  }
  if (term.operator) return String(term.operator);
  if (term.number != null && term.faces == null && !term.results && !term.roll && !term.fn) {
    return String(term.number);
  }

  // ParentheticalTerm: `term` is the inner formula string after evaluation.
  if (isRollTermObject(term.roll) && Array.isArray(term.roll.terms)) {
    const inner = describeNestedTerms(term.roll.terms);
    if (inner) return `(${inner})`;
  }
  if (isRollTermObject(term.term)) {
    const inner = Array.isArray(term.term.terms)
      ? describeNestedTerms(term.term.terms)
      : describeRollTerm(term.term);
    if (inner) return `(${inner})`;
  }

  if (term.fn && Array.isArray(term.rolls) && term.rolls.length) {
    const args = term.rolls.map((roll) => describeNestedTerms(roll?.terms)).join(", ");
    if (args.replace(/,/g, "").trim()) return `${term.fn}(${args})`;
  }

  if (Array.isArray(term.rolls) && term.rolls.some((roll) => Array.isArray(roll?.terms))) {
    const inner = term.rolls.map((roll) => describeNestedTerms(roll?.terms)).filter(Boolean).join(", ");
    if (inner) return `{${inner}}`;
  }

  if (Array.isArray(term.terms) && term.terms.some(isRollTermObject)) {
    const inner = describeNestedTerms(term.terms);
    if (inner) return inner;
  }

  if (term.expression) return String(term.expression);
  return "";
}

/**
 * Human-readable dice breakdown for a completed roll.
 * @param {object|null} roll
 * @param {{ formula?: string, total?: number, manual?: boolean }} [opts]
 * @returns {string}
 */
export function describeDamageRoll(roll, { formula = "", total = null, manual = false } = {}) {
  const amount = total == null ? int(roll?.total) : int(total);
  if (manual || !roll) {
    const label = formula ? `${formula} ` : "";
    return manual ? `manual ${label}= ${amount}`.replace(/\s+/g, " ").trim() : `${label}= ${amount}`.trim();
  }
  const terms = Array.isArray(roll.terms) ? roll.terms.map((term) => describeRollTerm(term)).filter(Boolean) : [];
  if (terms.length) return `${terms.join(" ")} = ${amount}`;
  if (formula) return `${formula} = ${amount}`;
  return String(amount);
}

/**
 * Parts that make up an attack's damage. Hideous Blow and similar mixed attacks
 * supply their own parts so weapon DR and blast damage stay separate.
 * @param {object} attack
 * @returns {Array<object>}
 */
export function damagePartsForAttack(attack = {}) {
  if (Array.isArray(attack.damageParts) && attack.damageParts.length) {
    return attack.damageParts.map((part) => ({
      key: part.key || part.label || "damage",
      label: part.label || "",
      formula: String(part.formula || "0"),
      sneakFormula: String(part.sneakFormula || ""),
      damageType: String(part.damageType || ""),
      derived: part.derived || {},
      ignoreDr: Boolean(part.ignoreDr || part.derived?.ignoreDr),
      group: part.group || part.key || part.label || "damage",
    }));
  }
  const derived = attack.derived || {};
  return [{
    key: "weapon",
    label: "",
    formula: String(derived.damageFormulaNoSneak || attack.damageFormula || derived.damageFormula || "0"),
    sneakFormula: String(derived.sneakDamageFormula || attack.sneakDamageFormula || ""),
    damageType: String(attack.damageType || derived.damageType || ""),
    derived,
    ignoreDr: Boolean(derived.ignoreDr || attack.ignoreDr),
    group: "weapon",
  }];
}

function mitigationKey(part, ignoreDr) {
  const derived = part.derived || {};
  const skipDr = ignoreDr || part.ignoreDr || derived.ignoreDr;
  return [
    String(part.damageType || "").toLowerCase(),
    skipDr ? "1" : "0",
    derived.magic ? "1" : "0",
    String(derived.material || "").toLowerCase(),
    String(derived.alignment || "").toLowerCase(),
  ].join("|");
}

/**
 * Mitigation steps for one resolved incoming-damage result.
 * @param {object} mitigated
 * @returns {string[]}
 */
export function mitigationSteps(mitigated = {}) {
  const steps = [];
  const energy = mitigated.energy || {};
  const raw = int(mitigated.rawAmount);
  if (energy.immune) {
    steps.push(`Immune to ${energy.energyKey || "energy"}: ${raw} → 0`);
    return steps;
  }
  let cursor = raw;
  if (energy.vulnerable) {
    const after = int(energy.afterVulnerability);
    steps.push(`${titleCase(energy.energyKey)} vulnerability: ${cursor} → ${after}`);
    cursor = after;
  }
  if (energy.resistance) {
    const after = int(energy.amount);
    steps.push(`${titleCase(energy.energyKey)} resistance ${energy.resistance}: ${cursor} → ${after}`);
    cursor = after;
  }
  if (mitigated.drApplied > 0) {
    steps.push(`DR ${mitigated.drApplied}/${mitigated.drBypass || "—"}: ${cursor} → ${int(mitigated.finalAmount)}`);
  }
  return steps;
}

function partRollText(part) {
  const label = part.label ? `${part.label} ` : "";
  const detail = part.detail || (part.formula ? `${part.formula} = ${int(part.rolled)}` : String(int(part.rolled)));
  const type = part.damageType ? ` ${part.damageType}` : "";
  return `${label}${detail}${type}`.trim();
}

/**
 * Apply resistance, vulnerability, and DR to already-rolled damage parts.
 * Parts that share a mitigation group are summed first so DR applies once.
 * @param {object} params
 * @returns {{ finalAmount: number, summary: string, breakdown: string, notes: string[], groups: object[], parts: object[] }}
 */
export function resolveAttackDamage({
  parts = [],
  targetDefense = null,
  ignoreDr = false,
  healing = false,
  nonlethal = false,
} = {}) {
  const rolledParts = (Array.isArray(parts) ? parts : []).map((part) => ({
    ...part,
    rolled: int(part.rolled),
    damageType: String(part.damageType || ""),
    derived: part.derived || {},
    ignoreDr: Boolean(part.ignoreDr || part.derived?.ignoreDr),
    group: part.group || part.key || "damage",
  }));

  const groups = [];
  const notes = [];
  let finalAmount = 0;

  if (healing || !targetDefense) {
    finalAmount = rolledParts.reduce((sum, part) => sum + part.rolled, 0);
    for (const part of rolledParts) {
      groups.push({
        key: part.group,
        rolled: part.rolled,
        finalAmount: part.rolled,
        damageType: part.damageType,
        steps: [],
        mitigated: null,
      });
    }
  } else {
    const buckets = new Map();
    for (const part of rolledParts) {
      const key = `${part.group}|${mitigationKey(part, ignoreDr)}`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          key,
          group: part.group,
          damageType: part.damageType,
          derived: { ...part.derived, ignoreDr: ignoreDr || part.ignoreDr || part.derived?.ignoreDr },
          rolled: 0,
          labels: [],
        });
      }
      const bucket = buckets.get(key);
      bucket.rolled += part.rolled;
      if (part.label) bucket.labels.push(part.label);
    }
    for (const bucket of buckets.values()) {
      const mitigated = resolveIncomingDamage({
        rawAmount: bucket.rolled,
        damageType: bucket.damageType,
        derived: bucket.derived,
        targetDefense,
      });
      const steps = mitigationSteps(mitigated);
      for (const step of steps) notes.push(step);
      groups.push({
        key: bucket.key,
        rolled: bucket.rolled,
        finalAmount: mitigated.finalAmount,
        damageType: bucket.damageType,
        steps,
        mitigated,
      });
      finalAmount += mitigated.finalAmount;
    }
  }

  const types = [...new Set(rolledParts.map((part) => part.damageType).filter(Boolean))];
  const typeStr = healing ? " healing" : types.length === 1 ? ` ${types[0]}` : "";
  const nlStr = nonlethal ? " nonlethal" : "";
  const summary = `${finalAmount}${typeStr}${nlStr}`;

  const bits = rolledParts.map((part) => partRollText(part));
  for (const group of groups) bits.push(...group.steps);
  if (rolledParts.length) {
    bits.push(`${healing ? "Heal" : "Total"} ${finalAmount}${nlStr}`);
  }

  return {
    finalAmount,
    summary,
    breakdown: bits.join(" · "),
    notes,
    groups,
    parts: rolledParts,
  };
}

/**
 * Format a single rolled amount after energy resistance or vulnerability.
 * Used by spell damage, which is not subject to weapon DR.
 * @param {object} params
 * @returns {{ finalAmount: number, breakdown: string, note: string, energy: object }}
 */
export function resolveEnergyDamage({
  rolled = 0,
  damageType = "",
  energy = {},
  halved = false,
  empowered = false,
} = {}) {
  const raw = int(rolled);
  const afterHalf = halved ? Math.floor(raw / 2) : raw;
  const applied = applyEnergyToDamage(afterHalf, damageType, energy || {});
  const steps = [];
  if (empowered) steps.push("empowered ×1.5");
  if (halved) steps.push(`half on save: ${raw} → ${afterHalf}`);
  const mitigated = {
    rawAmount: afterHalf,
    finalAmount: applied.amount,
    energy: applied,
    drApplied: 0,
    drBypass: "",
  };
  steps.push(...mitigationSteps(mitigated));
  const type = damageType ? ` ${damageType}` : "";
  const bits = [`${afterHalf}${type}`];
  if (steps.length) bits.push(...steps);
  if (steps.length || halved) bits.push(`Total ${applied.amount}${type}`);
  return {
    finalAmount: applied.amount,
    breakdown: bits.join(" · "),
    note: applied.note || "",
    energy: applied,
    steps,
  };
}
