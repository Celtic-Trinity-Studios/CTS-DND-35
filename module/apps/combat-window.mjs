/**
 * CTS 3.5e SRD — Combat Window
 * Shows the attacker vs. selected target, lists every available attack, rolls attacks/damage
 * (with hit check, crit confirmation, DR, energy resistance, concealment), and deals damage on hit.
 */

import {
  collectAvailableAttacks,
  composeDamageFormula,
  describeHealthState,
  evaluateAttackRoll,
  formatCombatChatSentence,
  formatSigned,
  getTargetDefense,
  isAttackOutOfReach,
  isCombatantForAttacker,
  parseManualRollValue,
  resolveActorReachFt,
  tokenDistanceFt,
  weaponDamageFormula,
} from "../helpers/combat-resolution.mjs";
import { combinedDamageType, describeExtraRows, extraRowPart, extraRowsFor, hitDamage, rollMissChance } from "../helpers/combat-attack-mods.mjs";
import { canBeFlanked } from "../helpers/combat-traits.mjs";
import { emitRulesEvent } from "../helpers/rules-shared.mjs";
import { afterLateDamage, beginAttack, blockHit, fortificationBlocks, lateFollowUp, liveMatchup } from "../utils/combat-actions.mjs";
import { combatMenu } from "../utils/combat-menu.mjs";
import {
  damagePartsForAttack,
  describeDamageRoll,
  resolveAttackDamage,
} from "../helpers/damage-breakdown.mjs";
import { CTSDND35 } from "../helpers/config.mjs";
import {
  evaluateNat1Sequence,
  evaluateNat20Sequence,
} from "../helpers/crit-fumble.mjs";
import { concealmentNote } from "../helpers/lighting.mjs";
import { detectFlanking } from "../hooks/token-combat.mjs";
import {
  applyWindowSneak,
  sneakAttackEligibility,
  sneakDiceForActor,
} from "../helpers/sneak-attack.mjs";
import { formatCreatureNameHtml, getVisibleCreatureName } from "../hooks/monster-knowledge.mjs";
import { peekKnowledgeDevotionBonus, resolveKnowledgeDevotion } from "../helpers/knowledge-devotion.mjs";
import { healingBlastEffect } from "../helpers/special-classes.mjs";
import { appendWarlockAttacks } from "../helpers/warlock-blast.mjs";
import {
  GRAPPLE_ACTIONS,
  MANEUVER_ACTIONS,
  maneuverActionsFor,
  buildManeuverRoll,
  maneuverTargetInfo,
  postManeuverChat,
} from "../helpers/combat-maneuvers.mjs";
import { syncActorClassGrants } from "../helpers/class-grants.mjs";
import { applyDamageToTarget, applyHealingToTarget, undoDamageOnTarget } from "../utils/combat-damage.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import {
  applyAutoKill,
  applyBuiltinCritFumbleEffect,
  drawCritFumbleEffect,
  endActorTurnIfActive,
  getCritFumbleSettings,
  renderEffectHtml,
} from "../utils/crit-fumble-effects.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export function resolveDefaultAttacker() {
  const controlled = canvas?.tokens?.controlled ?? [];
  const owned = controlled.find((t) => t?.actor?.isOwner) ?? controlled[0];
  if (owned?.actor) return { actor: owned.actor, token: owned };
  if (game.user?.character) {
    const tok = game.user.character.getActiveTokens?.()?.[0] ?? null;
    return { actor: game.user.character, token: tok };
  }
  return { actor: null, token: null };
}

export function resolveDefaultTarget(attackerTokenId = null, { allowSelf = false } = {}) {
  const targets = [...(game.user?.targets ?? [])];
  if (!targets.length) return null;
  if (!allowSelf) return targets.find((t) => t.id !== attackerTokenId) ?? null;
  return targets[0];
}

/**
 * Resolve a target token for canvas hotkeys (A / C):
 * prefers the user's currently targeted token, falling back to the hovered token.
 */
export function resolveHotkeyTarget(attackerTokenId = null, { allowSelf = false } = {}) {
  const targeted = resolveDefaultTarget(attackerTokenId, { allowSelf });
  if (targeted?.actor) return targeted;
  const hovered = canvas?.tokens?.hover ?? null;
  if (!hovered?.actor) return null;
  if (!allowSelf && attackerTokenId && hovered.id === attackerTokenId) return null;
  if (!hovered.visible && !game.user?.isGM) return null;
  return hovered;
}

function _resolveDefaultAttacker() {
  return resolveDefaultAttacker();
}

function _resolveDefaultTarget(attackerTokenId = null) {
  return resolveDefaultTarget(attackerTokenId, { allowSelf: false });
}

