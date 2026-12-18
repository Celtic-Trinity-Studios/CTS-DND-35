/**
 * UI entry points for the MythWeaver PDF Character Importer:
 *  - "Import PDF" button in the Actors sidebar directory header
 *  - "Import from PDF" context menu option on world character actors
 */

import { PdfImportDialog } from "../apps/pdf-import-dialog.mjs";

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function canImportCharacters() {
  try {
    if (typeof Actor?.canUserCreate === "function" && Actor.canUserCreate(game.user)) return true;
  } catch {
    /* ignore */
  }
  if (game.user?.isGM) return true;
  return (game.actors ?? []).some((a) => a.type === "character" && a.isOwner);
}

function resolveRoot(html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  const live = globalThis.ui?.actors?.element;
  if (live instanceof HTMLElement) return live;
  return (
    document.querySelector("#sidebar #actors") ??
    document.querySelector('#sidebar [data-tab="actors"]') ??
    document.getElementById("actors")
  );
}

function injectActorsDirectoryButton(html) {
  if (!canImportCharacters()) return;
  const root = resolveRoot(html);
  if (!(root instanceof HTMLElement)) return;
  if (root.querySelector(".cts-open-pdf-import")) return;

  const actions =
    root.querySelector(".directory-header .header-actions") ??
    root.querySelector("header .header-actions") ??
    root.querySelector(".header-actions");
  if (!(actions instanceof HTMLElement)) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cts-open-pdf-import";
  const label = localize("CTSDND35.PdfImport.Button", "Import PDF");
  btn.title = localize("CTSDND35.PdfImport.ButtonHint", "Import a MythWeaver 3.5e character sheet PDF");
  btn.innerHTML = `<i class="fas fa-file-import" aria-hidden="true"></i> <span>${label}</span>`;

  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    PdfImportDialog.open();
  });

  const createBtn = actions.querySelector(".create-document, .create-entry, button[data-action='createEntry']");
  if (createBtn) createBtn.insertAdjacentElement("afterend", btn);
  else actions.appendChild(btn);
}

function getEntryIdFromElement(li) {
  const el = li instanceof HTMLElement ? li : li?.[0];
  const target = el?.matches?.("[data-entry-id], [data-document-id]")
    ? el
    : el?.closest?.("[data-entry-id], [data-document-id]") ?? el;
  return target?.dataset?.entryId ?? target?.dataset?.documentId ?? "";
}

function appendImportPdfContextOption(options) {
  if (!Array.isArray(options)) return;
  const label = localize("CTSDND35.PdfImport.ContextOption", "Import from PDF");
  if (options.some((o) => o?.name === label || o?.classes === "cts-pdf-ctx-import")) return;

  options.push({
    name: label,
    icon: '<i class="fas fa-file-import"></i>',
    classes: "cts-pdf-ctx-import",
    condition: (li) => {
      const id = getEntryIdFromElement(li);
      const actor = id ? game.actors?.get(id) : null;
      return Boolean(actor && actor.type === "character" && (actor.isOwner || game.user?.isGM));
    },
    callback: (li) => {
      const id = getEntryIdFromElement(li);
      const actor = id ? game.actors?.get(id) : null;
      if (actor) PdfImportDialog.open({ actor });
    },
  });
}

let _registered = false;

export function registerPdfImportHooks() {
  if (_registered) return;
  _registered = true;

  Hooks.on("renderActorDirectory", (_app, html) => {
    queueMicrotask(() => injectActorsDirectoryButton(html));
  });

  Hooks.on("renderApplicationV2", (app, element) => {
    if (app?.constructor?.name === "ActorDirectory") {
      queueMicrotask(() => injectActorsDirectoryButton(element));
    }
  });

  // Context menu hooks (v14 getActorContextOptions + legacy getActorDirectoryEntryContext)
  Hooks.on("getActorContextOptions", (_app, options) => appendImportPdfContextOption(options));
  Hooks.on("getActorDirectoryEntryContext", (_html, options) => appendImportPdfContextOption(options));

  Hooks.once("ready", () => {
    queueMicrotask(() => injectActorsDirectoryButton());
  });
}
