/**
 * CTS 3.5e SRD — Docked Party Window
 * Persistent party HP/AC panel anchored above Foundry's player list in the bottom left.
 */

import {
  PARTY_WINDOW_COLLAPSED_KEY,
  PARTY_WINDOW_HIDDEN_KEY,
  buildPartyMemberView,
  collectPartyWindowActors,
  readPartyWindowFlag,
  writePartyWindowFlag,
} from "../helpers/party-window.mjs";

const ROOT_ID = "cts-party-window-root";
const TEMPLATE_PATH = "systems/cts-dnd-35/templates/apps/party-hud.hbs";

function _localize(key, fallback) {
  const val = game.i18n?.localize?.(key);
  return val && val !== key ? val : fallback;
}

function _storage() {
  return globalThis.localStorage;
}

function _conditionRows(actor) {
  const statuses = actor?.statuses;
  const config = globalThis.CONFIG?.statusEffects ?? [];
  const byId = new Map(
    [...config].map((entry) => [entry.id ?? entry.statusId, entry]).filter(([id]) => Boolean(id)),
  );
  const ids = statuses && typeof statuses[Symbol.iterator] === "function" ? [...statuses] : [];
  const rows = [];
  for (const id of ids) {
    const entry = byId.get(id);
    if (!entry) continue;
    const rawLabel = entry.name || entry.label || id;
    rows.push({
      id,
      label: game.i18n?.localize?.(rawLabel) || rawLabel,
      img: entry.img || entry.icon || "icons/svg/aura.svg",
    });
    if (rows.length >= 4) break;
  }
  return rows;
}

function _tokenForActor(actor) {
  if (!actor) return null;
  const tokens = actor.getActiveTokens?.() ?? [];
  return tokens.find((tok) => tok?.visible !== false) ?? tokens[0] ?? null;
}

class PartyWindowController {
  constructor() {
    this.hidden = readPartyWindowFlag(_storage(), PARTY_WINDOW_HIDDEN_KEY);
    this.collapsed = readPartyWindowFlag(_storage(), PARTY_WINDOW_COLLAPSED_KEY);
    this._root = null;
    this._renderQueued = false;
    this._renderSeq = 0;
    this._hooksRegistered = false;
    this._playersObserver = null;
    this._onWindowResize = this._handleWindowResize.bind(this);
  }

  _ensureRoot() {
    if (typeof document === "undefined" || !document.body) return null;
    if (this._root && document.body.contains(this._root)) return this._root;
    let el = document.getElementById(ROOT_ID);
    if (!el) {
      el = document.createElement("div");
      el.id = ROOT_ID;
      el.className = "cts-party-window-root";
      document.body.appendChild(el);
    }
    if (!el.dataset.ctsBound) {
      el.dataset.ctsBound = "1";
      el.addEventListener("click", (ev) => this._onClick(ev));
    }
    this._root = el;
    return el;
  }

  refresh() {
    if (this._renderQueued) return;
    this._renderQueued = true;
    const schedule = globalThis.requestAnimationFrame ?? ((fn) => setTimeout(fn, 0));
    schedule(() => {
      this._renderQueued = false;
      void this.render();
    });
  }

  show({ expand = true } = {}) {
    this.hidden = false;
    writePartyWindowFlag(_storage(), PARTY_WINDOW_HIDDEN_KEY, false);
    if (expand) {
      this.collapsed = false;
      writePartyWindowFlag(_storage(), PARTY_WINDOW_COLLAPSED_KEY, false);
    }
    this.refresh();
    return this;
  }

  hide() {
    this.hidden = true;
    writePartyWindowFlag(_storage(), PARTY_WINDOW_HIDDEN_KEY, true);
    this.refresh();
    return this;
  }

  toggle() {
    if (this.hidden) return this.show();
    return this.hide();
  }

  _memberViews() {
    return collectPartyWindowActors(game.actors ?? []).map((actor) => {
      const token = _tokenForActor(actor);
      return buildPartyMemberView(actor, {
        img: token?.document?.texture?.src || actor.img,
        tokenId: token?.id ?? null,
        conditions: _conditionRows(actor),
      });
    });
  }

