/**
 * Pure 3.5e SRD spell range and touch-attack detection helpers.
 * No Foundry globals so everything can be unit-tested directly with Node.
 */

/**
 * Parse a 3.5e SRD spell range string into feet for a given caster level.
 * Standard bands:
 *   - Personal: self only (0 ft)
 *   - Touch: melee reach (null feet; handled separately)
 *   - Close: 25 ft. + 5 ft./2 levels
 *   - Medium: 100 ft. + 10 ft./level
 *   - Long: 400 ft. + 40 ft./level
 *   - Explicit feet (e.g. "60 ft.", "120 ft")
 *
 * @param {string} rangeText
 * @param {number} [casterLevel=1]
 * @returns {{ kind: string, feet: number | null, label: string }}
 */
export function parseSpellRangeFt(rangeText, casterLevel = 1) {
  const raw = String(rangeText ?? "").trim();
  if (!raw) return { kind: "unknown", feet: null, label: "" };
  const lower = raw.toLowerCase();
  const cl = Math.max(0, Math.floor(Number(casterLevel) || 0));

  if (lower.startsWith("personal")) {
    return { kind: "personal", feet: 0, label: "Personal" };
  }
  if (lower.startsWith("touch")) {
    return { kind: "touch", feet: null, label: "Touch" };
  }
  if (lower.startsWith("unlimited") || lower.startsWith("see text")) {
    return { kind: "unlimited", feet: Infinity, label: raw };
  }
  if (lower.startsWith("close")) {
    const feet = 25 + Math.floor(cl / 2) * 5;
    return { kind: "close", feet, label: `Close (${feet} ft)` };
  }
  if (lower.startsWith("medium")) {
    const feet = 100 + cl * 10;
    return { kind: "medium", feet, label: `Medium (${feet} ft)` };
  }
  if (lower.startsWith("long")) {
    const feet = 400 + cl * 40;
    return { kind: "long", feet, label: `Long (${feet} ft)` };
  }

  const ftMatch = lower.match(/(\d+(?:,\d+)*)\s*(?:ft\.?|feet|foot)\b/);
  if (ftMatch) {
    const feet = Math.max(0, Number(ftMatch[1].replace(/,/g, "")) || 0);
    return { kind: "fixed", feet, label: `${feet} ft` };
  }

  return { kind: "unknown", feet: null, label: raw };
}

/** Range of a spell item, doubled by Enlarge Spell. */
export function spellRangeFor(spell, rangeText, casterLevel = 1) {
  const r = parseSpellRangeFt(rangeText, casterLevel);
  const e = spell?.system?.metamagic?.enlarge;
  if ((e === true || e === "true") && Number.isFinite(r.feet) && r.feet > 0) {
    const feet = r.feet * 2;
    return { ...r, feet, label: String(r.label).replace(String(r.feet), String(feet)) };
  }
  return r;
}

/**
 * Detect whether a spell description mentions a melee or ranged touch attack.
 * @param {string} description
 * @returns {"ranged" | "melee" | null}
 */
export function detectSpellTouchAttack(description) {
  const text = String(description ?? "").toLowerCase();
  if (!text) return null;
  if (/\branged touch attack\b/.test(text) || /\branged touch\b/.test(text)) return "ranged";
  if (/\bmelee touch attack\b/.test(text) || /\bmelee touch\b/.test(text)) return "melee";
  return null;
}

/**
 * Strip basic HTML tags into a compact plain-text snippet.
 * @param {string} html
 * @param {number} [maxLen=240]
 * @returns {string}
 */
export function spellSummarySnippet(html, maxLen = 240) {
  const plain = String(html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
  if (!plain) return "";
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen - 1).trimEnd()}…`;
}
