/**
 * Pure 3.5e SRD Cleric Domain helpers.
 * Zero Foundry globals so all helpers can be unit-tested directly with Node.
 */

import { normalizeClassSkillKeys } from "./progression-rules.mjs";

const ALL_KNOWLEDGE_KEYS = [
  "kar",
  "kdu",
  "ken",
  "kge",
  "khi",
  "klo",
  "kna",
  "kno",
  "kpl",
  "kre",
];

/**
 * Return true if an item or index entry is a domain feature.
 * @param {object} item
 * @returns {boolean}
 */
export function isDomainItem(item) {
  if (!item) return false;
  const type = String(item.type || "").trim().toLowerCase();
  if (type !== "feature") return false;
  const ft = String(item.system?.featureType ?? item.featureType ?? "").trim().toLowerCase();
  return ft === "domain";
}

/**
 * Return the number of domains granted by a class at the given level.
 * Respects explicit `system.spellcasting.domainSlots` / `system.domainSlots` if present.
 * @param {object|string} classDocOrName
 * @param {number} [level=1]
 * @returns {number}
 */
export function getDomainAllowanceForClass(classDocOrName, level = 1) {
  const lvl = Math.max(0, Math.floor(Number(level) || 0));
  if (lvl <= 0 || !classDocOrName) return 0;

  if (typeof classDocOrName === "object") {
    const explicit =
      classDocOrName.system?.spellcasting?.domainSlots ??
      classDocOrName.system?.domainSlots ??
      classDocOrName.domainSlots;
    if (explicit !== undefined && explicit !== null && explicit !== "") {
      const n = Math.floor(Number(explicit));
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }

  const name = String(
    typeof classDocOrName === "string" ? classDocOrName : classDocOrName.name || ""
  )
    .trim()
    .toLowerCase();

  if (name === "cloistered cleric") return 3;
  if (name === "cleric") return 2;
  return 0;
}

/**
 * Return any fixed bonus domain name automatically granted by a class (e.g. Cloistered Cleric -> Knowledge).
 * @param {object|string} classDocOrName
 * @returns {string[]}
 */
export function getBonusDomainsForClass(classDocOrName) {
  if (!classDocOrName) return [];
  const name = String(
    typeof classDocOrName === "string" ? classDocOrName : classDocOrName.name || ""
  )
    .trim()
    .toLowerCase();
  if (name === "cloistered cleric") return ["Knowledge"];
  return [];
}

/**
 * Build a domain-allowance stub from a class choice, Item, or plain object.
 * A stored `domainSlots` of 0 is treated as unset so name-based Cleric defaults still apply.
 * @param {object|string} classDocOrName
 * @returns {object|string}
 */
export function domainClassStub(classDocOrName) {
  if (!classDocOrName || typeof classDocOrName === "string") return classDocOrName;
  const slots = Number(
    classDocOrName.system?.spellcasting?.domainSlots ??
    classDocOrName.system?.domainSlots ??
    classDocOrName.domainSlots
  );
  const stub = { name: classDocOrName.name || "" };
  if (Number.isFinite(slots) && slots > 0) {
    stub.domainSlots = slots;
    stub.system = { spellcasting: { domainSlots: slots } };
  }
  return stub;
}

/**
 * Sum domain slots granted by a set of classes at their given levels.
 * @param {Array<object>} classes
 * @returns {{ total: number, bonusDomains: string[] }}
 */
export function sumDomainAllowance(classes = []) {
  let total = 0;
  const bonusSet = new Set();
  for (const cls of classes || []) {
    if (!cls) continue;
    const level = Math.max(0, Math.floor(Number(cls.level) || 0));
    if (level <= 0) continue;
    const stub = domainClassStub(cls);
    total += getDomainAllowanceForClass(stub, level);
    for (const bonus of getBonusDomainsForClass(stub)) bonusSet.add(bonus);
  }
  return { total, bonusDomains: Array.from(bonusSet) };
}

/**
 * Return true if the class receives +1 bonus domain spell slot per spell level (1st–9th).
 * @param {object|string} classDocOrName
 * @returns {boolean}
 */
export function classHasDomainSpellSlots(classDocOrName) {
  return getDomainAllowanceForClass(classDocOrName, 1) > 0;
}

/**
 * Clean a single domain spell display name (strips trailing asterisk/period, extra whitespace).
 * @param {string} raw
 * @returns {string}
 */
export function cleanDomainSpellName(raw) {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{[^}]*\}/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&rsquo;|&lsquo;|[\u2018\u2019\u0092]/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.:\s]+$/, "")
    .trim();
}

