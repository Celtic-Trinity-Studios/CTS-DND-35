/**
 * Unearthed Arcana (OGL 1.0a) character flaw definitions and pure helpers.
 *
 * Open Game Content notice:
 * Unearthed Arcana, Copyright 2004, Wizards of the Coast, Inc.;
 * Authors Andy Collins, Jesse Decker, David Noonan, Rich Redman.
 */

export const UA_OGL_FLAWS = Object.freeze([
  {
    name: "Feeble",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−2 penalty on Strength-, Dexterity-, and Constitution-based ability checks and skill checks.",
    description:
      "<p>You are unathletic and uncoordinated.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;2 penalty on Strength-, Dexterity-, and Constitution-based ability checks and skill checks.</p>",
  },
  {
    name: "Frail",
    featType: "flaw",
    prerequisites: "1st level only, Con 4",
    source: "Unearthed Arcana (OGL)",
    summary: "Subtract 1 from the hit points you gain at each level (minimum 0 gained).",
    description:
      "<p>You are thin and weak of frame.</p>" +
      "<p><strong>Effect:</strong> Subtract 1 from the number of hit points you gain at each level. This flaw can reduce the number of hit points you gain to 0 (but not below).</p>" +
      "<p><strong>Special:</strong> You must have a Constitution of 4 or higher to take this flaw.</p>",
  },
  {
    name: "Inattentive",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−4 penalty on Listen and Spot checks.",
    description:
      "<p>You are particularly unaware of your surroundings.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;4 penalty on Listen checks and Spot checks.</p>",
  },
  {
    name: "Meager Fortitude",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−3 penalty on Fortitude saves.",
    description:
      "<p>You are sickly and weak of stomach.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;3 penalty on Fortitude saves.</p>",
  },
  {
    name: "Murky-Eyed",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "Roll concealment miss chance twice; if either indicates a miss, the attack fails.",
    description:
      "<p>Your vision is obscured.</p>" +
      "<p><strong>Effect:</strong> In combat, every time you attack an opponent that has concealment, roll your miss chance twice. If either or both results indicate that you miss, your attack fails.</p>",
  },
  {
    name: "Noncombatant",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−2 penalty on all melee attack rolls.",
    description:
      "<p>You are relatively inept at melee combat.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;2 penalty on all melee attack rolls.</p>",
  },
  {
    name: "Pathetic",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "Reduce one of your ability scores by 2 (total ability modifiers must be below +8).",
    description:
      "<p>You are weaker in an attribute than you should be.</p>" +
      "<p><strong>Effect:</strong> Reduce one of your ability scores by 2. (Apply the &minus;2 reduction to your chosen ability score on the character sheet or record it in the Choice field.)</p>" +
      "<p><strong>Special:</strong> You cannot take this flaw if the total of your ability modifiers is 8 or higher.</p>",
  },
  {
    name: "Poor Reflexes",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−3 penalty on Reflex saves.",
    description:
      "<p>You often zig when you should have zagged.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;3 penalty on Reflex saves.</p>",
  },
  {
    name: "Shaky",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−2 penalty on all ranged attack rolls.",
    description:
      "<p>You are relatively poor at ranged combat.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;2 penalty on all ranged attack rolls.</p>",
  },
  {
    name: "Slow",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "Base land speed is halved (rounded down to the nearest 5-foot interval).",
    description:
      "<p>You move exceptionally slowly.</p>" +
      "<p><strong>Effect:</strong> Your base land speed is halved (round down to the nearest 5-foot interval).</p>" +
      "<p><strong>Special:</strong> You must have a base land speed of at least 20 feet to take this flaw.</p>",
  },
  {
    name: "Unreactive",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−6 penalty on initiative checks.",
    description:
      "<p>You are slow to react to danger.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;6 penalty on initiative checks.</p>",
  },
  {
    name: "Vulnerable",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−1 penalty to Armor Class.",
    description:
      "<p>You are not good at defending yourself.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;1 penalty to Armor Class.</p>",
  },
  {
    name: "Weak Will",
    featType: "flaw",
    prerequisites: "1st level only",
    source: "Unearthed Arcana (OGL)",
    summary: "−3 penalty on Will saves.",
    description:
      "<p>You are highly suggestible and easily duped.</p>" +
      "<p><strong>Effect:</strong> You take a &minus;3 penalty on Will saves.</p>",
  },
]);

