/**
 * CTS 3.5e SRD — Docked Combat Bar
 * A compact, touch-friendly action bar anchored at the bottom of the viewport:
 * - Active actor portrait + HP bar (tap to open sheet) + recenter button
 * - Target chip (tap to arm Target Mode, clear, or open a quick token picker)
 * - Attack / Cast buttons (opening CombatWindow / SpellcastingWindow)
 * - 3.5e action economy pips (STD / MOV / SWF / AoO)
 * - Roll Initiative / End Turn button during combat
 * - Collapsible to a floating pill
 */

import { isCombatantForAttacker, tokenDistanceFt } from "../helpers/combat-resolution.mjs";
import { isActorLootable } from "../helpers/loot.mjs";
import { shouldShowCombatBar } from "../helpers/touch.mjs";
import { getVisibleCreatureName } from "../hooks/monster-knowledge.mjs";
import {
  isTargetModeActive,
  isTouchModeEnabled,
  onTargetModeChange,
  setTargetMode,
  toggleTargetMode,
  toggleTokenTarget,
} from "../hooks/touch-interactions.mjs";
import { isActorMerchant } from "../utils/merchant-trade.mjs";
import { CombatWindow, resolveDefaultAttacker, resolveDefaultTarget } from "./combat-window.mjs";
import { SpellcastingWindow } from "./spellcasting-window.mjs";

const ROOT_ID = "cts-combat-bar-root";
const TEMPLATE_PATH = "systems/cts-dnd-35/templates/apps/combat-bar.hbs";
const COLLAPSE_STORAGE_KEY = "cts-dnd-35.combatBarCollapsed";

function _localize(key, fallback) {
  const val = game.i18n?.localize?.(key);
  return val && val !== key ? val : fallback;
}