/**
 * Normalize a domain spells map into `{ "1": "...", ..., "9": "..." }`.
 * Accepts either `{ 1: "...", ... }` or flat `{ spell_1: "...", ... }` (SRD raw_domains format).
 * @param {object} raw
 * @returns {Record<string, string>}
 */
export function normalizeDomainSpells(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (let lvl = 1; lvl <= 9; lvl++) {
    const val = raw[lvl] ?? raw[String(lvl)] ?? raw[`spell_${lvl}`];
    if (val === undefined || val === null || val === "") continue;
    const cleaned = cleanDomainSpellName(typeof val === "object" ? val.name : val);
    if (cleaned) out[String(lvl)] = cleaned;
  }
  return out;
}

/**
 * Strip HTML and Hero Lab `{tag}` markup into plain text preserving line breaks.
 * @param {string} raw
 * @returns {string}
 */
function toPlainText(raw) {
  return String(raw || "")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\{br\}/gi, "\n")
    .replace(/\{[^}]*\}/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&rsquo;|&lsquo;|[\u2018\u2019\u0092]/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[\u0096\u0097\u2013\u2014]/g, " - ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Parse a domain's granted power and 1st–9th level spells from raw SRD HTML or Hero Lab text.
 * @param {string} description
 * @returns {{ grantedPower: string, domainSpells: Record<string, string> }}
 */
export function parseDomainFromDescription(description) {
  const text = toPlainText(description);
  let grantedPower = "";
  const domainSpells = {};
  if (!text) return { grantedPower, domainSpells };

  // Extract Granted Power(s) section up to Domain Spells or first numbered spell line
  const gpMatch = text.match(
    /Granted\s+Powers?\s*:\s*([\s\S]*?)(?=\n[^\n]*Domain\s+Spells\b|\n\s*1(?:\s*(?:st)?)\s*(?:[-–—:]|\s+)[A-Za-z]|$)/i
  );
  if (gpMatch) {
    grantedPower = gpMatch[1].replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
  }

  // Extract 1-9 domain spell lines
  const lines = text.split("\n");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const m = line.match(/^([1-9])(?:st|nd|rd|th)?\s*(?:\.\s+|[-–—:]\s*|\s+)(.+)$/);
    if (!m) continue;
    const lvl = m[1];
    if (domainSpells[lvl]) continue;
    let body = m[2].trim();
    // Skip prose lines that happen to start with a digit followed by a unit
    if (/^(?:round|minute|hour|day|week|month|year|ft|feet|foot|mile|point|gp|sp|cp|hd|level|per|to|or|and)\b/i.test(body)) {
      continue;
    }
    // Truncate at colon or period separating spell name from short summary (e.g. "Obscuring Mist: Fog surrounds you." or "Magic Fang. One natural weapon...")
    const sepMatch = body.match(/^([^.:]+(?:\([^)]*\))?)(?:\s*[.:]\s+|$)/);
    if (sepMatch) body = sepMatch[1];
    const cleaned = cleanDomainSpellName(body);
    if (cleaned && cleaned.length <= 80 && /[A-Za-z]/.test(cleaned)) {
      domainSpells[lvl] = cleaned;
    }
  }

  return { grantedPower, domainSpells };
}

/**
 * Resolve structured domain data from a domain Item document or plain object.
 * @param {object} item
 * @returns {{ grantedPower: string, domainSpells: Record<string, string>, bonusClassSkills: string[] }}
 */