const FLAW_TYPE_RX = /(?:^|,\s*)flaw(?:\s*,|$)/i;
const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

/**
 * Return true if a featType string designates a character flaw.
 * @param {string} featType
 * @returns {boolean}
 */
export function isFlawType(featType) {
  return FLAW_TYPE_RX.test(String(featType || "").trim());
}

/**
 * Return true if a Foundry Item document (or plain object) is a flaw.
 * @param {object} item
 * @returns {boolean}
 */
export function isFlawItem(item) {
  if (!item) return false;
  if (item.type && item.type !== "feat") return false;
  return isFlawType(item.system?.featType ?? item.featType);
}

/**
 * Clamp the configured maximum flaw count per character (default 2, 0 disables flaws).
 * @param {unknown} raw
 * @returns {number}
 */
export function normalizeMaxFlaws(raw) {
  if (raw === undefined || raw === null || raw === "") return 2;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 2;
  return Math.max(0, Math.min(10, Math.floor(n)));
}

/**
 * Compute total starting feat slots including optional flaws (+1 bonus feat per flaw).
 * @param {{ isHuman?: boolean, bonusFeatSlots?: number, flawCount?: number, maxFlaws?: number }} options
 * @returns {{ base: number, bonus: number, flawBonus: number, total: number }}
 */
export function computeFeatSlotBudget({ isHuman = false, bonusFeatSlots = 0, flawCount = 0, maxFlaws = 2 } = {}) {
  const base = isHuman ? 2 : 1;
  const bonus = Math.max(0, Math.floor(Number(bonusFeatSlots) || 0));
  const cap = normalizeMaxFlaws(maxFlaws);
  const flawBonus = Math.max(0, Math.min(cap, Math.floor(Number(flawCount) || 0)));
  return { base, bonus, flawBonus, total: base + bonus + flawBonus };
}

/**
 * Sum the six standard 3.5e SRD ability modifiers.
 * @param {Record<string, number>} abilities
 * @returns {number}
 */
export function totalAbilityModifier(abilities = {}) {
  let sum = 0;
  for (const key of ABILITY_KEYS) {
    const raw = abilities?.[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const score = Number(raw);
    if (!Number.isFinite(score)) continue;
    sum += Math.floor((score - 10) / 2);
  }
  return sum;
}

/**
 * Evaluate special Unearthed Arcana eligibility rules for a flaw.
 * @param {string} flawName
 * @param {{ abilities?: Record<string, number>, baseSpeed?: number, prereqReasons?: string[] }} context
 * @returns {{ ok: boolean, reasons: string[] }}
 */
export function evaluateFlawEligibility(flawName, { abilities = {}, baseSpeed = 30, prereqReasons = [] } = {}) {
  const reasons = Array.isArray(prereqReasons) ? [...prereqReasons] : [];
  const normalized = String(flawName || "").trim().toLowerCase().replace(/\s*\(flaw\)\s*$/i, "");

  if (normalized === "frail") {
    const rawCon = abilities?.con;
    const con = rawCon === null || rawCon === undefined || rawCon === "" ? NaN : Number(rawCon);
    if (Number.isFinite(con) && con < 4 && !reasons.some((r) => /\bcon\b/i.test(r))) {
      reasons.push("CON 4+ required");
    }
  } else if (normalized === "pathetic") {
    const modSum = totalAbilityModifier(abilities);
    if (modSum >= 8) {
      reasons.push(`Total ability modifiers must be below +8 (currently ${modSum >= 0 ? `+${modSum}` : modSum})`);
    }
  } else if (normalized === "slow") {
    const rawSpd = baseSpeed;
    const spd = rawSpd === null || rawSpd === undefined || rawSpd === "" ? NaN : Number(rawSpd);
    if (Number.isFinite(spd) && spd < 20) {
      reasons.push(`Base land speed 20 ft.+ required (currently ${spd} ft.)`);
    }
  }

  return { ok: reasons.length === 0, reasons };
}

/**
 * Compute base land speed halved and rounded down to the nearest 5-foot interval (minimum 5 ft).
 * @param {number} baseLandSpeed
 * @returns {number}
 */
export function slowFlawSpeed(baseLandSpeed) {
  const base = Math.max(0, Number(baseLandSpeed) || 0);
  if (base <= 0) return 0;
  return Math.max(5, Math.floor(base / 10) * 5);
}
