/**
 * Craft, Perform, Profession, and Knowledge (Local) specialties.
 * Each specialty is a separate skill with its own ranks.
 * Keys look like `crf--alchemy` or `klo--thesk` so Foundry form paths stay flat.
 */

import { CTSDND35 } from "./config.mjs";

export const SPECIALTY_PARENT_KEYS = Object.freeze(["crf", "prf", "pro", "klo"]);
export const SPECIALTY_KEY_SEP = "--";

export const SPECIALTY_SUGGESTIONS = Object.freeze({
  crf: Object.freeze([
    "Alchemy", "Armor", "Baskets", "Bookbinding", "Bows", "Calligraphy", "Carpentry",
    "Cloth", "Clothing", "Glass", "Jewelry", "Leather", "Locks", "Paintings", "Pottery",
    "Sculptures", "Ships", "Shoes", "Stonemasonry", "Traps", "Weapons",
  ]),
  prf: Object.freeze([
    "Act", "Comedy", "Dance", "Keyboard Instruments", "Oratory",
    "Percussion Instruments", "Sing", "String Instruments", "Wind Instruments",
  ]),
  pro: Object.freeze([
    "Apothecary", "Boater", "Bookkeeper", "Brewer", "Cook", "Driver", "Farmer",
    "Fisher", "Guide", "Herbalist", "Innkeeper", "Lumberjack", "Miller", "Miner",
    "Porter", "Rancher", "Sailor", "Scribe", "Siege Engineer", "Stablehand",
    "Tanner", "Teamster", "Woodcutter",
  ]),
  klo: Object.freeze([
    "Aglarond", "Amn", "Calimshan", "Chessenta", "Chondalwood", "Chult", "Cormyr",
    "Dalelands", "Damara", "Dambrath", "Dragon Coast", "Evermeet", "Great Dale",
    "Halruaa", "Impiltur", "Lake of Steam", "Lantan", "Luiren", "Moonshaes",
    "Mulhorand", "Narfell", "North", "Rashemen", "Sembia", "Shaar", "Shou Expatriate",
    "Silver Marches", "Tashalar", "Tethyr", "Thesk", "Turmish", "Unther", "Vaasa",
    "Vast", "Waterdeep", "Western Heartlands",
  ]),
});

/** Region named by Knowledge (local—Thesk), Knowledge [local—Thesk], or Knowledge (Local) (Thesk). */
export function knowledgeLocalRegionFromName(raw) {
  const text = String(raw || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const nested = text.match(/^knowledge\s*\(\s*local\s*\)\s*\(\s*([^)]+?)\s*\)$/i);
  if (nested) return nested[1].trim();
  const dashed = text.match(/^knowledge\s*[\[(]\s*local\s*[—–\-:]\s*([^\])]+?)\s*[\])]$/i);
  if (dashed) return dashed[1].trim();
  return "";
}

