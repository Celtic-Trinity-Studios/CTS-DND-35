/**
 * CTS 3.5e SRD — In-game help (system mechanics for GMs and players).
 */

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export function bindHelpChangelogButton(html) {
  const $html = html instanceof HTMLElement ? $(html) : html;
  $html?.find?.("[data-cts-open-changelog]")?.on("click", (ev) => {
    ev.preventDefault();
    game.ctsdnd35?.openChangelog?.();
  });
}

export class CTSDND35HelpApp extends BaseApplication {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-help",
      classes: ["cts-dnd-35", "help-app"],
      template: "systems/cts-dnd-35/templates/help-app.hbs",
      width: 680,
      height: 760,
      resizable: true,
      scrollY: [".window-content", ".help-body"],
    });
  }

  /** @override */
  get title() {
    return game.i18n.localize("CTSDND35.Help.Title");
  }

  /** @type {CTSDND35HelpApp | null} */
  static _instance = null;

  static open() {
    if (!this._instance) this._instance = new CTSDND35HelpApp();
    this._instance.render(true);
    return this._instance;
  }

  activateListeners(html) {
    super.activateListeners(html);
    bindHelpChangelogButton(html);
  }
}
