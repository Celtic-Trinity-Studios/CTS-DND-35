export function getSkillRankCap(totalLevel, isClassSkill) {
  if (isClassSkill) return totalLevel + 3;
  return Math.floor((totalLevel + 3) / 2);
}

/**
 * Parse a Hit Die label such as "d10", "D8", or 12 into its numeric die size (default 8).
 * @param {string|number} hitDie
 * @returns {number}
 */
export function parseHitDieSides(hitDie) {
  const n = Number(String(hitDie ?? "").trim().replace(/^d/i, ""));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 8;
}

/**
 * Compute starting HP for D&D 3.5e character creation:
 * level 1 grants max Hit Die + Con modifier (min 1);
 * each additional level grants fixed average (floor(hd / 2) + 1) + Con modifier (min 1).
 * In gestalt mode, each level uses the larger Hit Die of the chosen classes.
 * @param {Array<{ hitDie?: string|number, level?: number }>} classes
 * @param {number} conScore
 * @param {{ gestalt?: boolean }} [options]
 * @returns {number}
 */
export function computeStartingHp(classes, conScore = 10, { gestalt = false } = {}) {
  const entries = (Array.isArray(classes) ? classes : [])
    .map((c) => ({
      hd: parseHitDieSides(c?.hitDie),
      level: Math.max(0, Math.floor(Number(c?.level) || 0)),
    }))
    .filter((c) => c.level > 0);
  if (!entries.length) return 0;

  const conMod = Math.floor(((Number(conScore) || 10) - 10) / 2);
  const levelHds = [];
  if (gestalt && entries.length > 1) {
    const maxLevel = Math.max(...entries.map((e) => e.level));
    for (let lvl = 1; lvl <= maxLevel; lvl++) {
      let best = 0;
      for (const e of entries) {
        if (lvl <= e.level && e.hd > best) best = e.hd;
      }
      if (best > 0) levelHds.push(best);
    }
  } else {
    for (const e of entries) {
      for (let i = 0; i < e.level; i++) levelHds.push(e.hd);
    }
  }

  let total = 0;
  for (let i = 0; i < levelHds.length; i++) {
    const hd = levelHds[i];
    const base = i === 0 ? hd : Math.floor(hd / 2) + 1;
    total += Math.max(1, base + conMod);
  }
  return total;
}

/**
 * Extract the parenthetical average HP from a 3.5e SRD Hit Dice string (e.g. "1d8+1 (5 hp)", "62d8+806 (1,362 hp)").
 * @param {string} hitDiceText
 * @returns {number}
 */
