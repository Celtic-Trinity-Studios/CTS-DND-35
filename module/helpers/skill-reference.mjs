/**
 * Open a skill rules entry from the SRD skills compendium or an imported pack.
 */

import { classSkillKeyFor } from "./skill-specialties.mjs";
import { skillReferenceNameForKey } from "./srd-skills.mjs";
import { getSystemItemPacks } from "./compendium-packs.mjs";

const SKILL_PACK_ID = "cts-dnd-35.srd-skills";

/**
 * @param {object} pack
 * @param {string} parent
 * @param {string} label
 * @returns {Promise<Item | null>}
 */
async function findSkillInPack(pack, parent, label) {
  if (!pack) return null;
  const index = await pack.getIndex({ fields: ["name", "type", "system.skillKey"] });
  const rows = Array.from(index ?? []);
  const skillRows = rows.filter((row) => !row?.type || row.type === "skill");
  const byKey = skillRows.find((row) => String(row?.system?.skillKey || "") === parent);
  const byName = skillRows.find((row) => String(row?.name || "").trim().toLowerCase() === label.toLowerCase());
  const hit = byKey || byName;
  if (!hit?._id) return null;
  return pack.getDocument(hit._id);
}

/**
 * @param {string} skillKey
 * @returns {Promise<Item | null>}
 */
export async function findSkillReferenceDocument(skillKey) {
  const parent = classSkillKeyFor(skillKey);
  const label = skillReferenceNameForKey(parent);
  if (!parent || !label) return null;

  const preferred = game.packs?.get?.(SKILL_PACK_ID);
  const fromSrd = await findSkillInPack(preferred, parent, label);
  if (fromSrd) return fromSrd;

  for (const pack of getSystemItemPacks(game.packs, { preferredIds: [SKILL_PACK_ID], includeWorld: true })) {
    if (pack === preferred) continue;
    const doc = await findSkillInPack(pack, parent, label);
    if (doc) return doc;
  }

  const worldHit = game.items?.find?.((item) =>
    item?.type === "skill" && (
      String(item.system?.skillKey || "") === parent
      || String(item.name || "").trim().toLowerCase() === label.toLowerCase()
    )
  );
  return worldHit || null;
}

/**
 * @param {string} skillKey
 * @returns {Promise<boolean>}
 */
export async function openSkillReference(skillKey) {
  try {
    const doc = await findSkillReferenceDocument(skillKey);
    if (!doc) {
      ui.notifications?.warn("No skill reference was found. Import that skill if it is private table content.");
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
