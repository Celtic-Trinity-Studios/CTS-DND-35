/**
 * Pure parser that extracts manufactured weapons, armor/shields, ammunition,
 * and gear/magic items from 3.5e SRD monster entries.
 * Zero Foundry globals — safe to use from packLocal.js and Node unit tests.
 */

import { scaleDamageFormula } from "./size-rules.mjs";
import { catalogLightSource, lightSourceSystemData, parseLightFromDescription } from "./light-sources.mjs";

export const SIZE_NAME_TO_CODE = Object.freeze({
  fine: "fine",
  diminutive: "dim",
  tiny: "tiny",
  small: "sm",
  medium: "med",
  large: "lg",
  huge: "huge",
  gargantuan: "grg",
  colossal: "col",
});

const SIZE_PREFIX_RE = /^(fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)\s+/i;

const MATERIALS = [
  "alchemical silver",
  "cold iron",
  "adamantine",
  "mithral",
  "darkwood",
  "dragonhide",
  "silvered",
  "silver",
];

const WEAPON_PROPERTIES = [
  "flaming burst",
  "icy burst",
  "shocking burst",
  "brilliant energy",
  "ghost touch",
  "holy",
  "unholy",
  "axiomatic",
  "anarchic",
  "flaming",
  "frost",
  "shock",
  "thundering",
  "keen",
  "vorpal",
  "dancing",
  "defending",
  "speed",
  "wounding",
  "merciful",
  "disruption",
  "vicious",
  "returning",
  "seeking",
  "distance",
  "bane",
];

const WEAPON_SUFFIXES = [
  "of disruption",
  "of life stealing",
  "of speed",
  "of wounding",
  "of sharpness",
  "of subtlety",
];

const THROWN_WEAPON_NAMES = new Set([
  "javelin",
  "dagger",
  "club",
  "shortspear",
  "spear",
  "dart",
  "throwing axe",
  "light hammer",
  "trident",
  "bolas",
  "net",
  "shuriken",
]);

const NON_ITEM_AC_RE =
  /\b(dex|size|natural|deflection|insight|dodge|luck|sacred|profane|haste|wis|cha|int|con|monk|age|inertial armor|mage armor|armor bonus)\b/i;

/**
 * Strip HTML tags and normalize whitespace.
 * @param {string} value
 * @returns {string}
 */
export function stripHtml(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&amp;/g, "&")
    .replace(/&times;|×/gi, "x")
    .replace(/[−–—]/g, "-")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse an SRD cost string (e.g. "15 gp", "5 sp", "2,300 gp") into gold pieces.
 * @param {string} costStr
 * @returns {number}
 */
export function parseCostGp(costStr) {
  const s = String(costStr || "").replace(/,/g, "").trim().toLowerCase();
  if (!s || s === "-" || s === "—" || s === "none") return 0;
  const m = s.match(/(\d+(?:\.\d+)?)\s*(pp|gp|sp|cp)?/);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val)) return 0;
  const unit = m[2] || "gp";
  if (unit === "pp") return val * 10;
  if (unit === "sp") return Math.round(val * 10) / 100;
  if (unit === "cp") return Math.round(val) / 100;
  return val;
}

/**
 * Parse an SRD weight string (e.g. "3 lb.", "1/2 lb.", "½ lb.") into pounds.
 * @param {string} wtStr
 * @returns {number}
 */
export function parseWeightLb(wtStr) {
  const s = String(wtStr || "")
    .replace(/,/g, "")
    .replace(/½/g, "1/2")
    .replace(/¼/g, "1/4")
    .replace(/¾/g, "3/4")
    .trim()
    .toLowerCase();
  if (!s || s === "-" || s === "—") return 0;
  const frac = s.match(/(\d+)\s*\/\s*(\d+)/);
  if (frac) {
    const den = Number(frac[2]);
    return den > 0 ? Number(frac[1]) / den : 0;
  }
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) || 0 : 0;
}

