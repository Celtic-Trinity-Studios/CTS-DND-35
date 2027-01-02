/**
 * Pure 3.5e creature template schema & application helpers for CTS 3.5e SRD.
 *
 * Kept free of Foundry globals so it can be unit-tested directly with Node and
 * imported by compendium pack builders (`packLocal.js` and companion modules).
 */

import { CTSDND35 } from "./config.mjs";
import { parseBonusText } from "./item-bonuses.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel } from "./size-rules.mjs";
import { applyTemplateExtras, builtinTemplateSlas, templateKey } from "./monster-templates.mjs";

export const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
export const ABILITY_LABELS = { str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" };
export const ENERGY_KEYS = ["fire", "cold", "acid", "electricity", "sonic"];
export const ENERGY_LABELS = { fire: "Fire", cold: "Cold", acid: "Acid", electricity: "Electricity", sonic: "Sonic" };
export const SAVE_KEYS = ["fort", "ref", "will"];
export const SAVE_LABELS = { fort: "Fort", ref: "Ref", will: "Will" };
export const FLY_MANEUVERABILITIES = {
  clumsy: "Clumsy",
  poor: "Poor",
  average: "Average",
  good: "Good",
  perfect: "Perfect",
};
export const TEMPLATE_KINDS = {
  inherited: "Inherited",
  acquired: "Acquired",
  either: "Inherited or Acquired",
};
export const DEFAULT_TEMPLATE_IMG = "icons/svg/upgrade.svg";

const CR_FRACTION_STEPS = [
  { label: "1/10", value: 0.1 },
  { label: "1/8", value: 0.125 },
  { label: "1/6", value: 1 / 6 },
  { label: "1/4", value: 0.25 },
  { label: "1/3", value: 1 / 3 },
  { label: "1/2", value: 0.5 },
];

function toInt(value, fallback = 0) {
  if (value === "" || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function toBool(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function normalizeSpecialAbilities(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const name = toStr(row.name, "").trim();
    if (!name) continue;
    const concealment = Math.max(0, Math.min(100, toInt(row.concealment ?? row.modifiers?.concealment, 0)));
    out.push({
      name,
      description: typeof row.description === "object" ? toStr(row.description?.value, "") : toStr(row.description, ""),
      featureType: toStr(row.featureType, "template").trim() || "template",
      toggleable: toBool(row.toggleable),
      active: toBool(row.active),
      concealment,
      modifiers: row.modifiers && typeof row.modifiers === "object" && !Array.isArray(row.modifiers)
        ? deepClone(row.modifiers)
        : {},
    });
  }
  return out;
}

function toStr(value, fallback = "") {
  return value === null || value === undefined ? fallback : String(value);
}

function plainTemplateText(value) {
  return toStr(value, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isBlankLevelAdjustment(value) {
  const text = toStr(value, "").trim().toLowerCase();
  return !text || text === "—" || text === "-" || text === "–" || text === "-." || text === "none" || text === "n/a";
}

export function parseLevelAdjustmentDelta(text) {
  const raw = plainTemplateText(text);
  if (isBlankLevelAdjustment(raw)) return 0;
  const match = raw.match(/\+(\d+)/);
  return match ? Math.max(0, Math.floor(Number(match[1]) || 0)) : 0;
}

function cleanExtractedLevelAdjustment(value) {
  let text = plainTemplateText(value).replace(/\.$/, "").trim();
  if (isBlankLevelAdjustment(text)) return "";
  if (text.length > 160) text = text.slice(0, 160).trim();
  if (!/(\+\d|same as|as the base|ECL)/i.test(text)) return "";
  return text;
}

export function extractLevelAdjustmentFromText(value) {
  const plain = plainTemplateText(value);
  if (!plain) return "";
  const patterns = [
    /Level Adjustment\s*:\s*(.+?)(?=\s+(?:Challenge Rating|CR\s*:|Climate\/Terrain|Organization|Treasure|Alignment|Advancement|ECL\s*:|Sample |$))/i,
    /\bLA\s*:\s*(.+?)(?=\s+(?:Type change|CR\s*:|$))/i,
    /level adjustment of\s+(\+\d+(?:\s*\(or\s*\+\d+[^)]*\))?)/i,
    /level adjustment is\s+(\+\d+)/i,
    /\bECL\s*:\s*(\+\d+)/i,
  ];
  for (const pattern of patterns) {
    const match = plain.match(pattern);
    if (!match) continue;
    const cleaned = cleanExtractedLevelAdjustment(match[1]);
    if (!cleaned) continue;
    return pattern.source.includes("ECL") ? `ECL ${cleaned}` : cleaned;
  }
  return "";
}

export function resolveTemplateLevelAdjustment(system = {}) {
  const stored = toStr(system.levelAdjustment, "").trim();
  const storedDelta = Math.max(0, toInt(system.levelAdjustmentDelta, 0));
  let text = isBlankLevelAdjustment(stored) ? "" : stored;
  if (text && text.length > 120) {
    const shorter = extractLevelAdjustmentFromText(`Level Adjustment: ${text}`);
    if (shorter && shorter.length < text.length && /\+\d/.test(shorter)) text = shorter;
  }
  if (!text) text = extractLevelAdjustmentFromText(system.description);
  const parsed = parseLevelAdjustmentDelta(text);
  return {
    levelAdjustment: text,
    levelAdjustmentDelta: storedDelta || parsed,
  };
}

function deepClone(value) {
  if (value === null || value === undefined || typeof value !== "object") return value;
  return JSON.parse(JSON.stringify(value));
}

function getProp(obj, path) {
  let cur = obj;
  for (const part of path.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[part];
  }
  return cur;
}

/**
 * Normalize a `template` item's `system` object with complete, safe defaults.
 *
 * @param {object} [raw]
 * @returns {object}
 */
export function normalizeTemplateSystem(raw = {}) {
  const s = raw && typeof raw === "object" ? raw : {};
  const kindRaw = toStr(s.templateKind, "inherited").trim().toLowerCase();
  const templateKind = Object.prototype.hasOwnProperty.call(TEMPLATE_KINDS, kindRaw) ? kindRaw : "inherited";

  const abilities = {};
  const nonabilities = {};
  const setAbilities = {};
  const minAbilities = {};
  for (const k of ABILITY_KEYS) {
    abilities[k] = toInt(s.abilities?.[k], 0);
    nonabilities[k] = toBool(s.nonabilities?.[k]);
    const rawSet = s.setAbilities?.[k];
    setAbilities[k] = rawSet === "" || rawSet === null || rawSet === undefined ? null : Math.max(0, toInt(rawSet, 0));
    minAbilities[k] = Math.max(0, toInt(s.minAbilities?.[k], 0));
  }

  const saves = {};
  for (const k of SAVE_KEYS) {
    saves[k] = toInt(s.saves?.[k], 0);
  }

  const rawFlyMan = toStr(s.speed?.flyManeuverability, "average").trim().toLowerCase();
  const speed = {
    landBonus: toInt(s.speed?.landBonus, 0),
    fly: Math.max(0, toInt(s.speed?.fly, 0)),
    flyManeuverability: Object.prototype.hasOwnProperty.call(FLY_MANEUVERABILITIES, rawFlyMan) ? rawFlyMan : "average",
    flyFromLandMultiplier: Math.max(0, Number(s.speed?.flyFromLandMultiplier) || 0),
    flyMax: Math.max(0, toInt(s.speed?.flyMax, 0)),
    flyMinSize: toStr(s.speed?.flyMinSize, "").trim().toLowerCase(),
    swim: Math.max(0, toInt(s.speed?.swim, 0)),
    climb: Math.max(0, toInt(s.speed?.climb, 0)),
    burrow: Math.max(0, toInt(s.speed?.burrow, 0)),
  };

  const senses = {
    darkvision: Math.max(0, toInt(s.senses?.darkvision, 0)),
    lowLightVision: toBool(s.senses?.lowLightVision),
    blindsense: Math.max(0, toInt(s.senses?.blindsense, 0)),
    blindsight: Math.max(0, toInt(s.senses?.blindsight, 0)),
    tremorsense: Math.max(0, toInt(s.senses?.tremorsense, 0)),
    scent: toBool(s.senses?.scent),
  };

  const skills = {};
  if (s.skills && typeof s.skills === "object" && !Array.isArray(s.skills)) {
    for (const [key, value] of Object.entries(s.skills)) {
      const skillKey = toStr(key, "").trim();
      const amount = toInt(value, 0);
      if (skillKey && amount) skills[skillKey] = amount;
    }
  }

  const dr = [];
  if (Array.isArray(s.dr)) {
    for (const row of s.dr) {
      if (!row || typeof row !== "object") continue;
      const amount = Math.max(0, toInt(row.amount, 0));
      const bypass = toStr(row.bypass, "").trim();
      if (amount > 0 || bypass) dr.push({ amount, bypass });
    }
  } else if (typeof s.drText === "string" && s.drText.trim()) {
    const parsed = parseDrString(s.drText);
    if (parsed) dr.push(parsed);
  }

  const energy = { resist: {}, immune: {}, vulnerable: {} };
  for (const k of ENERGY_KEYS) {
    energy.resist[k] = Math.max(0, toInt(s.energy?.resist?.[k], 0));
    energy.immune[k] = toBool(s.energy?.immune?.[k]);
    energy.vulnerable[k] = toBool(s.energy?.vulnerable?.[k]);
  }

  return {
    description: typeof s.description === "object" ? toStr(s.description?.value, "") : toStr(s.description, ""),
    source: toStr(s.source, "").trim(),
    templateKind,
    namePrefix: toStr(s.namePrefix, ""),
    nameSuffix: toStr(s.nameSuffix, ""),
    crAdjustment: toStr(s.crAdjustment, "").trim(),
    crDelta: toInt(s.crDelta, 0),
    crMin: Math.max(0, toInt(s.crMin, 0)),
    ...resolveTemplateLevelAdjustment(s),
    creatureType: toStr(s.creatureType, "").trim(),
    creatureSubtype: toStr(s.creatureSubtype, "").trim(),
    sizeSteps: toInt(s.sizeSteps, 0),
    alignment: toStr(s.alignment, "").trim(),
    hitDie: toStr(s.hitDie, "").trim(),
    naturalArmor: toInt(s.naturalArmor, 0),
    naturalArmorMode: s.naturalArmorMode === "min" ? "min" : "add",
    abilities,
    nonabilities,
    setAbilities,
    minAbilities,
    saves,
    speed,
    senses,
    skills,
    spellLike: Array.isArray(s.spellLike) ? deepClone(s.spellLike) : [],
    specialAbilities: normalizeSpecialAbilities(s.specialAbilities),
    specialAbilityChoices: normalizeSpecialAbilityChoices(s.specialAbilityChoices),
    chosenSpecialAbilities: normalizeChosenSpecialAbilities(s.chosenSpecialAbilities),
    sr: Math.max(0, toInt(s.sr, 0)),
    srFormula: toStr(s.srFormula, "").trim(),
    srHdBonus: toInt(s.srHdBonus, 0),
    srMax: Math.max(0, toInt(s.srMax, 0)),
    dr,
    drText: toStr(s.drText, "").trim() || (dr.length ? dr.map((d) => `${d.amount}/${d.bypass || "—"}`).join(", ") : ""),
    energy,
    hdScaling: s.hdScaling && typeof s.hdScaling === "object" ? deepClone(s.hdScaling) : null,
    bonusFeats: toStr(s.bonusFeats, "").trim(),
    specialQualities: toStr(s.specialQualities, "").trim(),
    applied: toBool(s.applied),
    snapshot: s.snapshot && typeof s.snapshot === "object" ? deepClone(s.snapshot) : null,
    quantity: Math.max(1, toInt(s.quantity, 1)),
    weight: Number(s.weight) || 0,
    price: Number(s.price) || 0,
    identified: s.identified !== false,
  };
}

/**
 * Parse a DR string like `"10/silver and magic"` or `"5/magic"` into `{ amount, bypass }`.
 *
 * @param {string} raw
 * @returns {{ amount: number, bypass: string } | null}
 */
export function parseDrString(raw) {
  const m = String(raw || "").trim().match(/(\d+)\s*\/\s*(.+)/);
  if (!m) return null;
  const amount = Math.max(0, parseInt(m[1], 10) || 0);
  if (!amount) return null;
  const bypass = m[2].trim().replace(/\.$/, "");
  return { amount, bypass: bypass === "-" || bypass === "—" ? "" : bypass };
}

/**
 * Parse a 3.5e CR string (e.g. `"1/4"`, `"1/2"`, `"3"`, `"0"`) into a numeric value.
 *
 * @param {string|number|null|undefined} cr
 * @returns {number|null}
 */
export function parseCrValue(cr) {
  if (cr === null || cr === undefined || cr === "") return null;
  if (typeof cr === "number") return Number.isFinite(cr) && cr >= 0 ? cr : null;
  const str = String(cr).trim();
  if (!str || str === "—" || str === "-") return null;
  const frac = str.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    return den > 0 ? Number(frac[1]) / den : null;
  }
  const n = Number(str);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Format a numeric CR back into standard 3.5e display (`"1/4"`, `"1/2"`, `"2"`, etc.).
 *
 * @param {number} value
 * @returns {string}
 */
export function formatCrValue(value) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value < 1) {
    let best = CR_FRACTION_STEPS[0];
    let bestDiff = Math.abs(value - best.value);
    for (const step of CR_FRACTION_STEPS) {
      const diff = Math.abs(value - step.value);
      if (diff < bestDiff) {
        best = step;
        bestDiff = diff;
      }
    }
    return best.label;
  }
  return String(Math.floor(value));
}

/**
 * Adjust a CR string by an integer delta using 3.5e conventions.
 * (Fractional CRs such as 1/4 or 1/2 behave as 0 when adding positive integer CR
 * deltas unless they start at >= 1, so CR 1/2 + 2 = 2, CR 1/4 + 1 = 1.)
 *
 * @param {string|number} cr
 * @param {number} delta
 * @param {object} [options]
 * @param {number} [options.minCr]
 * @returns {string}
 */
export function adjustCr(cr, delta, { minCr = 0 } = {}) {
  const base = parseCrValue(cr);
  const d = toInt(delta, 0);
  if (base === null) return "";
  if (d === 0 && minCr <= 0) return String(cr).trim();
  let next;
  if (base >= 1) {
    next = base + d;
  } else if (d > 0) {
    next = d;
  } else if (d < 0) {
    const idx = CR_FRACTION_STEPS.findIndex((s) => Math.abs(s.value - base) < 0.02);
    const nextIdx = idx >= 0 ? Math.max(0, idx + d) : 0;
    next = CR_FRACTION_STEPS[nextIdx].value;
  } else {
    next = base;
  }
  if (next < 1 && d < 0 && base >= 1) {
    const stepsBelowOne = Math.abs(next);
    const idx = Math.max(0, CR_FRACTION_STEPS.length - 1 - stepsBelowOne);
    next = CR_FRACTION_STEPS[idx].value;
  }
  if (minCr > 0 && next < minCr) next = minCr;
  return formatCrValue(next);
}

/**
 * Estimate an actor's total Hit Dice from `hp.formula`, `details.racialHd`, and `class` items.
 *
 * @param {object} actorData
 * @returns {number}
 */
export function estimateActorHitDice(actorData) {
  const sys = actorData?.system ?? {};
  const racialHd = Math.max(0, toInt(sys.details?.racialHd, 0));
  let classLevels = 0;
  const items = Array.isArray(actorData?.items)
    ? actorData.items
    : typeof actorData?.items?.values === "function"
      ? Array.from(actorData.items.values())
      : [];
  for (const item of items) {
    if (item?.type === "class") classLevels += Math.max(0, toInt(item.system?.level, 0));
  }
  const fromDetails = racialHd + classLevels;
  const formula = toStr(sys.attributes?.hp?.formula, "");
  let formulaHd = 0;
  if (formula) {
    for (const m of formula.matchAll(/(\d+)\s*d\s*\d+/gi)) {
      formulaHd += parseInt(m[1], 10) || 0;
    }
  }
  const levelVal = Math.max(0, toInt(sys.details?.level?.value, 0));
  return Math.max(1, fromDetails, formulaHd, levelVal);
}

/**
 * Look up a value from an array of HD tier rules `[{ minHd, maxHd?, value }]`.
 *
 * @param {Array<{ minHd?: number, maxHd?: number, value: any }>} tiers
 * @param {number} hd
 * @returns {any}
 */
export function resolveHdTierValue(tiers, hd) {
  if (!Array.isArray(tiers) || !tiers.length) return undefined;
  const n = Math.max(1, toInt(hd, 1));
  for (const tier of tiers) {
    if (!tier || typeof tier !== "object") continue;
    const min = tier.minHd == null ? 1 : toInt(tier.minHd, 1);
    const max = tier.maxHd == null ? Number.POSITIVE_INFINITY : toInt(tier.maxHd, Number.POSITIVE_INFINITY);
    if (n >= min && n <= max) return tier.value;
  }
  return tiers[tiers.length - 1]?.value;
}

/**
 * Build a concise list of summary badges describing a template's key adjustments.
 *
 * @param {object} templateSystem
 * @param {object} [options]
 * @param {number} [options.hd]
 * @returns {string[]}
 */
/**
 * Skill bonuses granted by a template. Explicit `system.skills` wins.
 * If that object is empty, skill bonuses are read from the template text.
 *
 * @param {object} templateItem
 * @returns {Record<string, number>}
 */
export function templateSkillBonuses(templateItem) {
  const tpl = normalizeTemplateSystem(templateItem?.system ?? templateItem);
  if (Object.keys(tpl.skills).length) return { ...tpl.skills };
  const parsed = parseBonusText(`${tpl.description}\n${tpl.specialQualities}`);
  if (Object.keys(parsed.skills || {}).length) return { ...parsed.skills };
  if (/^shadow creature$/i.test(String(templateItem?.name || "").trim())) return { mov: 6 };
  return {};
}

function nameKey(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeChosenSpecialAbilities(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const value of raw) {
    const key = nameKey(value).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function normalizeChoiceOption(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = nameKey(raw.key || raw.name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const name = toStr(raw.name, "").trim();
  if (!key || !name) return null;
  const kind = nameKey(raw.kind) === "spell" ? "spell" : "feature";
  const option = {
    key,
    name,
    kind,
    description: typeof raw.description === "object" ? toStr(raw.description?.value, "") : toStr(raw.description, ""),
    aliases: Array.isArray(raw.aliases) ? raw.aliases.map((alias) => toStr(alias, "").trim()).filter(Boolean) : [],
  };
  if (kind === "spell") {
    const spell = raw.spellLike && typeof raw.spellLike === "object" ? raw.spellLike : raw;
    option.spellLike = {
      name,
      spellLevel: Math.max(0, toInt(spell.spellLevel, 0)),
      school: toStr(spell.school, ""),
      casterLevel: Math.max(0, toInt(spell.casterLevel, 0)),
      castingTime: toStr(spell.castingTime, "1 standard action"),
      range: toStr(spell.range?.value ?? spell.range, ""),
      save: toStr(spell.save?.ability ?? spell.save, "none"),
      spellResistance: toBool(spell.spellResistance),
      description: option.description || toStr(spell.description, ""),
      ...(spell.perDay != null ? { perDay: Math.max(0, toInt(spell.perDay, 0)) } : {}),
      ...(spell.uses ? { uses: deepClone(spell.uses) } : {}),
    };
  } else {
    option.featureType = toStr(raw.featureType, "template").trim() || "template";
    option.toggleable = toBool(raw.toggleable);
    option.active = toBool(raw.active);
    option.concealment = Math.max(0, Math.min(100, toInt(raw.concealment, 0)));
    option.modifiers = raw.modifiers && typeof raw.modifiers === "object" && !Array.isArray(raw.modifiers)
      ? deepClone(raw.modifiers)
      : {};
  }
  return option;
}

function normalizeSpecialAbilityChoices(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const options = Array.isArray(raw.options) ? raw.options.map(normalizeChoiceOption).filter(Boolean) : [];
  if (!options.length) return null;
  return {
    key: nameKey(raw.key) || "special-ability",
    label: toStr(raw.label, "Special ability").trim() || "Special ability",
    hdPerPick: Math.max(1, toInt(raw.hdPerPick, 4)),
    minPicks: Math.max(1, toInt(raw.minPicks, 1)),
    options,
  };
}

export function isShadowCreatureTemplate(templateItem) {
  const name = nameKey(templateItem?.name ?? templateItem);
  return name === "shadow creature" || name === "shadow";
}

const SHADOW_CREATURE_SPECIAL_ABILITIES = [
  {
    name: "Shadow Blend",
    featureType: "template",
    toggleable: true,
    active: false,
    concealment: 50,
    description: "<p>Shadow Blend (Su): In any light other than full daylight, the creature can disappear into the shadows and gain total concealment. Artificial light, including a light or continual flame spell, does not negate this. A daylight spell does. Turn this ability on or off on the Features tab. While it is on, the creature has 50% concealment.</p>",
  },
];

/** Extra Shadow Creature abilities: one pick per 4 HD, minimum one. These are choices, not automatic grants. */
export const SHADOW_CREATURE_ABILITY_CHOICES = {
  key: "shadow-creature-hd",
  label: "Shadow Creature special ability",
  hdPerPick: 4,
  minPicks: 1,
  options: [
    {
      key: "luck",
      name: "Shadow Creature Luck Saves",
      kind: "feature",
      aliases: ["+2 luck bonus on all saving throws", "Luck Saves"],
      description: "<p>+2 luck bonus on all saving throws. One shadow creature special ability. If the base creature already has a luck bonus on saves, use the better value.</p>",
      modifiers: { fort: 2, ref: 2, will: 2 },
    },
    {
      key: "cause-fear",
      name: "Cause Fear (Shadow Creature)",
      kind: "spell",
      aliases: ["Cause Fear", "Shadow Creature Cause Fear"],
      description: "<p>Spell-like ability. 1/day. Caster level 5th. Save DC is Charisma-based. As cause fear. One shadow creature special ability.</p>",
      spellLike: {
        name: "Cause Fear (Shadow Creature)",
        spellLevel: 1,
        school: "Necromancy",
        casterLevel: 5,
        castingTime: "1 standard action",
        range: "Close (25 ft. + 5 ft./2 levels)",
        save: "will",
        spellResistance: true,
        description: "<p>Spell-like ability. 1/day. Caster level 5th. Save DC is Charisma-based. As cause fear.</p>",
      },
    },
    {
      key: "dr",
      name: "Shadow Creature Damage Reduction",
      kind: "feature",
      aliases: ["Damage reduction 5/magic", "DR 5/magic"],
      description: "<p>Damage reduction 5/magic. One shadow creature special ability. If the base creature already has damage reduction, use the better value.</p>",
      modifiers: { dr: 5, drBypass: "magic" },
    },
    {
      key: "evasion",
      name: "Shadow Creature Evasion",
      kind: "feature",
      aliases: ["Evasion"],
      description: "<p>Evasion, as the rogue class feature. On a successful Reflex save for half damage, the creature takes no damage. Evasion works only in light or no armor. A helpless creature does not gain the benefit. One shadow creature special ability.</p>",
    },
    {
      key: "fast-healing",
      name: "Shadow Creature Fast Healing 2",
      kind: "feature",
      aliases: ["Fast healing 2", "Fast Healing 2"],
      description: "<p>Fast healing 2. One shadow creature special ability. If the base creature already has fast healing, use the better value.</p>",
    },
    {
      key: "mirror-image",
      name: "Mirror Image (Shadow Creature)",
      kind: "spell",
      aliases: ["Mirror Image", "Shadow Creature Mirror Image"],
      description: "<p>Spell-like ability. 1/day. Caster level 5th. As mirror image. One shadow creature special ability.</p>",
      spellLike: {
        name: "Mirror Image (Shadow Creature)",
        spellLevel: 2,
        school: "Illusion",
        casterLevel: 5,
        castingTime: "1 standard action",
        range: "Personal",
        save: "none",
        spellResistance: false,
        description: "<p>Spell-like ability. 1/day. Caster level 5th. As mirror image.</p>",
      },
    },
    {
      key: "plane-shift",
      name: "Plane Shift (Shadow Creature)",
      kind: "spell",
      aliases: ["Plane Shift", "Shadow Creature Plane Shift"],
      description: "<p>Spell-like ability. 1/day. Caster level 15th. As plane shift, to or from the Plane of Shadow only. One shadow creature special ability.</p>",
      spellLike: {
        name: "Plane Shift (Shadow Creature)",
        spellLevel: 5,
        school: "Conjuration",
        casterLevel: 15,
        castingTime: "1 standard action",
        range: "Touch",
        save: "will",
        spellResistance: true,
        description: "<p>Spell-like ability. 1/day. Caster level 15th. As plane shift, to or from the Plane of Shadow only.</p>",
      },
    },
  ],
};

function choiceOptionNames(option) {
  return [option?.name, ...(option?.aliases || [])].map(nameKey).filter(Boolean);
}

/** Choice group for extra special abilities that scale with Hit Dice. */
export function templateSpecialAbilityChoices(templateItem) {
  const tpl = normalizeTemplateSystem(templateItem?.system ?? templateItem);
  if (tpl.specialAbilityChoices?.options?.length) return tpl.specialAbilityChoices;
  if (isShadowCreatureTemplate(templateItem)) return normalizeSpecialAbilityChoices(SHADOW_CREATURE_ABILITY_CHOICES);
  return null;
}

/** How many extra special abilities this template grants at the given Hit Dice. */
export function templateAbilityPickCount(templateItem, hd = 1) {
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group) return 0;
  const dice = Math.max(1, toInt(hd, 1));
  return Math.max(group.minPicks, Math.floor(dice / group.hdPerPick));
}

export function chosenTemplateAbilityKeys(templateItem) {
  const tpl = normalizeTemplateSystem(templateItem?.system ?? templateItem);
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group) return [];
  const allowed = new Set(group.options.map((option) => option.key));
  return tpl.chosenSpecialAbilities.filter((key) => allowed.has(key));
}

export function templateChoiceOptionByKey(templateItem, key) {
  const group = templateSpecialAbilityChoices(templateItem);
  const want = nameKey(key).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return group?.options.find((option) => option.key === want) || null;
}

export function matchTemplateChoiceOption(templateItem, itemOrName) {
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group) return null;
  const raw = typeof itemOrName === "string" ? itemOrName : itemOrName?.name;
  const key = nameKey(raw);
  if (!key) return null;
  return group.options.find((option) => choiceOptionNames(option).includes(key) || option.key === key) || null;
}

export function isTemplateChoiceGrantName(templateItem, name) {
  return Boolean(matchTemplateChoiceOption(templateItem, name));
}

function choiceSpellLikeEntries(templateItem, keys) {
  const out = [];
  for (const key of keys) {
    const option = templateChoiceOptionByKey(templateItem, key);
    if (option?.kind === "spell" && option.spellLike) out.push({ ...option.spellLike });
  }
  return out;
}

function choiceFeatureEntries(templateItem, keys) {
  const out = [];
  for (const key of keys) {
    const option = templateChoiceOptionByKey(templateItem, key);
    if (!option || option.kind === "spell") continue;
    out.push({
      name: option.name,
      description: option.description,
      featureType: option.featureType || "template",
      toggleable: option.toggleable === true,
      active: option.active === true,
      concealment: option.concealment || 0,
      modifiers: option.modifiers || {},
    });
  }
  return out;
}

/** Spell-like abilities granted automatically by a template. Choice options are excluded. */
export function templateSpellLikeAbilities(templateItem) {
  const tpl = normalizeTemplateSystem(templateItem?.system ?? templateItem);
  const listed = Array.isArray(tpl.spellLike) ? tpl.spellLike.filter((row) => row && String(row.name || "").trim()) : [];
  if (!listed.length) return builtinTemplateSlas(templateItem);
  return listed.filter((row) => !isTemplateChoiceGrantName(templateItem, row.name));
}

/** Chosen spell-like abilities from a template's Hit Die choice list. */
export function templateChosenSpellLikeAbilities(templateItem) {
  return choiceSpellLikeEntries(templateItem, chosenTemplateAbilityKeys(templateItem));
}

/** Special abilities stored on a template, with a Shadow Creature fallback for older imports. */
export function templateSpecialAbilities(templateItem) {
  const tpl = normalizeTemplateSystem(templateItem?.system ?? templateItem);
  const listed = Array.isArray(tpl.specialAbilities) ? tpl.specialAbilities.filter((row) => row && String(row.name || "").trim()) : [];
  const automatic = listed.filter((row) => !isTemplateChoiceGrantName(templateItem, row.name));
  if (automatic.length) return automatic;
  if (isShadowCreatureTemplate(templateItem)) return SHADOW_CREATURE_SPECIAL_ABILITIES.map((row) => ({ ...row }));
  return [];
}

/** Chosen feature abilities from a template's Hit Die choice list. */
export function templateChosenSpecialAbilities(templateItem) {
  return choiceFeatureEntries(templateItem, chosenTemplateAbilityKeys(templateItem));
}

/**
 * Infer stored choices from items already on an actor.
 * A full dump of every option is treated as unchosen, so the owner can pick.
 */
export function inferChosenTemplateAbilities(templateItem, items = [], hd = 1) {
  const stored = chosenTemplateAbilityKeys(templateItem);
  const picks = templateAbilityPickCount(templateItem, hd);
  if (stored.length) return stored.slice(0, Math.max(picks, stored.length));
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group || !picks) return [];
  const found = [];
  const seen = new Set();
  for (const item of items) {
    const option = matchTemplateChoiceOption(templateItem, item);
    if (!option || seen.has(option.key)) continue;
    seen.add(option.key);
    found.push(option.key);
  }
  if (!found.length || found.length > picks || found.length === group.options.length) return [];
  return found.slice(0, picks);
}

export function formatTemplateSummary(templateSystem, { hd = 1 } = {}) {
  const tpl = normalizeTemplateSystem(templateSystem);
  const parts = [];
  if (tpl.creatureType) parts.push(tpl.creatureType);
  if (tpl.crAdjustment) parts.push(`CR ${tpl.crAdjustment}`);
  else if (tpl.crDelta) parts.push(`CR ${tpl.crDelta > 0 ? "+" : ""}${tpl.crDelta}`);
  if (tpl.levelAdjustment) parts.push(`LA ${tpl.levelAdjustment}`);
  for (const k of ABILITY_KEYS) {
    if (tpl.nonabilities[k]) parts.push(`${ABILITY_LABELS[k]} —`);
    else if (tpl.setAbilities[k] !== null) parts.push(`${ABILITY_LABELS[k]} ${tpl.setAbilities[k]}`);
    else if (tpl.abilities[k]) parts.push(`${ABILITY_LABELS[k]} ${tpl.abilities[k] > 0 ? "+" : ""}${tpl.abilities[k]}`);
  }
  if (tpl.naturalArmor) parts.push(`NA ${tpl.naturalArmor > 0 ? "+" : ""}${tpl.naturalArmor}`);
  const drList = resolveEffectiveDr(tpl, hd);
  if (drList.length) parts.push(`DR ${drList.map((d) => `${d.amount}/${d.bypass || "—"}`).join(", ")}`);
  if (tpl.senses.darkvision) parts.push(`DV ${tpl.senses.darkvision} ft`);
  for (const [key, amount] of Object.entries(tpl.skills || {})) {
    const label = CTSDND35.skills?.[key]?.label || key;
    parts.push(`${label} ${amount > 0 ? "+" : ""}${amount}`);
  }
  return parts;
}

function resolveEffectiveDr(tpl, hd) {
  const scaled = resolveHdTierValue(tpl.hdScaling?.drByHd, hd);
  if (Array.isArray(scaled) && scaled.length) return scaled.map((d) => ({ amount: toInt(d.amount, 0), bypass: toStr(d.bypass, "") })).filter((d) => d.amount > 0);
  if (scaled && typeof scaled === "object" && toInt(scaled.amount, 0) > 0) {
    return [{ amount: toInt(scaled.amount, 0), bypass: toStr(scaled.bypass, "") }];
  }
  return tpl.dr.filter((d) => d.amount > 0);
}

function resolveEffectiveCrDelta(tpl, hd) {
  const scaled = resolveHdTierValue(tpl.hdScaling?.crByHd, hd);
  if (scaled !== undefined && scaled !== null && scaled !== "") return toInt(scaled, 0);
  return tpl.crDelta;
}

function resolveEffectiveEnergyResist(tpl, hd) {
  const out = { ...tpl.energy.resist };
  const scaled = resolveHdTierValue(tpl.hdScaling?.resistByHd, hd);
  if (scaled && typeof scaled === "object") {
    for (const k of ENERGY_KEYS) {
      if (scaled[k] != null) out[k] = Math.max(out[k] || 0, toInt(scaled[k], 0));
    }
  }
  return out;
}

function mergeSubtypeList(existing, additions) {
  const list = toStr(existing, "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && !/^(none|[-—–])$/i.test(s));
  const seen = new Set(list.map((s) => s.toLowerCase()));
  for (const raw of toStr(additions, "").split(",")) {
    const clean = raw.trim();
    if (!clean) continue;
    if (!seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      list.push(clean);
    }
  }
  return list.join(", ");
}

function mergeDrList(existing, additions) {
  const list = Array.isArray(existing)
    ? existing.map((d) => ({ amount: toInt(d?.amount, 0), bypass: toStr(d?.bypass, "").trim() })).filter((d) => d.amount > 0)
    : [];
  for (const add of additions) {
    const key = add.bypass.toLowerCase();
    const match = list.find((d) => d.bypass.toLowerCase() === key);
    if (match) {
      if (add.amount > match.amount) match.amount = add.amount;
    } else {
      list.push({ amount: add.amount, bypass: add.bypass });
    }
  }
  return list;
}

function computeTemplatedName(actorName, templateName, tpl) {
  const base = toStr(actorName, "").trim() || "Creature";
  const prefix = tpl.namePrefix || (!tpl.nameSuffix && templateName ? `${templateName.trim().replace(/\s+Creature$/i, "").replace(/\s+Template$/i, "")} ` : "");
  const suffix = tpl.nameSuffix || "";
  let next = base;
  if (prefix && !next.toLowerCase().startsWith(prefix.trim().toLowerCase() + " ") && next.toLowerCase() !== prefix.trim().toLowerCase()) {
    next = `${prefix}${next}`;
  }
  if (suffix && !next.toLowerCase().endsWith(suffix.trim().toLowerCase())) {
    next = `${next}${suffix}`;
  }
  return next.replace(/\s+/g, " ").trim();
}

/**
 * Compute the Actor update payload, reversible snapshot, and human-readable
 * change log for applying a `template` item to an Actor.
 *
 * @param {object} actorData      Actor (or plain `actor.toObject()`).
 * @param {object} templateItem   Template Item (or plain object `{ name, system }`).
 * @param {object} [options]
 * @param {boolean} [options.rename=true]
 * @param {boolean} [options.applyStats=true]
 * @returns {{ updates: object, snapshot: object, changes: string[], nextName: string, warnings: string[], hd: number }}
 */
export function buildTemplateApplication(actorData, templateItem, { rename = true, applyStats = true } = {}) {
  const tpl = normalizeTemplateSystem(templateItem?.system ?? templateItem);
  const templateName = toStr(templateItem?.name, "Template").trim();
  const hd = estimateActorHitDice(actorData);
  const updates = {};
  const snapshot = {};
  const changes = [];
  const warnings = [];

  const record = (path, nextValue, label) => {
    const prevValue = getProp(actorData, path);
    if (JSON.stringify(prevValue) === JSON.stringify(nextValue)) return;
    if (!Object.prototype.hasOwnProperty.call(snapshot, path)) {
      snapshot[path] = prevValue === undefined ? null : deepClone(prevValue);
    }
    updates[path] = nextValue;
    if (label) changes.push(label);
  };

  const nextName = computeTemplatedName(actorData?.name, templateName, tpl);
  if (rename && nextName !== toStr(actorData?.name, "").trim()) {
    record("name", nextName, `Name: ${actorData?.name || "Creature"} → ${nextName}`);
  }

  if (!applyStats) {
    return { updates, snapshot, changes, nextName, warnings, hd };
  }

  const sys = actorData?.system ?? {};
  const isNpc = actorData?.type === "npc";

  // Creature type & subtype
  if (tpl.creatureType) {
    const prevType = toStr(isNpc ? (sys.traits?.type || sys.details?.creatureType) : (sys.details?.creatureType || sys.traits?.type), "").trim();
    if (prevType.toLowerCase() !== tpl.creatureType.toLowerCase()) {
      if (isNpc) {
        record("system.traits.type", tpl.creatureType, `Type: ${prevType || "—"} → ${tpl.creatureType}`);
        if (sys.details?.creatureType !== undefined) record("system.details.creatureType", tpl.creatureType);
      } else {
        record("system.details.creatureType", tpl.creatureType, `Type: ${prevType || "—"} → ${tpl.creatureType}`);
        if (sys.traits?.type !== undefined) record("system.traits.type", tpl.creatureType);
      }
      // Preserve Augmented subtype when changing creature type if template doesn't already specify it
      if (prevType && !/augmented/i.test(tpl.creatureSubtype) && tpl.creatureType.toLowerCase() !== "undead") {
        const aug = `Augmented ${prevType}`;
        const prevSub = toStr(isNpc ? (sys.traits?.subtype || sys.details?.creatureSubtype) : (sys.details?.creatureSubtype || sys.traits?.subtype), "");
        const merged = mergeSubtypeList(prevSub, aug);
        if (isNpc) record("system.traits.subtype", merged);
        else record("system.details.creatureSubtype", merged);
      }
    }
  }
  if (tpl.creatureSubtype) {
    const prevSub = toStr(
      updates["system.traits.subtype"] ?? updates["system.details.creatureSubtype"] ?? (isNpc ? sys.traits?.subtype : sys.details?.creatureSubtype) ?? "",
      ""
    );
    const merged = mergeSubtypeList(prevSub, tpl.creatureSubtype);
    if (merged !== prevSub) {
      if (isNpc) record("system.traits.subtype", merged, `Subtype: ${merged}`);
      else record("system.details.creatureSubtype", merged, `Subtype: ${merged}`);
    }
  }

  // Size steps
  const baseSize = toStr(sys.traits?.size, "med").trim() || "med";
  let effectiveSize = baseSize;
  if (tpl.sizeSteps) {
    const idx = getSizeIndex(baseSize);
    if (idx >= 0) {
      effectiveSize = getSizeKey(idx + tpl.sizeSteps);
      if (effectiveSize !== baseSize) {
        record("system.traits.size", effectiveSize, `Size: ${getSizeLabel(baseSize)} → ${getSizeLabel(effectiveSize)}`);
      }
    }
  }

  // Level adjustment (PCs; also stored on NPCs that track details.levelAdjustment)
  if (tpl.levelAdjustmentDelta) {
    const prevLa = Math.max(0, toInt(sys.details?.levelAdjustment, 0));
    const nextLa = Math.max(0, prevLa + tpl.levelAdjustmentDelta);
    if (nextLa !== prevLa) {
      record("system.details.levelAdjustment", nextLa, `Level Adjustment: ${prevLa} → ${nextLa}`);
    }
  }

  // CR (NPCs)
  if (isNpc) {
    const crDelta = resolveEffectiveCrDelta(tpl, hd);
    const rawCr = sys.details?.cr ?? sys.details?.challengeRating ?? "";
    if ((crDelta || tpl.crMin) && parseCrValue(rawCr) !== null) {
      const nextCr = adjustCr(rawCr, crDelta, { minCr: tpl.crMin });
      if (nextCr && nextCr !== String(rawCr).trim()) {
        record("system.details.cr", nextCr, `CR: ${rawCr} → ${nextCr}`);
      }
    }
  }

  // Hit Die override note
  if (tpl.hitDie) {
    const formula = toStr(sys.attributes?.hp?.formula, "");
    if (formula && /\d+\s*d\s*\d+/i.test(formula)) {
      const nextFormula = formula.replace(/(\d+)\s*d\s*\d+/gi, `$1${tpl.hitDie.toLowerCase()}`);
      if (nextFormula !== formula) {
        record("system.attributes.hp.formula", nextFormula, `HD formula: ${formula} → ${nextFormula}`);
      }
    } else {
      warnings.push(`Hit Dice become ${tpl.hitDie} (adjust HP manually if needed).`);
    }
  }

  // Abilities
  for (const k of ABILITY_KEYS) {
    const prev = toInt(sys.abilities?.[k]?.value, 10);
    if (tpl.nonabilities[k]) {
      record(`system.abilities.${k}.value`, 0, `${ABILITY_LABELS[k]}: ${prev} → — (0)`);
      continue;
    }
    if (tpl.setAbilities[k] !== null) {
      const target = tpl.setAbilities[k];
      record(`system.abilities.${k}.value`, target, `${ABILITY_LABELS[k]}: ${prev} → ${target}`);
      continue;
    }
    let next = prev + tpl.abilities[k];
    // A nonability stays a nonability under the Paragon and Pseudonatural templates.
    if (prev === 0 && ["paragon", "pseudonatural"].includes(templateKey(templateName))) next = 0;
    if (tpl.abilities[k] < 0 && prev >= 1 && next < 1) next = 1;
    if (tpl.minAbilities[k] > 0 && next < tpl.minAbilities[k]) next = tpl.minAbilities[k];
    if (next !== prev) {
      const sign = next > prev ? "+" : "";
      record(`system.abilities.${k}.value`, next, `${ABILITY_LABELS[k]}: ${prev} → ${next} (${sign}${next - prev})`);
    }
  }

  // Natural armor
  if (tpl.naturalArmor) {
    const prevNa = toInt(sys.attributes?.ac?.naturalArmor, 0);
    const nextNa = tpl.naturalArmorMode === "min" ? Math.max(prevNa, tpl.naturalArmor) : Math.max(0, prevNa + tpl.naturalArmor);
    if (nextNa !== prevNa) {
      record("system.attributes.ac.naturalArmor", nextNa, `Natural Armor: +${prevNa} → +${nextNa}`);
    }
  }

  // Skill bonuses stay on the applied template and are added while it remains applied.
  for (const [key, amount] of Object.entries(templateSkillBonuses(templateItem))) {
    if (!amount) continue;
    const label = CTSDND35.skills?.[key]?.label || key;
    changes.push(`${label}: ${amount > 0 ? "+" : ""}${amount}`);
  }

  // Saving throw bonuses
  for (const k of SAVE_KEYS) {
    const delta = tpl.saves[k];
    if (!delta) continue;
    const prev = toInt(sys.attributes?.savingThrows?.[k]?.bonus, 0);
    const next = prev + delta;
    record(`system.attributes.savingThrows.${k}.bonus`, next, `${SAVE_LABELS[k]} bonus: ${prev} → ${next} (${delta > 0 ? "+" : ""}${delta})`);
  }

  // Speeds
  const prevLand = Math.max(0, toInt(sys.attributes?.speed?.land?.base, 30));
  let landForFly = prevLand;
  if (tpl.speed.landBonus) {
    const nextLand = Math.max(0, prevLand + tpl.speed.landBonus);
    if (nextLand !== prevLand) {
      landForFly = nextLand;
      record("system.attributes.speed.land.base", nextLand, `Land speed: ${prevLand} → ${nextLand} ft`);
    }
  }
  const sizeOkForFly = !tpl.speed.flyMinSize || getSizeIndex(effectiveSize) >= getSizeIndex(tpl.speed.flyMinSize);
  let targetFly = tpl.speed.fly;
  if (tpl.speed.flyFromLandMultiplier > 0 && sizeOkForFly && landForFly > 0) {
    let multFly = Math.floor(landForFly * tpl.speed.flyFromLandMultiplier);
    if (tpl.speed.flyMax > 0) multFly = Math.min(multFly, tpl.speed.flyMax);
    targetFly = Math.max(targetFly, multFly);
  }
  if (targetFly > 0 && sizeOkForFly) {
    const prevFly = Math.max(0, toInt(sys.attributes?.speed?.fly?.base, 0));
    if (targetFly > prevFly) {
      record("system.attributes.speed.fly.base", targetFly, `Fly speed: ${prevFly} → ${targetFly} ft (${tpl.speed.flyManeuverability})`);
      record("system.attributes.speed.fly.maneuverability", tpl.speed.flyManeuverability);
    }
  }
  for (const mode of ["swim", "climb", "burrow"]) {
    const target = tpl.speed[mode];
    if (target > 0) {
      const prev = Math.max(0, toInt(sys.attributes?.speed?.[mode]?.base, 0));
      if (target > prev) {
        record(`system.attributes.speed.${mode}.base`, target, `${mode.charAt(0).toUpperCase() + mode.slice(1)} speed: ${prev} → ${target} ft`);
      }
    }
  }

  // Senses
  for (const senseKey of ["darkvision", "blindsense", "blindsight", "tremorsense"]) {
    const target = tpl.senses[senseKey];
    if (target > 0) {
      const prev = Math.max(0, toInt(sys.traits?.senses?.[senseKey], 0));
      if (target > prev) {
        const label = senseKey.charAt(0).toUpperCase() + senseKey.slice(1);
        record(`system.traits.senses.${senseKey}`, target, `${label}: ${prev} → ${target} ft`);
      }
    }
  }
  if (tpl.senses.lowLightVision && !toBool(sys.traits?.senses?.lowLightVision)) {
    record("system.traits.senses.lowLightVision", true, "Low-Light Vision");
  }
  if (tpl.senses.scent && !toBool(sys.traits?.senses?.scent)) {
    record("system.traits.senses.scent", true, "Scent");
  }

  // Spell Resistance
  let targetSr = tpl.sr;
  if (tpl.srHdBonus > 0) {
    let calc = hd + tpl.srHdBonus;
    if (tpl.srMax > 0) calc = Math.min(calc, tpl.srMax);
    targetSr = Math.max(targetSr, calc);
  }
  if (targetSr > 0) {
    const prevSr = Math.max(0, toInt(sys.attributes?.sr?.value, 0));
    if (targetSr > prevSr) {
      record("system.attributes.sr.value", targetSr, `SR: ${prevSr} → ${targetSr}`);
    }
  }

  // Damage Reduction
  const effectiveDr = resolveEffectiveDr(tpl, hd);
  if (effectiveDr.length) {
    const prevDr = Array.isArray(sys.attributes?.dr) ? sys.attributes.dr : [];
    const nextDr = mergeDrList(prevDr, effectiveDr);
    if (JSON.stringify(nextDr) !== JSON.stringify(prevDr)) {
      record("system.attributes.dr", nextDr, `DR: ${effectiveDr.map((d) => `${d.amount}/${d.bypass || "—"}`).join(", ")}`);
    }
  }

  // Energy resistances / immunities / vulnerabilities
  const effectiveResist = resolveEffectiveEnergyResist(tpl, hd);
  for (const k of ENERGY_KEYS) {
    const target = effectiveResist[k] || 0;
    if (target > 0) {
      const prev = Math.max(0, toInt(sys.attributes?.energy?.resist?.[k], 0));
      if (target > prev) {
        record(`system.attributes.energy.resist.${k}`, target, `${ENERGY_LABELS[k]} resist: ${prev} → ${target}`);
      }
    }
    if (tpl.energy.immune[k] && !toBool(sys.attributes?.energy?.immune?.[k])) {
      record(`system.attributes.energy.immune.${k}`, true, `${ENERGY_LABELS[k]} immunity`);
    }
    if (tpl.energy.vulnerable[k] && !toBool(sys.attributes?.energy?.vulnerable?.[k])) {
      record(`system.attributes.energy.vulnerable.${k}`, true, `${ENERGY_LABELS[k]} vulnerability`);
    }
  }

  applyTemplateExtras(templateKey(templateName), {
    sys, hd, isNpc, record, warnings, updates,
    cr: parseCrValue(updates["system.details.cr"] ?? sys.details?.cr ?? ""),
    prevType: toStr(isNpc ? (sys.traits?.type || sys.details?.creatureType) : (sys.details?.creatureType || sys.traits?.type), "").trim(),
  });

  if (tpl.bonusFeats) warnings.push(`Bonus feats (add if desired): ${tpl.bonusFeats}.`);
  if (tpl.alignment) warnings.push(`Alignment: ${tpl.alignment}.`);

  return { updates, snapshot, changes, nextName, warnings, hd };
}

/**
 * Compute the Actor update payload to revert a previously applied `template` item.
 *
 * @param {object} actorData
 * @param {object} templateItem
 * @returns {{ updates: object, changes: string[] }}
 */
export function buildTemplateRevert(actorData, templateItem) {
  const snap = templateItem?.system?.snapshot;
  const updates = {};
  const changes = [];
  if (!snap || typeof snap !== "object") return { updates, changes };
  for (const [path, prevValue] of Object.entries(snap)) {
    const curValue = getProp(actorData, path);
    if (JSON.stringify(curValue) !== JSON.stringify(prevValue)) {
      updates[path] = deepClone(prevValue);
      changes.push(`${path}: restored`);
    }
  }
  return { updates, changes };
}