export function resolveDomainData(item, skillCatalog = null) {
  const sys = item?.system || item || {};
  const storedSpells = normalizeDomainSpells(sys.domainSpells || sys);
  const storedPower = String(sys.grantedPower ?? sys.granted_powers ?? "").trim();
  const hasAllStored = storedPower && Object.keys(storedSpells).length >= 9;

  let parsed = { grantedPower: "", domainSpells: {} };
  if (!hasAllStored) {
    const desc =
      typeof sys.description === "object"
        ? String(sys.description?.value ?? "")
        : String(sys.description ?? "");
    parsed = parseDomainFromDescription(desc);
  }

  const grantedPower = storedPower || parsed.grantedPower;
  const domainSpells = { ...parsed.domainSpells, ...storedSpells };

  let bonusClassSkills = Array.isArray(sys.bonusClassSkills)
    ? sys.bonusClassSkills.filter(Boolean)
    : [];
  if (!bonusClassSkills.length && grantedPower && skillCatalog) {
    bonusClassSkills = extractDomainClassSkills(grantedPower, skillCatalog);
  }

  return { grantedPower, domainSpells, bonusClassSkills };
}

/**
 * Extract canonical skill keys granted as class skills by a domain's granted power text.
 * Examples:
 * - "Add Knowledge (nature) to your list of cleric class skills."
 * - "Add all Knowledge skills to your list of cleric class skills."
 * - "Add Bluff, Disguise, and Hide to your list of cleric class skills."
 * - "Survival is a class skill."
 * @param {string} grantedPower
 * @param {Record<string, { label?: string }>} skillCatalog
 * @returns {string[]}
 */
export function extractDomainClassSkills(grantedPower, skillCatalog = {}) {
  const text = toPlainText(grantedPower);
  if (!text) return [];
  const keys = new Set();

  if (/\ball\s+knowledge\s+skills\b/i.test(text) && /\bclass\s+skills?\b/i.test(text)) {
    for (const k of ALL_KNOWLEDGE_KEYS) {
      if (!skillCatalog || Object.keys(skillCatalog).length === 0 || skillCatalog[k]) {
        keys.add(k);
      }
    }
  }

  const addMatches = [
    ...text.matchAll(/\badd\s+([^.;\n]+?)\s+to\s+(?:your|the\s+character'?s)\s+(?:list\s+of\s+)?(?:cleric\s+)?class\s+skills?\b/gi),
    ...text.matchAll(/\b([A-Za-z][A-Za-z\s(),]+?)\s+(?:is|are)\s+(?:a\s+)?(?:cleric\s+)?class\s+skills?\b/gi),
  ];

  for (const m of addMatches) {
    const clause = m[1].replace(/\band\b/gi, ",");
    const resolved = normalizeClassSkillKeys(clause, skillCatalog);
    for (const k of resolved) keys.add(k);
  }

  return [...keys].sort();
}

/**
 * Return all embedded domain items from an actor or item iterable.
 * @param {object|Iterable} actorOrItems
 * @returns {Array<object>}
 */
export function getActorDomains(actorOrItems) {
  const items = Array.isArray(actorOrItems)
    ? actorOrItems
    : actorOrItems?.items
      ? Array.from(actorOrItems.items)
      : [];
  return items.filter(isDomainItem);
}

/**
 * Return sorted domain spell rows `{ level, name, domainName }` for a set of domain items.
 * @param {Array<object>} domains
 * @param {number} [maxLevel=9]
 * @returns {Array<{ level: number, name: string, domainName: string }>}
 */
export function collectDomainSpellRows(domains, maxLevel = 9) {
  const cap = Math.min(9, Math.max(0, Math.floor(Number(maxLevel) || 0)));
  if (cap <= 0) return [];
  const out = [];
  for (const dom of domains || []) {
    const domainName = String(dom?.name || "Domain").trim();
    const { domainSpells } = resolveDomainData(dom);
    for (let lvl = 1; lvl <= cap; lvl++) {
      const name = domainSpells[String(lvl)];
      if (name) out.push({ level: lvl, name, domainName });
    }
  }
  return out.sort((a, b) => a.level - b.level || a.domainName.localeCompare(b.domainName));
}
