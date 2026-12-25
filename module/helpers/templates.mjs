/**
 * CTS 3.5e SRD — Handlebars Template Preloading
 * Define a set of template paths to pre-load.
 * Pre-loaded templates are compiled and cached for fast access when rendering.
 */

export const preloadHandlebarsTemplates = async function () {
  return foundry.applications.handlebars.loadTemplates([
    // Actor partials
    "systems/cts-dnd-35/templates/actor/parts/actor-abilities.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-class-tab.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-class-xp.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-combat.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-features.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-gm-add-bar.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-inventory.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-spells.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-skills.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-biography.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-factions-relations.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-faction-items-block.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-template-items-block.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-merchant.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-identity.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-languages.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-ability-adjustments.hbs",
    "systems/cts-dnd-35/templates/actor/parts/actor-status.hbs",
    "systems/cts-dnd-35/templates/apps/wizard-availability-toggle.hbs",
    "systems/cts-dnd-35/templates/apps/wizard-gm-override.hbs",
    "systems/cts-dnd-35/templates/apps/actor-add-item-dialog.hbs",
    "systems/cts-dnd-35/templates/apps/wizard-domain-step.hbs",
    "systems/cts-dnd-35/templates/apps/wizard-languages.hbs",
    "systems/cts-dnd-35/templates/apps/deity-picker.hbs",
    "systems/cts-dnd-35/templates/apps/ability-grid-app.hbs",
    "systems/cts-dnd-35/templates/apps/combat-window.hbs",
    "systems/cts-dnd-35/templates/apps/combat-bar.hbs",
    "systems/cts-dnd-35/templates/apps/spellcasting-window.hbs",
    "systems/cts-dnd-35/templates/apps/combat-xp-dialog.hbs",
    "systems/cts-dnd-35/templates/apps/loot-app.hbs",
    "systems/cts-dnd-35/templates/apps/item-wizard.hbs",
    "systems/cts-dnd-35/templates/apps/compendium-search.hbs",
    "systems/cts-dnd-35/templates/apps/house-rules.hbs",
    "systems/cts-dnd-35/templates/apps/house-rules-wiki.hbs",
    "systems/cts-dnd-35/templates/apps/changelog-app.hbs",
    "systems/cts-dnd-35/templates/apps/welcome-app.hbs",
    "systems/cts-dnd-35/templates/apps/teleport-pads-app.hbs",
    "systems/cts-dnd-35/templates/apps/rest-dialog.hbs",
    "systems/cts-dnd-35/templates/apps/calendar-app.hbs",
    "systems/cts-dnd-35/templates/apps/pdf-import-dialog.hbs",
    "systems/cts-dnd-35/templates/apps/json-importer.hbs",
    "systems/cts-dnd-35/templates/apps/infusion-target-dialog.hbs",
    "systems/cts-dnd-35/templates/item/parts/item-status-effects.hbs",
    "systems/cts-dnd-35/templates/item/parts/item-light-source.hbs",
    "systems/cts-dnd-35/templates/item/parts/item-gear-extras.hbs",
    "systems/cts-dnd-35/templates/apps/gm-tools-app.hbs",
    "systems/cts-dnd-35/templates/apps/party-hud.hbs",
  ]);
};