function _normKey(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9+\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function _singularize(name) {
  const s = name.trim();
  if (s.endsWith("ies") && s.length > 4) return s.slice(0, -3) + "y";
  if (s.endsWith("ves") && s.length > 4) return s.slice(0, -3) + "f";
  if (s.endsWith("xes") || s.endsWith("ches") || s.endsWith("shes")) return s.slice(0, -2);
  if (s.endsWith("s") && !s.endsWith("ss") && s !== "bolas") return s.slice(0, -1);
  return s;
}

const ROMAN_RE = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i;

function _titleCase(str) {
  const small = new Set(["of", "the", "and", "or", "in", "on", "to", "a", "an", "with", "for"]);
  return String(str || "")
    .split(/\s+/)
    .map((word, idx) => {
      if (!word) return "";
      if (/^[+-]\d+$/.test(word)) return word;
      if (ROMAN_RE.test(word)) return word.toUpperCase();
      if (word.startsWith("(") || word.startsWith("+")) {
        return word.charAt(0) + (word.slice(1, 2).toUpperCase() + word.slice(2));
      }
      const lower = word.toLowerCase();
      if (idx > 0 && small.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function _invertCommaName(name) {
  const idx = name.indexOf(",");
  if (idx < 0) return null;
  const head = name.slice(0, idx).trim();
  const tail = name.slice(idx + 1).trim();
  if (!head || !tail) return null;
  return `${tail} ${head}`;
}

/**
 * Build lookup maps from raw_equipment.json and raw_items.json.
 * @param {Array<object>} rawEquipment
 * @param {Array<object>} [rawItems]
 */
export function normalizeEquipmentIndex(rawEquipment = [], rawItems = []) {
  const weapons = new Map();
  const armors = new Map();
  const ammo = new Map();
  const magicItems = new Map();

  for (const row of rawEquipment) {
    if (!row?.name) continue;
    const cat = String(row.category || "").toLowerCase();
    const subcat = String(row.subcategory || "").toLowerCase();
    const name = String(row.name).trim();
    const key = _normKey(name);
    const inv = _invertCommaName(name);
    const invKey = inv ? _normKey(inv) : null;

    if (subcat.includes("ammunition")) {
      ammo.set(key, row);
      continue;
    }

    if (cat.includes("armor")) {
      armors.set(key, row);
      if (invKey) armors.set(invKey, row);
      if (key.includes("-")) armors.set(key.replace(/-/g, " "), row);
      if (invKey && invKey.includes("-")) armors.set(invKey.replace(/-/g, " "), row);
      continue;
    }

    if (cat.includes("weapon")) {
      if (key === "unarmed strike") continue;
      // Avoid collision with shield armor entries when matching weapon names from attack text
      weapons.set(key, row);
      if (invKey) weapons.set(invKey, row);
      if (key.includes("-")) weapons.set(key.replace(/-/g, " "), row);
      if (invKey && invKey.includes("-")) weapons.set(invKey.replace(/-/g, " "), row);
      continue;
    }
  }

  // Common SRD shorthand aliases for weapons
  const weaponAliases = {
    shortsword: "short sword",
    "short sword": "sword short",
    "bastard sword": "sword bastard",
    "two-bladed sword": "sword two bladed",
    "heavy mace": "mace heavy",
    "light mace": "mace light",
    "light crossbow": "crossbow light",
    "heavy crossbow": "crossbow heavy",
    "hand crossbow": "crossbow hand",
    "repeating light crossbow": "crossbow repeating light",
    "repeating heavy crossbow": "crossbow repeating heavy",
    "composite longbow": "longbow composite",
    "composite shortbow": "shortbow composite",
    "dwarven waraxe": "waraxe dwarven",
    "dwarven urgrosh": "urgrosh dwarven",
    "orc double axe": "axe orc double",
    "gnome hooked hammer": "hammer gnome hooked",
    "throwing axe": "axe throwing",
    "light hammer": "hammer light",
    "light pick": "pick light",
    "heavy pick": "pick heavy",
    "heavy flail": "flail heavy",
    "dire flail": "flail dire",
    "spiked chain": "chain spiked",
    "punching dagger": "dagger punching",
    "spiked gauntlet": "gauntlet spiked",
    "light flail": "flail",
    "spiked club": "club",
    "great club": "greatclub",
    "great axe": "greataxe",
    "great sword": "greatsword",
    "battle axe": "battleaxe",
    "hand axe": "handaxe",
    "war hammer": "warhammer",
  };
  for (const [alias, target] of Object.entries(weaponAliases)) {
    const hit = weapons.get(_normKey(target)) || weapons.get(_normKey(alias));
    if (hit) weapons.set(_normKey(alias), hit);
  }

  // Common SRD shorthand aliases for armor/shields
  const armorAliases = {
    "padded armor": "padded",
    "leather armor": "leather",
    "studded leather armor": "studded leather",
    "hide armor": "hide",
    "full plate armor": "full plate",
    "full-plate": "full plate",
    "full-plate armor": "full plate",
    "half plate": "half-plate",
    "half-plate armor": "half-plate",
    "half plate armor": "half-plate",
    "chain mail": "chainmail",
    "chainmail armor": "chainmail",
    "scale mail armor": "scale mail",
    "splint mail armor": "splint mail",
    "banded mail armor": "banded mail",
    "plate barding": "full plate",
    "chain shirt barding": "chain shirt",
    "leather barding": "leather",
    "studded leather barding": "studded leather",
    "light shield": "shield light wooden",
    "light wooden shield": "shield light wooden",
    "light steel shield": "shield light steel",
    "heavy shield": "shield heavy steel",
    "heavy wooden shield": "shield heavy wooden",
    "heavy steel shield": "shield heavy steel",
    "tower shield": "shield tower",
    "small wooden shield": "shield light wooden",
    "small steel shield": "shield light steel",
    "large wooden shield": "shield heavy wooden",
    "large steel shield": "shield heavy steel",
  };
  for (const [alias, target] of Object.entries(armorAliases)) {
    const hit = armors.get(_normKey(target));
    if (hit) armors.set(_normKey(alias), hit);
  }

  for (const row of rawItems) {
    if (!row?.name) continue;
    const key = _normKey(row.name);
    if (!magicItems.has(key)) magicItems.set(key, row);
    const inv = _invertCommaName(row.name);
    if (inv) {
      const invKey = _normKey(inv);
      if (!magicItems.has(invKey)) magicItems.set(invKey, row);
    }
  }

  return { weapons, armors, ammo, magicItems };
}

/**
 * Split a string on top-level delimiters (ignoring delimiters inside parentheses).
 * @param {string} text
 * @returns {string[]}
 */
function _splitTopLevel(text) {
  const out = [];
  let buf = "";
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;

    if (depth === 0 && (ch === ";" || ch === ",")) {
      if (buf.trim()) out.push(buf.trim());
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());

  // Now split each segment on top-level " or " / " and "
  const final = [];
  for (const seg of out) {
    let cur = "";
    let d = 0;
    const tokens = seg.split(/(\s+(?:or|and)\s+)/i);
    for (const tok of tokens) {
      const isSep = /^\s+(?:or|and)\s+$/i.test(tok);
      if (isSep && d === 0) {
        if (cur.trim()) final.push(cur.trim());
        cur = "";
        continue;
      }
      for (const c of tok) {
        if (c === "(") d++;
        else if (c === ")" && d > 0) d--;
      }
      cur += tok;
    }
    if (cur.trim()) final.push(cur.trim());
  }
  return final;
}

/**
 * Extract size, enhancement, masterwork, material, properties, suffix, and base weapon row.
 */
function _parseWeaponPhrase(rawPhrase, monsterSizeCode, index) {
  let phrase = String(rawPhrase || "").trim();
  if (!phrase) return null;

  // Strip leading count if any (handled by caller, kept defensive)
  phrase = phrase.replace(/^(?:primary|secondary|off-hand|off hand)\s+/i, "").trim();

  // Pull out composite Str bonus note like "(+4 Str bonus)"
  let strBonusNote = "";
  const strMatch = phrase.match(/\(\s*\+\s*(\d+)\s*str(?:\s+bonus)?\s*\)/i);
  if (strMatch) {
    strBonusNote = `(+${strMatch[1]} Str bonus)`;
    phrase = phrase.replace(strMatch[0], " ").trim();
  }

  // Strip any stray trailing parenthetical (e.g. damage leaked into name)
  phrase = phrase.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();

  // Leading/trailing size prefix
  let sizeCode = monsterSizeCode || "med";
  let sizeLabel = "";
  const sizeMatch = phrase.match(SIZE_PREFIX_RE);
  if (sizeMatch) {
    const matched = sizeMatch[1].toLowerCase();
    sizeCode = SIZE_NAME_TO_CODE[matched] || sizeCode;
    sizeLabel = _titleCase(matched);
    phrase = phrase.slice(sizeMatch[0].length).trim();
  }

  // Enhancement bonus (+1 .. +10)
  let enhancement = 0;
  const enhMatch = phrase.match(/^\+(\d+)\s+/);
  if (enhMatch) {
    enhancement = parseInt(enhMatch[1], 10) || 0;
    phrase = phrase.slice(enhMatch[0].length).trim();
  }

  // Masterwork
  let masterwork = false;
  if (/^(?:masterwork|mwk)\s+/i.test(phrase)) {
    masterwork = true;
    phrase = phrase.replace(/^(?:masterwork|mwk)\s+/i, "").trim();
  }

  // Check for suffix like "of disruption"
  let suffix = "";
  const lowerForSuffix = phrase.toLowerCase();
  for (const suf of WEAPON_SUFFIXES) {
    if (lowerForSuffix.endsWith(" " + suf)) {
      suffix = suf;
      phrase = phrase.slice(0, -(suf.length + 1)).trim();
      break;
    }
  }

  // Extract material and weapon properties iteratively from the front
  let material = "";
  const props = [];
  let changed = true;
  while (changed) {
    changed = false;
    const low = phrase.toLowerCase();
    for (const mat of MATERIALS) {
      if (low.startsWith(mat + " ")) {
        material = mat === "silvered" ? "alchemical silver" : mat;
        phrase = phrase.slice(mat.length + 1).trim();
        changed = true;
        break;
      }
    }
    if (changed) continue;
    for (const prop of WEAPON_PROPERTIES) {
      if (low.startsWith(prop + " ")) {
        if (!props.includes(prop)) props.push(prop);
        phrase = phrase.slice(prop.length + 1).trim();
        changed = true;
        break;
      }
    }
    // Check masterwork again if it followed a size/enhancement
    if (!changed && /^(?:masterwork|mwk)\s+/i.test(phrase)) {
      masterwork = true;
      phrase = phrase.replace(/^(?:masterwork|mwk)\s+/i, "").trim();
      changed = true;
    }
  }

  // Look up base weapon in index (exact, then singularized)
  const norm = _normKey(phrase);
  if (!norm) return null;
  let baseRow = index.weapons.get(norm);
  if (!baseRow) {
    const sing = _singularize(norm);
    baseRow = index.weapons.get(sing);
  }
  if (!baseRow) return null;

  // Build readable display name
  const displayBase = _invertCommaName(baseRow.name) || baseRow.name;
  const parts = [];
  if (sizeLabel && sizeCode !== "med" && sizeCode !== monsterSizeCode) parts.push(sizeLabel);
  if (enhancement > 0) parts.push(`+${enhancement}`);
  else if (masterwork) parts.push("Masterwork");
  if (material) parts.push(_titleCase(material));
  if (props.length) parts.push(props.map(_titleCase).join(" "));
  parts.push(_titleCase(displayBase));
  if (suffix) parts.push(suffix);
  if (strBonusNote) parts.push(strBonusNote);
  const displayName = parts.join(" ");

  return {
    baseRow,
    displayName,
    baseKey: _normKey(baseRow.name),
    sizeCode,
    enhancement,
    masterwork: masterwork && enhancement <= 0,
    material,
    properties: props,
    strBonusNote,
  };
}

function _buildWeaponItem(parsed, quantity, damageOverride, index) {
  const row = parsed.baseRow;
  const subcat = String(row.subcategory || "").toLowerCase();
  const cat = String(row.category || "").toLowerCase();
  let weaponType = "simple";
  if (cat.includes("martial") || subcat.includes("martial")) weaponType = "martial";
  else if (cat.includes("exotic") || subcat.includes("exotic")) weaponType = "exotic";

  const invName = _normKey(_invertCommaName(row.name) || row.name);
  const isThrown = THROWN_WEAPON_NAMES.has(invName);
  const isRanged = subcat.includes("ranged") || (Boolean(row.range_increment) && !subcat.includes("melee"));
  const weaponSubtype = isRanged ? (isThrown ? "thrown" : "ranged") : isThrown ? "melee" : "melee";
  const twoHanded = subcat.includes("two-handed");
  const light = subcat.includes("light melee") ? "true" : "";

  let dmgFormula = damageOverride || (parsed.sizeCode === "sm" && row.dmg_s ? row.dmg_s : row.dmg_m) || row.dmg_m || "";
  if (dmgFormula === "-" || dmgFormula === "—") dmgFormula = "";
  if (dmgFormula && !damageOverride && parsed.sizeCode !== "sm" && parsed.sizeCode !== "med") {
    dmgFormula = scaleDamageFormula(dmgFormula, "med", parsed.sizeCode);
  }

  const critStr = String(row.critical || "");
  const critRangeMatch = critStr.match(/(\d+)\s*-\s*20/);
  const critMultMatch = critStr.match(/[x×]\s*(\d+)/i);
  const critRange = critRangeMatch ? parseInt(critRangeMatch[1], 10) || 20 : 20;
  const critMultiplier = critMultMatch ? parseInt(critMultMatch[1], 10) || 2 : 2;

  const basePrice = parseCostGp(row.cost);
  const magicLookup = index.magicItems.get(_normKey(parsed.displayName));
  let price = magicLookup ? parseCostGp(magicLookup.price) || basePrice : basePrice;
  if (price === basePrice && parsed.masterwork) price += 300;
  const propsStr = parsed.properties.join(", ");
  const rangeVal = row.range_increment ? parseInt(String(row.range_increment).match(/\d+/)?.[0] || "0", 10) || null : null;

  return {
    name: parsed.displayName,
    type: "weapon",
    img: "icons/svg/sword.svg",
    system: {
      description: magicLookup?.full_text || row.full_text || "",
      source: row.reference || "",
      quantity: Math.max(1, Math.floor(Number(quantity) || 1)),
      weight: parseWeightLb(row.weight),
      price,
      identified: true,
      equipped: true,
      weaponType,
      weaponSubtype,
      proficient: true,
      enhancement: parsed.enhancement,
      masterwork: parsed.masterwork,
      magic: parsed.enhancement > 0 || parsed.properties.length > 0,
      keen: parsed.properties.includes("keen"),
      returning: parsed.properties.includes("returning"),
      twoHanded,
      thrown: isThrown,
      light,
      material: parsed.material,
      size: parsed.sizeCode,
      weaponSize: parsed.sizeCode,
      damageSize: parsed.sizeCode,
      damageFormula: dmgFormula,
      damageType: String(row.type || "").toLowerCase(),
      properties: propsStr,
      critRange,
      critMultiplier,
      activation: { type: "standard", cost: 1 },
      duration: { value: "", units: "" },
      range: { value: rangeVal, units: rangeVal ? "ft" : "" },
      target: { value: "", type: "" },
      uses: { value: 0, max: 0, per: "" },
      actionType: isRanged ? "rwak" : "mwak",
      attackBonus: "",
      damage: { parts: dmgFormula ? [[dmgFormula, String(row.type || "").toLowerCase()]] : [] },
      save: { ability: "", dc: null },
      critical: { range: critRange, multiplier: critMultiplier },
    },
  };
}

/**
 * Extract the base dice formula (without Str modifier) from an SRD attack damage paren,
 * e.g. "(2d8+10)" -> "2d8", "(1d8+1/19-20)" -> "1d8".
 */
function _extractBaseDice(dmgText) {
  const m = String(dmgText || "").match(/\b(\d+d\d+)\b/i);
  return m ? m[1].toLowerCase() : "";
}

/**
 * Parse manufactured weapons from a monster's `attack` and `full_attack` fields.
 */
export function parseMonsterWeapons(row, index) {
  const monsterSizeCode = SIZE_NAME_TO_CODE[String(row?.size || "medium").trim().toLowerCase()] || "med";

  // Map dedupKey -> { parsed, maxQty, damageDice }
  const found = new Map();

  for (const field of ["attack", "full_attack"]) {
    const raw = stripHtml(row?.[field] || "");
    if (!raw || raw === "-" || raw.toLowerCase() === "none") continue;

    // Split on alternative routines ("; or " / " or ") separately from additive attacks (" and ")
    // so e.g. "primary longsword ... and 5 longswords" sums to 6 in full_attack!
    const alternatives = _splitAlternatives(raw);
    for (const alt of alternatives) {
      const routineCounts = new Map();
      const chunks = _splitAdditive(alt);
      for (const chunk of chunks) {
        const c = chunk.trim();
        if (!c) continue;

        // Pattern A: "<qty?> <name> +N[/+M] [touch] melee|ranged [(dmg)]"
        // Pattern B: "<qty?> <name> +N[/+M] (dmg) melee|ranged [touch]"
        // Pattern C: "<qty?> <name> +N[/+M] (dmg)" (no melee/ranged word)
        let m =
          c.match(
            /^(?:(\d+)\s+)?(.+?)\s+[+-]\d+(?:\s*\/\s*[+-]\d+)*(?:\s+\w+)?\s*(?:melee|ranged)(?:\s+touch)?\s*(?:\(([^)]*)\))?/i,
          ) ||
          c.match(
            /^(?:(\d+)\s+)?(.+?)\s+[+-]\d+(?:\s*\/\s*[+-]\d+)*\s*\(([^)]*(?:\([^)]*\)[^)]*)*)\)\s*(?:melee|ranged)?/i,
          );
        if (!m) continue;

        const qty = m[1] ? Math.max(1, parseInt(m[1], 10) || 1) : 1;
        const namePart = m[2].trim();
        const dmgPart = m[3] || "";

        const parsed = _parseWeaponPhrase(namePart, monsterSizeCode, index);
        if (!parsed) continue;

        const key = _normKey(parsed.displayName);
        const prev = routineCounts.get(key);
        const baseDice = _extractBaseDice(dmgPart);
        if (prev) {
          prev.qty += qty;
          if (!prev.damageDice && baseDice) prev.damageDice = baseDice;
        } else {
          routineCounts.set(key, { parsed, qty, damageDice: baseDice });
        }
      }

      for (const [key, entry] of routineCounts.entries()) {
        const existing = found.get(key);
        if (!existing) {
          found.set(key, { parsed: entry.parsed, maxQty: entry.qty, damageDice: entry.damageDice });
        } else {
          if (entry.qty > existing.maxQty) existing.maxQty = entry.qty;
          if (!existing.damageDice && entry.damageDice) existing.damageDice = entry.damageDice;
        }
      }
    }
  }

  // Merge size-less and size-prefixed duplicates of the same weapon (e.g. Frost Giant "Greataxe" + "Huge greataxe")
  const bySignature = new Map();
  for (const entry of found.values()) {
    const p = entry.parsed;
    const sig = `${p.baseKey}|${p.enhancement}|${p.masterwork}|${p.material}|${p.properties.join(",")}|${p.strBonusNote}`;
    const prev = bySignature.get(sig);
    if (!prev) {
      bySignature.set(sig, entry);
    } else {
      // Prefer the entry with an explicit non-default size prefix
      const curHasExplicitSize = p.sizeCode !== monsterSizeCode && p.displayName.length > prev.parsed.displayName.length;
      if (curHasExplicitSize) {
        entry.maxQty = Math.max(entry.maxQty, prev.maxQty);
        entry.damageDice = entry.damageDice || prev.damageDice;
        bySignature.set(sig, entry);
      } else {
        prev.maxQty = Math.max(prev.maxQty, entry.maxQty);
        prev.damageDice = prev.damageDice || entry.damageDice;
      }
    }
  }

  return [...bySignature.values()].map(({ parsed, maxQty, damageDice }) =>
    _buildWeaponItem(parsed, maxQty, damageDice, index),
  );
}

function _splitAlternatives(text) {
  const out = [];
  let cur = "";
  let depth = 0;
  const parts = text.split(/(;\s*or\s+|\s+or\s+|;)/i);
  for (const part of parts) {
    const isSep = /^(?:;\s*or\s+|\s+or\s+|;)$/i.test(part);
    if (isSep && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    for (const c of part) {
      if (c === "(") depth++;
      else if (c === ")" && depth > 0) depth--;
    }
    cur += part;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function _splitAdditive(text) {
  const out = [];
  let cur = "";
  let depth = 0;
  const parts = text.split(/(\s+and\s+|,\s*)/i);
  for (const part of parts) {
    const isSep = /^(?:\s+and\s+|,\s*)$/i.test(part);
    if (isSep && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    for (const c of part) {
      if (c === "(") depth++;
      else if (c === ")" && depth > 0) depth--;
    }
    cur += part;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function _buildArmorItem(baseRow, { displayName, enhancement = 0, material = "", sizeCode = "med" }, index) {
  const cat = String(baseRow.category || "").toLowerCase();
  const subcat = String(baseRow.subcategory || "").toLowerCase();
  let armorType = "light";
  if (subcat.includes("shield") || cat.includes("shield")) armorType = "shield";
  else if (subcat.includes("heavy") || cat.includes("heavy")) armorType = "heavy";
  else if (subcat.includes("medium") || cat.includes("medium")) armorType = "medium";
  else if (subcat.includes("light") || cat.includes("light")) armorType = "light";

  const acBonus = parseInt(String(baseRow.armor_shield_bonus || "0").replace(/[^0-9-]/g, ""), 10) || 0;
  const maxDexRaw = String(baseRow.maximum_dex_bonus || "").trim();
  const maxDex = maxDexRaw && maxDexRaw !== "-" && maxDexRaw !== "—" ? parseInt(maxDexRaw.replace(/[^0-9-]/g, ""), 10) : null;
  const checkPenalty = Math.abs(parseInt(String(baseRow.armor_check_penalty || "0").replace(/[^0-9-]/g, ""), 10) || 0);
  const arcaneSpellFailure = parseInt(String(baseRow.arcane_spell_failure_chance || "0").replace(/[^0-9]/g, ""), 10) || 0;
  const magicLookup = index.magicItems.get(_normKey(displayName));
  const price = magicLookup ? parseCostGp(magicLookup.price) || parseCostGp(baseRow.cost) : parseCostGp(baseRow.cost);

  return {
    name: displayName,
    type: "armor",
    img: "icons/svg/shield.svg",
    system: {
      description: magicLookup?.full_text || baseRow.full_text || "",
      source: baseRow.reference || "",
      quantity: 1,
      weight: parseWeightLb(baseRow.weight),
      price,
      identified: true,
      equipped: true,
      slot: armorType === "shield" ? "shield" : "armor",
      armorType,
      acBonus,
      maxDex: Number.isFinite(maxDex) ? maxDex : null,
      checkPenalty,
      acp: checkPenalty,
      arcaneSpellFailure,
      spellFailure: arcaneSpellFailure,
      enhancement,
      material,
      size: sizeCode,
    },
  };
}

function _buildEquipmentItem(name, { slot = "slotless", equipped = false, quantity = 1, equipmentType = "wondrous", type = "equipment", img = "icons/svg/item-bag.svg" }, index) {
  const lookup = index.magicItems.get(_normKey(name));
  const price = lookup ? parseCostGp(lookup.price) : 0;
  const weight = lookup ? parseWeightLb(lookup.weight) : 0;
  const item = {
    name,
    type,
    img,
    system: {
      description: lookup?.full_text || "",
      source: lookup?.reference || "",
      equipmentType,
      equipped,
      slot,
      quantity: Math.max(1, Math.floor(Number(quantity) || 1)),
      weight,
      price,
      identified: true,
    },
  };
  const packedLight = catalogLightSource(name) || parseLightFromDescription(lookup?.full_text);
  if (packedLight) item.system.lightSource = lightSourceSystemData(packedLight);
  return item;
}

function _parseArmorPhrase(rawPhrase, sizeCode, index) {
  let phrase = String(rawPhrase || "").trim();
  if (!phrase) return null;

  // Handle bracketed actual armor name: "+12 armor [+5 half plate]" -> "+5 half plate"
  const bracketMatch = phrase.match(/\[([^\]]+)\]/);
  if (bracketMatch) {
    phrase = bracketMatch[1].trim();
  }

  let enhancement = 0;
  const enhMatch = phrase.match(/^\+(\d+)\s+/);
  if (enhMatch) {
    enhancement = parseInt(enhMatch[1], 10) || 0;
    phrase = phrase.slice(enhMatch[0].length).trim();
  }

  let material = "";
  const low = phrase.toLowerCase();
  for (const mat of MATERIALS) {
    if (low.startsWith(mat + " ")) {
      material = mat === "silvered" ? "alchemical silver" : mat;
      phrase = phrase.slice(mat.length + 1).trim();
      break;
    }
  }

  const isBarding = /\bbarding\b/i.test(phrase);
  const norm = _normKey(phrase);
  const baseRow = index.armors.get(norm) || index.armors.get(_normKey(phrase.replace(/\barmor\b/gi, "")));
  if (!baseRow) return null;

  const inv = _invertCommaName(baseRow.name) || baseRow.name;
  const parts = [];
  if (enhancement > 0) parts.push(`+${enhancement}`);
  if (material) parts.push(_titleCase(material));
  if (isBarding) {
    parts.push(_titleCase(inv) + " Barding");
  } else {
    parts.push(_titleCase(inv));
  }

  return _buildArmorItem(
    baseRow,
    { displayName: parts.join(" "), enhancement, material, sizeCode },
    index,
  );
}

/**
 * Parse armor, shields, and magic AC items (bracers of armor, ring of protection, amulet)
 * from a monster's `armor_class` field.
 */
export function parseMonsterArmor(row, index) {
  const ac = stripHtml(row?.armor_class || "");
  if (!ac) return [];
  const sizeCode = SIZE_NAME_TO_CODE[String(row?.size || "medium").trim().toLowerCase()] || "med";
  const items = [];
  const seen = new Set();

  const parens = [...ac.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  for (const inner of parens) {
    for (const rawPart of inner.split(",")) {
      const part = rawPart.trim();
      if (!part) continue;

      // Magic defensive items in AC breakdown
      const ringMatch = part.match(/^(?:\+(\d+)\s+)?ring(?:\s+of\s+protection)?(?:\s*\+(\d+))?$/i);
      if (ringMatch) {
        const bonus = parseInt(ringMatch[2] || ringMatch[1] || "0", 10);
        const name = bonus > 0 ? `Ring of Protection +${bonus}` : "Ring of Protection";
        const key = _normKey(name);
        if (!seen.has(key)) {
          seen.add(key);
          items.push(_buildEquipmentItem(name, { slot: "ring", equipped: true }, index));
        }
        continue;
      }

      const bracersMatch = part.match(/^(?:\+(\d+)\s+)?bracers(?:\s+of\s+armor)?(?:\s*\+(\d+))?$/i);
      if (bracersMatch) {
        const bonus = parseInt(bracersMatch[2] || bracersMatch[1] || "0", 10);
        const name = bonus > 0 ? `Bracers of Armor +${bonus}` : "Bracers of Armor";
        const key = _normKey(name);
        if (!seen.has(key)) {
          seen.add(key);
          items.push(_buildEquipmentItem(name, { slot: "wrists", equipped: true }, index));
        }
        continue;
      }

      const amuletMatch = part.match(/^(?:\+(\d+)\s+)?amulet(?:\s+of\s+natural\s+armor)?(?:\s*\+(\d+))?$/i);
      if (amuletMatch) {
        const bonus = parseInt(amuletMatch[2] || amuletMatch[1] || "0", 10);
        const name = bonus > 0 ? `Amulet of Natural Armor +${bonus}` : "Amulet of Natural Armor";
        const key = _normKey(name);
        if (!seen.has(key)) {
          seen.add(key);
          items.push(_buildEquipmentItem(name, { slot: "neck", equipped: true }, index));
        }
        continue;
      }

      if (NON_ITEM_AC_RE.test(part)) continue;

      // Strip the outer AC bonus contribution "+4 chain shirt" or "+10 +2 full plate armor"
      const stripped = part.replace(/^[+-]\d+\s+/, "").trim();
      if (!stripped) continue;

      const armorItem = _parseArmorPhrase(stripped, sizeCode, index);
      if (armorItem) {
        const key = _normKey(armorItem.name);
        if (!seen.has(key)) {
          seen.add(key);
          items.push(armorItem);
        }
      }
    }
  }

  return items;
}

/**
 * Extract the raw `Possessions: ...` sentence from a monster's `full_text` (excluding dragon hoard prose).
 */
export function extractPossessionsText(row) {
  if (/dragon,/i.test(String(row?.name || ""))) return "";
  const ft = stripHtml(row?.full_text || "");
  if (!ft) return "";
  const m = ft.match(/\bPossessions\s*:\s*([^.(]+(?:\([^)]*\)[^.(]*)*)/i);
  return m ? m[1].trim() : "";
}

/**
 * Build a Set of normalized `Possessions:` strings that appear on more than one monster
 * (because d20srd shares a family's `full_text` across base monster and sample NPC variant).
 */
export function findSharedPossessions(rawMonsters = []) {
  const counts = new Map();
  for (const row of rawMonsters) {
    const text = extractPossessionsText(row);
    if (!text) continue;
    const key = text.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const shared = new Set();
  for (const [key, count] of counts.entries()) {
    if (count > 1) shared.add(key);
  }
  return shared;
}

/**
 * Parse `Possessions:` gear for a monster, guarded against shared family `full_text`.
 */
export function parseMonsterPossessions(row, index, existingItems = [], { isShared = false } = {}) {
  const raw = extractPossessionsText(row);
  if (!raw) return [];

  const monsterSizeCode = SIZE_NAME_TO_CODE[String(row?.size || "medium").trim().toLowerCase()] || "med";
  const existingKeys = new Set(existingItems.map((i) => _normKey(i.name)));

  // Split on ";" first (handles "Scrolls of ...; potions of ..."), then ","
  const entries = [];
  for (const semi of raw.split(";")) {
    const s = semi.trim();
    if (!s) continue;
    const groupMatch = s.match(/^(scrolls|potions)\s+of\s+(.+)$/i);
    if (groupMatch) {
      const kind = groupMatch[1].toLowerCase() === "scrolls" ? "Scroll" : "Potion";
      for (const piece of groupMatch[2].split(",")) {
        const clean = piece.replace(/^\s*and\s+/i, "").trim();
        if (clean) entries.push(`${kind} of ${clean}`);
      }
      continue;
    }
    for (const piece of s.split(",")) {
      const clean = piece.replace(/^\s*and\s+/i, "").trim();
      if (clean) entries.push(clean);
    }
  }

  // Parse each entry
  const parsedItems = [];
  let matchedExisting = false;

  for (const entry of entries) {
    const clean = entry.replace(/\s*\(\d+(?:st|nd|rd|th)-level caster\)/gi, "").trim();
    if (!clean) continue;

    // Special case: missing comma between two items like "cloak of Charisma +2 ring of minor..."
    const splitMissingComma = clean.split(/(?<=\+\d)\s+(?=(?:lesser|greater|minor|major)?\s*(?:ring of|cloak of|boots of|gauntlets of|amulet of|bracers of)\b)/i);
    for (const part of splitMissingComma) {
      const p = part.trim();
      if (!p) continue;

      // Quantity prefix: "10 cold iron arrows", "5 +2 arrows", "2 doses of bloodroot poison"
      let qty = 1;
      let rest = p;
      const doseMatch = rest.match(/^(\d+)\s+doses?\s+of\s+(.+)$/i);
      if (doseMatch) {
        qty = parseInt(doseMatch[1], 10) || 1;
        rest = doseMatch[2].trim();
      } else {
        const qtyMatch = rest.match(/^(\d+)\s+(.+)$/);
        if (qtyMatch && !/^\d+-/.test(rest)) {
          qty = parseInt(qtyMatch[1], 10) || 1;
          rest = qtyMatch[2].trim();
        }
      }

      // Check if it's armor/shield first (so "+3 heavy shield" isn't matched as a shield-bash weapon)
      const aItem = _parseArmorPhrase(rest, monsterSizeCode, index);
      if (aItem) {
        const key = _normKey(aItem.name);
        if (existingKeys.has(key)) {
          matchedExisting = true;
          continue;
        }
        parsedItems.push(aItem);
        continue;
      }

      // Check if it's a weapon
      const wParsed = _parseWeaponPhrase(rest, monsterSizeCode, index);
      if (wParsed) {
        const key = _normKey(wParsed.displayName);
        if (existingKeys.has(key)) {
          matchedExisting = true;
          continue;
        }
        parsedItems.push(_buildWeaponItem(wParsed, qty, "", index));
        continue;
      }

      // Check if it's a consumable (potion, scroll, poison, wand, oil, elixir)
      const low = rest.toLowerCase();
      if (/^(potion|scroll|oil|elixir)\s+of\b/.test(low) || /\bpoison\b/.test(low) || doseMatch) {
        const name = _titleCase(rest);
        const key = _normKey(name);
        if (!existingKeys.has(key)) {
          parsedItems.push(
            _buildEquipmentItem(
              name,
              {
                type: "consumable",
                equipmentType: "consumable",
                quantity: qty,
                img: low.includes("scroll")
                  ? "icons/svg/book.svg"
                  : low.includes("poison") || doseMatch
                    ? "icons/svg/poison.svg"
                    : "icons/svg/item-bag.svg",
              },
              index,
            ),
          );
        }
        continue;
      }

      // Check if it's ammunition (arrows, bolts, bullets)
      if (/\b(arrows?|bolts?|bullets?)\b/i.test(low)) {
        const name = _titleCase(rest);
        const key = _normKey(name);
        if (!existingKeys.has(key)) {
          parsedItems.push(
            _buildEquipmentItem(
              name,
              {
                type: "equipment",
                equipmentType: "ammunition",
                quantity: qty,
                img: "icons/svg/item-bag.svg",
              },
              index,
            ),
          );
        }
        continue;
      }

      // Check existing magic items (e.g. "bracers of armor +2", "ring of protection +1")
      const title = _titleCase(rest);
      const key = _normKey(title);
      if (existingKeys.has(key)) {
        matchedExisting = true;
        continue;
      }

      let slot = "slotless";
      let equipped = false;
      if (/\brings?\b/.test(low)) { slot = "ring"; equipped = true; }
      else if (/\b(cloaks?|mantles?|capes?)\b/.test(low)) { slot = "shoulders"; equipped = true; }
      else if (/\b(gauntlets?|gloves?)\b/.test(low)) { slot = "hands"; equipped = true; }
      else if (/\bbracers?\b/.test(low)) { slot = "wrists"; equipped = true; }
      else if (/\bboots?\b/.test(low)) { slot = "feet"; equipped = true; }
      else if (/\b(amulets?|brooch(?:es)?|necklaces?|periapts?)\b/.test(low)) { slot = "neck"; equipped = true; }
      else if (/\bbelts?\b/.test(low)) { slot = "waist"; equipped = true; }
      else if (/\b(helms?|hats?|headbands?|circlets?)\b/.test(low)) { slot = "head"; equipped = true; }

      parsedItems.push(_buildEquipmentItem(title, { slot, equipped, quantity: qty }, index));
    }
  }

  // If this Possessions block is shared across a monster family, only apply it to the variant
  // whose stat block (attack / armor_class) actually carries those signature items!
  if (isShared && !matchedExisting) {
    return [];
  }

  // Deduplicate within parsedItems
  const out = [];
  const seen = new Set(existingKeys);
  for (const item of parsedItems) {
    const k = _normKey(item.name);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

function _buildAmmoItemForWeapons(weapons, existingItems, index) {
  const hasAmmo = existingItems.some(
    (i) => i.system?.equipmentType === "ammunition" || /\b(arrows?|bolts?|bullets?)\b/i.test(i.name),
  );
  if (hasAmmo) return [];

  const needed = new Set();
  for (const w of weapons) {
    const low = w.name.toLowerCase();
    if (low.includes("longbow") || low.includes("shortbow")) needed.add("arrows");
    else if (low.includes("crossbow")) needed.add("bolts");
    else if (/\bsling\b/.test(low)) needed.add("bullets");
  }

  const out = [];
  if (needed.has("arrows")) {
    const row = index.ammo.get(_normKey("Arrows (20)"));
    out.push({
      name: "Arrows",
      type: "equipment",
      img: "icons/svg/item-bag.svg",
      system: {
        description: row?.full_text || "",
        source: row?.reference || "",
        equipmentType: "ammunition",
        equipped: false,
        slot: "slotless",
        quantity: 20,
        weight: row ? Math.round((parseWeightLb(row.weight) / 20) * 1000) / 1000 : 0.15,
        price: row ? Math.round((parseCostGp(row.cost) / 20) * 1000) / 1000 : 0.05,
        identified: true,
      },
    });
  }
  if (needed.has("bolts")) {
    const row = index.ammo.get(_normKey("Bolts, crossbow (10)"));
    out.push({
      name: "Crossbow Bolts",
      type: "equipment",
      img: "icons/svg/item-bag.svg",
      system: {
        description: row?.full_text || "",
        source: row?.reference || "",
        equipmentType: "ammunition",
        equipped: false,
        slot: "slotless",
        quantity: 10,
        weight: row ? Math.round((parseWeightLb(row.weight) / 10) * 1000) / 1000 : 0.1,
        price: row ? Math.round((parseCostGp(row.cost) / 10) * 1000) / 1000 : 0.1,
        identified: true,
      },
    });
  }
  if (needed.has("bullets")) {
    const row = index.ammo.get(_normKey("Bullets, sling (10)"));
    out.push({
      name: "Sling Bullets",
      type: "equipment",
      img: "icons/svg/item-bag.svg",
      system: {
        description: row?.full_text || "",
        source: row?.reference || "",
        equipmentType: "ammunition",
        equipped: false,
        slot: "slotless",
        quantity: 10,
        weight: row ? Math.round((parseWeightLb(row.weight) / 10) * 1000) / 1000 : 0.5,
        price: row ? Math.round((parseCostGp(row.cost) / 10) * 1000) / 1000 : 0.01,
        identified: true,
      },
    });
  }
  return out;
}

/**
 * Build all manufactured weapons, armor/shields, magic gear, possessions, and standard ammo
 * for an SRD monster row.
 * @param {object} row
 * @param {ReturnType<typeof normalizeEquipmentIndex>} index
 * @param {{ sharedPossessions?: Set<string> }} [options]
 * @returns {Array<object>}
 */
export function buildMonsterEquipment(row, index, options = {}) {
  const weapons = parseMonsterWeapons(row, index);
  const armorAndMagicAc = parseMonsterArmor(row, index);
  const baseItems = [...weapons, ...armorAndMagicAc];

  const possText = extractPossessionsText(row);
  const isShared = Boolean(possText && options.sharedPossessions?.has(possText.toLowerCase()));
  const possessions = parseMonsterPossessions(row, index, baseItems, { isShared });

  const combined = [...baseItems, ...possessions];
  const ammo = _buildAmmoItemForWeapons(weapons, combined, index);

  return [...combined, ...ammo];
}
