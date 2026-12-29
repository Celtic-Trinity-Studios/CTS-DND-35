/**
 * Parse 3.5e breath weapons from monster stat blocks and build usable attack items.
 * Pure helpers so packing, sheet repair, and tests share one path.
 */

import { stripHtml } from "./monster-equipment.mjs";
import { breathWeaponDc } from "./open-rules.mjs";
import { estimateActorHitDice } from "./creature-templates.mjs";

const DRAGON_AGES = [
  "wyrmling",
  "very young",
  "young",
  "juvenile",
  "young adult",
  "adult",
  "mature adult",
  "old",
  "very old",
  "ancient",
  "wyrm",
  "great wyrm",
];

const ENERGY_PATTERNS = [
  [/\blightning\b|\belectric(?:ity)?\b/i, "electricity"],
  [/\bcorrosive\b|\bacid\b/i, "acid"],
  [/\bcold\b|\bfrost\b|\bice\b/i, "cold"],
  [/\bfire\b|\bflame\b|\bsteam\b/i, "fire"],
  [/\bsonic\b|\bsound\b/i, "sonic"],
  [/\bforce\b/i, "force"],
];

const GAS_EFFECTS = [
  { re: /\bsleep\b/i, key: "sleep", save: "will", half: false, label: "Sleep" },
  { re: /\brepulsion\b/i, key: "repulsion", save: "will", half: false, label: "Repulsion" },
  { re: /\bweakening\b/i, key: "weakening", save: "fort", half: false, label: "Weakening" },
  { re: /\bparalyz|\bparalys/i, key: "paralysis", save: "fort", half: false, label: "Paralysis" },
  { re: /\bslow(?:ing)? gas\b|\bslow\b/i, key: "slow", save: "fort", half: false, label: "Slow" },
  { re: /\bturn to stone\b|\bpetrif/i, key: "petrify", save: "fort", half: false, label: "Petrify" },
];

function firstInt(value, fallback = 0) {
  const n = parseInt(String(value ?? "").replace(/,/g, ""), 10);
  return Number.isFinite(n) ? n : fallback;
}

function dragonAgeCategory(name) {
  const age = String(name || "").split(",").slice(1).join(",").trim().toLowerCase();
  const idx = DRAGON_AGES.indexOf(age);
  return idx >= 0 ? idx + 1 : 0;
}

function energyFromText(text) {
  const blob = String(text || "");
  for (const [re, key] of ENERGY_PATTERNS) {
    if (re.test(blob)) return key;
  }
  return "";
}

function gasEffectFromText(text) {
  const blob = String(text || "");
  if (/\bcone of fire\b|\bline of fire\b|\bcone of cold\b|\bline of acid\b|\bline of lightning\b/i.test(blob)
    && !/\bor\b/i.test(blob)) {
    return null;
  }
  for (const effect of GAS_EFFECTS) {
    if (effect.re.test(blob)) return effect;
  }
  return null;
}

function saveAbilityFromText(text, fallback = "ref") {
  const blob = String(text || "").toLowerCase();
  if (/\bfortitude\b|\bfort half\b|\bfort\b/.test(blob)) return "fort";
  if (/\bwill\b/.test(blob)) return "will";
  if (/\breflex\b|\bref\b/.test(blob)) return "ref";
  return fallback;
}

function sliceBalancedParens(text, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) return { detail: text.slice(openIndex + 1, i), end: i };
    }
  }
  return { detail: text.slice(openIndex + 1), end: text.length - 1 };
}