  _applyDock() {
    const root = this._root;
    if (!root || typeof window === "undefined") return;

    const pad = 16;
    const players = document.getElementById("players");
    const controls = document.getElementById("scene-controls");
    const playersRect = players?.getBoundingClientRect?.();
    const controlsRect = controls?.getBoundingClientRect?.();

    let left = pad;
    let bottom = 80;
    if (playersRect && playersRect.width > 0 && playersRect.height > 0) {
      left = Math.max(pad, Math.round(playersRect.left));
      bottom = Math.max(pad, Math.round(window.innerHeight - playersRect.top + 8));
    }

    const topLimit = controlsRect && controlsRect.height > 0 ? controlsRect.bottom + 8 : 72;
    const floor = playersRect && playersRect.height > 0 ? playersRect.top - 8 : window.innerHeight - bottom;
    const maxHeight = Math.max(96, Math.round(floor - topLimit));
    const width = Math.max(220, Math.round(playersRect?.width || 220));

    root.style.left = `${left}px`;
    root.style.bottom = `${bottom}px`;
    root.style.width = `${width}px`;
    root.style.maxHeight = `${maxHeight}px`;
  }

  _observePlayers() {
    if (typeof MutationObserver === "undefined" || this._playersObserver) return;
    const players = document.getElementById("players");
    if (!players) return;
    this._playersObserver = new MutationObserver(() => this._applyDock());
    this._playersObserver.observe(players, { attributes: true, childList: true, subtree: true });
  }

  _handleWindowResize() {
    this._applyDock();
  }

  async render() {
    const root = this._ensureRoot();
    if (!root) return;

    if (this.hidden || !game.ready) {
      root.innerHTML = "";
      root.hidden = true;
      return;
    }

    root.hidden = false;
    const members = this._memberViews();
    const context = {
      visible: true,
      collapsed: this.collapsed,
      members,
      memberCount: members.length,
    };

    const seq = ++this._renderSeq;
    const renderTpl =
      foundry?.applications?.handlebars?.renderTemplate ?? globalThis.renderTemplate;
    if (typeof renderTpl !== "function") return;
    const html = await renderTpl(TEMPLATE_PATH, context);
    if (seq !== this._renderSeq) return;
    root.innerHTML = html;
    this._observePlayers();
    this._applyDock();
  }

  _actorById(actorId) {
    if (!actorId) return null;
    return game.actors?.get?.(actorId) ?? null;
  }

  async _onClick(ev) {
    const btn = ev.target?.closest?.("[data-pw-action]");
    if (!btn || btn.disabled) return;
    ev.preventDefault();
    ev.stopPropagation();

    const action = btn.dataset.pwAction;
    if (action === "collapse") {
      this.collapsed = true;
      writePartyWindowFlag(_storage(), PARTY_WINDOW_COLLAPSED_KEY, true);
      this.refresh();
      return;
    }
    if (action === "expand") {
      this.collapsed = false;
      writePartyWindowFlag(_storage(), PARTY_WINDOW_COLLAPSED_KEY, false);
      this.refresh();
      return;
    }
    if (action === "hide") {
      this.hide();
      return;
    }
    if (action === "open-sheet") {
      const actor = this._actorById(btn.dataset.actorId);
      if (!actor) return;
      const limited = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.LIMITED ?? 1;
      if (actor.isOwner || game.user?.isGM || actor.testUserPermission?.(game.user, limited)) {
        actor.sheet?.render?.(true);
        return;
      }
      ui.notifications?.warn(_localize("CTSDND35.PartyHud.NoSheet", "You cannot open that sheet."));
      return;
    }
    if (action === "center-token") {
      const token =
        (btn.dataset.tokenId && canvas?.tokens?.get?.(btn.dataset.tokenId)) ||
        _tokenForActor(this._actorById(btn.dataset.actorId));
      if (!token?.center) return;
      token.control?.({ releaseOthers: true });
      canvas.animatePan?.({ x: token.center.x, y: token.center.y, duration: 250 });
    }
  }

  registerHooks() {
    if (this._hooksRegistered) return;
    this._hooksRegistered = true;

    const refresh = () => this.refresh();
    for (const hook of [
      "canvasReady",
      "createActor",
      "deleteActor",
      "createToken",
      "deleteToken",
      "updateCombat",
      "renderPlayers",
    ]) {
      Hooks.on(hook, refresh);
    }

    Hooks.on("updateActor", refresh);
    Hooks.on("updateToken", (doc, changes) => {
      if (
        changes?.texture !== undefined ||
        changes?.hidden !== undefined ||
        changes?.actorId !== undefined ||
        changes?.name !== undefined
      ) {
        refresh();
      }
    });
    Hooks.on("canvasTearDown", refresh);
    Hooks.once("ready", () => {
      this.refresh();
      window.setTimeout(() => this._applyDock(), 400);
    });

    if (typeof globalThis.addEventListener === "function") {
      globalThis.addEventListener("resize", this._onWindowResize);
    }
  }
}

export const PartyWindow = new PartyWindowController();

/** Back-compat alias used by the Settings sidebar and macros. */
export const PartyHudApp = {
  open() {
    return PartyWindow.show();
  },
};

export function registerPartyWindowHooks() {
  PartyWindow.registerHooks();
}
