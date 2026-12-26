/**
 * Flaw handling for imported character flaws.
 * Flaw names and writeups stay on the imported items.
 */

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
 * Normalize a flaw name so imported spellings still match.
 * "Slow (flaw)", "Murky Eyed", "Murkey-Eyed", and "Meagre Fortitude" collapse
 * to the same keys as the older baked names.
 * @param {string} name
 * @returns {string}
 */
export function normalizeFlawName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s*\(flaw\)\s*$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\bmeagre\b/g, "meager")
    .replace(/\bmurkey\b/g, "murky")
    .trim();
}

/**
 * Return true if two flaw names refer to the same imported flaw.
 * @param {string} left
 * @param {string} right
 * @returns {boolean}
 */
export function flawNamesMatch(left, right) {
  const a = normalizeFlawName(left);
  const b = normalizeFlawName(right);
  return Boolean(a) && a === b;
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

const TRAIT_TYPE_RX = /\btrait\b/i;

/**
 * Return true if a featType string designates a character trait.
 * @param {string} featType
 * @returns {boolean}
 */
export function isTraitType(featType) {
  return TRAIT_TYPE_RX.test(String(featType || "").trim());
}

/**
 * Return true if a Foundry Item document (or plain object) is a trait.
 * Flaws stay out of the trait list even when a name mentions a trait.
 * @param {object} item
 * @returns {boolean}
 */
export function isTraitItem(item) {
  if (!item) return false;
  if (item.type && item.type !== "feat") return false;
  if (isFlawItem(item)) return false;
  if (isTraitType(item.system?.featType ?? item.featType)) return true;
  return /\(trait\)\s*$/i.test(String(item.name || "").trim());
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
 * Evaluate special eligibility rules for an imported flaw.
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
