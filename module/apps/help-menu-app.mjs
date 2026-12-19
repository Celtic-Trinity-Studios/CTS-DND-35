/**
 * Settings menu wrapper so help appears under Configure Settings -> CTS 3.5e SRD.
 */
import { bindHelpChangelogButton } from "./help-app.mjs";

export class CTSDND35HelpMenuApp extends foundry.appv1.api.FormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-help-menu",
      title: game.i18n.localize("CTSDND35.Help.Title"),
      classes: ["cts-dnd-35", "help-app"],
      template: "systems/cts-dnd-35/templates/help-app.hbs",
      width: 680,
      height: 760,
      submitOnChange: false,
      closeOnSubmit: false,
      resizable: true,
      scrollY: [".window-content", ".help-body"],
    });
  }

  activateListeners(html) {
    super.activateListeners(html);
    bindHelpChangelogButton(html);
  }

  async _updateObject(_event, _formData) {
    return;
  }
}
