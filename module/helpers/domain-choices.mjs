/**
 * Load domain features from every system, module, and world Item source.
 * Domain packs are not required to have "domain" in the pack name, so imported
 * feature compendiums are included the same way Hero Lab domain packs are.
 */

import { getCompendiumItemDocuments } from "./compendium-packs.mjs";
import { isDomainItem } from "./domains.mjs";
import { mergeChoiceListsWithWorld } from "./spell-list.mjs";

/**
 * @returns {Promise<object[]>}
 */
export async function loadDomainChoiceDocuments() {
  const packDocs = await getCompendiumItemDocuments(game.packs, { itemType: "feature" });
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
