/**
 * CTS 3.5e SRD — Party Window
 * Persistent party damage-estimate/AC panel. It starts docked above Foundry's player list
 * and can be dragged and resized.
 */

import {
  PARTY_WINDOW_COLLAPSED_KEY,
  PARTY_WINDOW_HIDDEN_KEY,
  buildPartyMemberView,
  clampPartyWindowLayout,
  collectPartyWindowActors,
  readPartyWindowFlag,
  readPartyWindowLayout,
  writePartyWindowFlag,
  writePartyWindowLayout,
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
    this.layout = readPartyWindowLayout(_storage());
    this._root = null;
    this._renderQueued = false;
    this._renderSeq = 0;
    this._hooksRegistered = false;
    this._playersObserver = null;
    this._onWindowResize = this._handleWindowResize.bind(this);
    this._drag = null;
    this._suppressClick = false;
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
      el.addEventListener("pointerdown", (ev) => this._onPointerDown(ev));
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

  _viewport() {
    return {
      width: Math.max(0, Math.floor(Number(globalThis.innerWidth) || 0)),
      height: Math.max(0, Math.floor(Number(globalThis.innerHeight) || 0)),
    };
  }

  _currentRect() {
    const root = this._root;
    const rect = root?.getBoundingClientRect?.();
    if (!rect) return null;
    return {
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }

  _saveLayout(layout) {
    this.layout = clampPartyWindowLayout(layout, this._viewport());
    writePartyWindowLayout(_storage(), this.layout);
  }

  _applyPlacedLayout() {
    const root = this._root;
    if (!root || !this.layout) return;
    const layout = clampPartyWindowLayout(this.layout, this._viewport());
    this.layout = layout;
    root.classList.add("is-placed");
    root.style.left = `${layout.left}px`;
    root.style.top = `${layout.top}px`;
    root.style.bottom = "auto";
    root.style.right = "auto";
    root.style.width = `${layout.width}px`;
    if (this.collapsed) {
      root.style.height = "";
      root.style.maxHeight = "";
    } else {
      root.style.height = `${layout.height}px`;
      root.style.maxHeight = `${layout.height}px`;
    }
  }

  _applyDock() {
    const root = this._root;
    if (!root || typeof window === "undefined") return;
    if (this.layout) {
      this._applyPlacedLayout();
      this._syncDockedScroll();
      return;
    }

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

    root.classList.remove("is-placed");
    root.classList.remove("is-scrollable");
    root.style.left = `${left}px`;
    root.style.top = "auto";
    root.style.bottom = `${bottom}px`;
    root.style.width = `${width}px`;
    root.style.height = "";
    root.style.maxHeight = `${maxHeight}px`;
    this._syncDockedScroll();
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
    // Kept so the first drag of the collapsed bar can save a full-size height.
    const expandedHtml =
      context.collapsed && !this.layout ? await renderTpl(TEMPLATE_PATH, { ...context, collapsed: false }) : "";
    if (seq !== this._renderSeq) return;
    this._expandedHtml = expandedHtml;
    root.innerHTML = html;
    this._observePlayers();
    this._applyDock();
    this._syncDockedScroll();
  }

  _syncDockedScroll() {
    const root = this._root;
    if (!root || this.layout || this.collapsed || this.hidden) {
      root?.classList?.remove("is-scrollable");
      return;
    }
    root.classList.remove("is-scrollable");
    root.style.height = "";
    const maxHeight = Math.max(96, Math.floor(Number.parseFloat(root.style.maxHeight) || 0) || 420);
    if (root.scrollHeight > maxHeight + 1) {
      root.classList.add("is-scrollable");
      root.style.height = `${maxHeight}px`;
    }
  }

  _actorById(actorId) {
    if (!actorId) return null;
    return game.actors?.get?.(actorId) ?? null;
  }

  /** Height to remember when a drag starts, even while the window is collapsed. */
  _dragHeight(rect) {
    if (this.layout?.height) return this.layout.height;
    if (!this.collapsed || !this._expandedHtml) return rect.height;
    const probe = document.createElement("div");
    probe.className = "cts-party-window-root";
    probe.style.visibility = "hidden";
    probe.style.width = `${rect.width}px`;
    probe.style.maxHeight = this._root.style.maxHeight;
    probe.innerHTML = this._expandedHtml;
    document.body.appendChild(probe);
    const height = Math.round(probe.getBoundingClientRect().height);
    probe.remove();
    return height || rect.height;
  }

  _capturePointer(pointerId) {
    try {
      this._root?.setPointerCapture?.(pointerId);
    } catch {
      // Some browsers throw if the pointer is already released.
    }
  }

  _onPointerDown(ev) {
    if (ev.button !== 0 || this.hidden) return;
    this._suppressClick = false;
    const resize = ev.target?.closest?.("[data-pw-resize]");
    const drag = ev.target?.closest?.("[data-pw-drag]");
    if (!resize && !drag) return;
    if (!resize && ev.target?.closest?.("[data-pw-action]") && !ev.target?.closest?.(".cts-pw-pill")) return;

    const rect = this._currentRect();
    if (!rect) return;
    ev.preventDefault();
    this._endDrag();
    this._drag = {
      mode: resize ? "resize" : "move",
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      origin: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: this._dragHeight(rect),
      },
      moved: false,
    };
    // Capturing the pointer on the root retargets the following click to the root,
    // which would swallow clicks on the collapsed bar. Wait until a real drag starts
    // and track the pointer on the document until then.
    const target = this._root?.ownerDocument ?? this._root;
    const move = (moveEv) => this._onPointerMove(moveEv);
    const up = (upEv) => this._onPointerUp(upEv);
    target?.addEventListener("pointermove", move, true);
    target?.addEventListener("pointerup", up, true);
    target?.addEventListener("pointercancel", up, true);
    this._drag.unbind = () => {
      target?.removeEventListener("pointermove", move, true);
      target?.removeEventListener("pointerup", up, true);
      target?.removeEventListener("pointercancel", up, true);
    };
    if (resize) this._capturePointer(ev.pointerId);
  }

  _endDrag() {
    this._drag?.unbind?.();
    this._drag = null;
  }

  _onPointerMove(ev) {
    const drag = this._drag;
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const dx = ev.clientX - drag.startX;
    const dy = ev.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      this._capturePointer(drag.pointerId);
    }
    this._suppressClick = true;
    if (drag.mode === "resize") {
      this._saveLayout({
        left: drag.origin.left,
        top: drag.origin.top,
        width: drag.origin.width + dx,
        height: drag.origin.height + dy,
      });
    } else {
      this._saveLayout({
        left: drag.origin.left + dx,
        top: drag.origin.top + dy,
        width: drag.origin.width,
        height: drag.origin.height,
      });
    }
    this._applyPlacedLayout();
  }

  _onPointerUp(ev) {
    const drag = this._drag;
    if (drag && ev.pointerId !== drag.pointerId) return;
    this._endDrag();
    if (drag?.moved) {
      this._suppressClick = true;
      // A click is not guaranteed after a drag, so drop the suppression if none arrives.
      setTimeout(() => {
        if (!this._drag) this._suppressClick = false;
      }, 0);
    }
  }

  async _onClick(ev) {
    if (this._suppressClick) {
      this._suppressClick = false;
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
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
    const refreshIfFaction = (item) => {
      if (item?.type === "faction") refresh();
    };
    Hooks.on("createItem", refreshIfFaction);
    Hooks.on("deleteItem", refreshIfFaction);
    Hooks.on("updateItem", refreshIfFaction);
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
