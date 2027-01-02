/**
 * GM window for pushing per-browser settings to players.
 */

import { ALL_PLAYERS, LOW_END_PRESET, PUSHABLE_SETTINGS } from "../helpers/player-settings.mjs";
import {
  getPushEntries,
  pushPlayerSettings,
  releaseAllPlayerSettings,
  releasePlayerSetting,
} from "../hooks/player-settings.mjs";

const loc = (text) => game.i18n.localize(String(text ?? ""));

function describeSetting(key) {
  const setting = game.settings.settings.get(key);
  if (!setting) return null;
  const { BooleanField, NumberField } = foundry.data.fields;
  const field = setting.type;
  let options;
  if (field === Boolean || field instanceof BooleanField) {
    options = [{ value: true, label: "On" }, { value: false, label: "Off" }];
  } else {
    const numeric = field === Number || field instanceof NumberField;
    let choices = setting.choices ?? field?.choices;
    if (typeof choices === "function") choices = choices();
    if (choices) {
      const pairs = Array.isArray(choices) ? choices.map((c) => [c, c]) : Object.entries(choices);
      options = pairs.map(([value, label]) => ({ value: numeric ? Number(value) : String(value), label: loc(label) }));
    } else if (numeric) {
      const { min = 10, max = 60, step = 10 } = setting.range ?? field ?? {};
      options = [];
      for (let n = min; n <= max; n += step) options.push({ value: n, label: String(n) });
    }
  }
  if (!options?.length) return null;
  return { key, label: loc(setting.name || key), hint: loc(setting.hint), reload: Boolean(setting.requiresReload), options };
}

function players() {
  return game.users.filter((u) => !u.isGM && u.role > 0).sort((a, b) => a.name.localeCompare(b.name));
}

export class PlayerSettingsApp extends foundry.appv1.api.FormApplication {
  static _open = null;

  static open() {
    if (!game.user?.isGM) return null;
    const app = this._open ?? new PlayerSettingsApp();
    app.render(true, { focus: true });
    return app;
  }

  static refresh() {
    if (this._open?.rendered) this._open.render(false);
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-player-settings",
      title: "Push Settings to Players",
      classes: ["cts-dnd-35", "cts-player-settings"],
      template: "systems/cts-dnd-35/templates/apps/player-settings.hbs",
      width: 560,
      height: 720,
      resizable: true,
      submitOnChange: false,
      closeOnSubmit: false,
      scrollY: [".cts-ps-body"],
    });
  }

  constructor(...args) {
    super(...args);
    PlayerSettingsApp._open = this;
    this.draft = { scope: "all", users: [], locked: false, values: {} };
  }

  getData() {
    const list = players();
    const groups = [];
    const described = new Map();
    PUSHABLE_SETTINGS.forEach(({ key, group }, index) => {
      const def = describeSetting(key);
      if (!def) return;
      described.set(key, def);
      let bucket = groups.find((g) => g.label === group);
      if (!bucket) groups.push(bucket = { label: group, rows: [] });
      bucket.rows.push({
        ...def,
        field: `s${index}`,
        options: def.options.map((o) => ({ ...o, selected: this.draft.values[key] === o.value })),
      });
    });

    const active = getPushEntries().map((e) => {
      const def = described.get(e.key);
      return {
        id: e.id,
        label: def?.label ?? e.key,
        value: def?.options.find((o) => o.value === e.value)?.label ?? String(e.value),
        target: e.target === ALL_PLAYERS ? "All players" : game.users.get(e.target)?.name ?? "Deleted player",
        locked: e.locked,
      };
    }).sort((a, b) => a.target.localeCompare(b.target) || a.label.localeCompare(b.label));

    return {
      groups,
      active,
      hasActive: active.length > 0,
      hasPlayers: list.length > 0,
      everyone: this.draft.scope === "all",
      locked: this.draft.locked,
      players: list.map((u) => ({ id: u.id, name: u.name, online: u.active, checked: this.draft.users.includes(u.id) })),
    };
  }

  _readDraft(root) {
    const values = {};
    PUSHABLE_SETTINGS.forEach(({ key }, index) => {
      const raw = root.querySelector(`[name="s${index}"]`)?.value;
      if (!raw) return;
      const option = describeSetting(key)?.options.find((o) => String(o.value) === raw);
      if (option) values[key] = option.value;
    });
    this.draft = {
      scope: root.querySelector('[name="scope"]')?.value || "all",
      users: [...root.querySelectorAll("[data-user]:checked")].map((el) => el.dataset.user),
      locked: root.querySelector('[name="mode"]')?.value === "lock",
      values,
    };
    return this.draft;
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0];
    root.addEventListener("change", () => {
      this._readDraft(root);
      const picker = root.querySelector(".cts-ps-players");
      if (picker) picker.hidden = this.draft.scope === "all";
    });
    root.querySelector('[data-ps="preset"]')?.addEventListener("click", () => {
      this._readDraft(root);
      Object.assign(this.draft.values, LOW_END_PRESET);
      this.render(false);
    });
    root.querySelector('[data-ps="clear"]')?.addEventListener("click", () => {
      this._readDraft(root);
      this.draft.values = {};
      this.render(false);
    });
    for (const btn of root.querySelectorAll("[data-release]")) {
      btn.addEventListener("click", async () => {
        this._readDraft(root);
        await releasePlayerSetting(btn.dataset.release);
      });
    }
    root.querySelector('[data-ps="release-all"]')?.addEventListener("click", async () => {
      this._readDraft(root);
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Release all pushed settings" },
        content: "<p>Release every pushed setting? Players keep their current values and can change them again.</p>",
      });
      if (ok) await releaseAllPlayerSettings();
    });
  }

  async _updateObject(event) {
    const root = event?.currentTarget instanceof HTMLFormElement ? event.currentTarget : this.form;
    const { scope, users, locked, values } = this._readDraft(root);
    const count = Object.keys(values).length;
    if (!count) return ui.notifications.warn("Choose at least one setting to push.");
    const targets = scope === "all" ? [ALL_PLAYERS] : users;
    if (!targets.length) return ui.notifications.warn("Choose at least one player.");
    this.draft.values = {};
    await pushPlayerSettings({ values, targets, locked });
    const who = scope === "all" ? "all players" : `${targets.length} player${targets.length === 1 ? "" : "s"}`;
    ui.notifications.info(`${locked ? "Locked" : "Pushed"} ${count} setting${count === 1 ? "" : "s"} for ${who}.`);
    this.render(false);
  }

  async close(options) {
    if (PlayerSettingsApp._open === this) PlayerSettingsApp._open = null;
    return super.close(options);
  }
}