function _readCollapsed() {
  try {
    return globalThis.localStorage?.getItem(COLLAPSE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function _writeCollapsed(val) {
  try {
    globalThis.localStorage?.setItem(COLLAPSE_STORAGE_KEY, val ? "1" : "0");
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
}

function _getVisibilitySetting() {
  try {
    return String(game.settings.get("cts-dnd-35", "combatBarVisibility") || "always");
  } catch {
    return "always";
  }
}

function _actorHasSpells(actor) {
  if (!actor) return false;
  for (const item of actor.items ?? []) {
    if (item.type === "spell") return true;
  }
  const spells = actor.system?.spells;
  if (spells && typeof spells === "object") {
    for (const val of Object.values(spells)) {
      if (val && typeof val === "object" && (Number(val.max) > 0 || Number(val.value) > 0)) {
        return true;
      }
    }
  }
  if (Number(actor.system?.attributes?.powerPoints?.max) > 0) return true;
  return false;
}

function _formatDistance(fromToken, toToken) {
  if (!fromToken || !toToken || fromToken.id === toToken.id) return "";
  const gridSize = canvas?.grid?.size || 100;
  const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
  const dist = tokenDistanceFt(fromToken, toToken, gridSize, gridDist);
  if (!Number.isFinite(dist)) return "";
  const units = canvas?.scene?.grid?.units || "ft";
  return `${Math.round(dist)} ${units}`;
}

function _buildTargetCandidates(attackerToken) {
  const placeables = canvas?.tokens?.placeables ?? [];
  const combat = game.combat;
  const combatantTokenIds = new Set(
    Array.from(combat?.combatants ?? []).map((c) => c.tokenId).filter(Boolean),
  );
  const hostile = globalThis.CONST?.TOKEN_DISPOSITIONS?.HOSTILE ?? -1;
  const gridSize = canvas?.grid?.size || 100;
  const gridDist = Number(canvas?.scene?.grid?.distance) || 5;

  const rows = [];
  for (const tok of placeables) {
    if (!tok?.visible || !tok.actor) continue;
    if (attackerToken && tok.id === attackerToken.id) continue;
    if (isActorLootable(tok.actor) || isActorMerchant(tok.actor)) continue;
    const isEnemy = (tok.document?.disposition ?? 0) === hostile;
    const inCombat = combatantTokenIds.has(tok.id);
    const targeted = Boolean(game.user?.targets?.has?.(tok) || tok.targeted?.has?.(game.user));
    const dist = attackerToken ? tokenDistanceFt(attackerToken, tok, gridSize, gridDist) : null;
    const units = canvas?.scene?.grid?.units || "ft";
    rows.push({
      id: tok.id,
      name: getVisibleCreatureName(tok.actor, { token: tok.document ?? tok }) || tok.name || tok.actor.name || "Token",
      img: tok.document?.texture?.src || tok.actor.img || "icons/svg/mystery-man.svg",
      isEnemy,
      inCombat,
      targeted,
      dist: Number.isFinite(dist) ? dist : Number.POSITIVE_INFINITY,
      distanceLabel: Number.isFinite(dist) ? `${Math.round(dist)} ${units}` : "",
    });
  }

  rows.sort((a, b) => {
    if (a.targeted !== b.targeted) return a.targeted ? -1 : 1;
    if (a.inCombat !== b.inCombat) return a.inCombat ? -1 : 1;
    if (a.isEnemy !== b.isEnemy) return a.isEnemy ? -1 : 1;
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.name.localeCompare(b.name);
  });
  return rows;
}

function _buildTurnState(actor, token) {
  const combat = game.combat;
  if (!combat) return { hasCombat: false, isAttackersTurn: false };

  const combatant = actor
    ? Array.from(combat.combatants ?? []).find((c) =>
        isCombatantForAttacker(c, {
          actorId: actor.id ?? null,
          actorUuid: actor.uuid ?? null,
          tokenId: token?.id ?? null,
        }),
      )
    : null;

  const needsInitiative = Boolean(
    combatant && !Number.isFinite(combatant.initiative) && (combatant.isOwner || game.user?.isGM),
  );

  if (needsInitiative) {
    return {
      hasCombat: true,
      needsInitiative: true,
      combatantId: combatant.id,
      isAttackersTurn: false,
      canEndTurn: false,
    };
  }

  if (!combat.started || !combat.combatant) {
    return { hasCombat: true, isAttackersTurn: false, canEndTurn: false, statusLabel: "" };
  }

  const current = combat.combatant;
  const currentName =
    (current.actor && current.token
      ? getVisibleCreatureName(current.actor, { token: current.token })
      : null) ||
    current.name ||
    current.actor?.name ||
    "Combatant";
  const isAttackersTurn = Boolean(
    actor &&
      isCombatantForAttacker(current, {
        actorId: actor.id ?? null,
        actorUuid: actor.uuid ?? null,
        tokenId: token?.id ?? null,
      }),
  );
  const isGM = Boolean(game.user?.isGM);
  const canEndTurn = Boolean(isGM || (isAttackersTurn && (current.isOwner || actor?.isOwner)));
  const buttonLabel =
    isGM && !isAttackersTurn
      ? _localize("CTSDND35.CombatBar.NextTurn", "Next Turn")
      : _localize("CTSDND35.CombatWindow.EndTurn", "End Turn");
  const buttonTitle =
    isGM && !isAttackersTurn
      ? game.i18n.format("CTSDND35.CombatWindow.EndTurnOf", { name: currentName })
      : buttonLabel;
  const statusLabel = `R${combat.round || 1}: ${currentName}`;

  return {
    hasCombat: true,
    isAttackersTurn,
    canEndTurn,
    buttonLabel,
    buttonTitle,
    statusLabel,
  };
}

class CombatBarController {
  constructor() {
    this.collapsed = _readCollapsed();
    this.pickerOpen = false;
    this._root = null;
    this._renderQueued = false;
    this._renderSeq = 0;
    this._hooksRegistered = false;
    this._onDocumentPointerDown = this._handleDocumentPointerDown.bind(this);
  }

  _ensureRoot() {
    if (typeof document === "undefined" || !document.body) return null;
    if (this._root && document.body.contains(this._root)) return this._root;
    let el = document.getElementById(ROOT_ID);
    if (!el) {
      el = document.createElement("div");
      el.id = ROOT_ID;
      el.className = "cts-combat-bar-root";
      document.body.appendChild(el);
    }
    if (!el.dataset.ctsBound) {
      el.dataset.ctsBound = "1";
      el.addEventListener("click", (ev) => this._onClick(ev));
    }
    this._root = el;
    return el;
  }

  _handleDocumentPointerDown(ev) {
    if (!this.pickerOpen || !this._root) return;
    if (!this._root.contains(ev.target)) {
      this.pickerOpen = false;
      this.refresh();
    }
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

  _resolveActorAndToken() {
    const def = resolveDefaultAttacker();
    if (def.actor) return def;
    // Fallback for GM: active combatant if nothing is controlled.
    const active = game.combat?.started ? game.combat.combatant : null;
    if (active?.actor && (game.user?.isGM || active.isOwner)) {
      const tok = active.tokenId ? canvas?.tokens?.get?.(active.tokenId) ?? null : null;
      return { actor: active.actor, token: tok };
    }
    return { actor: null, token: null };
  }

  async render() {
    const root = this._ensureRoot();
    if (!root) return;

    const visible = shouldShowCombatBar({
      visibility: _getVisibilitySetting(),
      hasCombat: Boolean(game.combat),
      isTouch: isTouchModeEnabled(),
      isReady: Boolean(game.ready),
    });

    if (!visible) {
      this.pickerOpen = false;
      root.innerHTML = "";
      return;
    }

    const { actor, token } = this._resolveActorAndToken();
    const targetToken = resolveDefaultTarget(token?.id ?? null, { allowSelf: false });
    const targetActor = targetToken?.actor ?? null;

    let actorCtx = null;
    let actionsCtx = null;
    if (actor) {
      const hp = actor.system?.attributes?.hp ?? {};
      const val = Math.floor(Number(hp.value) || 0);
      const max = Math.max(0, Math.floor(Number(hp.max) || 0));
      const temp = Math.max(0, Math.floor(Number(hp.temp) || 0));
      const hpPct = max > 0 ? Math.max(0, Math.min(100, Math.round((val / max) * 100))) : 0;
      const hpLabel = max > 0 ? `${val}/${max}${temp > 0 ? ` +${temp}` : ""}` : `${val}`;
      actorCtx = {
        name: actor.name || "Actor",
        img: token?.document?.texture?.src || actor.img || "icons/svg/mystery-man.svg",
        hpPct,
        hpLabel,
        hpLow: max > 0 && hpPct <= 25,
        hasToken: Boolean(token?.center),
        hasSpells: _actorHasSpells(actor),
      };

      if (actor.isOwner || game.user?.isGM) {
        const combatState = actor.system?.attributes?.combat ?? {};
        const aoo = actor.system?.attributes?.aoo ?? {};
        const pool = Math.max(0, Math.floor(Number(aoo.pool) || 0));
        const spent = Math.max(0, Math.floor(Number(combatState.aooSpent ?? aoo.spent) || 0));
        const remaining = Math.max(0, pool - spent);
        actionsCtx = {
          standard: combatState.standardLeft !== false,
          move: combatState.moveLeft !== false,
          swift: combatState.swiftLeft !== false,
          showAoo: pool > 0,
          aooLabel: pool > 1 ? `${remaining}/${pool}` : `${remaining}`,
          aooDepleted: pool > 0 && remaining <= 0,
        };
      }
    }

    const targetCtx =
      targetToken && targetActor
        ? {
            id: targetToken.id,
            name:
              getVisibleCreatureName(targetActor, { token: targetToken.document ?? targetToken }) ||
              targetToken.name ||
              targetActor.name ||
              "Target",
            img: targetToken.document?.texture?.src || targetActor.img || "icons/svg/mystery-man.svg",
            distanceLabel: _formatDistance(token, targetToken),
          }
        : null;

    const context = {
      visible: true,
      collapsed: this.collapsed,
      targetMode: isTargetModeActive(),
      pickerOpen: this.pickerOpen && !this.collapsed,
      actor: actorCtx,
      target: targetCtx,
      actions: actionsCtx,
      turn: _buildTurnState(actor, token),
      targetCandidates: this.pickerOpen && !this.collapsed ? _buildTargetCandidates(token) : [],
    };

    const seq = ++this._renderSeq;
    const renderTpl =
      foundry?.applications?.handlebars?.renderTemplate ?? globalThis.renderTemplate;
    if (typeof renderTpl !== "function") return;
    const html = await renderTpl(TEMPLATE_PATH, context);
    if (seq !== this._renderSeq) return;
    root.innerHTML = html;
  }

  async _onClick(ev) {
    const btn = ev.target?.closest?.("[data-cb-action]");
    if (!btn || btn.disabled) return;
    ev.preventDefault();
    ev.stopPropagation();

    const action = btn.dataset.cbAction;
    if (action === "collapse") {
      this.collapsed = true;
      this.pickerOpen = false;
      setTargetMode(false);
      _writeCollapsed(true);
      this.refresh();
      return;
    }
    if (action === "expand") {
      this.collapsed = false;
      _writeCollapsed(false);
      this.refresh();
      return;
    }
    if (action === "toggle-target-mode") {
      this.pickerOpen = false;
      toggleTargetMode();
      return;
    }
    if (action === "toggle-picker") {
      this.pickerOpen = !this.pickerOpen;
      if (this.pickerOpen) setTargetMode(false);
      this.refresh();
      return;
    }
    if (action === "close-picker") {
      this.pickerOpen = false;
      this.refresh();
      return;
    }
    if (action === "clear-target") {
      for (const tok of [...(game.user?.targets ?? [])]) {
        tok.setTarget?.(false, { user: game.user, releaseOthers: false, groupSelection: false });
      }
      this.refresh();
      return;
    }
    if (action === "pick-target") {
      const tokId = btn.dataset.tokenId;
      const tok = tokId ? canvas?.tokens?.get?.(tokId) ?? null : null;
      if (tok) toggleTokenTarget(tok, { releaseOthers: !ev.shiftKey });
      this.pickerOpen = false;
      this.refresh();
      return;
    }

    const { actor, token } = this._resolveActorAndToken();
    if (!actor) return;

    if (action === "open-sheet") {
      actor.sheet?.render(true);
      return;
    }
    if (action === "center-token") {
      if (token?.center && canvas?.animatePan) {
        if ((token.isOwner || game.user?.isGM) && !token.controlled) {
          token.control?.({ releaseOthers: true });
        }
        canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 250 });
      }
      return;
    }
    if (action === "open-combat") {
      const target = resolveDefaultTarget(token?.id ?? null, { allowSelf: false });
      CombatWindow.open({ attacker: actor, attackerToken: token, targetToken: target ?? undefined, focus: true });
      return;
    }
    if (action === "open-spells") {
      const target = resolveDefaultTarget(token?.id ?? null, { allowSelf: true });
      SpellcastingWindow.open({ caster: actor, casterToken: token, targetToken: target ?? undefined, focus: true });
      return;
    }
    if (action === "toggle-pip") {
      if (!actor.isOwner && !game.user?.isGM) return;
      const pip = btn.dataset.pip;
      if (!["standardLeft", "moveLeft", "swiftLeft"].includes(pip)) return;
      const cur = actor.system?.attributes?.combat?.[pip] !== false;
      await actor.update({ [`system.attributes.combat.${pip}`]: !cur });
      return;
    }
    if (action === "cycle-aoo") {
      if (!actor.isOwner && !game.user?.isGM) return;
      const pool = Math.max(1, Math.floor(Number(actor.system?.attributes?.aoo?.pool) || 1));
      const spent = Math.max(0, Math.floor(Number(actor.system?.attributes?.combat?.aooSpent) || 0));
      const next = spent >= pool ? 0 : spent + 1;
      await actor.update({ "system.attributes.combat.aooSpent": next });
      return;
    }
    if (action === "roll-init") {
      const combat = game.combat;
      const turn = _buildTurnState(actor, token);
      if (combat && turn.combatantId) {
        try {
          await combat.rollInitiative([turn.combatantId]);
        } catch (err) {
          console.error("CTS 3.5e SRD | Initiative roll failed from Combat Bar.", err);
          ui.notifications?.error("Could not roll initiative.");
        }
      }
      return;
    }
    if (action === "end-turn") {
      const combat = game.combat;
      const turn = _buildTurnState(actor, token);
      if (combat?.started && turn.canEndTurn) {
        try {
          await combat.nextTurn();
        } catch (err) {
          console.warn("CTS 3.5e SRD | Could not end turn from Combat Bar.", err);
          ui.notifications?.warn("Could not advance the combat turn.");
        }
      }
    }
  }

  registerHooks() {
    if (this._hooksRegistered) return;
    this._hooksRegistered = true;

    const refresh = () => this.refresh();
    for (const hook of [
      "controlToken",
      "targetToken",
      "canvasReady",
      "createToken",
      "deleteToken",
      "updateCombat",
      "createCombat",
      "deleteCombat",
      "createCombatant",
      "deleteCombatant",
      "updateCombatant",
    ]) {
      Hooks.on(hook, refresh);
    }

    Hooks.on("canvasTearDown", () => {
      this.pickerOpen = false;
      refresh();
    });

    Hooks.on("updateActor", (updatedActor) => {
      const { actor } = this._resolveActorAndToken();
      const target = resolveDefaultTarget(null, { allowSelf: true });
      if (
        (actor && (actor.id === updatedActor?.id || actor.uuid === updatedActor?.uuid)) ||
        (target?.actor && (target.actor.id === updatedActor?.id || target.actor.uuid === updatedActor?.uuid)) ||
        this.pickerOpen
      ) {
        refresh();
      }
    });

    Hooks.on("updateToken", (doc, changes) => {
      if (
        changes?.x !== undefined ||
        changes?.y !== undefined ||
        changes?.hidden !== undefined ||
        changes?.name !== undefined ||
        changes?.disposition !== undefined
      ) {
        refresh();
      }
    });

    onTargetModeChange(refresh);

    if (typeof document !== "undefined") {
      document.addEventListener("pointerdown", this._onDocumentPointerDown, true);
    }
  }
}

export const CombatBar = new CombatBarController();

export function registerCombatBarHooks() {
  CombatBar.registerHooks();
}