export function parseSrdHitDiceHp(hitDiceText) {
  const match = String(hitDiceText ?? "").match(/\(([\d,]+)\s*hp\)/i);
  if (!match) return 0;
  const n = parseInt(match[1].replace(/,/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Normalize a 3.5e SRD Hit Dice string (or plain dice formula) into a rollable Foundry formula.
 * Handles commas, "plus" clauses, and fractional Hit Dice (e.g. "1/2 d8" -> "1d4", "1/4 d8" -> "1d2").
 * @param {string} hitDiceText
 * @returns {string}
 */
export function parseSrdHitDiceFormula(hitDiceText) {
  let raw = String(hitDiceText ?? "").trim();
  if (!raw) return "";
  const parenIdx = raw.indexOf("(");
  if (parenIdx >= 0) raw = raw.slice(0, parenIdx).trim();
  raw = raw
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/[−–—]/g, "-")
    .replace(/\bplus\b/gi, "+")
    .replace(/(\d+)\s*\/\s*(\d+)\s*d\s*(\d+)/gi, (_m, num, den, sides) => {
      const d = Number(den);
      const scaled = d > 0 ? Math.max(1, Math.floor((Number(sides) * Number(num)) / d)) : 1;
      return `1d${scaled}`;
    })
    .replace(/\s*([+-])\s*/g, "$1")
    .replace(/\s+/g, "")
    .trim();
  if (!raw || !/\d+d\d+/i.test(raw)) return "";
  if (!/^[\dd+\-*/()]+$/i.test(raw)) return "";
  return raw.toLowerCase();
}

const ALL_KNOWLEDGE_RE = /\bknowledge\s*\(\s*(?:all(?:\s+skills)?(?:,?\s*taken\s+individually)?|any)\s*\)/gi;
const SKILL_NAME_ALIASES = {
  "knowledge (nobility and royalty)": "kno",
  "knowledge (nobility & royalty)": "kno",
  "knowledge (architecture and engineering)": "ken",
  "knowledge (architecture & engineering)": "ken",
  "handle animals": "han",
};

/**
 * Resolve a class's `system.classSkills` (SRD display names, parenthetical subtypes, or 3-letter keys)
 * into unique canonical keys from `skillCatalog`.
 * @param {string[]|string} rawClassSkills
 * @param {Record<string, { label?: string }>} skillCatalog
 * @returns {string[]}
 */
export function normalizeClassSkillKeys(rawClassSkills, skillCatalog = {}) {
  const keys = Object.keys(skillCatalog || {});
  if (!keys.length) return [];

  const joined = Array.isArray(rawClassSkills)
    ? rawClassSkills.map((v) => String(v ?? "").trim()).filter(Boolean).join(", ")
    : String(rawClassSkills ?? "").trim();
  if (!joined) return [];

  const byKey = new Map(keys.map((k) => [k.toLowerCase(), k]));
  const byLabel = new Map();
  const knowledgeKeys = [];
  for (const k of keys) {
    const label = String(skillCatalog[k]?.label || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (label) {
      byLabel.set(label, k);
      if (label.startsWith("knowledge (")) knowledgeKeys.push(k);
    }
  }

  const out = new Set();

  // Expand "Knowledge (all skills, taken individually)" / "Knowledge (any)" (even when glued before another skill like "Listen").
  let remaining = joined.replace(ALL_KNOWLEDGE_RE, () => {
    for (const k of knowledgeKeys) out.add(k);
    return ", ";
  });

  // Also guard against a lone unclosed fragment such as "Knowledge (all skills" or "taken individually)".
  if (/\bknowledge\s*\(\s*all(?:\s+skills)?\b/i.test(remaining)) {
    for (const k of knowledgeKeys) out.add(k);
    remaining = remaining.replace(/\bknowledge\s*\(\s*all(?:\s+skills)?\b[^,)]*\)?/gi, ", ");
  }
  remaining = remaining.replace(/\btaken\s+individually\s*\)?/gi, ", ");

  for (const part of remaining.split(/,|;/)) {
    let token = part.replace(/\s+/g, " ").trim();
    if (!token) continue;
    // Strip trailing ability abbreviation sometimes attached in SRD source (e.g. "Knowledge (arcana) Int").
    token = token.replace(/\s+(?:str|dex|con|int|wis|cha)$/i, "").trim();
    const lower = token.toLowerCase();
    if (!lower) continue;

    if (byKey.has(lower)) {
      out.add(byKey.get(lower));
      continue;
    }
    if (byLabel.has(lower)) {
      out.add(byLabel.get(lower));
      continue;
    }
    const alias = SKILL_NAME_ALIASES[lower];
    if (alias && byKey.has(alias)) {
      out.add(byKey.get(alias));
      continue;
    }
    // Map parenthetical Craft/Profession/Perform subtypes (e.g. "Craft (alchemy)") to their base skill.
    const baseMatch = lower.match(/^(craft|profession|perform)\s*\(/);
    if (baseMatch && byLabel.has(baseMatch[1])) {
      out.add(byLabel.get(baseMatch[1]));
    }
  }

  return Array.from(out);
}

const ALIGNMENT_CODES = new Set(["lg", "ng", "cg", "ln", "tn", "cn", "le", "ne", "ce"]);

function normalizeAlignmentCode(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (ALIGNMENT_CODES.has(raw)) return raw;
  const table = {
    "lawful good": "lg",
    "neutral good": "ng",
    "chaotic good": "cg",
    "lawful neutral": "ln",
    "true neutral": "tn",
    "neutral": "tn",
    "chaotic neutral": "cn",
    "lawful evil": "le",
    "neutral evil": "ne",
    "chaotic evil": "ce"
  };
  return table[raw] || "";
}

function axisOfAlignment(code) {
  const c = normalizeAlignmentCode(code);
  return {
    lawChaos: c.startsWith("l") ? "lawful" : c.startsWith("c") ? "chaotic" : "neutral",
    goodEvil: c.endsWith("g") ? "good" : c.endsWith("e") ? "evil" : "neutral"
  };
}

function alignmentClauseMatches(req, actorCode) {
  const actorAxis = axisOfAlignment(actorCode);
  if (ALIGNMENT_CODES.has(req)) return req === actorCode;
  const exactCode = normalizeAlignmentCode(req);
  if (exactCode) return exactCode === actorCode;

  if (req === "any nonlawful") return actorAxis.lawChaos !== "lawful";
  if (req === "any nonchaotic") return actorAxis.lawChaos !== "chaotic";
  if (req === "any nongood") return actorAxis.goodEvil !== "good";
  if (req === "any nonevil") return actorAxis.goodEvil !== "evil";

  if (req === "any lawful") return actorAxis.lawChaos === "lawful";
  if (req === "any chaotic") return actorAxis.lawChaos === "chaotic";
  if (req === "any good") return actorAxis.goodEvil === "good";
  if (req === "any evil") return actorAxis.goodEvil === "evil";
  if (req === "any neutral") return actorAxis.lawChaos === "neutral" || actorAxis.goodEvil === "neutral";

  return true;
}

export function alignmentRequirementMatches(requirement, actorAlignment) {
  const req = String(requirement || "").trim().toLowerCase();
  if (!req || req === "none" || req === "any") return true;
  const actorCode = normalizeAlignmentCode(actorAlignment);
  if (!actorCode) return false;

  const parts = req.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) return parts.some((part) => alignmentClauseMatches(part, actorCode));
  return alignmentClauseMatches(req, actorCode);
}

export function getSkillPointCost(isClassSkill, rankDelta = 1) {
  return isClassSkill ? rankDelta : rankDelta * 2;
}

export function getKnownFeatNames(actor) {
  return new Set((actor?.items || []).filter((i) => i.type === "feat").map((i) => i.name.toLowerCase()));
}

export function evaluateFeatPrerequisites({ prereqText, abilities, bab, totalLevel, knownFeatNames, allFeatNames, featName, actor, skillCatalog = {} }) {
  const raw = String(prereqText || "").trim();
  if (!raw) return { ok: true, reasons: [] };

  const reasons = [];
  const text = raw.toLowerCase();
  const safeAbilities = abilities || {};

  const abilityMatchers = [
    ["str", /\bstr(?:ength)?\s*([0-9]{1,2})\b/i],
    ["dex", /\bdex(?:terity)?\s*([0-9]{1,2})\b/i],
    ["con", /\bcon(?:stitution)?\s*([0-9]{1,2})\b/i],
    ["int", /\bint(?:elligence)?\s*([0-9]{1,2})\b/i],
    ["wis", /\bwis(?:dom)?\s*([0-9]{1,2})\b/i],
    ["cha", /\bcha(?:risma)?\s*([0-9]{1,2})\b/i]
  ];
  for (const [key, rx] of abilityMatchers) {
    const m = raw.match(rx);
    if (!m) continue;
    const need = Number(m[1]) || 0;
    const have = Number(safeAbilities[key]?.value) || 0;
    if (have < need) reasons.push(`${key.toUpperCase()} ${need}+ required`);
  }

  const babMatch = raw.match(/(?:base attack bonus|bab)\s*\+?\s*([0-9]+)/i);
  if (babMatch) {
    const needBab = Number(babMatch[1]) || 0;
    const haveBab = Number(bab) || 0;
    if (haveBab < needBab) reasons.push(`BAB +${needBab} required`);
  }

  const levelMatch = raw.match(/(?:character level|level)\s*([0-9]+)/i);
  if (levelMatch) {
    const needLvl = Number(levelMatch[1]) || 0;
    const haveLvl = Number(totalLevel) || 0;
    if (haveLvl < needLvl) reasons.push(`Level ${needLvl}+ required`);
  }

  const allNames = allFeatNames || [];
  const current = knownFeatNames || new Set();
  const selfName = String(featName || "").toLowerCase();
  for (const known of allNames) {
    const lower = known.toLowerCase();
    if (!lower || lower === selfName) continue;
    if (!text.includes(lower)) continue;
    if (!current.has(lower)) reasons.push(`Requires feat: ${known}`);
  }

  const actorSkills = actor?.system?.skills || {};
  const actorFeatures = new Set((actor?.items || []).map((i) => String(i.name || "").toLowerCase()));
  const actorRace = String(actor?.system?.details?.race || "").toLowerCase();
  const actorAlignment = String(actor?.system?.details?.alignment || "").toLowerCase();

  const raceWords = ["human", "elf", "dwarf", "gnome", "halfling", "half-elf", "half-orc", "orc"];
  for (const race of raceWords) {
    const rx = new RegExp(`\\b${race.replace("-", "[- ]?")}\\b`, "i");
    if (rx.test(raw) && !actorRace.includes(race.replace("-", " "))) {
      reasons.push(`Race requirement: ${race}`);
      break;
    }
  }

  const alignmentPhrases = [
    "lawful good", "neutral good", "chaotic good",
    "lawful neutral", "true neutral", "chaotic neutral",
    "lawful evil", "neutral evil", "chaotic evil",
    "any nonlawful", "any nonchaotic", "any nongood", "any nonevil",
    "any lawful", "any chaotic", "any good", "any evil", "any neutral", "any"
  ];
  for (const phrase of alignmentPhrases) {
    if (!text.includes(phrase)) continue;
    if (!alignmentRequirementMatches(phrase, actorAlignment)) {
      reasons.push(`Alignment requirement: ${phrase}`);
      break;
    }
  }

  const skillNameByNormalizedLabel = Object.entries(skillCatalog).reduce((acc, [key, data]) => {
    const lbl = String(data?.label || key).toLowerCase().replace(/[^a-z0-9]/g, "");
    acc[lbl] = key;
    return acc;
  }, {});
  const skillMatches = [...raw.matchAll(/([A-Za-z][A-Za-z ()'-]+?)\s+([0-9]+)\s+ranks?/gi)];
  for (const m of skillMatches) {
    const label = String(m[1] || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const req = Number(m[2]) || 0;
    const skillKey = skillNameByNormalizedLabel[label] || label;
    const have = Number(actorSkills?.[skillKey]?.ranks) || 0;
    if (have < req) reasons.push(`${m[1].trim()} ${req} ranks required`);
  }

  const spellReq = raw.match(/able to cast\s+(\d+)(?:st|nd|rd|th)?-level\s+(arcane|divine)?\s*spells?/i);
  if (spellReq) {
    const reqLevel = Number(spellReq[1]) || 0;
    const reqType = String(spellReq[2] || "").toLowerCase();
    const classes = Object.values(actor?.system?.spellcasting?.classes || {});
    const ok = classes.some((c) => {
      const type = String(c?.type || "").toLowerCase();
      if (reqType && !type.includes(reqType)) return false;
      const levels = Object.keys(c?.spellsPerDay || {}).map((n) => Number(n)).filter((n) => Number.isFinite(n));
      return levels.some((n) => n >= reqLevel && (Number(c.spellsPerDay?.[n]) || 0) > 0);
    });
    if (!ok) reasons.push(`Able to cast ${reqLevel}${["th", "st", "nd", "rd"][reqLevel % 10] || "th"}-level ${reqType || ""} spells required`.trim());
  }

  const casterLevelNeed = raw.match(/caster level\s*([0-9]+)/i);
  if (casterLevelNeed) {
    const need = Number(casterLevelNeed[1]) || 0;
    const classes = Object.values(actor?.system?.spellcasting?.classes || {});
    const have = classes.reduce((best, row) => Math.max(best, Number(row?.casterLevel || row?.classLevel) || 0), 0);
    if (have < need) reasons.push(`Caster level ${need}+ required`);
  }
  const spellKnown = raw.match(/spell known:\s*([^.;]+)/i);
  if (spellKnown) {
    const want = spellKnown[1].trim().toLowerCase();
    const known = [...(actor?.items || [])].some((item) => item.type === "spell" && String(item.name || "").toLowerCase().includes(want));
    if (!known) reasons.push(`Spell known: ${spellKnown[1].trim()}`);
  }
  if (/\b(creature type|subtype|must be)\b/i.test(raw)) {
    const typeMatch = raw.match(/\b(undead|construct|elemental|ooze|dragon|fey|giant|humanoid|outsider|plant|vermin|aberration)\b/i);
    if (typeMatch) {
      const have = `${actor?.system?.details?.creatureType || ""} ${actor?.system?.details?.creatureSubtype || ""} ${actor?.system?.details?.humanoidSubtype || ""}`.toLowerCase();
      if (!have.includes(typeMatch[1].toLowerCase())) reasons.push(`Creature type ${typeMatch[1]} required`);
    }
  }

  if (text.includes("turn undead") && !actorFeatures.has("turn undead")) reasons.push("Requires Turn Undead");
  if (text.includes("sneak attack") && !Array.from(actorFeatures).some((n) => n.includes("sneak attack"))) reasons.push("Requires Sneak Attack");

  return { ok: reasons.length === 0, reasons };
}

function normalizeFeatureTable(rawFeatureData) {
  if (!rawFeatureData) return {};
  if (typeof rawFeatureData === "string") {
    try {
      return normalizeFeatureTable(JSON.parse(rawFeatureData));
    } catch {
      return {};
    }
  }
  if (Array.isArray(rawFeatureData)) {
    const table = {};
    for (const row of rawFeatureData) {
      if (!row) continue;
      const level = Number(row.level) || Number(row.lvl) || 0;
      if (!level) continue;
      const entries = Array.isArray(row.features) ? row.features : [row.feature || row.name].filter(Boolean);
      if (!entries.length) continue;
      table[level] = [...(table[level] || []), ...entries.map((e) => String(e).trim()).filter(Boolean)];
    }
    return table;
  }
  if (typeof rawFeatureData === "object") {
    const table = {};
    for (const [k, v] of Object.entries(rawFeatureData)) {
      const level = Number(k) || Number(v?.level) || 0;
      if (!level) continue;
      const entries = Array.isArray(v) ? v : Array.isArray(v?.features) ? v.features : [v?.feature || v?.name || v].filter(Boolean);
      table[level] = entries.map((e) => String(e).trim()).filter(Boolean);
    }
    return table;
  }
  return {};
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function getClassFeatureGrants(classSystem, fromLevel, toLevel) {
  const start = Math.max(0, Number(fromLevel) || 0);
  const end = Math.max(start, Number(toLevel) || 0);
  const featureTable = normalizeFeatureTable(
    classSystem?.featuresByLevel
    || classSystem?.classFeaturesByLevel
    || classSystem?.classFeatures
    || classSystem?.features
  );
  const grants = [];
  for (let level = start + 1; level <= end; level++) {
    const entries = featureTable[level] || [];
    for (const name of entries) {
      grants.push({
        name,
        level,
        key: `${slugify(name)}@${level}`
      });
    }
  }
  return grants;
}

export function getSpellcastingProgression(classSystem, className, classLevel, actorSpellcasting = {}) {
  const spellcasting = classSystem?.spellcasting || {};
  const type = String(spellcasting.type || "none").toLowerCase();
  if (!type || type === "none") return null;

  const key = slugify(className) || "class";
  const level = Math.max(0, Number(classLevel) || 0);
  const existing = actorSpellcasting?.classes?.[key] || {};
  const progressionRaw = spellcasting.progression || spellcasting.spellsPerDayByLevel || {};
  const progression = typeof progressionRaw === "string" ? (() => {
    try { return JSON.parse(progressionRaw); } catch { return {}; }
  })() : progressionRaw;
  const levelRow = progression?.[level] || progression?.[String(level)] || {};

  return {
    key,
    data: {
      className,
      type,
      ability: spellcasting.ability || existing.ability || "",
      classLevel: level,
      casterLevel: level,
      spellsPerDay: levelRow.spellsPerDay || levelRow.perDay || existing.spellsPerDay || {},
      spellsKnown: levelRow.spellsKnown || levelRow.known || existing.spellsKnown || {}
    }
  };
}

export function evaluateClassAvailability({ requirements = {}, actor = {}, knownFeatNames = new Set() }) {
  const reasons = [];
  const race = String(actor?.system?.details?.race || "").toLowerCase();
  const bab = Number(actor?.system?.attributes?.bab?.total) || 0;
  const alignment = String(actor?.system?.details?.alignment || "").toLowerCase();
  const actorSkills = actor?.system?.skills || {};
  const actorFeatures = new Set((actor?.items || []).map((i) => String(i.name || "").toLowerCase()));
  const spellClasses = Object.values(actor?.system?.spellcasting?.classes || {});
  const actorLanguages = Array.isArray(actor?.system?.traits?.languages)
    ? actor.system.traits.languages.map((l) => String(l).toLowerCase())
    : String(actor?.system?.traits?.languages || "").split(",").map((l) => l.trim().toLowerCase()).filter(Boolean);

  const reqBab = Number(requirements.req_base_attack_bonus) || 0;
  if (reqBab > 0 && bab < reqBab) reasons.push(`BAB +${reqBab} required`);

  const reqRace = String(requirements.req_race || "").trim();
  if (reqRace && reqRace.toLowerCase() !== "none") {
    const races = reqRace.split(",").map((r) => r.trim().toLowerCase()).filter(Boolean);
    if (races.length && !races.some((r) => race.includes(r))) reasons.push(`Race requirement: ${reqRace}`);
  }

  const reqFeat = String(requirements.req_feat || "").trim();
  if (reqFeat && reqFeat.toLowerCase() !== "none") {
    const feats = reqFeat.split(",").map((f) => f.trim()).filter(Boolean);
    for (const feat of feats) {
      if (!knownFeatNames.has(feat.toLowerCase())) {
        reasons.push(`Requires feat: ${feat}`);
        break;
      }
    }
  }

  const reqAlign = String(requirements.req_alignment || "").trim().toLowerCase();
  if (reqAlign && reqAlign !== "none") {
    if (!alignmentRequirementMatches(reqAlign, alignment)) {
      reasons.push(`Alignment requirement: ${reqAlign}`);
    }
  }

  const reqSkill = String(requirements.req_skill || "").trim();
  if (reqSkill && reqSkill.toLowerCase() !== "none") {
    const matches = [...reqSkill.matchAll(/([A-Za-z][A-Za-z ()'-]+?)\s+([0-9]+)\s*ranks?/gi)];
    for (const m of matches) {
      const req = Number(m[2]) || 0;
      const rawName = String(m[1] || "").trim().toLowerCase();
      const hit = Object.entries(actorSkills).find(([k]) => k.toLowerCase() === rawName || rawName.includes(k.toLowerCase()));
      const have = Number(hit?.[1]?.ranks) || 0;
      if (have < req) {
        reasons.push(`Skill requirement: ${m[1].trim()} ${req} ranks`);
        break;
      }
    }
  }

  const reqSpells = String(requirements.req_spells || "").trim();
  if (reqSpells && reqSpells.toLowerCase() !== "none") {
    const m = reqSpells.match(/(\d+)(?:st|nd|rd|th)?-level\s+(arcane|divine)?\s*spells?/i);
    if (m) {
      const lvl = Number(m[1]) || 0;
      const type = String(m[2] || "").toLowerCase();
      const ok = spellClasses.some((c) => {
        const cType = String(c?.type || "").toLowerCase();
        if (type && !cType.includes(type)) return false;
        return Object.entries(c?.spellsPerDay || {}).some(([sl, n]) => Number(sl) >= lvl && (Number(n) || 0) > 0);
      });
      if (!ok) reasons.push(`Spell requirement: ${reqSpells}`);
    } else if (!spellClasses.length) {
      reasons.push(`Spell requirement: ${reqSpells}`);
    }
  }

  const reqSpecial = String(requirements.req_special || "").trim();
  if (reqSpecial && reqSpecial.toLowerCase() !== "none") {
    const needed = reqSpecial.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const ok = needed.every((n) => Array.from(actorFeatures).some((f) => f.includes(n)));
    if (!ok) reasons.push(`Special requirement: ${reqSpecial}`);
  }

  const reqLang = String(requirements.req_languages || "").trim();
  if (reqLang && reqLang.toLowerCase() !== "none") {
    const needed = reqLang.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const ok = needed.every((n) => actorLanguages.some((l) => l.includes(n)));
    if (!ok) reasons.push(`Language requirement: ${reqLang}`);
  }

  const reqPsi = String(requirements.req_psionics || "").trim();
  if (reqPsi && reqPsi.toLowerCase() !== "none") {
    const hasPsionics = spellClasses.some((c) => String(c?.type || "").toLowerCase().includes("psionic"))
      || Array.from(actorFeatures).some((f) => f.includes("psionic"));
    if (!hasPsionics) reasons.push(`Psionics requirement: ${reqPsi}`);
  }

  const reqWeapon = String(requirements.req_weapon_proficiency || "").trim();
  if (reqWeapon && reqWeapon.toLowerCase() !== "none") {
    const ok = Array.from(actorFeatures).some((f) => f.includes(reqWeapon.toLowerCase()))
      || Array.from(knownFeatNames).some((f) => f.includes(reqWeapon.toLowerCase()));
    if (!ok) reasons.push(`Weapon proficiency requirement: ${reqWeapon}`);
  }

  const reqEpic = String(requirements.req_epic_feat || "").trim();
  if (reqEpic && reqEpic.toLowerCase() !== "none") {
    if (!knownFeatNames.has(reqEpic.toLowerCase())) reasons.push(`Epic feat requirement: ${reqEpic}`);
  }

  return { ok: reasons.length === 0, reasons };
}
