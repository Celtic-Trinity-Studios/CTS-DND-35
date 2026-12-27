/**
 * Compendium sidebar integration for CTS 3.5e SRD:
 *  - Adds a "Search Compendiums" button to the Compendium directory header.
 *  - Optionally hides system + companion-module compendium packs (and their
 *    now-empty folders) from the Compendium sidebar while keeping them fully
 *    accessible to CompendiumSearchApp, wizards, and `fromUuid()`.
 *  - Displays a clean inline search launcher when managed packs are hidden.
 *  - Provides GMs a quick toggle button to temporarily show/hide raw packs.
 */

import { CompendiumSearchApp } from "../apps/compendium-search-app.mjs";
import { isSidebarHiddenPack } from "../helpers/compendium-packs.mjs";

const SYSTEM_ID = "cts-dnd-35";
const SETTING_KEY = "hideCompendiumPacks";

let _registered = false;
let _gmPeekPacks = false;

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function resolveRoot(html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  const live = globalThis.ui?.compendium?.element;
  if (live instanceof HTMLElement) return live;
  if (live?.[0] instanceof HTMLElement) return live[0];
  return (
    document.querySelector("#sidebar #compendium") ??
    document.querySelector('#sidebar [data-tab="compendium"]') ??
    document.getElementById("compendium")
  );
}

function getHideMode() {
  try {
    return String(game.settings?.get?.(SYSTEM_ID, SETTING_KEY) || "all");
  } catch {
    return "all";
  }
}

function shouldHidePacksForCurrentUser() {
  const mode = getHideMode();
  if (mode === "none") return false;
  const isGM = Boolean(game.user?.isGM);
  if (mode === "players") return !isGM;
  // mode === "all"
  if (isGM && _gmPeekPacks) return false;
  return true;
}

