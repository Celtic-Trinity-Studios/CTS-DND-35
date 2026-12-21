/**
 * CTS 3.5e SRD — Welcome screen shown when a client loads into a world.
 */

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;
const BaseFormApplication =
  globalThis.foundry?.appv1?.api?.FormApplication ?? globalThis.FormApplication;

const SYSTEM_ID = "cts-dnd-35";
const HIDE_SETTING = "hideWelcomeScreen";
export const KOFI_URL = "https://ko-fi.com/celtictrinitystudios";

export class WelcomeApp extends BaseApplication {
  /** @type {WelcomeApp | null} */
  static _instance = null;

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-welcome",
      classes: ["cts-dnd-35", "cts-welcome-app"],
      template: "systems/cts-dnd-35/templates/apps/welcome-app.hbs",
      width: 520,
      height: "auto",
      resizable: false,
    });
  }

  /** @override */
  get title() {
    return game.i18n.localize("CTSDND35.Welcome.Title");
  }

  /**
   * Open or focus the singleton welcome window.
   * @param {{ force?: boolean }} [options]
   */
  static open(options = {}) {
    if (!this._instance) this._instance = new this();
    this._instance._force = Boolean(options?.force);
    this._instance.render(true, { focus: true });
    return this._instance;
  }

  /** @override */
  async getData() {
    const hide = (() => {
      try {
        return game.settings.get(SYSTEM_ID, HIDE_SETTING) === true;
      } catch (_err) {
        return false;
      }
    })();

    return {
      systemTitle: game.system?.title || "CTS 3.5e SRD",
      version: String(game.system?.version ?? "").replace(/^v/i, ""),
      studio: "Celtic Trinity Studios",
      kofiUrl: KOFI_URL,
      hideChecked: hide,
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.find(".cts-welcome-continue").on("click", async (ev) => {
      ev.preventDefault();
      await this._persistHidePreference(html);
      this.close();
    });

    html.find(".cts-welcome-open-help").on("click", (ev) => {
      ev.preventDefault();
      game.ctsdnd35?.openHelp?.();
    });

    html.find(".cts-welcome-open-changelog").on("click", (ev) => {
      ev.preventDefault();
      game.ctsdnd35?.openChangelog?.();
    });
  }

  /**
   * @param {JQuery} html
   */
  async _persistHidePreference(html) {
    const checked = Boolean(html.find('input[name="hideWelcomeScreen"]').prop("checked"));
    try {
      const current = game.settings.get(SYSTEM_ID, HIDE_SETTING) === true;
      if (current !== checked) await game.settings.set(SYSTEM_ID, HIDE_SETTING, checked);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Unable to save welcome screen preference.", err);
    }
  }
}

/**
 * Settings-menu wrapper so Welcome can be reopened from Configure Settings.
 */
export class WelcomeMenuApp extends BaseFormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-welcome-menu",
      template: "systems/cts-dnd-35/templates/apps/welcome-app.hbs",
    });
  }

  async render(force, options) {
    WelcomeApp.open({ force: true });
    return this;
  }

  async _updateObject() {
    return;
  }
}

export function registerWelcomeSetting() {
  game.settings.register(SYSTEM_ID, HIDE_SETTING, {
    name: game.i18n.localize("CTSDND35.Welcome.HideSettingName"),
    hint: game.i18n.localize("CTSDND35.Welcome.HideSettingHint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });
}

/**
 * Open the welcome screen once the world is ready, unless the client hid it.
 */
export function showWelcomeScreen() {
  try {
    if (game.settings.get(SYSTEM_ID, HIDE_SETTING) === true) return;
  } catch (_err) {
    return;
  }
  WelcomeApp.open();
}
