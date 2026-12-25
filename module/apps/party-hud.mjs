/**
 * Compact party HP/AC HUD.
 */

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export class PartyHudApp extends BaseApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-party-hud",
      classes: ["cts-dnd-35", "party-hud-app"],
      template: "systems/cts-dnd-35/templates/apps/party-hud.hbs",
      title: "Party",
      width: 280,
      height: 360,
      resizable: true,
      popOut: true,
    });
  }

  static _instance = null;

  static open() {
    if (!this._instance) this._instance = new PartyHudApp();
    this._instance.render(true);
    return this._instance;
  }

  getData() {
    const members = [...(game.actors ?? [])]
      .filter((actor) => actor.type === "character" && actor.hasPlayerOwner)
      .map((actor) => ({
        name: actor.name,
        img: actor.img,
        hp: actor.system?.attributes?.hp?.value ?? 0,
        hpMax: actor.system?.attributes?.hp?.max ?? 0,
        ac: actor.system?.attributes?.ac?.normal ?? 10,
      }));
    return { members };
  }
}
