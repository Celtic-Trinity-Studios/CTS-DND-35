/** Creates and opens the rules reference journal. */

import { REFERENCE_NAME, referenceJournalData } from "../helpers/world-reference.mjs";

export function findRulesJournal() {
  return [...(game.journal ?? [])].find((j) => j.flags?.["cts-dnd-35"]?.rulesReference || j.name === REFERENCE_NAME) || null;
}

/** Return the journal, creating it (or adding missing pages) when a GM asks. */
export async function ensureRulesJournal() {
  const found = findRulesJournal();
  if (!game.user?.isGM) return found;
  const data = referenceJournalData();
  if (!found) {
    const Doc = globalThis.foundry?.documents?.JournalEntry ?? globalThis.JournalEntry;
    return Doc.create(data);
  }
  const have = new Set([...found.pages].map((pg) => pg.name));
  const missing = data.pages.filter((pg) => !have.has(pg.name));
  if (missing.length) await found.createEmbeddedDocuments("JournalEntryPage", missing);
  return found;
}

export async function openRulesJournal(page = "") {
  const journal = await ensureRulesJournal();
  if (!journal) return ui.notifications?.warn("The GM has not added the rules reference yet.");
  const pg = page ? [...journal.pages].find((x) => x.name === page) : null;
  return journal.sheet.render(true, pg ? { pageId: pg.id } : {});
}
