/**
 * Open a skill rules entry from the SRD skills compendium.
 */

import { classSkillKeyFor } from "./skill-specialties.mjs";
import { skillReferenceNameForKey } from "./srd-skills.mjs";

const SKILL_PACK_ID = "cts-dnd-35.srd-skills";

/**
 * @param {string} skillKey
 * @returns {Promise<Item | null>}
 */
export async function findSkillReferenceDocument(skillKey) {
  const parent = classSkillKeyFor(skillKey);
  const label = skillReferenceNameForKey(parent);
  if (!parent || !label) return null;

  const pack = game.packs?.get?.(SKILL_PACK_ID);
  if (!pack) return null;

  const index = await pack.getIndex({ fields: ["name", "system.skillKey"] });
  const rows = Array.from(index ?? []);
  const byKey = rows.find((row) => String(row?.system?.skillKey || "") === parent);
  const byName = rows.find((row) => String(row?.name || "").trim().toLowerCase() === label.toLowerCase());
  const hit = byKey || byName;
  if (!hit?._id) return null;
  return pack.getDocument(hit._id);
}

/**
 * @param {string} skillKey
 * @returns {Promise<boolean>}
 */
export async function openSkillReference(skillKey) {
  try {
    const doc = await findSkillReferenceDocument(skillKey);
    if (!doc) {
      ui.notifications?.warn("No skill reference was found in the skills compendium.");
      return false;
    }
    doc.sheet?.render(true);
    return true;
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to open skill reference.", err);
    ui.notifications?.warn("Could not open that skill reference.");
    return false;
  }
}