function ensureHeaderButtons(root) {
  const actions =
    root.querySelector(".directory-header .header-actions") ??
    root.querySelector("header .header-actions") ??
    root.querySelector(".header-actions");
  if (!(actions instanceof HTMLElement)) return;

  if (!actions.querySelector(".cts-open-compendium-search")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cts-open-compendium-search";
    const label = localize("CTSDND35.CompendiumSearch.Button", "Search Compendiums");
    btn.title = localize(
      "CTSDND35.CompendiumSearch.ButtonHint",
      "Search spells, feats, skills, classes, items, and monsters across all compendiums"
    );
    btn.innerHTML = `<i class="fas fa-search" aria-hidden="true"></i> <span>${label}</span>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      CompendiumSearchApp.open();
    });
    actions.prepend(btn);
  }

  const isGM = Boolean(game.user?.isGM);
  const mode = getHideMode();
  let toggleBtn = actions.querySelector(".cts-toggle-raw-compendiums");

  if (isGM && mode === "all") {
    if (!(toggleBtn instanceof HTMLButtonElement)) {
      toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "cts-toggle-raw-compendiums";
      toggleBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        _gmPeekPacks = !_gmPeekPacks;
        refreshCompendiumDirectory();
      });
      actions.appendChild(toggleBtn);
    }
    const showing = _gmPeekPacks;
    toggleBtn.title = showing
      ? localize("CTSDND35.CompendiumSearch.HidePacks", "Hide compendium packs")
      : localize("CTSDND35.CompendiumSearch.ShowPacks", "Show raw compendium packs");
    toggleBtn.innerHTML = showing
      ? `<i class="fas fa-eye-slash" aria-hidden="true"></i>`
      : `<i class="fas fa-eye" aria-hidden="true"></i>`;
  } else if (toggleBtn) {
    toggleBtn.remove();
  }
}

function ensureLauncherPanel(root) {
  let panel = root.querySelector(".cts-compendium-launcher");
  if (panel instanceof HTMLElement) return panel;

  panel = document.createElement("div");
  panel.className = "cts-compendium-launcher";

  const heading = localize("CTSDND35.CompendiumSearch.Title", "Compendium Search");
  const placeholder = localize(
    "CTSDND35.CompendiumSearch.LauncherPlaceholder",
    "Search spells, feats, skills, items..."
  );
  const hint = localize(
    "CTSDND35.CompendiumSearch.LauncherHint",
    "Companion modules are searched first and override matching SRD entries automatically."
  );

  panel.innerHTML = `
    <div class="cts-cl-title"><i class="fas fa-book-open" aria-hidden="true"></i> ${heading}</div>
    <form class="cts-cl-form">
      <input type="text" class="cts-cl-input" placeholder="${placeholder}" autocomplete="off" spellcheck="false" />
      <button type="submit" class="cts-cl-submit" aria-label="Search"><i class="fas fa-search" aria-hidden="true"></i></button>
    </form>
    <div class="cts-cl-quick">
      <button type="button" data-category="spell">Spells</button>
      <button type="button" data-category="feat">Feats</button>
      <button type="button" data-category="class">Classes</button>
      <button type="button" data-category="gear">Gear</button>
      <button type="button" data-category="monster">Monsters</button>
    </div>
    <p class="cts-cl-hint">${hint}</p>
  `;

  const form = panel.querySelector(".cts-cl-form");
  const input = panel.querySelector(".cts-cl-input");
  form?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const query = input instanceof HTMLInputElement ? input.value.trim() : "";
    CompendiumSearchApp.open({ query });
  });

  panel.querySelectorAll(".cts-cl-quick button").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      const category = btn.getAttribute("data-category") || "";
      const query = input instanceof HTMLInputElement ? input.value.trim() : "";
      CompendiumSearchApp.open({ query, category });
    });
  });

  const list = root.querySelector(".directory-list");
  if (list instanceof HTMLElement) {
    list.insertAdjacentElement("beforebegin", panel);
  } else {
    const header = root.querySelector(".directory-header, header");
    if (header instanceof HTMLElement) header.insertAdjacentElement("afterend", panel);
    else root.appendChild(panel);
  }

  return panel;
}

function applyPackVisibility(root) {
  const hide = shouldHidePacksForCurrentUser();
  let hidAny = false;

  const packEls = root.querySelectorAll("[data-pack]");
  for (const el of packEls) {
    if (!(el instanceof HTMLElement)) continue;
    const packId = el.getAttribute("data-pack") || "";
    const pack = packId ? game.packs?.get?.(packId) : null;
    const managed = pack
      ? isSidebarHiddenPack(pack, SYSTEM_ID)
      : packId.startsWith(`${SYSTEM_ID}.`) || /^world\.(cts-35e-|json-import-)/.test(packId);
    if (hide && managed) {
      el.classList.add("cts-pack-hidden");
      hidAny = true;
    } else {
      el.classList.remove("cts-pack-hidden");
    }
  }

  // Hide compendium folders whose packs are all hidden. Process deepest-first.
  const folders = Array.from(root.querySelectorAll(".directory-item.folder, li.folder"));
  folders.reverse();
  for (const folder of folders) {
    if (!(folder instanceof HTMLElement)) continue;
    if (!hide) {
      folder.classList.remove("cts-pack-hidden");
      continue;
    }
    const childPacks = folder.querySelectorAll("[data-pack]");
    const allHidden =
      childPacks.length > 0 &&
      Array.from(childPacks).every((p) => p.classList.contains("cts-pack-hidden"));
    folder.classList.toggle("cts-pack-hidden", allHidden);
  }

  const launcher = ensureLauncherPanel(root);
  launcher.hidden = !(hide && hidAny);
}

export function refreshCompendiumDirectory(html) {
  const root = resolveRoot(html);
  if (!(root instanceof HTMLElement)) return;
  ensureHeaderButtons(root);
  applyPackVisibility(root);
}

export function registerCompendiumSearchHooks() {
  if (_registered) return;
  _registered = true;

  const schedule = (html) => queueMicrotask(() => refreshCompendiumDirectory(html));

  Hooks.on("renderCompendiumDirectory", (_app, html) => schedule(html));

  Hooks.on("renderApplicationV2", (app, element) => {
    if (app?.constructor?.name === "CompendiumDirectory") {
      schedule(element);
    }
  });

  Hooks.on("renderSidebarTab", (app, html) => {
    if (app?.tabName === "compendium" || app?.id === "compendium") {
      schedule(html);
    }
  });

  Hooks.once("ready", () => {
    schedule();
  });

  let invalidateTimer = 0;
  const invalidateIfIndexed = (doc, changes) => {
    // Embedded items aren't search entries. Ordinary HP, movement and other
    // actor changes must not restart every pack request in an open search.
    if (!doc || doc.isEmbedded) return;
    if (changes && !Object.keys(foundry.utils.flattenObject(changes)).some((key) =>
      /^(?:name|img|type|ownership|folder|system\.(?:source|spellLevel|featType|featureType|equipmentType|classType|isVariant|variantOf|description|details\.(?:cr|challengeRating|biography)))(?:\.|$)/.test(key.replaceAll("-=", ""))
    )) return;
    clearTimeout(invalidateTimer);
    invalidateTimer = setTimeout(() => CompendiumSearchApp.invalidateCache(), 250);
  };
  Hooks.on("createItem", (doc) => invalidateIfIndexed(doc));
  Hooks.on("updateItem", invalidateIfIndexed);
  Hooks.on("deleteItem", (doc) => invalidateIfIndexed(doc));
  Hooks.on("createActor", (doc) => invalidateIfIndexed(doc));
  Hooks.on("updateActor", invalidateIfIndexed);
  Hooks.on("deleteActor", (doc) => invalidateIfIndexed(doc));
  Hooks.on("updateCompendium", (pack) => invalidateIfIndexed(pack));
  Hooks.on("ctsDnd35CompendiumChanged", () => {
    CompendiumSearchApp.invalidateCache();
    refreshCompendiumDirectory();
  });
}
