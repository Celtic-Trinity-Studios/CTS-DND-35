/**
 * In-game Update Log for CTS 3.5e SRD.
 * Reads the packaged CHANGELOG.md so players can see what changed in each release.
 */

import {
  CHANGELOG_GITHUB_URL,
  RELEASES_GITHUB_URL,
  filterChangelogReleases,
  parseChangelog,
} from "../helpers/changelog.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;
const BaseFormApplication =
  globalThis.foundry?.appv1?.api?.FormApplication ?? globalThis.FormApplication;
const SYSTEM_ID = "cts-dnd-35";
const LAST_SEEN_SETTING = "lastSeenChangelogVersion";

/** @type {Promise<{ version: string, date: string, items: string[] }[]> | null} */
let changelogCache = null;

function changelogUrl() {
  const route = foundry.utils?.getRoute?.(`systems/${SYSTEM_ID}/CHANGELOG.md`);
  return route || `systems/${SYSTEM_ID}/CHANGELOG.md`;
}

export async function loadChangelogReleases() {
  if (!changelogCache) {
    changelogCache = (async () => {
      const response = await fetch(changelogUrl(), { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Unable to load CHANGELOG.md (${response.status})`);
      }
      return parseChangelog(await response.text());
    })().catch((err) => {
      changelogCache = null;
      throw err;
    });
  }
  return changelogCache;
}

export class ChangelogApp extends BaseApplication {
  static _instance = null;

  constructor(options = {}) {
    super(options);
    this._searchQuery = "";
    this._highlightVersion = "";
    this._releases = [];
    this._loadError = "";
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-changelog",
      classes: ["cts-dnd-35", "cts-changelog-app"],
      template: "systems/cts-dnd-35/templates/apps/changelog-app.hbs",
      width: 720,
      height: 740,
      resizable: true,
      scrollY: [".cts-changelog-body"],
    });
  }

  get title() {
    return game.i18n.localize("CTSDND35.Changelog.Title");
  }

  /**
   * Open or focus the singleton Update Log window.
   * @param {{ highlightVersion?: string, query?: string }} [options]
   */
  static open(options = {}) {
    if (!this._instance) this._instance = new this();
    if (options?.query !== undefined) this._instance._searchQuery = String(options.query);
    if (options?.highlightVersion) {
      this._instance._highlightVersion = String(options.highlightVersion).replace(/^v/i, "");
    }
    this._instance.render(true, { focus: true });
    return this._instance;
  }

  async getData() {
    const currentVersion = String(game.system?.version ?? "").replace(/^v/i, "");
    try {
      this._releases = await loadChangelogReleases();
      this._loadError = "";
    } catch (err) {
      console.warn("CTS 3.5e SRD | Unable to load the update log.", err);
      this._releases = [];
      this._loadError = game.i18n.localize("CTSDND35.Changelog.LoadError");
    }

    const visible = filterChangelogReleases(this._releases, this._searchQuery).map((release) => ({
      ...release,
      isCurrent: release.version === currentVersion,
      isHighlight: release.version === (this._highlightVersion || currentVersion),
    }));

    return {
      currentVersion,
      searchQuery: this._searchQuery,
      releases: visible,
      totalCount: this._releases.length,
      visibleCount: visible.length,
      loadError: this._loadError,
      githubUrl: CHANGELOG_GITHUB_URL,
      releasesUrl: RELEASES_GITHUB_URL,
    };
  }

  activateListeners(html) {
    super.activateListeners(html);

    const $search = html.find(".cts-changelog-search");
    const $clear = html.find(".cts-changelog-search-clear");

    $search.on("input", (ev) => {
      this._searchQuery = String(ev.currentTarget?.value ?? "");
      this.render(false);
    });

    $clear.on("click", (ev) => {
      ev.preventDefault();
      this._searchQuery = "";
      this.render(false);
    });

    const highlight = this._highlightVersion;
    if (highlight && !this._searchQuery) {
      const target = html.find(`[data-changelog-version="${highlight}"]`).get(0);
      target?.scrollIntoView?.({ block: "start" });
    }

    window.setTimeout(() => {
      const input = $search.get(0);
      if (input && this._searchQuery) {
        input.focus();
        const len = input.value.length;
        input.setSelectionRange?.(len, len);
      }
    }, 0);
  }
}

/**
 * Settings-menu wrapper so the Update Log appears under Configure Settings.
 */
export class ChangelogMenuApp extends BaseFormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-changelog-menu",
      template: "systems/cts-dnd-35/templates/apps/changelog-app.hbs",
    });
  }

  async render(force, options) {
    ChangelogApp.open();
    return this;
  }

  async _updateObject() {
    return;
  }
}

export function registerChangelogSetting() {
  game.settings.register(SYSTEM_ID, LAST_SEEN_SETTING, {
    name: "Last Seen Changelog Version",
    scope: "client",
    config: false,
    type: String,
    default: "",
  });
}

/**
 * Open the Update Log once per client when the installed system version changes.
 */
export async function showChangelogIfUpdated() {
  const current = String(game.system?.version ?? "").replace(/^v/i, "");
  if (!current) return;

  let seen = "";
  try {
    seen = String(game.settings.get(SYSTEM_ID, LAST_SEEN_SETTING) ?? "");
  } catch (_err) {
    return;
  }
  if (seen === current) return;

  ChangelogApp.open({ highlightVersion: current });

  try {
    await game.settings.set(SYSTEM_ID, LAST_SEEN_SETTING, current);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to remember the last seen update log version.", err);
  }
}