function _canSeeExactStats(actor) {
  if (!actor) return false;
  if (game.user?.isGM) return true;
  if (actor.isOwner) return true;
  const observer = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
  return Boolean(actor.testUserPermission?.(game.user, observer));
}

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class CombatWindow extends BaseApplication {
  /** @type {CombatWindow | null} */
  static _instance = null;

  constructor(options = {}) {
    super(options);
    this.attackerActorUuid = null;
    this.attackerTokenId = null;
    this.targetTokenId = null;
    this.state = {
      tempAttack: 0,
      tempDamage: 0,
      acMode: "auto",
      flankingOverride: null, // null = follow auto-detect
      sneakAttackOverride: null, // null = follow eligibility
      autoApplyDamage: true,
      manualRolls: false,
      manualD20: "",
      manualConfirm: "",
      manualDamage: "",
      manualClearAfter: true,
    };
    /** @type {Array<object>} */
    this.history = [];
    this._hooksBound = false;
    this._boundHooks = [];
    this._rolling = false;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-combat-window",
      classes: ["cts-dnd-35", "cts-combat-window"],
      template: "systems/cts-dnd-35/templates/apps/combat-window.hbs",
      title: "Combat",
      width: 640,
      height: "auto",
      resizable: true,
      scrollY: [".cts-cw-body"],
    });
  }

  /** @override */
  get title() {
    const attacker = this._getAttackerActorSync();
    const target = this._getTargetToken();
    const base = game.i18n.localize("CTSDND35.CombatWindow.Title");
    if (attacker && target) {
      const targetLabel = getVisibleCreatureName(target.actor, { token: target.document ?? target }) || target.name;
      return `${base}: ${attacker.name} vs ${targetLabel}`;
    }
    if (attacker) return `${base}: ${attacker.name}`;
    return base;
  }

  /**
   * Open or update the Combat Window.
   * @param {{ attacker?: Actor, attackerToken?: Token, targetToken?: Token, focus?: boolean }} [opts]
   * @returns {CombatWindow | null}
   */
  static async open({ attacker = null, attackerToken = null, targetToken = undefined, focus = true } = {}) {
    let resolvedActor = attacker;
    let resolvedToken = attackerToken;

    if (!resolvedActor && resolvedToken?.actor) {
      resolvedActor = resolvedToken.actor;
    }
    if (!resolvedActor) {
      const def = _resolveDefaultAttacker();
      resolvedActor = def.actor;
      resolvedToken = resolvedToken ?? def.token;
    } else if (!resolvedToken) {
      resolvedToken = resolvedActor.getActiveTokens?.()?.[0] ?? null;
    }

    if (!resolvedActor) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.CombatWindow.NoAttacker"));
      return null;
    }

    if (resolvedActor.type === "character" && (resolvedActor.isOwner || game.user?.isGM)) {
      try {
        await syncActorClassGrants(resolvedActor);
        resolvedActor.prepareData?.();
      } catch (err) {
        console.warn("CTS 3.5e SRD | Unable to grant class special attacks for the Combat Window.", err);
      }
    }

    const app = this._instance ?? new CombatWindow();
    this._instance = app;

    const prevAttacker = app.attackerActorUuid;
    const prevTarget = app.targetTokenId;

    app.attackerActorUuid = resolvedActor.uuid;
    app.attackerTokenId = resolvedToken?.id ?? null;

    if (targetToken !== undefined) {
      app.targetTokenId = targetToken?.id ?? null;
    } else if (!app.targetTokenId || !canvas?.tokens?.get?.(app.targetTokenId)) {
      app.targetTokenId = _resolveDefaultTarget(app.attackerTokenId)?.id ?? null;
    }

    if (prevAttacker !== app.attackerActorUuid || prevTarget !== app.targetTokenId) {
      app.state.flankingOverride = null;
      app.state.sneakAttackOverride = null;
    }

    app.render(true, { focus });
    return app;
  }

  _getAttackerToken() {
    if (this.attackerTokenId && canvas?.tokens?.get) {
      const tok = canvas.tokens.get(this.attackerTokenId);
      if (tok) return tok;
    }
    const actor = this._getAttackerActorSync();
    return actor?.getActiveTokens?.()?.[0] ?? null;
  }

  _getAttackerActorSync() {
    if (!this.attackerActorUuid) return null;
    if (typeof fromUuidSync === "function") {
      try {
        const doc = fromUuidSync(this.attackerActorUuid);
        return doc?.documentName === "Token" ? doc.actor : doc;
      } catch {
        /* ignore */
      }
    }
    return game.actors?.get(this.attackerActorUuid) ?? null;
  }

  async _getAttackerActor() {
    const sync = this._getAttackerActorSync();
    if (sync) return sync;
    if (!this.attackerActorUuid) return null;
    try {
      const doc = await fromUuid(this.attackerActorUuid);
      return doc?.documentName === "Token" ? doc.actor : doc;
    } catch {
      return null;
    }
  }

  _getTargetToken() {
    if (!this.targetTokenId || !canvas?.tokens?.get) return null;
    return canvas.tokens.get(this.targetTokenId) ?? null;
  }

  _getTargetChoices(attackerTokenId) {
    const targetedIds = new Set([...(game.user?.targets ?? [])].map((t) => t.id));
    const placeables = [...(canvas?.tokens?.placeables ?? [])].filter(
      (t) => t?.actor && t.id !== attackerTokenId && (t.visible || game.user?.isGM),
    );
    placeables.sort((a, b) => {
      const aT = targetedIds.has(a.id) ? 0 : 1;
      const bT = targetedIds.has(b.id) ? 0 : 1;
      if (aT !== bT) return aT - bT;
      return String(a.name).localeCompare(String(b.name));
    });
    return placeables.map((t) => ({
      id: t.id,
      name: targetedIds.has(t.id) ? `◎ ${t.name} (Targeted)` : t.name,
      selected: t.id === this.targetTokenId,
      isTargeted: targetedIds.has(t.id),
    }));
  }

  _isFlanking(attackerActor) {
    if (this.state.flankingOverride !== null) return Boolean(this.state.flankingOverride);
    if (!attackerActor) return false;
    const targetToken = this._getTargetToken();
    if (targetToken?.actor && !canBeFlanked(targetToken.actor, attackerActor)) return false;
    return Boolean(detectFlanking(attackerActor, this._getAttackerToken(), targetToken));
  }

  _sneakState(attacker, target, { flanking = false, distanceFt = null, isRanged = false } = {}) {
    const sneakDice = sneakDiceForActor(attacker);
    const eligibility = sneakAttackEligibility({
      attacker,
      target,
      attackerToken: this._getAttackerToken(),
      targetToken: this._getTargetToken(),
      flanking,
      distanceFt,
      isRanged,
      acMode: this.state.acMode,
      gridSize: canvas?.grid?.size || 100,
    });
    const sneakCanSelect = Boolean(sneakDice && eligibility.eligible);
    const sneakAttack = sneakCanSelect && (this.state.sneakAttackOverride === null ? true : Boolean(this.state.sneakAttackOverride));
    return {
      sneakDice,
      hasSneakDice: sneakDice > 0,
      sneakEligible: eligibility.eligible,
      sneakCanSelect,
      sneakAttack,
      sneakReason: eligibility.reason,
      eligibility,
    };
  }

  /** @override */
  async getData(options = {}) {
    const context = await super.getData(options);
    const attacker = await this._getAttackerActor();
    const attackerToken = this._getAttackerToken();
    const targetToken = this._getTargetToken();
    const target = targetToken?.actor ?? null;

    if (!attacker) {
      return foundry.utils.mergeObject(context, {
        hasAttacker: false,
        history: this.history,
      });
    }

    const attackerHp = attacker.system?.attributes?.hp || {};
    const attackerNonlethal = Math.max(0, Math.floor(Number(attackerHp.nonlethal) || 0));
    const attackerHealth = describeHealthState(attackerHp.value, attackerHp.max, attackerNonlethal);
    const attackerTemp =
      Math.max(0, Math.floor(Number(attackerHp.temp) || 0)) +
      Math.max(0, Math.floor(Number(attackerHp.tempSourcesSum) || 0));
    const reachFt = resolveActorReachFt(attacker);
    const cannotAttack = Boolean(
      attacker.system?.attributes?.conditionFlags?.cannotAttack ||
        attacker.system?.attributes?.round?.cannotAttack,
    );

    const gridSize = canvas?.grid?.size || 100;
    const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
    const distanceFt = attackerToken && targetToken ? tokenDistanceFt(attackerToken, targetToken, gridSize, gridDist) : null;

    const autoFlanking = Boolean(targetToken && canBeFlanked(target, attacker) && detectFlanking(attacker, attackerToken, targetToken));
    const flanking = this.state.flankingOverride !== null ? Boolean(this.state.flankingOverride) : autoFlanking;
    const sneak = this._sneakState(attacker, target, { flanking, distanceFt });

    const readActiveConditions = (act) => {
      const map = act?.system?.details?.status?.conditions ?? {};
      return CTSDND35.statusConditions
        .filter((c) => map[c.key] === true)
        .map(({ key, label, img, summary }) => ({ key, label, img, summary }));
    };

    let targetView = null;
    if (target && targetToken) {
      const tHp = target.system?.attributes?.hp || {};
      const tNonlethal = Math.max(0, Math.floor(Number(tHp.nonlethal) || 0));
      const tHealth = describeHealthState(tHp.value, tHp.max, tNonlethal);
      const tTemp =
        Math.max(0, Math.floor(Number(tHp.temp) || 0)) +
        Math.max(0, Math.floor(Number(tHp.tempSourcesSum) || 0));
      const exact = _canSeeExactStats(target);
      const def = getTargetDefense(target.system, { acMode: this.state.acMode, attacker, target, distanceFt });
      targetView = {
        tokenId: targetToken.id,
        name: getVisibleCreatureName(target, { token: targetToken.document ?? targetToken }) || targetToken.name || target.name,
        img: targetToken.document?.texture?.src || target.img || "icons/svg/mystery-man.svg",
        hpValue: Math.floor(Number(tHp.value) || 0),
        hpMax: Math.floor(Number(tHp.max) || 0),
        hpTemp: tTemp,
        hpNonlethal: tNonlethal,
        healthPct: tHealth.pct,
        healthLabel: tHealth.label,
        healthClass: tHealth.cssClass,
        showExact: exact,
        acNormal: def.normal,
        acTouch: def.touch,
        acFlat: def.flatFooted,
        concealment: def.concealment,
        critImmune: def.critImmune,
        fortification: def.fortification,
        hasDr: def.dr.some((r) => Math.floor(Number(r?.amount) || 0) > 0),
        conditions: readActiveConditions(target),
      };
    }

    const tempAttack = Math.floor(Number(this.state.tempAttack) || 0);
    const tempDamage = Math.floor(Number(this.state.tempDamage) || 0);
    const knowledgeDevotionBonus = peekKnowledgeDevotionBonus(attacker, target);
    attacker.prepareData?.();
    const attacks = appendWarlockAttacks(attacker, collectAvailableAttacks(attacker, { distanceFt })).map((rawAtk) => {
      const atkSneak = this._sneakState(attacker, target, {
        flanking,
        distanceFt,
        isRanged: Boolean(rawAtk.mode?.isRanged),
      });
      const atk = applyWindowSneak(rawAtk, { sneakOn: atkSneak.sneakAttack, sneakDice: atkSneak.sneakDice });
      const sheetFlanking = (atk.notes || []).some((n) => String(n).includes("Flanking"));
      const hr = getHouseRules();
      const flankAmt = hr.flankingBonus ?? 2;
      const flankBonus = !atk.mode.isRanged && flanking && !sheetFlanking ? flankAmt : 0;
      const matchup = rawAtk.breathWeapon || rawAtk.healingBlast ? { attackMod: 0, damageMod: 0, missChance: 0, notes: [] }
        : liveMatchup(attacker, target, atk, { attackerToken, targetToken, acMode: this.state.acMode, distanceFt });
      const extraText = rawAtk.healingBlast ? "" : describeExtraRows(extraRowsFor(atk.derived, target, { distanceFt, isRanged: Boolean(atk.mode?.isRanged), precisionBlocked: matchup.missChance > 0 }));
      const totalModShift = tempAttack + flankBonus + knowledgeDevotionBonus + matchup.attackMod;
      const adjustedBonuses = atk.attackBonuses.map((b) => b + totalModShift);
      const attackReach = atk.reachFt ?? reachFt;
      const rangeLimit = atk.rangeFt ?? attackReach;
      const outOfReach = isAttackOutOfReach({
        isRanged: Boolean(atk.mode?.isRanged),
        distanceFt,
        reachFt: attackReach,
        rangeFt: atk.rangeFt ?? null,
        minReachFt: atk.minReachFt || 0,
      });
      const effectiveDamage = composeDamageFormula(atk.damageFormula, tempDamage + knowledgeDevotionBonus + matchup.damageMod, 1) + (extraText ? ` ${extraText}` : "");

      return {
        ...atk,
        adjustedLabel: atk.breathWeapon ? (atk.attackLabel || "Breath") : adjustedBonuses.map(formatSigned).join("/"),
        adjustedPrimaryLabel: atk.breathWeapon ? (atk.attackLabel || "Breath") : formatSigned(adjustedBonuses[0]),
        hasShift: totalModShift !== 0 || tempDamage !== 0 || matchup.damageMod !== 0,
        effectiveDamage,
        outOfReach,
        reachFt: rangeLimit,
        rangeFt: atk.rangeFt ?? null,
        notesText: [...(atk.notes || []), ...matchup.notes, ...(matchup.missChance ? [`${matchup.missChance}% miss chance`] : [])].join(" · "),
        special: Boolean(atk.special || atk.warlock || (atk.itemType === "attack" && !atk.isUnarmedFallback)),
      };
    });
    const weaponAttacks = attacks.filter((atk) => !atk.special);
    const specialAttacks = attacks.filter((atk) => atk.special);

    const maneuverOutOfReach = isAttackOutOfReach({
      isRanged: false,
      distanceFt,
      reachFt,
      rangeFt: null,
    });
    const maneuverTarget = maneuverTargetInfo(target, targetToken);
    const maneuvers = maneuverActionsFor(attacker).map((action) => {
      const built = buildManeuverRoll(action.kind, attacker, maneuverTarget);
      const primary = built.rolls?.[0] || {};
      return {
        ...action,
        bonusLabel: formatSigned(primary.bonus || 0),
        notesText: (built.notes || []).slice(0, 2).join(" · "),
        outOfReach: maneuverOutOfReach && !action.kind.startsWith("grapple-"),
      };
    });
    let combatActions = [];
    try {
      combatActions = combatMenu(attacker, { target, inWindow: true }).map(({ run, ...row }) => row);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Combat actions unavailable.", err);
    }

    const scene = attackerToken?.document?.parent || canvas?.scene;
    const lightingNote = concealmentNote(scene?.getFlag?.("cts-dnd-35", "lighting"), attacker.system?.traits?.senses) || "";

    return foundry.utils.mergeObject(context, {
      hasAttacker: true,
      canAttack: Boolean(attacker.isOwner || game.user?.isGM),
      attacker: {
        id: attacker.id,
        name: attackerToken?.name || attacker.name,
        img: attackerToken?.document?.texture?.src || attacker.img || "icons/svg/mystery-man.svg",
        hpValue: Math.floor(Number(attackerHp.value) || 0),
        hpMax: Math.floor(Number(attackerHp.max) || 0),
        hpTemp: attackerTemp,
        hpNonlethal: attackerNonlethal,
        healthPct: attackerHealth.pct,
        healthClass: attackerHealth.cssClass,
        reachFt,
        cannotAttack,
        conditions: readActiveConditions(attacker),
      },
      target: targetView,
      hasTarget: Boolean(targetView),
      distanceFt,
      hasDistance: distanceFt !== null,
      flanking,
      autoFlanking,
      hasSneakDice: sneak.hasSneakDice,
      sneakDice: sneak.sneakDice,
      sneakEligible: sneak.sneakEligible,
      sneakCanSelect: sneak.sneakCanSelect,
      sneakAttack: sneak.sneakAttack,
      sneakReason: sneak.sneakReason,
      targetChoices: this._getTargetChoices(attackerToken?.id ?? null),
      attacks,
      weaponAttacks,
      specialAttacks,
      hasWeaponAttacks: weaponAttacks.length > 0,
      maneuvers,
      combatActions,
      lightingNote,
      state: {
        ...this.state,
        tempAttack,
        tempDamage,
      },
      history: this.history,
      hasHistory: this.history.length > 0,
      turn: this._getTurnState(attacker, attackerToken),
    });
  }

  _getTurnState(attacker, attackerToken) {
    const combat = game.combat;
    const hasActiveCombat = Boolean(combat?.started && combat.combatant);
    const defaultLabel = game.i18n.localize("CTSDND35.CombatWindow.EndTurn");
    if (!hasActiveCombat) {
      const noCombat = game.i18n.localize("CTSDND35.CombatWindow.NoActiveCombat");
      return {
        hasActiveCombat: false,
        isAttackersTurn: false,
        canEndTurn: false,
        statusLabel: noCombat,
        buttonLabel: defaultLabel,
        buttonTitle: noCombat,
      };
    }

    const current = combat.combatant;
    const currentName = current.name || current.actor?.name || "Combatant";
    const isAttackersTurn = isCombatantForAttacker(current, {
      actorId: attacker?.id ?? null,
      actorUuid: attacker?.uuid ?? null,
      tokenId: attackerToken?.id ?? null,
    });
    const isGM = Boolean(game.user?.isGM);
    const canEndTurn = Boolean(isGM || (isAttackersTurn && (current.isOwner || attacker?.isOwner)));
    const statusLabel = game.i18n.format("CTSDND35.CombatWindow.ActiveTurn", {
      round: combat.round || 1,
      name: currentName,
    });
    const buttonLabel =
      isGM && !isAttackersTurn
        ? game.i18n.format("CTSDND35.CombatWindow.EndTurnOf", { name: currentName })
        : defaultLabel;
    const buttonTitle = canEndTurn
      ? buttonLabel
      : game.i18n.localize("CTSDND35.CombatWindow.NotYourTurn");

    return {
      hasActiveCombat: true,
      isAttackersTurn,
      canEndTurn,
      statusLabel,
      buttonLabel,
      buttonTitle,
    };
  }

  /** @override */
  render(force = false, options = {}) {
    if (force || this.rendered) this._bindHooks();
    return super.render(force, options);
  }

  _bindHooks() {
    if (this._hooksBound) return;
    this._hooksBound = true;

    const register = (hook, fn) => {
      Hooks.on(hook, fn);
      this._boundHooks.push([hook, fn]);
    };

    const softRender = () => {
      if (this.rendered) this.render(false);
    };

    register("updateActor", (doc) => {
      const target = this._getTargetToken()?.actor;
      if (doc.uuid === this.attackerActorUuid || (target && doc.uuid === target.uuid)) {
        softRender();
      }
    });

    register("updateItem", (item) => {
      if (item?.actor?.uuid === this.attackerActorUuid) softRender();
    });
    register("createItem", (item) => {
      if (item?.actor?.uuid === this.attackerActorUuid) softRender();
    });
    register("deleteItem", (item) => {
      if (item?.actor?.uuid === this.attackerActorUuid) softRender();
    });

    register("updateToken", (doc) => {
      if (doc.id === this.attackerTokenId || doc.id === this.targetTokenId) {
        softRender();
      }
    });

    register("deleteToken", (doc) => {
      if (doc.id === this.targetTokenId) {
        this.targetTokenId = _resolveDefaultTarget(this.attackerTokenId)?.id ?? null;
        this.state.flankingOverride = null;
        this.state.sneakAttackOverride = null;
        softRender();
      } else if (doc.id === this.attackerTokenId) {
        this.attackerTokenId = null;
        softRender();
      }
    });

    register("targetToken", (user, token, targeted) => {
      if (user?.id !== game.user?.id) return;
      if (targeted && token?.id && token.id !== this.attackerTokenId) {
        this.targetTokenId = token.id;
        this.state.flankingOverride = null;
        this.state.sneakAttackOverride = null;
      } else if (!targeted && token?.id === this.targetTokenId) {
        this.targetTokenId = _resolveDefaultTarget(this.attackerTokenId)?.id ?? null;
        this.state.flankingOverride = null;
        this.state.sneakAttackOverride = null;
      }
      softRender();
    });

    register("controlToken", (token, controlled) => {
      if (!controlled || !token?.actor) return;
      if (!token.actor.isOwner && !game.user?.isGM) return;
      this.attackerActorUuid = token.actor.uuid;
      this.attackerTokenId = token.id;
      if (this.targetTokenId === token.id) {
        this.targetTokenId = _resolveDefaultTarget(token.id)?.id ?? null;
      }
      this.state.flankingOverride = null;
      this.state.sneakAttackOverride = null;
      softRender();
    });

    register("updateCombat", softRender);
    register("createCombat", softRender);
    register("deleteCombat", softRender);
    register("updateCombatant", softRender);
    register("deleteCombatant", softRender);
  }

  /** @override */
  close(options = {}) {
    for (const [hook, fn] of this._boundHooks) {
      Hooks.off(hook, fn);
    }
    this._boundHooks = [];
    this._hooksBound = false;
    if (CombatWindow._instance === this) CombatWindow._instance = null;
    return super.close(options);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.on("change", ".cts-cw-target-select", (ev) => {
      const val = String(ev.currentTarget.value || "");
      this.targetTokenId = val || null;
      this.state.flankingOverride = null;
      this.state.sneakAttackOverride = null;
      this.render(false);
    });

    html.on("change", ".cts-cw-temp-attack", (ev) => {
      this.state.tempAttack = Math.floor(Number(ev.currentTarget.value) || 0);
      this.render(false);
    });

    html.on("change", ".cts-cw-temp-damage", (ev) => {
      this.state.tempDamage = Math.floor(Number(ev.currentTarget.value) || 0);
      this.render(false);
    });

    html.on("change", ".cts-cw-ac-mode", (ev) => {
      this.state.acMode = String(ev.currentTarget.value || "auto");
      this.state.sneakAttackOverride = null;
      this.render(false);
    });

    html.on("change", ".cts-cw-flanking", (ev) => {
      this.state.flankingOverride = Boolean(ev.currentTarget.checked);
      this.state.sneakAttackOverride = null;
      this.render(false);
    });

    html.on("change", ".cts-cw-sneak", (ev) => {
      this.state.sneakAttackOverride = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.on("change", ".cts-cw-auto-apply", (ev) => {
      this.state.autoApplyDamage = Boolean(ev.currentTarget.checked);
    });

    html.on("change", ".cts-cw-manual-rolls", (ev) => {
      this.state.manualRolls = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.on("input", ".cts-cw-manual-d20", (ev) => {
      this.state.manualD20 = String(ev.currentTarget.value ?? "");
    });

    html.on("input", ".cts-cw-manual-damage", (ev) => {
      this.state.manualDamage = String(ev.currentTarget.value ?? "");
    });

    html.on("input", ".cts-cw-manual-confirm", (ev) => {
      this.state.manualConfirm = String(ev.currentTarget.value ?? "");
    });

    html.on("change", ".cts-cw-manual-clear", (ev) => {
      this.state.manualClearAfter = Boolean(ev.currentTarget.checked);
    });

    html.on("click", ".cts-cw-end-turn", async (ev) => {
      ev.preventDefault();
      await this._endTurn();
    });

    html.on("click", ".cts-cw-roll-attack", async (ev) => {
      ev.preventDefault();
      if (this._rolling) return;
      const attackId = ev.currentTarget.dataset.attackId;
      const full = ev.currentTarget.dataset.full === "true";
      await this._executeAttack(attackId, full);
    });

    html.on("click", ".cts-cw-roll-maneuver", async (ev) => {
      ev.preventDefault();
      if (this._rolling) return;
      await this._executeManeuver(ev.currentTarget.dataset.maneuver);
    });

    html.on("click", ".cts-cw-combat-action", async (ev) => {
      ev.preventDefault();
      if (this._rolling) return;
      const attacker = await this._getAttackerActor();
      if (!attacker || (!attacker.isOwner && !game.user?.isGM)) return;
      const row = combatMenu(attacker, { target: this._getTargetToken()?.actor ?? null, inWindow: true }).find((a) => a.id === ev.currentTarget.dataset.combatAction);
      if (!row) return;
      this._rolling = true;
      try {
        await row.run();
      } catch (err) {
        console.error("CTS 3.5e SRD | Combat action failed.", err);
        ui.notifications?.warn(`${row.label} failed: ${err?.message || err}`);
      } finally {
        this._rolling = false;
        if (this.rendered) this.render(false);
      }
    });

    html.on("click", ".cts-cw-apply-entry", async (ev) => {
      ev.preventDefault();
      const entryId = ev.currentTarget.dataset.entryId;
      await this._applyHistoryEntry(entryId);
    });

    html.on("click", ".cts-cw-undo-entry", async (ev) => {
      ev.preventDefault();
      const entryId = ev.currentTarget.dataset.entryId;
      await this._undoHistoryEntry(entryId);
    });

    html.on("click", ".cts-cw-clear-log", (ev) => {
      ev.preventDefault();
      this.history = [];
      this.render(false);
    });
  }

  async _endTurn() {
    const combat = game.combat;
    if (!combat?.started || !combat.combatant) return;
    const attacker = await this._getAttackerActor();
    const attackerToken = this._getAttackerToken();
    const turn = this._getTurnState(attacker, attackerToken);
    if (!turn.canEndTurn) {
      ui.notifications?.warn(turn.buttonTitle);
      return;
    }
    try {
      await combat.nextTurn();
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not end turn from Combat Window.", err);
      ui.notifications?.warn("Could not advance the combat turn.");
    }
  }

  /**
   * Prompt for a manually rolled numeric value when manual rolls mode is enabled and the inline field is blank.
   * @returns {Promise<{ mode: "manual", value: number } | { mode: "roll" } | { mode: "cancel" }>}
   */
  async _promptManualValue({ title, label, hint = "", min = 1, max = 20, allowCancel = false }) {
    const DialogV2 = foundry?.applications?.api?.DialogV2;
    if (!DialogV2?.wait) return { mode: "roll" };

    const maxAttr = Number.isFinite(max) ? `max="${max}"` : "";
    const content = `
      <div class="form-group">
        <label>${_escapeHtml(label)}</label>
        <input type="number" name="value" min="${min}" ${maxAttr} step="1" autofocus />
      </div>
      ${hint ? `<p class="notes">${_escapeHtml(hint)}</p>` : ""}
    `;

    const result = await DialogV2.wait({
      window: { title },
      content,
      buttons: [
        {
          action: "use",
          label: game.i18n.localize("CTSDND35.CombatWindow.ManualPromptUse"),
          icon: "fas fa-check",
          default: true,
          callback: (_event, button, dialog) => {
            const root = dialog?.element ?? button?.form;
            const raw = root?.querySelector?.('input[name="value"]')?.value ?? "";
            const parsed = parseManualRollValue(raw, { min, max });
            if (parsed === null) return { mode: "roll" };
            return { mode: "manual", value: parsed };
          },
        },
        {
          action: "roll",
          label: game.i18n.localize("CTSDND35.CombatWindow.ManualPromptRoll"),
          icon: "fas fa-dice-d20",
          callback: () => ({ mode: "roll" }),
        },
      ],
      rejectClose: false,
    });

    if (result && typeof result === "object" && result.mode) return result;
    return allowCancel ? { mode: "cancel" } : { mode: "roll" };
  }

  async _resolveDieRoll({
    formula,
    rollData = {},
    manualMode = false,
    presetValue = null,
    min = 1,
    max = 20,
    title,
    label,
    hint = "",
    allowCancel = false,
    rolls,
  }) {
    if (manualMode) {
      if (presetValue !== null) {
        return { cancelled: false, manual: true, value: presetValue, roll: null };
      }
      const res = await this._promptManualValue({ title, label, hint, min, max, allowCancel });
      if (res.mode === "cancel") return { cancelled: true, manual: false, value: null, roll: null };
      if (res.mode === "manual") return { cancelled: false, manual: true, value: res.value, roll: null };
    }
    const roll = new foundry.dice.Roll(formula, rollData);
    await roll.evaluate();
    rolls.push(roll);
    return { cancelled: false, manual: false, value: roll.total, roll };
  }

  async _resolveD20({
    bonus = 0,
    rollData = {},
    manualMode = false,
    presetNatural = null,
    title,
    label,
    hint = "",
    allowCancel = false,
    rolls,
  }) {
    const formula = bonus === 0 ? "1d20" : `1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`;
    const res = await this._resolveDieRoll({
      formula,
      rollData,
      manualMode,
      presetValue: presetNatural,
      min: 1,
      max: 20,
      title,
      label,
      hint,
      allowCancel,
      rolls,
    });
    if (res.cancelled) return { cancelled: true, manual: false, natural: 0, total: 0 };
    if (res.manual) {
      return { cancelled: false, manual: true, natural: res.value, total: res.value + bonus };
    }
    const natural = res.roll?.terms?.find((t) => t.faces === 20)?.results?.[0]?.result ?? res.value;
    return { cancelled: false, manual: false, natural, total: res.value };
  }

  async _executeManeuver(kind) {
    this._rolling = true;
    try {
      const attacker = await this._getAttackerActor();
      if (!attacker) return;
      if (!attacker.isOwner && !game.user?.isGM) {
        ui.notifications.warn("You do not have permission to roll attacks for this actor.");
        return;
      }
      const action = [...MANEUVER_ACTIONS, ...GRAPPLE_ACTIONS].find((row) => row.kind === kind);
      if (!action) return;

      const attackerToken = this._getAttackerToken();
      const targetToken = this._getTargetToken();
      const reachFt = resolveActorReachFt(attacker);
      const gridSize = canvas?.grid?.size || 100;
      const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
      const distanceFt =
        attackerToken && targetToken ? tokenDistanceFt(attackerToken, targetToken, gridSize, gridDist) : null;
      if (
        !kind.startsWith("grapple-") &&
        isAttackOutOfReach({
          isRanged: false,
          distanceFt,
          reachFt,
          rangeFt: null,
        })
      ) {
        ui.notifications?.warn(
          game.i18n?.format?.("CTSDND35.CombatWindow.OutOfReach", {
            name: action.label,
            distance: distanceFt,
            reach: reachFt,
          }) || `${action.label} is out of reach (${distanceFt} ft away, reach ${reachFt} ft).`,
        );
        return;
      }

      const result = await postManeuverChat(kind, attacker, {
        targetActor: targetToken?.actor ?? null,
        targetToken,
        speakerToken: attackerToken,
      });
      if (result.cancelled) return;
      const primary = result.rolls?.[0];
      const targetName = targetToken
        ? (getVisibleCreatureName(targetToken.actor, { token: targetToken.document ?? targetToken }) || targetToken.name)
        : "No target";
      this._pushHistory({
        id: foundry.utils.randomID(),
        attackName: result.title,
        swingLabel: "",
        targetName,
        targetTokenId: targetToken?.id ?? null,
        outcomeClass: result.success === false ? "miss" : "hit",
        outcomeLabel: result.success === undefined ? "ROLLED" : result.success ? "SUCCESS" : "FAILED",
        detail: result.summary || (primary ? `${result.title}: ${primary.total}` : result.title),
        damage: 0,
        canApply: false,
        canUndo: false,
        applied: false,
        notesText: result.summary || (result.built?.notes || []).join(" · "),
      });
    } catch (err) {
      console.error("CTS 3.5e SRD | Combat Window maneuver failed.", err);
      ui.notifications?.warn("Could not roll that special attack.");
    } finally {
      this._rolling = false;
      if (this.rendered) this.render(false);
    }
  }

  async _executeAttack(attackId, fullAttack = false) {
    this._rolling = true;
    try {
      const attacker = await this._getAttackerActor();
      if (!attacker) return;
      if (!attacker.isOwner && !game.user?.isGM) {
        ui.notifications.warn("You do not have permission to roll attacks for this actor.");
        return;
      }

      const attackerTokenForRange = this._getAttackerToken();
      const targetTokenForRange = this._getTargetToken();
      const gridSizeForRange = canvas?.grid?.size || 100;
      const gridDistForRange = Number(canvas?.scene?.grid?.distance) || 5;
      const distanceForRange =
        attackerTokenForRange && targetTokenForRange
          ? tokenDistanceFt(attackerTokenForRange, targetTokenForRange, gridSizeForRange, gridDistForRange)
          : null;
      const attacks = appendWarlockAttacks(attacker, collectAvailableAttacks(attacker, { distanceFt: distanceForRange }));
      const rawAttack = attacks.find((a) => a.id === attackId);
      if (!rawAttack) return;
      if (rawAttack.breathWeapon && rawAttack.item) {
        const { castBreathWeapon } = await import("../hooks/breath-weapon-cast.mjs");
        const result = await castBreathWeapon({
          caster: attacker,
          casterToken: this._getAttackerToken(),
          item: rawAttack.item,
          targetToken: this._getTargetToken(),
        });
        if (result.ok) {
          const rendered = (result.lines || []).map((line) => (/^<(div|ul|button)\b/i.test(String(line).trim()) ? line : `<p>${line}</p>`)).join("");
          const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
          await ChatMessageDoc.create({
            speaker: ChatMessageDoc.getSpeaker({ actor: attacker, token: this._getAttackerToken()?.document }),
            rolls: result.rolls || [],
            content: `<div class="cts-dnd-35 chat-card"><h3>${foundry.utils.escapeHTML(rawAttack.item.name)}</h3>${rendered}</div>`,
          });
        }
        return;
      }

      const attackerToken = this._getAttackerToken();
      const attackerName = attackerToken?.name || attacker.name;
      const targetToken = this._getTargetToken();
      const target = targetToken?.actor ?? null;
      const reachFt = resolveActorReachFt(attacker);
      const gridSize = canvas?.grid?.size || 100;
      const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
      const distanceFt =
        attackerToken && targetToken ? tokenDistanceFt(attackerToken, targetToken, gridSize, gridDist) : null;
      const flankingNow = this._isFlanking(attacker);
      const sneakNow = this._sneakState(attacker, target, {
        flanking: flankingNow,
        distanceFt,
        isRanged: Boolean(rawAttack.mode?.isRanged),
      });
      const attack = applyWindowSneak(rawAttack, { sneakOn: sneakNow.sneakAttack, sneakDice: sneakNow.sneakDice });
      if (
        isAttackOutOfReach({
          isRanged: Boolean(attack.mode?.isRanged),
          distanceFt,
          reachFt: attack.reachFt ?? reachFt,
          rangeFt: attack.rangeFt ?? null,
          minReachFt: attack.minReachFt || 0,
        })
      ) {
        const limit = attack.rangeFt ?? attack.reachFt ?? reachFt;
        const warn = attack.rangeFt
          ? `${attack.name} is out of range (${distanceFt} ft away, range ${limit} ft).`
          : game.i18n?.format?.("CTSDND35.CombatWindow.OutOfReach", {
              name: attack.name,
              distance: distanceFt,
              reach: limit,
            }) || `${attack.name} is out of reach (${distanceFt} ft away, reach ${limit} ft).`;
        ui.notifications?.warn(warn);
        return;
      }
      const targetName = targetToken?.name || target?.name || "";
      const visibleTargetName = target ? (getVisibleCreatureName(target, { token: targetToken?.document ?? targetToken }) || targetName) : targetName;
      const targetNameHtml = targetName ? formatCreatureNameHtml(targetName, { actor: target, token: targetToken }) : "";
      const targetExact = _canSeeExactStats(target);

      const bonuses = fullAttack ? attack.attackBonuses : [attack.attackBonuses[0]];
      const tempAttack = Math.floor(Number(this.state.tempAttack) || 0);
      const knowledgeDevotion = await resolveKnowledgeDevotion(attacker, target);
      const knowledgeDevotionBonus = Math.max(0, Math.floor(Number(knowledgeDevotion.bonus) || 0));
      let tempDamage = Math.floor(Number(this.state.tempDamage) || 0) + knowledgeDevotionBonus;
      const flanking = flankingNow;
      const sheetFlanking = (attack.notes || []).some((n) => String(n).includes("Flanking"));
      const hr = getHouseRules();
      const flankAmt = hr.flankingBonus ?? 2;
      const flankBonus = !attack.mode.isRanged && flanking && !sheetFlanking ? flankAmt : 0;

      const matchupOpts = { attackerToken, targetToken, acMode: this.state.acMode, distanceFt };
      const matchup = attack.healingBlast
        ? { defense: target ? getTargetDefense(target.system, { isRanged: attack.mode.isRanged, isTouch: attack.mode.isTouch, acMode: this.state.acMode }) : null, attackMod: 0, damageMod: 0, missChance: 0, notes: [] }
        : liveMatchup(attacker, target, attack, matchupOpts);
      let defense = matchup.defense;
      tempDamage += matchup.damageMod;
      const resolvedEvents = [];

      const rolls = [];
      const chatLines = [];
      const rollData = attacker.getRollData?.() ?? {};
      const cfSettings = getCritFumbleSettings();
      let fumbleEndedTurn = false;
      let ammoLeft = attack.quantity;
      let anyResolved = false;

      const manualMode = Boolean(this.state.manualRolls);
      const presetD20 = manualMode ? parseManualRollValue(this.state.manualD20, { min: 1, max: 20 }) : null;
      const presetConfirm = manualMode ? parseManualRollValue(this.state.manualConfirm, { min: 1, max: 20 }) : null;
      const presetDamage = manualMode ? parseManualRollValue(this.state.manualDamage, { min: 0, max: 999999 }) : null;

      for (let i = 0; i < bonuses.length; i++) {
        if (attack.consumeAmmo && attack.item && ammoLeft <= 0) {
          const ammoSentence = formatCombatChatSentence({
            attackerName,
            targetName,
            weaponName: attack.name,
            outOfAmmo: true,
          });
          chatLines.push(`<p class="cts-chat-narrative">${bonuses.length > 1 ? `<strong>#${i + 1}</strong> ` : ""}${_escapeHtml(ammoSentence)}</p>`);
          this._pushHistory({
            id: foundry.utils.randomID(),
            attackName: attack.name,
            swingLabel: bonuses.length > 1 ? `#${i + 1}` : "",
            targetName,
            targetTokenId: targetToken?.id ?? null,
            outcomeClass: "miss",
            outcomeLabel: "No Ammo",
            detail: "Out of ammunition.",
            damage: 0,
            canApply: false,
            canUndo: false,
            applied: false,
          });
          break;
        }

        if (i === 1 && matchup.feinted) defense = liveMatchup(attacker, target, attack, matchupOpts).defense;
        const bonus = bonuses[i] + tempAttack + flankBonus + knowledgeDevotionBonus + matchup.attackMod;
        const swingTag = bonuses.length > 1 ? ` #${i + 1}` : "";
        const healingBlast = attack.healingBlast === true;
        const atkRes = healingBlast
          ? { cancelled: false, manual: false, natural: 20, total: 20 }
          : await this._resolveD20({
              bonus,
              rollData,
              manualMode,
              presetNatural: i === 0 ? presetD20 : null,
              title: `${attack.name}${swingTag} — Attack Roll`,
              label: `Natural d20 (1–20)`,
              hint: `Attack bonus ${formatSigned(bonus)} will be added automatically.`,
              allowCancel: true,
              rolls,
            });
        if (atkRes.cancelled) break;
        const atkTotal = atkRes.total;
        const natural = atkRes.natural;
        if (!anyResolved) await beginAttack(attacker, target, attack, { full: fullAttack && bonuses.length > 1, attackerToken, targetToken });
        anyResolved = true;

        let concealmentRollVal = null;
        let concealmentManual = false;
        const wouldHit = healingBlast || (natural !== 1 && (defense == null || natural === 20 || atkTotal >= defense.ac));
        const missChance = matchup.missChance || 0;
        let rerolledMiss = false;
        if (!healingBlast && wouldHit && missChance > 0) {
          const cRes = await this._resolveDieRoll({
            formula: "1d100",
            manualMode,
            min: 1,
            max: 100,
            title: `${attack.name}${swingTag} — Concealment`,
            label: `d100 (1–100)`,
            hint: `${missChance}% miss chance (≤ ${missChance} misses).`,
            rolls,
          });
          concealmentRollVal = cRes.value;
          concealmentManual = cRes.manual;
          if (matchup.blindFight && !concealmentManual && concealmentRollVal <= missChance) {
            concealmentRollVal = rollMissChance(missChance).roll;
            rerolledMiss = true;
          }
        }

        const evalRes = healingBlast
          ? { hit: true, isThreat: false, isNat20: false, missReason: null }
          : evaluateAttackRoll({
              total: atkTotal,
              natural,
              targetAc: defense ? defense.ac : null,
              threat: attack.threat,
              critImmune: defense?.critImmune ?? false,
              concealmentPct: missChance,
              concealmentRoll: concealmentRollVal,
            });

        const blockedHit = evalRes.hit && !healingBlast ? await blockHit(target, attack, matchup) : null;
        if (blockedHit) Object.assign(evalRes, { hit: false, isThreat: false, missReason: blockedHit.missReason });

        let confirmedCrit = false;
        let autoKilled = false;
        let swingFumbled = false;
        let critExtraMult = 0;
        let critIgnoreDr = false;
        let critExtraDamage = 0;
        let critExtraDamageLabel = "";
        const drawBtnAttrs =
          `data-cts-cf-attacker-uuid="${_escapeHtml(attacker?.uuid || "")}" ` +
          `data-cts-cf-item-uuid="${_escapeHtml(attack.item?.uuid || "")}" ` +
          `data-cts-cf-base-damage="${_escapeHtml(attack.baseDamageFormula || "")}"`;
        const extraChatHtml = [];
        const notes = [];
        if (atkRes.manual) notes.push("Manual d20");
        if (flankBonus) notes.push(`Flanking +${flankBonus}`);
        notes.push(...matchup.notes);
        if (blockedHit) notes.push(blockedHit.note);
        const feintSpent = i > 0 && matchup.feinted && !sneakNow.eligibility.flanking && !sneakNow.eligibility.inBlindSpot;
        const sneakWanted = Boolean(sneakNow.sneakAttack && attack.sneakDamageFormula && !feintSpent);
        let precisionBlocked = missChance > 0;
        if (evalRes.hit && defense?.fortification > 0 && (sneakWanted || (attack.derived?.extraDamage || []).some((row) => row?.precision))) {
          const fort = fortificationBlocks(defense);
          precisionBlocked = precisionBlocked || fort.blocked;
          notes.push(fort.note);
        }
        const swingAttack = attack.sneakDamageFormula && (!sneakWanted || precisionBlocked) ? applyWindowSneak(attack, { sneakOn: false }) : attack;
        if (sneakWanted && swingAttack.sneakDamageFormula) {
          notes.push(`Sneak attack +${attack.sneakDamageFormula}${sneakNow.sneakReason ? ` (${sneakNow.sneakReason})` : ""}`);
        }
        if (tempAttack) notes.push(`Mod ${formatSigned(tempAttack)}`);
        if (knowledgeDevotion.note) notes.push(knowledgeDevotion.note);
        if (missChance > 0 && concealmentRollVal != null) {
          notes.push(`Concealment ${missChance}%: rolled ${concealmentRollVal}${rerolledMiss ? " (Blind-Fight reroll)" : ""}${concealmentManual ? " (manual)" : ""}`);
        }

        if ((cfSettings.nat20AutoCrit || cfSettings.autoConfirmCrits || cfSettings.critConfirmDrawsTable || cfSettings.triple20AutoKill) && evalRes.hit && evalRes.isNat20) {
          if (defense?.critImmune) {
            notes.push("Target is immune to critical hits");
          } else {
            let negated = false;
            if (defense?.fortification > 0) {
              const fortRes = await this._resolveDieRoll({
                formula: "1d100",
                manualMode,
                min: 1,
                max: 100,
                title: `${attack.name}${swingTag} — Fortification`,
                label: `d100 (1–100)`,
                hint: `Target has ${defense.fortification}% fortification (≤ ${defense.fortification} negates crit).`,
                rolls,
              });
              if (fortRes.value <= defense.fortification) {
                negated = true;
                notes.push(`Fortification ${defense.fortification}% negated crit (${fortRes.value}${fortRes.manual ? ", manual" : ""})`);
              } else {
                notes.push(`Fortification ${defense.fortification}% bypassed (${fortRes.value}${fortRes.manual ? ", manual" : ""})`);
              }
            }
            if (!negated) {
              const runCritTable = async () => {
                const effect = await drawCritFumbleEffect("crit");
                if (effect?.roll) rolls.push(effect.roll);
                if (effect) {
                  const autoRes = await applyBuiltinCritFumbleEffect("crit", effect, {
                    attacker,
                    attackerToken: attacker.getActiveTokens?.()?.[0] ?? null,
                    target,
                    targetToken,
                    item: attack.item ?? null,
                    itemSystem: attack.item?.system ?? { isUnarmedFallback: attack.isUnarmedFallback },
                    itemName: attack.name,
                    derived: attack.derived ?? null,
                    baseDamageFormula: attack.baseDamageFormula || "",
                    attackBonus: bonus,
                    nonlethal: Boolean(attack.nonlethal),
                    applyExtraDamageNow: false,
                  });
                  if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
                  if (autoRes.extraCritMult) critExtraMult += autoRes.extraCritMult;
                  if (autoRes.ignoreDr) critIgnoreDr = true;
                  if (autoRes.extraDamage) {
                    critExtraDamage += autoRes.extraDamage;
                    critExtraDamageLabel = autoRes.extraDamageLabel || "extra";
                  }
                  extraChatHtml.push(await renderEffectHtml("crit", effect, autoRes));
                }
              };

              if (cfSettings.autoConfirmCrits && !cfSettings.triple20AutoKill) {
                confirmedCrit = true;
                notes.push(`Auto-confirmed crit ×${attack.multiplier}`);
                if (cfSettings.critConfirmDrawsTable) await runCritTable();
              } else if (cfSettings.nat20AutoCrit && !cfSettings.critConfirmDrawsTable && !cfSettings.triple20AutoKill) {
                confirmedCrit = true;
                notes.push(`Nat 20 auto-crit ×${attack.multiplier}`);
              } else {
                const confRes = await this._resolveD20({
                  bonus,
                  rollData,
                  manualMode,
                  presetNatural: i === 0 ? presetConfirm : null,
                  title: `${attack.name}${swingTag} — Nat 20 Confirm`,
                  label: `Confirm d20 (1–20)`,
                  hint: `Bonus ${formatSigned(bonus)} will be added automatically.`,
                  rolls,
                });
                const confNat = confRes.natural;
                if (confRes.manual) notes.push("Manual confirm");

                let thirdNat = null;
                if (cfSettings.triple20AutoKill && confNat === 20) {
                  notes.push(`Confirm: ${confRes.total} (Nat 20!)`);
                  const thirdRes = await this._resolveD20({
                    bonus: 0,
                    manualMode,
                    title: `${attack.name}${swingTag} — Triple Nat 20 Check`,
                    label: `3rd d20 (1–20)`,
                    hint: `A 3rd natural 20 triggers auto-kill!`,
                    rolls,
                  });
                  thirdNat = thirdRes.natural;
                  notes.push(`3rd die: ${thirdNat}${thirdRes.manual ? " (manual)" : ""}`);
                }

                const seq = evaluateNat20Sequence({
                  confirmNatural: cfSettings.triple20AutoKill ? confNat : (confNat === 20 ? 19 : confNat),
                  confirmTotal: confRes.total,
                  targetAc: defense ? defense.ac : null,
                  thirdNatural: thirdNat,
                });
                const confHit = confNat !== 1 && (confNat === 20 || (defense ? confRes.total >= defense.ac : false));
                confirmedCrit = Boolean(cfSettings.nat20AutoCrit || cfSettings.autoConfirmCrits || confHit);

                if (cfSettings.triple20AutoKill && seq.autoKill) {
                  autoKilled = true;
                  let killNote = "";
                  if (target) {
                    const killRes = await applyAutoKill(target, targetToken);
                    killNote = killRes.ok
                      ? ` ${_escapeHtml(targetName)} is slain (HP set to −10).`
                      : ` (${_escapeHtml(killRes.error || "Apply kill manually.")})`;
                  }
                  notes.push("TRIPLE NAT 20 — AUTO-KILL!");
                  extraChatHtml.push(`<div class="cts-cf-banner cts-cf-banner--kill">TRIPLE NATURAL 20 — AUTO-KILL!${killNote}</div>`);
                } else if (cfSettings.critConfirmDrawsTable && (confHit || (cfSettings.autoConfirmCrits && confNat !== 1))) {
                  if (confNat !== 20) notes.push(`Confirm: ${confRes.total} (hit — crit effect)`);
                  else notes.push("2nd Nat 20 confirms — crit effect");
                  await runCritTable();
                } else if (cfSettings.critConfirmDrawsTable && !defense && confNat !== 1) {
                  notes.push(`Confirm: ${confRes.total} (draw crit effect if hits)`);
                  extraChatHtml.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="crit" ${drawBtnAttrs}>Draw Critical Effect</button>`);
                } else if (confirmedCrit) {
                  notes.push(`Confirm: ${confRes.total} (crit ×${attack.multiplier})`);
                } else {
                  notes.push(`Confirm: ${confRes.total} (not confirmed)`);
                }
              }
            }
          }
        } else if (cfSettings.nat1Fumble && evalRes.isNat1 && evalRes.missReason === "fumble") {
          swingFumbled = true;
          if (cfSettings.fumbleConfirmDrawsTable) {
            const confRes = await this._resolveD20({
              bonus,
              rollData,
              manualMode,
              presetNatural: i === 0 ? presetConfirm : null,
              title: `${attack.name}${swingTag} — Fumble Check`,
              label: `Fumble confirm d20 (1–20)`,
              hint: `Bonus ${formatSigned(bonus)} will be added automatically.`,
              rolls,
            });
            if (confRes.manual) notes.push("Manual confirm");
            const seq = evaluateNat1Sequence({
              confirmTotal: confRes.total,
              targetAc: defense ? defense.ac : null,
            });
            if (seq.drawEffect) {
              notes.push(`Fumble check: ${confRes.total} (below AC — fumble effect)`);
              const effect = await drawCritFumbleEffect("fumble");
              if (effect?.roll) rolls.push(effect.roll);
              if (effect) {
                const autoRes = await applyBuiltinCritFumbleEffect("fumble", effect, {
                  attacker,
                  attackerToken: attacker.getActiveTokens?.()?.[0] ?? null,
                  target,
                  targetToken,
                  item: attack.item ?? null,
                  itemSystem: attack.item?.system ?? { isUnarmedFallback: attack.isUnarmedFallback },
                  itemName: attack.name,
                  derived: attack.derived ?? null,
                  baseDamageFormula: attack.baseDamageFormula || "",
                  attackBonus: bonus,
                  nonlethal: Boolean(attack.nonlethal),
                });
                if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
                extraChatHtml.push(await renderEffectHtml("fumble", effect, autoRes));
              }
            } else if (seq.needsManualConfirm) {
              notes.push(`Fumble check: ${confRes.total} (draw fumble effect if below AC)`);
              extraChatHtml.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="fumble" ${drawBtnAttrs}>Draw Fumble Effect</button>`);
            } else {
              notes.push(`Fumble check: ${confRes.total} (saved — no extra effect)`);
            }
          }
          if (cfSettings.fumbleLosesTurn) {
            fumbleEndedTurn = true;
            const remaining = bonuses.length - i - 1;
            const lostNote = remaining > 0 ? ` (${remaining} remaining attack${remaining === 1 ? "" : "s"} lost)` : "";
            notes.push(`Lost turn${lostNote}`);
            extraChatHtml.push(`<div class="cts-cf-banner cts-cf-banner--fumble">You lose your turn!${lostNote}</div>`);
          }
        } else if (evalRes.isThreat) {
          let negated = false;
          if (defense?.fortification > 0) {
            const fortRes = await this._resolveDieRoll({
              formula: "1d100",
              manualMode,
              min: 1,
              max: 100,
              title: `${attack.name}${swingTag} — Fortification`,
              label: `d100 (1–100)`,
              hint: `Target has ${defense.fortification}% fortification (≤ ${defense.fortification} negates crit).`,
              rolls,
            });
            if (fortRes.value <= defense.fortification) {
              negated = true;
              notes.push(`Fortification ${defense.fortification}% negated crit (${fortRes.value}${fortRes.manual ? ", manual" : ""})`);
            } else {
              notes.push(`Fortification ${defense.fortification}% bypassed (${fortRes.value}${fortRes.manual ? ", manual" : ""})`);
            }
          }
          if (!negated) {
            if (cfSettings.autoConfirmCrits) {
              confirmedCrit = true;
              notes.push(`Auto-confirmed crit ×${attack.multiplier}`);
            } else {
              const confRes = await this._resolveD20({
                bonus,
                rollData,
                manualMode,
                presetNatural: i === 0 ? presetConfirm : null,
                title: `${attack.name}${swingTag} — Crit Confirm`,
                label: `Confirm d20 (1–20)`,
                hint: `Bonus ${formatSigned(bonus)} will be added automatically.`,
                rolls,
              });
              const confNat = confRes.natural;
              if (confRes.manual) notes.push("Manual confirm");
              if (defense) {
                confirmedCrit = confNat !== 1 && (confNat === 20 || confRes.total >= defense.ac);
                notes.push(
                  `Crit confirm: ${confRes.total}${confirmedCrit ? ` (confirmed ×${attack.multiplier})` : " (not confirmed)"}`,
                );
              } else {
                notes.push(`Crit confirm: ${confRes.total} (×${attack.multiplier} if hits)`);
                if (cfSettings.critConfirmDrawsTable && cfSettings.expandedCritDrawsTable && confNat !== 1) {
                  extraChatHtml.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="crit" ${drawBtnAttrs}>Draw Critical Effect</button>`);
                }
              }
            }
            if (confirmedCrit && cfSettings.critConfirmDrawsTable && cfSettings.expandedCritDrawsTable) {
              const effect = await drawCritFumbleEffect("crit");
              if (effect?.roll) rolls.push(effect.roll);
              if (effect) {
                const autoRes = await applyBuiltinCritFumbleEffect("crit", effect, {
                  attacker,
                  attackerToken: attacker.getActiveTokens?.()?.[0] ?? null,
                  target,
                  targetToken,
                  item: attack.item ?? null,
                  itemSystem: attack.item?.system ?? { isUnarmedFallback: attack.isUnarmedFallback },
                  itemName: attack.name,
                  derived: attack.derived ?? null,
                  baseDamageFormula: attack.baseDamageFormula || "",
                  attackBonus: bonus,
                  nonlethal: Boolean(attack.nonlethal),
                  applyExtraDamageNow: false,
                });
                if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
                if (autoRes.extraCritMult) critExtraMult += autoRes.extraCritMult;
                if (autoRes.ignoreDr) critIgnoreDr = true;
                if (autoRes.extraDamage) {
                  critExtraDamage += autoRes.extraDamage;
                  critExtraDamageLabel = autoRes.extraDamageLabel || "extra";
                }
                extraChatHtml.push(await renderEffectHtml("crit", effect, autoRes));
              }
            }
          }
        } else if (evalRes.hit && natural >= attack.threat && defense?.critImmune) {
          notes.push("Target is immune to critical hits");
        }

        // Consume ammo if configured
        if (attack.consumeAmmo && attack.item && ammoLeft > 0) {
          ammoLeft = Math.max(0, ammoLeft - 1);
          await attack.item.update({ "system.quantity": ammoLeft });
          notes.push(`Ammo left: ${ammoLeft}`);
        }

        let finalDamage = 0;
        let damageSummary = "";
        let damageBreakdown = "";
        let applyResult = null;
        let landedType = attack.damageType || "";
        const dmgMult = confirmedCrit ? attack.multiplier + critExtraMult : 1;

        if (evalRes.hit && !autoKilled) {
          const parts = damagePartsForAttack(swingAttack);
          const extraParts = healingBlast ? [] : extraRowsFor(attack.derived, target, { crit: confirmedCrit, distanceFt, isRanged: Boolean(attack.mode?.isRanged), precisionBlocked })
            .map((row) => extraRowPart(row, attack.derived, attack.damageType || ""));
          const sneakJoin = [...parts.map((part) => part.sneakFormula), ...extraParts.map((part) => part.formula)].filter((formula) => formula && formula !== "0").join(" + ");
          const baseJoin = parts.map((part) => part.formula).filter((formula) => formula && formula !== "0").join(" + ");
          const dmgFormula = weaponDamageFormula(parts.length === 1 ? parts[0].derived : { multiplyAllDice: true }, baseJoin || swingAttack.damageFormula, tempDamage, dmgMult, sneakJoin, cfSettings.critDamageMode);
          if (dmgFormula && dmgFormula !== "0") {
            try {
              const hitHeadline = confirmedCrit ? `CRIT ×${dmgMult}` : target ? "HIT" : "Damage";
              const rolled = await this._rollAttackDamageParts({
                attack,
                parts,
                extraParts,
                tempDamage,
                dmgMult,
                critDamageMode: cfSettings.critDamageMode,
                manualMode,
                presetDamage: i === 0 ? presetDamage : null,
                rollData,
                rolls,
                title: `${attack.name}${swingTag} — ${hitHeadline} Damage`,
                combinedFormula: dmgFormula,
              });
              if (rolled.manual) notes.push("Manual dmg");
              if (critExtraDamage > 0) {
                const anchor = rolled.parts[0] || parts[0] || {};
                rolled.parts.push({
                  key: "crit-extra",
                  label: critExtraDamageLabel || "extra",
                  formula: String(critExtraDamage),
                  detail: `+${critExtraDamage}`,
                  rolled: critExtraDamage,
                  damageType: anchor.damageType || attack.damageType || "",
                  derived: anchor.derived || attack.derived || {},
                  ignoreDr: Boolean(anchor.ignoreDr),
                  group: anchor.group || "weapon",
                });
              }
              if (critIgnoreDr) notes.push("DR ignored");
              const resolvedDamage = resolveAttackDamage({
                parts: rolled.parts,
                targetDefense: attack.healingBlast ? null : defense,
                ignoreDr: critIgnoreDr,
                healing: Boolean(attack.healingBlast),
                nonlethal: Boolean(attack.nonlethal),
              });
              finalDamage = resolvedDamage.finalAmount;
              landedType = combinedDamageType(resolvedDamage.groups, attack.damageType, attack.derived);
              damageSummary = resolvedDamage.summary;
              damageBreakdown = resolvedDamage.breakdown;
            } catch (err) {
              console.warn("CTS 3.5e SRD | Combat damage roll failed", err);
              notes.push(`Damage formula error (${dmgFormula})`);
            }
          }

          if (target && finalDamage > 0 && this.state.autoApplyDamage && attack.healingBlast) {
            const creatureType = target.system?.details?.creatureType || target.system?.traits?.type || "";
            const effect = healingBlastEffect(creatureType);
            if (effect === "none") {
              notes.push(`${attack.name} has no effect`);
            } else if (effect === "damage") {
              applyResult = await applyDamageToTarget(target, {
                amount: finalDamage,
                sourceActorName: attacker.name,
                attackName: attack.name,
              });
              if (!applyResult.ok && applyResult.error) notes.push(`Damage not applied: ${applyResult.error}`);
              else if (applyResult.ok) notes.push("Undead damaged");
            } else {
              applyResult = await applyHealingToTarget(target, { amount: finalDamage });
              if (!applyResult?.ok) {
                notes.push(applyResult?.error || "Healing not applied");
              } else if (applyResult.healed > 0) {
                notes.push(`Healed ${applyResult.healed}`);
              } else if (applyResult.nonlethalRemoved > 0) {
                notes.push(`Removed ${applyResult.nonlethalRemoved} nonlethal`);
              } else {
                notes.push("Already at full HP");
              }
            }
          } else if (target && finalDamage > 0 && this.state.autoApplyDamage) {
            applyResult = await applyDamageToTarget(target, {
              amount: finalDamage,
              nonlethal: attack.nonlethal,
              sourceActorName: attacker.name,
              attackName: attack.name,
              damageType: landedType,
            });
            if (!applyResult.ok && applyResult.error) {
              notes.push(`Damage not applied: ${applyResult.error}`);
            } else if (applyResult.ok) {
              if (applyResult.tempAbsorbed > 0) {
                notes.push(`${applyResult.tempAbsorbed} absorbed by temp HP`);
              }
              if (applyResult.nonlethalAdded > 0) {
                notes.push(`+${applyResult.nonlethalAdded} nonlethal`);
              }
              if (Array.isArray(applyResult.statusAdded) && applyResult.statusAdded.length) {
                notes.push(applyResult.statusAdded.join(", "));
              }
            }
          }
        }

        // Build outcome label
        let outcomeClass = "miss";
        let outcomeLabel = "MISS";
        if (evalRes.hit) {
          if (autoKilled) {
            outcomeClass = "crit";
            outcomeLabel = "AUTO-KILL";
          } else if (confirmedCrit) {
            outcomeClass = "crit";
            outcomeLabel = `CRIT ×${dmgMult}`;
          } else if (evalRes.isNat20) {
            outcomeClass = "hit";
            outcomeLabel = "NAT 20 HIT";
          } else {
            outcomeClass = "hit";
            outcomeLabel = target ? "HIT" : "ROLLED";
          }
        } else if (evalRes.missReason === "fumble") {
          outcomeClass = "fumble";
          outcomeLabel = swingFumbled ? (cfSettings.fumbleLosesTurn ? "FUMBLE (LOST TURN)" : "FUMBLE") : "NAT 1 MISS";
        } else if (evalRes.missReason === "concealment") {
          outcomeClass = "miss";
          outcomeLabel = "CONCEALED";
        } else if (evalRes.missReason === "incorporeal") {
          outcomeLabel = "NO EFFECT";
        } else if (evalRes.missReason === "deflected") {
          outcomeLabel = "DEFLECTED";
        }

        const rawBonus = bonuses[i] + tempAttack;
        if (!healingBlast) {
          const dropped = autoKilled || Boolean(applyResult?.ok && applyResult.previousHp > 0 && applyResult.nextHp <= 0);
          const event = { attacker, target, attack: swingAttack, derived: swingAttack.derived || {}, hit: Boolean(evalRes.hit), crit: confirmedCrit, damage: finalDamage, dropped, bonus: rawBonus, natural, origin: "window" };
          if (matchup.feinted && i === 0) await emitRulesEvent("attackResolved", event);
          else resolvedEvents.push(event);
        }

        const acText = defense ? (targetExact ? ` vs ${defense.ac} ${defense.acLabel}` : ` vs ${defense.acLabel}`) : "";
        const swingPrefix = bonuses.length > 1 ? `#${i + 1} ` : "";

        this._pushHistory({
          id: foundry.utils.randomID(),
          attackName: attack.name,
          swingLabel: bonuses.length > 1 ? `#${i + 1}` : "",
          targetName: visibleTargetName || "No target",
          targetTokenId: targetToken?.id ?? null,
          targetActorUuid: target?.uuid ?? null,
          rollTotal: atkTotal,
          natural,
          bonusLabel: formatSigned(bonus),
          acText,
          outcomeClass,
          outcomeLabel,
          damage: finalDamage,
          damageSummary,
          damageBreakdown,
          nonlethal: attack.nonlethal,
          damageType: landedType,
          followUp: lateFollowUp(attacker, attack, rawBonus),
          notesText: notes.join(" · "),
          applied: Boolean(applyResult?.ok),
          undone: false,
          canApply: Boolean(target && evalRes.hit && finalDamage > 0 && !applyResult?.ok),
          canUndo: Boolean(target && applyResult?.ok && applyResult?.undoState),
          undoState: applyResult?.undoState ?? null,
        });

        const sentence = formatCombatChatSentence({
          attackerName,
          targetName,
          weaponName: attack.name,
          hit: evalRes.hit,
          hasTarget: Boolean(target),
          autoKilled,
          confirmedCrit,
          multiplier: dmgMult,
          swingFumbled,
          missReason: evalRes.missReason,
          damageSummary,
          rollTotal: atkTotal,
        });
        const appliedNote = applyResult?.ok ? " · damage applied" : "";
        const breakdownChat = damageBreakdown ? ` · ${_escapeHtml(damageBreakdown)}` : "";
        const noteChat = notes.length ? ` · ${notes.join("; ")}` : "";
        const rollNote = healingBlast
          ? "automatic hit"
          : `<strong>${atkTotal}</strong> (d20: ${natural}, ${formatSigned(bonus)})${_escapeHtml(acText)}`;
        chatLines.push(
          `<p class="cts-chat-narrative">${swingPrefix ? `<strong>${swingPrefix}</strong>` : ""}${_escapeHtml(sentence)}</p>` +
            `<p class="notes"><strong>${outcomeLabel}</strong> — ${rollNote}${breakdownChat}${_escapeHtml(appliedNote)}${_escapeHtml(noteChat)}</p>`,
        );
        for (const block of extraChatHtml) chatLines.push(block);

        if (swingFumbled || autoKilled) break;
      }

      if (!anyResolved && !chatLines.length) return;

      if (manualMode && this.state.manualClearAfter) {
        this.state.manualD20 = "";
        this.state.manualConfirm = "";
        this.state.manualDamage = "";
      }

      const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
      const speaker = ChatMessageDoc.getSpeaker({ actor: attacker, token: attackerToken?.document ?? attackerToken });
      const flavor = targetName
        ? `${_escapeHtml(attackerName)} attacks ${targetNameHtml} with ${_escapeHtml(attack.name)}${fullAttack ? " (Full Attack)" : ""}`
        : `${_escapeHtml(attackerName)} attacks with ${_escapeHtml(attack.name)}${fullAttack ? " (Full Attack)" : ""}`;

      const messageData = {
        speaker,
        rolls,
        flavor,
        content: `<div class="cts-dnd-35 chat-card">${chatLines.join("")}</div>`,
      };
      let messageMode;
      try {
        messageMode = game.settings.get("core", "messageMode");
      } catch {
        try {
          messageMode = game.settings.get("core", "rollMode");
        } catch {
          messageMode = undefined;
        }
      }
      if (typeof ChatMessageDoc.applyMode === "function") {
        ChatMessageDoc.applyMode(messageData, messageMode);
      } else if (typeof ChatMessageDoc.applyRollMode === "function" && messageMode) {
        ChatMessageDoc.applyRollMode(messageData, messageMode);
      }

      try {
        await ChatMessageDoc.create(messageData, messageMode ? { messageMode } : undefined);
      } catch (err) {
        console.error("CTS 3.5e SRD | Could not post attack combat log to chat.", err);
        ui.notifications?.warn("Could not post the combat log entry to chat.");
      }

      for (const event of resolvedEvents) await emitRulesEvent("attackResolved", event);

      if (fumbleEndedTurn && cfSettings.autoEndTurn) {
        await endActorTurnIfActive(attacker);
      }
    } finally {
      this._rolling = false;
      if (this.rendered) this.render(false);
    }
  }

  async _applyHistoryEntry(entryId) {
    const entry = this.history.find((e) => e.id === entryId);
    if (!entry || entry._pending || entry.applied || !entry.targetActorUuid) return;
    entry._pending = true;
    try {
      const doc = await fromUuid(entry.targetActorUuid);
      const target = doc?.documentName === "Token" ? doc.actor : doc;
      if (!target) {
        ui.notifications.warn("Target actor could not be found.");
        return;
      }
      const res = await applyDamageToTarget(target, {
        amount: entry.damage,
        nonlethal: entry.nonlethal,
        attackName: entry.attackName,
        damageType: entry.damageType || "",
      });
      if (res.ok) {
        if (entry.followUp) await afterLateDamage(entry.followUp, target, res);
        entry.applied = true;
        entry.undone = false;
        entry.canApply = false;
        entry.canUndo = Boolean(res.undoState);
        entry.undoState = res.undoState ?? null;
        if (Array.isArray(res.statusAdded) && res.statusAdded.length) {
          const extra = res.statusAdded.join(", ");
          entry.notesText = entry.notesText ? `${entry.notesText} · ${extra}` : extra;
        }
      } else {
        ui.notifications.warn(res.error || "Could not apply damage.");
      }
    } finally {
      entry._pending = false;
      if (this.rendered) this.render(false);
    }
  }

  async _undoHistoryEntry(entryId) {
    const entry = this.history.find((e) => e.id === entryId);
    if (!entry || entry._pending || !entry.applied || !entry.undoState || !entry.targetActorUuid) return;
    entry._pending = true;
    try {
      const doc = await fromUuid(entry.targetActorUuid);
      const target = doc?.documentName === "Token" ? doc.actor : doc;
      if (!target) {
        ui.notifications.warn("Target actor could not be found.");
        return;
      }
      const res = await undoDamageOnTarget(target, entry.undoState);
      if (res.ok) {
        entry.applied = false;
        entry.undone = true;
        entry.canApply = true;
        entry.canUndo = false;
        entry.undoState = null;
      } else {
        ui.notifications.warn(res.error || "Could not undo damage.");
      }
    } finally {
      entry._pending = false;
      if (this.rendered) this.render(false);
    }
  }

  /**
   * Roll each damage part separately so the log can show dice, sneak attack, and mixed sources.
   * Manual entry stays one total, then DR and resistances still apply to that total.
   */
  async _rollAttackDamageParts({
    attack,
    parts,
    extraParts = [],
    tempDamage = 0,
    dmgMult = 1,
    critDamageMode = "standard",
    manualMode = false,
    presetDamage = null,
    rollData = {},
    rolls,
    title,
    combinedFormula,
  }) {
    if (manualMode) {
      const dmgRes = await this._resolveDieRoll({
        formula: combinedFormula,
        rollData,
        manualMode,
        presetValue: presetDamage,
        min: 0,
        max: 999999,
        title,
        label: `Total damage rolled (${combinedFormula})`,
        hint: `Enter total rolled damage. DR and resistances still apply.`,
        rolls,
      });
      return {
        manual: Boolean(dmgRes.manual),
        parts: [{
          key: "manual",
          label: "",
          formula: combinedFormula,
          detail: describeDamageRoll(dmgRes.roll, { formula: combinedFormula, total: dmgRes.value, manual: dmgRes.manual }),
          rolled: Math.max(0, Math.floor(Number(dmgRes.value) || 0)),
          damageType: attack.damageType || "",
          derived: attack.derived || {},
          ignoreDr: Boolean(attack.derived?.ignoreDr),
          group: "manual",
        }],
      };
    }

    const rolledParts = [];
    let first = true;
    for (const part of parts) {
      const bonus = first ? tempDamage : 0;
      const isMain = first;
      first = false;
      const formula = weaponDamageFormula(part.derived || {}, part.formula, bonus, dmgMult, "", critDamageMode);
      if (formula && formula !== "0") {
        const roll = new foundry.dice.Roll(formula, rollData);
        await roll.evaluate();
        rolls.push(roll);
        rolledParts.push({
          ...part,
          formula,
          detail: describeDamageRoll(roll, { formula, total: roll.total }),
          rolled: isMain && !attack.healingBlast ? hitDamage(roll.total, formula, part.derived || {}) : Math.max(0, Math.floor(Number(roll.total) || 0)),
        });
      }
      if (part.sneakFormula && part.sneakFormula !== "0") {
        const sneakRoll = new foundry.dice.Roll(part.sneakFormula, rollData);
        await sneakRoll.evaluate();
        rolls.push(sneakRoll);
        rolledParts.push({
          key: "sneak",
          label: "Sneak attack",
          formula: part.sneakFormula,
          detail: describeDamageRoll(sneakRoll, { formula: part.sneakFormula, total: sneakRoll.total }),
          rolled: Math.max(0, Math.floor(Number(sneakRoll.total) || 0)),
          damageType: part.damageType || "",
          derived: part.derived || {},
          ignoreDr: Boolean(part.ignoreDr),
          group: part.group || "weapon",
        });
      }
    }
    for (const part of extraParts) {
      try {
        const roll = new foundry.dice.Roll(part.formula, rollData);
        await roll.evaluate();
        rolls.push(roll);
        rolledParts.push({ ...part, detail: describeDamageRoll(roll, { formula: part.formula, total: roll.total }), rolled: Math.max(0, Math.floor(Number(roll.total) || 0)) });
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Extra damage "${part.formula}" failed`, err);
      }
    }
    return { manual: false, parts: rolledParts };
  }

  _pushHistory(entry) {
    this.history.unshift(entry);
    if (this.history.length > 12) this.history.length = 12;
  }
}

/**
 * Register Token HUD button and optional auto-open-on-target hook for the Combat Window.
 */
export function registerCombatWindowHooks() {
  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    if (!token?.actor) return;
    if (!token.actor.isOwner && !game.user?.isGM) return;

    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-combat-window")) return;

    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control-icon cts-hud-combat-window";
    btn.title = game.i18n.localize("CTSDND35.CombatWindow.OpenHud");
    btn.setAttribute("data-tooltip", btn.title);
    btn.innerHTML = `<i class="fas fa-swords"></i>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      CombatWindow.open({ attackerToken: token, attacker: token.actor });
    });
    col.appendChild(btn);
  });

  Hooks.on("targetToken", (user, token, targeted) => {
    if (!targeted || !token?.actor) return;
    if (user?.id !== game.user?.id) return;
    let autoOpen = false;
    try {
      autoOpen = game.settings.get("cts-dnd-35", "openCombatWindowOnTarget") === true;
    } catch {
      autoOpen = false;
    }
    if (!autoOpen) return;

    const controlled = canvas?.tokens?.controlled ?? [];
    const owned = controlled.find((t) => t?.actor?.isOwner || (game.user?.isGM && t?.actor));
    const attackerToken = owned && owned.id !== token.id ? owned : null;
    const attacker = attackerToken?.actor ?? (game.user?.character && game.user.character.uuid !== token.actor.uuid ? game.user.character : null);
    if (!attacker) return;
    if (attackerToken?.id === token.id) return;

    CombatWindow.open({ attacker, attackerToken, targetToken: token, focus: false });
  });
}
