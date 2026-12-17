/**
 * UI entry points for the Object & Item Wizard:
 *  - "Item Wizard" button in the Items sidebar directory header
 *  - "Edit in Wizard" context menu option on world items in the Items directory
 *
 * The default click-to-open CTSDND35ItemSheet behavior is left untouched.
 */

import { ItemWizard } from "../apps/item-wizard.mjs";
import { isValidItemType } from "../helpers/item-wizard-data.mjs";

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function canCreateItems() {
  try {
    if (typeof Item?.canUserCreate === "function") return Boolean(Item.canUserCreate(game.user));
  } catch {
    /* ignore */
  }
  return Boolean(game.user?.isGM);
}

function resolveRoot(html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  const live = globalThis.ui?.items?.element;
  if (live instanceof HTMLElement) return live;
  return (
    document.querySelector("#sidebar #items") ??
    document.querySelector('#sidebar [data-tab="items"]') ??
    document.getElementById("items")
  );
}

function injectItemsDirectoryButton(html) {
  if (!canCreateItems()) return;
  const root = resolveRoot(html);
  if (!(root instanceof HTMLElement)) return;
  if (root.querySelector(".cts-open-item-wizard")) return;

  const actions =
    root.querySelector(".directory-header .header-actions") ??
    root.querySelector("header .header-actions") ??
    root.querySelector(".header-actions");
  if (!(actions instanceof HTMLElement)) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cts-open-item-wizard";
  const label = localize("CTSDND35.ItemWizard.Button", "Item Wizard");
  btn.title = localize("CTSDND35.ItemWizard.ButtonHint", "Create a new item, spell, feat, or weapon with the guided wizard");
  btn.innerHTML = `<i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i> <span>${label}</span>`;

  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const activeFilter = root.getAttribute("data-cts-items-filter") || "";
    if (activeFilter === "flaw") {
      ItemWizard.open({ type: "feat", featType: "flaw" });
      return;
    }
    const type = isValidItemType(activeFilter) ? activeFilter : undefined;
    ItemWizard.open({ type });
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

function appendEditInWizardContextOption(options) {
  if (!Array.isArray(options)) return;
  const label = localize("CTSDND35.ItemWizard.EditContext", "Edit in Wizard");
  if (options.some((o) => o?.name === label || o?.classes === "cts-iw-ctx-edit")) return;

  options.push({
    name: label,
    icon: '<i class="fas fa-wand-magic-sparkles"></i>',
    classes: "cts-iw-ctx-edit",
    condition: (li) => {
      const id = getEntryIdFromElement(li);
      const item = id ? game.items?.get(id) : null;
      return Boolean(item && item.isOwner);
    },
    callback: (li) => {
      const id = getEntryIdFromElement(li);
      const item = id ? game.items?.get(id) : null;
      if (item) ItemWizard.open({ item });
    },
  });
}

let _registered = false;

export function registerItemWizardHooks() {
  if (_registered) return;
  _registered = true;

  Hooks.on("renderItemDirectory", (_app, html) => {
    queueMicrotask(() => injectItemsDirectoryButton(html));
  });

  Hooks.on("renderApplicationV2", (app, element) => {
    if (app?.constructor?.name === "ItemDirectory") {
      queueMicrotask(() => injectItemsDirectoryButton(element));
    }
  });

  // Context menu hooks (v14 getItemContextOptions + legacy getItemDirectoryEntryContext)
  Hooks.on("getItemContextOptions", (_app, options) => appendEditInWizardContextOption(options));
  Hooks.on("getItemDirectoryEntryContext", (_html, options) => appendEditInWizardContextOption(options));

  Hooks.once("ready", () => {
    queueMicrotask(() => injectItemsDirectoryButton());
  });
}
