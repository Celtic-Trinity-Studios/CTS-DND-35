/**
 * Load domain features from every system, module, and world Item source.
 * Domain packs are not required to have "domain" in the pack name, so imported
 * feature compendiums are included the same way Hero Lab domain packs are.
 *
 * The picker list uses pack indexes. Granted powers, spells, and writeups load
 * when a domain is previewed or selected.
 */

import { getCompendiumItemChoiceDocs, WIZARD_FEATURE_INDEX_FIELDS } from "./compendium-packs.mjs";
import { isDomainItem, resolveDomainData } from "./domains.mjs";
import { mergeChoiceListsWithWorld } from "./spell-list.mjs";

function descriptionText(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  return String(value.value ?? value.content ?? value.html ?? value.text ?? "");
}

function domainHasDetails(doc) {
  const system = doc?.system || {};
  return Boolean(
    descriptionText(system.description)
    || String(system.grantedPower || "").trim()
    || (system.domainSpells && Object.keys(system.domainSpells).length)
  );
}

/**
 * @param {object} doc
 * @param {object} [skillCatalog]
 * @returns {object}
 */
export function domainChoiceFromDocument(doc, skillCatalog = null) {
  const hydrated = domainHasDetails(doc);
  const resolved = hydrated ? resolveDomainData(doc, skillCatalog) : { grantedPower: "", domainSpells: {}, bonusClassSkills: [] };
  return {
    uuid: doc.uuid,
    name: doc.name,
    source: doc.system?.source || "",
    grantedPower: resolved.grantedPower || "",
    bonusClassSkills: resolved.bonusClassSkills || [],
    description: hydrated ? descriptionText(doc.system?.description) : "",
    domainSpells: resolved.domainSpells || {},
    hydrated,
  };
}

/**
 * Fill a domain list row from its full document.
 * @param {object} choice
 * @param {object} [skillCatalog]
 * @returns {Promise<object|null>}
 */
export async function hydrateDomainChoice(choice, skillCatalog = null) {
  if (!choice?.uuid || choice.hydrated) return choice || null;
  try {
    const doc = typeof fromUuid === "function" ? await fromUuid(choice.uuid) : null;
    if (!doc) {
      choice.hydrated = true;
      return choice;
    }
    const resolved = resolveDomainData(doc, skillCatalog);
    choice.grantedPower = resolved.grantedPower || "";
    choice.bonusClassSkills = resolved.bonusClassSkills || [];
    choice.description = descriptionText(doc.system?.description);
    choice.domainSpells = resolved.domainSpells || {};
    if (!choice.source && doc.system?.source) choice.source = doc.system.source;
    choice.hydrated = true;
  } catch {
    choice.hydrated = true;
  }
  return choice;
}

/**
 * @returns {Promise<object[]>}
 */
export async function loadDomainChoiceDocuments() {
  const packDocs = await getCompendiumItemChoiceDocs(game.packs, {
    itemType: "feature",
    fields: WIZARD_FEATURE_INDEX_FIELDS,
  });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "feature");
  const docs = [];
  const seen = new Set();
  for (const doc of mergeChoiceListsWithWorld(packDocs, worldDocs)) {
    if (!isDomainItem(doc)) continue;
    const key = `${String(doc.name || "").trim().toLowerCase()}::${String(doc.system?.source || "").trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    docs.push(doc);
  }
  return docs;
}
