/**
 * Pick imported martial maneuvers and stances onto a character.
 */

import {
  addMartialManeuversToActor,
  loadMartialManeuverChoices,
  maneuverAllowedForAdept,
  martialAdeptProgression,
  parseMartialManeuver,
} from "../helpers/martial-maneuvers.mjs";
import { specialClassKind } from "../helpers/special-classes.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export class MartialManeuverPicker extends BaseApplication {
  constructor(actor, classItem, options = {}) {
    super(options);
    this.actor = actor;
    this.classItem = classItem;
    this.search = "";
    this.activeUuid = "";
    this._choices = null;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "cts-actor-add-item"],
      template: "systems/cts-dnd-35/templates/apps/martial-maneuver-picker.hbs",
      width: 720,
      height: 680,
      resizable: true,
    });
  }

  get title() {
    return `Maneuvers and Stances — ${this.actor?.name || "Character"}`;
  }

  static open(actor, classItem) {
    if (!actor || !classItem) return null;
    const app = new MartialManeuverPicker(actor, classItem);
    app.render(true);
    return app;
  }

  _kind() {
    return specialClassKind(this.classItem?.name);
  }

  _level() {
    return Math.max(1, Math.floor(Number(this.classItem?.system?.level) || 1));
  }

  _ownedParsed() {
    const rows = [];
    for (const item of this.actor?.items || []) {
      if (item.type !== "feature" && item.type !== "spell") continue;
      const parsed = parseMartialManeuver(item);
      if (parsed) rows.push(parsed);
    }
    return rows;
  }

  async _loadChoices() {
    if (this._choices) return this._choices;
    this._choices = await loadMartialManeuverChoices();
    return this._choices;
  }

  async getData() {
    const kind = this._kind();
    const level = this._level();
    const progression = martialAdeptProgression(kind, level);
    const owned = this._ownedParsed();
    const ownedKeys = new Set(owned.map((row) => row.name.toLowerCase()));
    const ownedManeuverCount = owned.filter((row) => !row.stance).length;
    const ownedStanceCount = owned.filter((row) => row.stance).length;
    const search = this.search.trim().toLowerCase();
    const catalog = await this._loadChoices();
    const choices = catalog
      .filter((choice) => !ownedKeys.has(choice.name.toLowerCase()))
      .map((choice) => {
        const allowed = maneuverAllowedForAdept(choice, kind, level);
        let ok = allowed.ok;
        let reason = allowed.reason;
        if (ok && choice.stance && ownedStanceCount >= progression.stances) {
          ok = false;
          reason = `This class knows ${progression.stances} stance(s).`;
        }
        if (ok && !choice.stance && ownedManeuverCount >= progression.known) {
          ok = false;
          reason = `This class knows ${progression.known} maneuver(s).`;
        }
        return { ...choice, ok, reason };
      })
      .filter((choice) => {
        if (!search) return true;
        return `${choice.name} ${choice.discipline}`.toLowerCase().includes(search);
      });
    const active = choices.find((choice) => choice.uuid === this.activeUuid) || null;
    return {
      className: this.classItem?.name || "Martial adept",
      classLevel: level,
      maneuverCap: progression.known,
      stanceCap: progression.stances,
      maxLevel: progression.maxLevel,
      ownedManeuverCount,
      ownedStanceCount,
      search: this.search,
      choices,
      active,
      emptyLabel: catalog.length
        ? "No matching maneuvers or stances."
        : "No imported maneuvers or stances are available. Import Tome of Battle features first.",
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find(".cts-maneuver-search").on("input", (ev) => {
      this.search = String(ev.currentTarget.value || "");
      this.render();
    });
    html.find(".cts-add-item-choice").click((ev) => {
      ev.preventDefault();
      this.activeUuid = ev.currentTarget.dataset.uuid || "";
      this.render();
    });
    html.find(".cts-maneuver-confirm").click(async (ev) => {
      ev.preventDefault();
      const data = await this.getData();
      if (!data.active?.ok) return;
      await addMartialManeuversToActor(this.actor, [data.active], {
        kind: this._kind(),
        level: this._level(),
      });
      this.activeUuid = "";
      this.render();
    });
  }
}
