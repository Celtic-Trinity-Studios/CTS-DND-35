/**
 * Unpack Drupal-shaped JSON records used by the missing-rules database exports.
 * The nested field bags stay in the file; import copies the mechanics the system reads.
 */

import { parseClassProgressionTables } from "../helpers/progression-rules.mjs";

const SIZE_BY_CODE = {
  1: "fine",
  2: "dim",
  3: "tiny",
  4: "sm",
  5: "med",
  6: "lg",
  7: "huge",
  8: "grg",
  9: "col",
  10: "col",
};

function fieldBag(record) {
  const nested = record?.databaseData || record?.content;
  if (!nested || typeof nested !== "object") return null;
  return nested;
}

function fieldValue(fields, name) {
  const bag = fields?.[name];
  if (!bag || typeof bag !== "object") return "";
  for (const [key, value] of Object.entries(bag)) {
    if (!Array.isArray(value) || !value.length) continue;
    if (key.endsWith("_value") || key.endsWith("_summary")) return value[0];
  }
  return "";
}

function plain(value) {
  return String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function htmlJoin(parts) {
  return parts.map((part) => String(part || "").trim()).filter(Boolean).join("\n");
}

function racialFeaturesByLevel(html) {
  const text = String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  if (!/racial level/i.test(text) || !/\bspecial\b/i.test(text)) return {};
  const featuresByLevel = {};
  const rows = [...text.matchAll(/\b(\d+)(?:st|nd|rd|th)\s+(?:\d+(?:st|nd|rd|th)|[0-9]+|[—-])\s+(.+?)(?=\b\d+(?:st|nd|rd|th)\s+(?:\d+(?:st|nd|rd|th)|[0-9]+|[—-])\s+|Class Level\s*:|$)/gi)];
  for (const row of rows) {
    const level = Number(row[1]);
    const special = String(row[2] || "").replace(/[—-]+$/g, "").trim();
    if (!level || !special || special === "—") continue;
    featuresByLevel[level] = special.split(/,| and /).map((part) => part.trim()).filter(Boolean);
  }
  return featuresByLevel;
}

function usablePrerequisite(value) {
  const text = plain(value);
  if (!text || /do not touch this field/i.test(text) || /^none\.?$/i.test(text)) return "";
  return text;
}

function abilityAdjustments(fields, description) {
  const abilities = {};
  for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
    const raw = fieldValue(fields, `field_ability_${key}`);
    if (raw === "" || raw == null) continue;
    const value = Math.trunc(Number(raw) || 0);
    if (value) abilities[key] = value;
  }
  if (Object.keys(abilities).length) return abilities;
  const pattern = /([+-]\d+)\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\b/gi;
  const words = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
  let match = pattern.exec(description);
  while (match) {
    abilities[words[match[2].toLowerCase()]] = Number(match[1]);
    match = pattern.exec(description);
  }
  return abilities;
}

/**
 * @param {object} record
 * @returns {object}
 */
export function flattenDatabaseJsonRecord(record) {
  const nested = fieldBag(record);
  if (!nested) return record;
  const fields = nested.fields && typeof nested.fields === "object" ? nested.fields : {};
  const kind = String(record.kind || record.type || "").toLowerCase();
  const out = { ...record };
  const body = String(fieldValue(fields, "field_description") || nested.descriptionText || "").trim();
  const benefit = String(fieldValue(fields, "field_rule_benefit") || "").trim();
  const traits = String(fieldValue(fields, "field_dnd_racial_traits") || "").trim();
  const advancement = String(fieldValue(fields, "field_dnd_char_class_advancement") || "").trim();
  const features = String(fieldValue(fields, "field_dnd_char_class_features") || "").trim();

  if (!out.description) {
    if (kind.startsWith("feat")) {
      out.description = htmlJoin([
        body,
        benefit ? `<h3>Benefit</h3>${benefit}` : "",
      ]);
    } else if (kind.startsWith("race")) {
      out.description = htmlJoin([body, traits]);
    } else if (kind.startsWith("class")) {
      out.description = htmlJoin([advancement, features, body]);
    } else {
      out.description = htmlJoin([body, benefit, traits, features, nested.descriptionText || ""]);
    }
  }

  if (kind.startsWith("feat")) {
    const prereq = usablePrerequisite(fieldValue(fields, "field_rule_prerequisite"));
    if (prereq && !out.prerequisites) out.prerequisites = prereq;
    const category = nested.referenceTargets?.field_ref_featcategory_id_target_id?.[0]?.title;
    if (category && !out.featType) out.featType = category;
  }

  if (kind.startsWith("race")) {
    const sizeCode = fieldValue(fields, "field_dnd_size");
    if (sizeCode !== "" && out.size == null) out.size = SIZE_BY_CODE[Number(sizeCode)] || String(sizeCode);
    const speed = fieldValue(fields, "field_dnd_speed");
    if (speed !== "" && out.speed == null) out.speed = Number(speed) || speed;
    const la = fieldValue(fields, "field_level_adjustment");
    if (la !== "" && out.levelAdjustment == null) out.levelAdjustment = la;
    const abilities = abilityAdjustments(fields, plain(`${out.description || ""} ${nested.descriptionText || ""}`));
    if (Object.keys(abilities).length) {
      out.system = { ...(out.system || {}), abilities: { ...(out.system?.abilities || {}), ...abilities } };
    }
  }

  if (kind.startsWith("class")) {
    const hd = fieldValue(fields, "field_hit_die_size");
    if (hd !== "" && !out.hitDie) out.hitDie = `d${String(hd).replace(/^d/i, "")}`;
    const skillPoints = fieldValue(fields, "field_dnd_char_class_skill_point");
    if (skillPoints !== "" && out.skillRanksPerLevel == null) out.skillRanksPerLevel = Number(skillPoints) || 0;
    if (Number(fieldValue(fields, "field_is_prestige_class")) === 1 && !out.classType) out.classType = "prestige";
    const requirements = usablePrerequisite(fieldValue(fields, "field_requirement_text"));
    if (requirements && !out.requirements) out.requirements = requirements;
    if (!out.system?.featuresByLevel) {
      const progression = parseClassProgressionTables(out.description || advancement);
      const racial = racialFeaturesByLevel(out.description || advancement);
      const featuresByLevel = Object.keys(progression.featuresByLevel || {}).length ? progression.featuresByLevel : racial;
      if (Object.keys(featuresByLevel || {}).length) {
        out.system = { ...(out.system || {}), featuresByLevel };
      }
    }
  }

  if (!out.source && record.source) out.source = record.source;
  return out;
}