export function normalizeRegionName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/\bcharacter\b/g, " ")
    .replace(/\bregions?\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function regionNamesMatch(have, need) {
  const left = normalizeRegionName(have);
  const right = normalizeRegionName(need);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftParts = left.split(/\s+or\s+/).map((part) => part.trim()).filter(Boolean);
  const rightParts = right.split(/\s+or\s+/).map((part) => part.trim()).filter(Boolean);
  return leftParts.some((part) => rightParts.includes(part));
}

export function isSpecialtyParentKey(key) {
  return SPECIALTY_PARENT_KEYS.includes(String(key || ""));
}

export function slugifySpecialty(name) {
  const slug = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug;
}

export function parseSpecialtyKey(key) {
  const raw = String(key || "");
  const idx = raw.indexOf(SPECIALTY_KEY_SEP);
  if (idx <= 0) return null;
  const parent = raw.slice(0, idx);
  const slug = raw.slice(idx + SPECIALTY_KEY_SEP.length);
  if (!isSpecialtyParentKey(parent) || !slug) return null;
  return { parent, slug };
}

export function isSpecialtySkillKey(key) {
  return parseSpecialtyKey(key) != null;
}

export function classSkillKeyFor(key) {
  return parseSpecialtyKey(key)?.parent || String(key || "");
}

export function formatSpecialtyLabel(parentLabel, specialty) {
  const base = String(parentLabel || "").trim();
  const sub = String(specialty || "").trim();
  if (!base) return sub;
  if (!sub) return base;
  return `${base} (${sub})`;
}

export function normalizeSpecialtyName(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

export function specialtyNamesMatch(a, b) {
  return normalizeSpecialtyName(a).toLowerCase() === normalizeSpecialtyName(b).toLowerCase();
}

function titleFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function readSpecialty(key, data = {}) {
  const parsed = parseSpecialtyKey(key);
  const parent = isSpecialtyParentKey(data?.parent) ? data.parent : parsed?.parent;
  if (!parent) return null;
  const specialty = normalizeSpecialtyName(data?.specialty) || titleFromSlug(parsed?.slug || "");
  if (!specialty) return null;
  const parentDef = CTSDND35.skills[parent];
  return {
    key: String(key),
    parent,
    specialty,
    label: formatSpecialtyLabel(parentDef?.label || parent, specialty),
  };
}

export function listSkillSpecialties(skills = {}, parentKey = "") {
  const out = [];
  for (const [key, data] of Object.entries(skills || {})) {
    if (CTSDND35.skills[key]) continue;
    const spec = readSpecialty(key, data);
    if (!spec) continue;
    if (parentKey && spec.parent !== parentKey) continue;
    out.push(spec);
  }
  out.sort((a, b) => a.specialty.localeCompare(b.specialty, undefined, { sensitivity: "base" }));
  return out;
}

export function actorSkillKeys(skills = {}) {
  const keys = Object.keys(CTSDND35.skills);
  for (const spec of listSkillSpecialties(skills)) keys.push(spec.key);
  return keys;
}

export function skillDefinitionForKey(key, skills = {}) {
  if (CTSDND35.skills[key]) return { key, ...CTSDND35.skills[key], specialty: null, parent: null };
  const spec = readSpecialty(key, skills?.[key]);
  if (!spec) return null;
  const parentDef = CTSDND35.skills[spec.parent];
  if (!parentDef) return null;
  return {
    key,
    label: spec.label,
    ability: parentDef.ability,
    untrained: parentDef.untrained,
    specialty: spec.specialty,
    parent: spec.parent,
  };
}

export function findExistingSpecialty(skills, parentKey, specialtyName) {
  const wanted = normalizeSpecialtyName(specialtyName);
  if (!wanted || !isSpecialtyParentKey(parentKey)) return null;
  return listSkillSpecialties(skills, parentKey).find((row) => specialtyNamesMatch(row.specialty, wanted)) || null;
}

export function uniqueSpecialtyKey(skills, parentKey, specialtyName) {
  const slug = slugifySpecialty(specialtyName) || "specialty";
  let key = `${parentKey}${SPECIALTY_KEY_SEP}${slug}`;
  if (!skills?.[key] && !CTSDND35.skills[key]) return key;
  let n = 2;
  while (skills?.[`${key}-${n}`] || CTSDND35.skills[`${key}-${n}`]) n += 1;
  return `${key}-${n}`;
}

export function buildSpecialtySkillData(parentKey, specialtyName) {
  const specialty = normalizeSpecialtyName(specialtyName);
  return {
    ranks: 0,
    misc: 0,
    circumstance: 0,
    competence: 0,
    insight: 0,
    effectBonus: 0,
    classSkill: false,
    parent: parentKey,
    specialty,
  };
}

export function specialtyCreatePatch(skills, parentKey, specialtyName) {
  const specialty = normalizeSpecialtyName(specialtyName);
  if (!isSpecialtyParentKey(parentKey) || !specialty) {
    return { ok: false, reason: "Enter a specialty name." };
  }
  const existing = findExistingSpecialty(skills, parentKey, specialty);
  if (existing) {
    return { ok: false, reason: `${existing.label} is already on this sheet.`, existing };
  }
  const key = uniqueSpecialtyKey(skills, parentKey, specialty);
  return {
    ok: true,
    key,
    data: buildSpecialtySkillData(parentKey, specialty),
  };
}

export function skillEntriesWithSpecialties(specialties = []) {
  const byParent = new Map();
  for (const spec of specialties || []) {
    if (!spec?.key || !isSpecialtyParentKey(spec.parent)) continue;
    if (!byParent.has(spec.parent)) byParent.set(spec.parent, []);
    byParent.get(spec.parent).push(spec);
  }
  const out = [];
  for (const [key, def] of Object.entries(CTSDND35.skills)) {
    out.push({
      key,
      label: def.label,
      ability: def.ability,
      untrained: def.untrained,
      isSpecialty: false,
      canAddSpecialty: isSpecialtyParentKey(key),
      parent: "",
      specialty: "",
    });
    const kids = (byParent.get(key) || []).slice().sort((a, b) =>
      String(a.specialty || a.label || "").localeCompare(String(b.specialty || b.label || ""), undefined, { sensitivity: "base" })
    );
    for (const spec of kids) {
      out.push({
        key: spec.key,
        label: spec.label || formatSpecialtyLabel(def.label, spec.specialty),
        ability: def.ability,
        untrained: def.untrained,
        isSpecialty: true,
        canAddSpecialty: false,
        parent: spec.parent,
        specialty: spec.specialty || "",
      });
    }
  }
  return out;
}

export function bestSkillTotalForParent(skillTotals = {}, parentKey) {
  let best = Math.floor(Number(skillTotals?.[parentKey]) || 0);
  for (const [key, total] of Object.entries(skillTotals || {})) {
    if (classSkillKeyFor(key) !== parentKey || key === parentKey) continue;
    best = Math.max(best, Math.floor(Number(total) || 0));
  }
  return best;
}