function extractBreathSummaries(text) {
  const source = String(text || "");
  const found = [];
  const rx = /breath weapon\s*\(/gi;
  let match;
  while ((match = rx.exec(source))) {
    const open = match.index + match[0].length - 1;
    const sliced = sliceBalancedParens(source, open);
    const detail = sliced.detail.trim();
    if (detail && /\d/.test(detail) && !/^(?:su|ex|sp|dc)$/i.test(detail)) found.push(detail);
    rx.lastIndex = sliced.end + 1;
  }
  return found;
}

function extractBreathWriteup(text) {
  const source = stripHtml(text);
  const start = source.search(/Breath Weapon\s*\((?:Su|Ex|Sp)\)\s*:/i);
  if (start < 0) return "";
  const after = source.slice(start).replace(/^Breath Weapon\s*\((?:Su|Ex|Sp)\)\s*:\s*/i, "");
  const next = after.search(/\b(?:Spell-Like Abilities|Psi-Like Abilities|Skills|Alternate Form|Fast Healing|Summon(?:ing)?|Combat|Constrict|Fiery Bite|Freezing Bite|Immunity to Magic|Deflecting Force|Water Breathing|Locate Object)\b/i);
  const heading = after.search(/\b[A-Z][A-Za-z'’/ -]{2,40}\s*\((?:Su|Ex|Sp)\)\s*:/);
  let end = after.length;
  if (next >= 20) end = Math.min(end, next);
  if (heading >= 20) end = Math.min(end, heading);
  return after.slice(0, end).replace(/\s+/g, " ").trim();
}

function parseArea(text) {
  const blob = String(text || "");
  const cube = blob.match(/(\d+)\s*(?:-|\s*)foot cube/i);
  if (cube) return { shape: "cube", size: firstInt(cube[1]) };
  const shaped = blob.match(/(\d+)\s*-?\s*(?:ft\.?|feet|-foot)\s+(cone|line|cloud)/i)
    || blob.match(/(\d+)\s*(?:-|\s*)foot\s+(cone|line|cloud)/i);
  if (shaped) return { shape: shaped[2].toLowerCase(), size: firstInt(shaped[1]) };
  const coneFeet = blob.match(/\bcone\b[^.]{0,40}?(\d+)\s*(?:ft\.?|feet)/i);
  if (coneFeet) return { shape: "cone", size: firstInt(coneFeet[1]) };
  const long = blob.match(/(\d+)\s*feet long/i);
  if (long) return { shape: /\bcone\b/i.test(blob) ? "cone" : "line", size: firstInt(long[1]) };
  const bare = blob.match(/(\d+)\s*-?\s*(?:ft\.?|feet)\b/i);
  if (/\bcone\b/i.test(blob)) return { shape: "cone", size: bare ? firstInt(bare[1]) : 0 };
  if (/\bline\b/i.test(blob)) return { shape: "line", size: bare ? firstInt(bare[1]) : 0 };
  if (/\bcloud\b/i.test(blob)) return { shape: "cloud", size: bare ? firstInt(bare[1]) : 0 };
  if (bare && /\bprismatic\b/i.test(blob)) return { shape: "cone", size: firstInt(bare[1]) };
  return { shape: "", size: 0 };
}

function parseRecharge(text) {
  const blob = String(text || "");
  const every = blob.match(/once every\s+(\d+d\d+(?:\+\d+)?)\s+rounds?/i);
  if (every) return every[1].toLowerCase();
  const perDay = blob.match(/\b(\d+)\/day\b/i);
  if (perDay) return `${perDay[1]}/day`;
  if (/\bonce per day\b/i.test(blob)) return "1/day";
  if (/\bonce per hour\b|\b1\/hour\b/i.test(blob)) return "1/hour";
  if (/\bevery 10 rounds\b/i.test(blob)) return "10 rounds";
  if (/\b3\/day\b/i.test(blob)) return "3/day";
  return "";
}

function splitDualBreath(detail) {
  const text = String(detail || "").trim();
  const parts = text.split(/\s+or\s+/i).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return [text];
  const looksLikeBreath = (part) => /\b(cone|line|cloud|ft\.?|feet)\b/i.test(part);
  if (parts.every(looksLikeBreath)) return parts;
  return [text];
}

function titleCase(value) {
  return String(value || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function breathName(spec, index, total) {
  if (spec.effectLabel) return `Breath Weapon (${spec.effectLabel})`;
  if (/\bprismatic\b/i.test(spec.description || "")) return "Breath Weapon (Prismatic)";
  if (spec.damageType) return `Breath Weapon (${titleCase(spec.damageType)})`;
  if (total > 1) return `Breath Weapon ${index + 1}`;
  return "Breath Weapon";
}

function gasNotes(effect, ageCategory) {
  if (!effect) return "";
  const age = Math.max(1, ageCategory || 1);
  if (effect.key === "sleep") return `Will save or fall asleep for 1d6 rounds plus ${age} (age category).`;
  if (effect.key === "repulsion") return "Will save or be unable to approach the dragon for 1d6 rounds plus age category.";
  if (effect.key === "weakening") return `Fortitude save or take ${age} Strength damage.`;
  if (effect.key === "paralysis") return `Fortitude save or be paralyzed for 1d6 rounds plus ${age} (age category).`;
  if (effect.key === "slow") return "Fortitude save or be slowed.";
  if (effect.key === "petrify") return "Fortitude save or turn to stone permanently.";
  return "";
}

function specFromClause(clause, { dc = null, writeup = "", ageCategory = 0, fallbackRecharge = "" } = {}) {
  const text = String(clause || "").trim();
  const gas = gasEffectFromText(text);
  const area = parseArea(text);
  const dice = (text.match(/\b(\d+d\d+)\b/i) || [])[1] || "";
  const energy = gas ? "" : energyFromText(text);
  const clauseDc = firstInt(text.match(/DC\s*(\d+)/i)?.[1], 0) || dc;
  const saveAbility = gas ? gas.save : saveAbilityFromText(text, "ref");
  const half = gas ? gas.half : !/\bnegates\b/i.test(text);
  const recharge = parseRecharge(text) || fallbackRecharge || parseRecharge(writeup);
  const notes = [
    area.shape && area.size ? `${area.size} ft. ${area.shape}` : area.shape,
    recharge ? `usable ${/^\d/.test(recharge) && /d/.test(recharge) ? `once every ${recharge} rounds` : recharge}` : "",
    gasNotes(gas, ageCategory),
    half && dice ? "Reflex half." : "",
  ].filter(Boolean);
  return {
    name: "",
    damageFormula: gas ? "" : dice,
    damageType: energy,
    saveAbility,
    saveDc: clauseDc,
    saveHalf: Boolean(half && dice),
    shape: area.shape,
    size: area.size,
    recharge,
    effect: gas?.key || "",
    effectLabel: gas?.label || "",
    description: `Breath weapon (${text}). ${notes.join(" ")}`.trim(),
  };
}

function parseWriteupSpecs(writeup, { dc = null, ageCategory = 0 } = {}) {
  const text = String(writeup || "").trim();
  if (!text) return [];
  const specs = [];
  const usable = /depends on the color/i.test(text) ? text.split(/To determine|roll 1d10/i)[0] : text;
  const dcMatch = usable.match(/(?:Reflex|Fortitude|Will|Fort|Ref)\s+(?:save\s+)?(?:half\s+)?DC\s*(\d+)/i)
    || usable.match(/DC\s*(\d+)\s+(?:Reflex|Fortitude|Will|Fort|Ref)/i)
    || usable.match(/allows a DC\s*(\d+)\s+(Reflex|Fortitude|Will|Fort|Ref)/i)
    || usable.match(/Fort half DC\s*(\d+)/i);
  const saveDc = dcMatch ? firstInt(dcMatch[1], 0) || dc : dc;
  const damage = usable.match(/damage\s+(\d+d\d+)/i)
    || usable.match(/deals\s+(\d+d\d+)\s+points of damage/i)
    || usable.match(/\b(\d+d\d+)\b/i);
  const gas = gasEffectFromText(usable);
  const area = parseArea(usable);
  const energy = /depends on the color/i.test(text)
    ? ""
    : (damage?.[2] ? energyFromText(damage[2]) || energyFromText(usable) : energyFromText(usable));
  const saveAbility = gas ? gas.save : saveAbilityFromText(usable, "ref");
  const dice = damage?.[1] || "";
  specs.push({
    name: "",
    damageFormula: gas && !dice ? "" : dice,
    damageType: gas ? "" : energy,
    saveAbility,
    saveDc,
    saveHalf: /\bhalf\b/i.test(usable) || (!gas && Boolean(dice)),
    shape: area.shape,
    size: area.size,
    recharge: parseRecharge(usable) || (/\b1d4 rounds\b/i.test(usable) ? "1d4" : ""),
    effect: gas?.key || "",
    effectLabel: gas?.label || (/\bprismatic spray\b/i.test(usable) ? "Prismatic" : ""),
    description: `Breath Weapon: ${usable}`,
  });
  return specs;
}

/**
 * @param {object} row SRD monster row or { name, special_attacks, full_text, biography }
 * @returns {object[]}
 */
export function parseMonsterBreathWeapons(row = {}) {
  const name = row?.name || "";
  const attacks = stripHtml(row?.special_attacks || "");
  const full = stripHtml(row?.full_text || row?.biography || row?.details?.biography || "");
  const writeup = extractBreathWriteup(row?.full_text || row?.biography || row?.details?.biography || full);
  let summaries = extractBreathSummaries(attacks);
  if (!summaries.length) summaries = extractBreathSummaries(full);
  const ageCategory = dragonAgeCategory(name);
  const trueDragon = /\bdragon\b/i.test(row?.type || "") || /\bDragon,/.test(name);
  const fallbackRecharge = trueDragon ? "1d4" : parseRecharge(writeup);
  const specs = [];

  if (summaries.length) {
    for (const summary of summaries) {
      const dc = firstInt(summary.match(/DC\s*(\d+)/i)?.[1], 0) || null;
      for (const clause of splitDualBreath(summary.replace(/,?\s*DC\s*\d+/i, ""))) {
        specs.push(specFromClause(clause, { dc, writeup, ageCategory, fallbackRecharge }));
      }
    }
  } else if (writeup) {
    specs.push(...parseWriteupSpecs(writeup, { ageCategory }));
  } else if (/\bbreath weapon\b/i.test(`${attacks} ${full} ${row?.special_abilities || ""}`)) {
    specs.push({
      name: "Breath Weapon",
      damageFormula: "",
      damageType: "",
      saveAbility: "ref",
      saveDc: null,
      saveHalf: true,
      shape: "",
      size: 0,
      recharge: fallbackRecharge,
      effect: "",
      effectLabel: "",
      description: "Breath weapon. The imported writeup lists this attack, but the damage line was not in the source text.",
    });
  }

  if (trueDragon) {
    for (const spec of specs) {
      if (!spec.recharge) spec.recharge = "1d4";
    }
  }

  return specs.map((spec, index) => ({
    ...spec,
    name: breathName(spec, index, specs.length),
  }));
}

export function breathWeaponItem(spec = {}) {
  const size = Math.max(0, Math.floor(Number(spec.size) || 0));
  return {
    name: spec.name || "Breath Weapon",
    type: "attack",
    img: "icons/svg/fire.svg",
    system: {
      description: spec.description || "",
      weaponSubtype: "ranged",
      damageFormula: spec.damageFormula || "",
      damageType: spec.damageType || "",
      attackMisc: 0,
      enhancement: 0,
      spellLike: true,
      breathWeapon: true,
      range: size || null,
      save: {
        ability: spec.saveAbility || "ref",
        dc: spec.saveDc ?? null,
        half: spec.saveHalf === true,
      },
      breath: {
        shape: spec.shape || "",
        size,
        recharge: spec.recharge || "",
        effect: spec.effect || "",
      },
    },
  };
}

export function isBreathWeaponItem(item) {
  if (!item) return false;
  if (item.system?.breathWeapon === true || item.system?.breathWeapon === "true") return true;
  return item.type === "attack" && /breath weapon/i.test(String(item.name || ""));
}

const BREATH_GAS_CONDITIONS = {
  sleep: ["unconscious"],
  paralysis: ["paralyzed"],
  slow: ["slowed"],
  petrify: ["petrified"],
};

/** Area descriptor in the same shape the spellcasting window uses for cones and lines. */
export function breathWeaponArea(item) {
  let shape = String(item?.system?.breath?.shape || "").trim().toLowerCase();
  let size = Math.max(0, Math.floor(Number(item?.system?.breath?.size || item?.system?.range) || 0));
  if (!shape || !size) {
    const parsed = parseArea(`${item?.system?.description || ""} ${item?.name || ""}`);
    shape = shape || parsed.shape;
    size = size || parsed.size;
  }
  if (!shape || !size) return null;
  if (shape === "cone") {
    return {
      shape: "cone",
      lengthFt: size,
      angleDeg: 90,
      centeredOnCaster: true,
      fromCaster: true,
      needsDirection: true,
      label: `${size}-ft cone`,
    };
  }
  if (shape === "line") {
    return {
      shape: "line",
      lengthFt: size,
      widthFt: 5,
      centeredOnCaster: true,
      fromCaster: true,
      needsDirection: true,
      label: `${size}-ft line`,
    };
  }
  if (shape === "cloud" || shape === "cube") {
    const radiusFt = shape === "cube" ? Math.max(5, Math.ceil(size / 2)) : Math.max(5, size);
    return {
      shape: "circle",
      radiusFt,
      centeredOnCaster: false,
      fromCaster: false,
      needsDirection: false,
      label: `${size}-ft ${shape}`,
    };
  }
  return null;
}

/**
 * Spell-like view of a breath weapon so the cast screen can place its area
 * and apply damage, saves, and gas effects the same way Fireball does.
 */
export function breathWeaponSpellProxy(item) {
  if (!isBreathWeaponItem(item)) return null;
  const sys = item.system || {};
  const saveAbility = String(sys.save?.ability || "ref").toLowerCase();
  const saveKey = saveAbility.startsWith("fort") ? "fort" : saveAbility.startsWith("will") ? "will" : "ref";
  const saveDc = sys.save?.dc != null && sys.save?.dc !== "" ? Math.floor(Number(sys.save.dc)) : null;
  const half = sys.save?.half === true || sys.save?.half === "true";
  const formula = String(sys.derived?.damageFormula || sys.damageFormula || "").trim();
  const damageType = String(sys.damageType || sys.derived?.damageType || "").trim().toLowerCase();
  const effect = String(sys.breath?.effect || "").trim().toLowerCase();
  const area = breathWeaponArea(item);
  const conditions = BREATH_GAS_CONDITIONS[effect] || [];
  const notes = [];
  if (effect === "weakening") notes.push("Failed save: Strength damage equal to the dragon's age category.");
  if (effect === "repulsion") notes.push("Failed save: cannot approach the dragon.");
  const automation = {
    hostile: true,
    hitsAllies: true,
    notes,
  };
  if (formula && formula !== "0") {
    automation.damage = { formula, damageType, halfOnSave: half };
  }
  if (conditions.length) automation.conditions = conditions;
  const areaText = area?.label || "";
  const saveName = saveKey === "fort" ? "Fortitude" : saveKey === "will" ? "Will" : "Reflex";
  const description = [
    `<p><strong>Area:</strong> ${areaText || "Breath weapon"}</p>`,
    `<p><strong>Saving Throw:</strong> ${saveName}${half ? " half" : " negates"}</p>`,
    formula ? `<p>${formula}${damageType ? ` ${damageType}` : ""} damage.</p>` : "",
    typeof sys.description === "object" ? String(sys.description?.value || "") : String(sys.description || ""),
  ].join("");
  return {
    id: item.id || item._id,
    name: item.name,
    img: item.img || "icons/svg/fire.svg",
    type: "spell",
    _breathWeapon: true,
    sourceItem: item,
    system: {
      description,
      spellLevel: 0,
      school: "Breath",
      casterClass: "Breath Weapon",
      range: { value: "" },
      area: areaText,
      save: { ability: saveKey, dc: saveDc, half },
      spellResistance: false,
      damageFormula: formula,
      damageType,
      breathWeapon: true,
      breath: sys.breath || {},
      automation,
      derived: {
        dc: saveDc,
        saveAbility: saveKey,
        halfOnSave: half,
        casterLevel: 0,
        preparation: "breath",
        className: "Breath Weapon",
      },
    },
  };
}

export function breathWeaponLabel(item) {
  const save = item?.system?.save || {};
  const ability = String(save.ability || "ref").toLowerCase();
  const abbr = ability.startsWith("fort") ? "Fort" : ability.startsWith("will") ? "Will" : "Ref";
  const dc = save.dc != null && save.dc !== "" ? Math.floor(Number(save.dc)) : null;
  const shape = item?.system?.breath?.shape || "";
  const size = Math.floor(Number(item?.system?.breath?.size || item?.system?.range) || 0);
  const area = shape && size ? `${size} ft. ${shape}` : "";
  if (dc != null && Number.isFinite(dc)) return [`${abbr} DC ${dc}`, area].filter(Boolean).join(" · ");
  return area || "Breath";
}

function breathItemsMatch(existing, spec) {
  return String(existing?.name || "").trim().toLowerCase() === String(spec?.name || "").trim().toLowerCase();
}

function breathNeedsRepair(item, spec) {
  if (!item || !spec) return false;
  const damageMissing = spec.damageFormula && !String(item.system?.damageFormula || "").trim();
  const dcMissing = spec.saveDc != null && (item.system?.save?.dc == null || item.system?.save?.dc === "");
  const typeMissing = spec.damageType && !String(item.system?.damageType || "").trim();
  const flagMissing = item.system?.breathWeapon !== true && item.system?.breathWeapon !== "true";
  const shapeMissing = spec.shape && !String(item.system?.breath?.shape || "").trim();
  const sizeMissing = spec.size && !Math.floor(Number(item.system?.breath?.size || 0));
  return Boolean(damageMissing || dcMissing || typeMissing || flagMissing || shapeMissing || sizeMissing);
}

export function breathWeaponRepairPlan(actor, specs) {
  const owned = [...(actor?.items || [])].filter((item) => isBreathWeaponItem(item));
  const creates = [];
  const updates = [];
  for (const spec of specs) {
    const existing = owned.find((item) => breathItemsMatch(item, spec))
      || (specs.length === 1 && owned.length === 1 ? owned[0] : null);
    const built = breathWeaponItem(spec);
    if (!existing) {
      creates.push(built);
      continue;
    }
    if (!breathNeedsRepair(existing, spec) && existing.system?.breathWeapon) continue;
    updates.push({
      _id: existing.id || existing._id,
      name: spec.name || existing.name,
      "system.breathWeapon": true,
      "system.weaponSubtype": "ranged",
      "system.spellLike": true,
      "system.damageFormula": spec.damageFormula || existing.system?.damageFormula || "",
      "system.damageType": spec.damageType || existing.system?.damageType || "",
      "system.range": spec.size || existing.system?.range || null,
      "system.save.ability": spec.saveAbility || existing.system?.save?.ability || "ref",
      "system.save.dc": spec.saveDc ?? existing.system?.save?.dc ?? null,
      "system.save.half": spec.saveHalf === true,
      "system.breath": built.system.breath,
      "system.description": existing.system?.description || built.system.description,
    });
  }
  return { creates, updates };
}

export function actorBreathSourceText(actor) {
  const bio = actor?.system?.details?.biography || "";
  const notes = actor?.system?.details?.notes || "";
  return `${bio}\n${notes}`;
}

export function parseActorBreathWeapons(actor) {
  return parseMonsterBreathWeapons({
    name: actor?.name || "",
    type: actor?.system?.traits?.type || actor?.system?.details?.creatureType || "",
    special_attacks: "",
    full_text: actorBreathSourceText(actor),
    biography: actorBreathSourceText(actor),
  });
}

export function halfDragonBreathSpec(actor) {
  const hd = estimateActorHitDice(typeof actor?.toObject === "function" ? actor.toObject() : actor);
  const conMod = Math.floor(Number(actor?.system?.abilities?.con?.mod) || 0);
  return {
    name: "Breath Weapon",
    damageFormula: "6d8",
    damageType: "",
    saveAbility: "ref",
    saveDc: breathWeaponDc(hd, conMod),
    saveHalf: true,
    shape: "",
    size: 0,
    recharge: "1/day",
    effect: "",
    effectLabel: "",
    description: "<p>Half-dragon breath weapon, 1/day, 6d8 damage. Reflex half. Line or cone depends on dragon variety. Set the energy type to match that variety.</p>",
  };
}

export function actorHasHalfDragon(actor) {
  return [...(actor?.items || [])].some((item) => {
    if (item?.type !== "template") return false;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    return applied && /half[-\s]?dragon/i.test(String(item.name || ""));
  });
}
