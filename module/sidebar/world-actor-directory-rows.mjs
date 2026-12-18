import { DIRECTORY_ROW_SELECTOR } from "./world-item-directory-rows.mjs";

/** @param {string | null | undefined} id */
export function resolveWorldActorFromDirectoryId(id) {
  if (!id) return null;
  const col = game.actors;
  if (!col) return null;
  let doc = col.get(id) ?? null;
  if (!doc && typeof col.find === "function") {
    doc = col.find((d) => d.id === id || d.uuid === id);
  }
  if (!doc && String(id).includes(".")) {
    try {
      const resolved = typeof fromUuidSync === "function" ? fromUuidSync(String(id)) : null;
      doc = resolved?.document ?? resolved ?? null;
    } catch {
      /* ignore */
    }
  }
  if (!doc || doc.isEmbedded) return null;
  return doc;
}

/** Tag world actor directory rows with `data-cts-actor-type` for filters / diagnostics. */
export function tagWorldActorDirectoryRows(root) {
  if (!(root instanceof HTMLElement)) return;
  const nodes = root.querySelectorAll(DIRECTORY_ROW_SELECTOR);
  for (const el of nodes) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.classList.contains("folder")) continue;
    const id =
      el.dataset?.entryId ??
      el.getAttribute("data-entry-id") ??
      el.dataset?.documentId ??
      el.getAttribute("data-document-id");
    const doc = resolveWorldActorFromDirectoryId(id ?? undefined);
    if (doc?.type) el.dataset.ctsActorType = doc.type;
    else el.dataset.ctsActorType = "__unknown";
  }
}
