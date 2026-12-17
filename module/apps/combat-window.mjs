/**
 * CTS DND 3.5 — Combat Window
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
  resolveIncomingDamage,
  tokenDistanceFt,
} from "../helpers/combat-resolution.mjs";
import {
  evaluateNat1Sequence,
  evaluateNat20Sequence,
} from "../helpers/crit-fumble.mjs";
import { concealmentNote } from "../helpers/lighting.mjs";
import { detectFlanking } from "../hooks/token-combat.mjs";
import { applyDamageToTarget, undoDamageOnTarget } from "../utils/combat-damage.mjs";
import {
  applyAutoKill,
  drawCritFumbleEffect,
  endActorTurnIfActive,
  getCritFumbleSettings,
  renderEffectHtml,
} from "../utils/crit-fumble-effects.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

function _resolveDefaultAttacker() {
  const controlled = canvas?.tokens?.controlled ?? [];
  const owned = controlled.find((t) => t?.actor?.isOwner) ?? controlled[0];
  if (owned?.actor) return { actor: owned.actor, token: owned };
  if (game.user?.character) {
    const tok = game.user.character.getActiveTokens?.()?.[0] ?? null;
    return { actor: game.user.character, token: tok };
  }
  return { actor: null, token: null };
}

function _resolveDefaultTarget(attackerTokenId = null) {
  const targets = [...(game.user?.targets ?? [])];
  if (!targets.length) return null;
  return targets.find((t) => t.id !== attackerTokenId) ?? targets[0];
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
      autoApplyDamage: true,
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
    if (attacker && target) return `${base}: ${attacker.name} vs ${target.name}`;
    if (attacker) return `${base}: ${attacker.name}`;
    return base;
  }

  /**
   * Open or update the Combat Window.
   * @param {{ attacker?: Actor, attackerToken?: Token, targetToken?: Token, focus?: boolean }} [opts]
   * @returns {CombatWindow | null}
   */
  static open({ attacker = null, attackerToken = null, targetToken = null, focus = true } = {}) {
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
    return Boolean(detectFlanking(attackerActor));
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
    const attackerHealth = describeHealthState(attackerHp.value, attackerHp.max);
    const attackerTemp =
      Math.max(0, Math.floor(Number(attackerHp.temp) || 0)) +
      Math.max(0, Math.floor(Number(attackerHp.tempSourcesSum) || 0));
    const attackerNonlethal = Math.max(0, Math.floor(Number(attackerHp.nonlethal) || 0));
    const reachFt = Math.max(5, Math.floor(Number(attacker.system?.traits?.reachFt) || 5));
    const cannotAttack = Boolean(
      attacker.system?.attributes?.conditionFlags?.cannotAttack ||
        attacker.system?.attributes?.round?.cannotAttack,
    );

    const gridSize = canvas?.grid?.size || 100;
    const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
    const distanceFt = attackerToken && targetToken ? tokenDistanceFt(attackerToken, targetToken, gridSize, gridDist) : null;

    const autoFlanking = Boolean(targetToken && detectFlanking(attacker));
    const flanking = this.state.flankingOverride !== null ? Boolean(this.state.flankingOverride) : autoFlanking;

    let targetView = null;
    if (target && targetToken) {
      const tHp = target.system?.attributes?.hp || {};
      const tHealth = describeHealthState(tHp.value, tHp.max);
      const tTemp =
        Math.max(0, Math.floor(Number(tHp.temp) || 0)) +
        Math.max(0, Math.floor(Number(tHp.tempSourcesSum) || 0));
      const tNonlethal = Math.max(0, Math.floor(Number(tHp.nonlethal) || 0));
      const exact = _canSeeExactStats(target);
      const def = getTargetDefense(target.system, { acMode: this.state.acMode });
      targetView = {
        tokenId: targetToken.id,
        name: targetToken.name || target.name,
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
      };
    }

    const tempAttack = Math.floor(Number(this.state.tempAttack) || 0);
    const tempDamage = Math.floor(Number(this.state.tempDamage) || 0);
    const attacks = collectAvailableAttacks(attacker).map((atk) => {
      const sheetFlanking = (atk.notes || []).some((n) => String(n).includes("Flanking"));
      const flankBonus = !atk.mode.isRanged && flanking && !sheetFlanking ? 2 : 0;
      const totalModShift = tempAttack + flankBonus;
      const adjustedBonuses = atk.attackBonuses.map((b) => b + totalModShift);
      const outOfReach =
        !atk.mode.isRanged && distanceFt !== null && distanceFt > reachFt;
      const effectiveDamage = composeDamageFormula(atk.damageFormula, tempDamage, 1);

      return {
        ...atk,
        adjustedLabel: adjustedBonuses.map(formatSigned).join("/"),
        adjustedPrimaryLabel: formatSigned(adjustedBonuses[0]),
        hasShift: totalModShift !== 0 || tempDamage !== 0,
        effectiveDamage,
        outOfReach,
        reachFt,
        notesText: (atk.notes || []).join(" · "),
      };
    });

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
      },
      target: targetView,
      hasTarget: Boolean(targetView),
      distanceFt,
      hasDistance: distanceFt !== null,
      flanking,
      autoFlanking,
      targetChoices: this._getTargetChoices(attackerToken?.id ?? null),
      attacks,
      lightingNote,
      state: {
        ...this.state,
        tempAttack,
        tempDamage,
      },
      history: this.history,
      hasHistory: this.history.length > 0,
    });
  }

  /** @override */
  render(force = false, options = {}) {
    this._bindHooks();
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
      } else if (!targeted && token?.id === this.targetTokenId) {
        this.targetTokenId = _resolveDefaultTarget(this.attackerTokenId)?.id ?? null;
        this.state.flankingOverride = null;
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
      softRender();
    });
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
      this.render(false);
    });

    html.on("change", ".cts-cw-flanking", (ev) => {
      this.state.flankingOverride = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.on("change", ".cts-cw-auto-apply", (ev) => {
      this.state.autoApplyDamage = Boolean(ev.currentTarget.checked);
    });

    html.on("click", ".cts-cw-roll-attack", async (ev) => {
      ev.preventDefault();
      if (this._rolling) return;
      const attackId = ev.currentTarget.dataset.attackId;
      const full = ev.currentTarget.dataset.full === "true";
      await this._executeAttack(attackId, full);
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

  async _executeAttack(attackId, fullAttack = false) {
    this._rolling = true;
    try {
      const attacker = await this._getAttackerActor();
      if (!attacker) return;
      if (!attacker.isOwner && !game.user?.isGM) {
        ui.notifications.warn("You do not have permission to roll attacks for this actor.");
        return;
      }

      const attacks = collectAvailableAttacks(attacker);
      const attack = attacks.find((a) => a.id === attackId);
      if (!attack) return;

      const attackerToken = this._getAttackerToken();
      const attackerName = attackerToken?.name || attacker.name;
      const targetToken = this._getTargetToken();
      const target = targetToken?.actor ?? null;
      const targetName = targetToken?.name || target?.name || "";
      const targetExact = _canSeeExactStats(target);

      const bonuses = fullAttack ? attack.attackBonuses : [attack.attackBonuses[0]];
      const tempAttack = Math.floor(Number(this.state.tempAttack) || 0);
      const tempDamage = Math.floor(Number(this.state.tempDamage) || 0);
      const flanking = this._isFlanking(attacker);
      const sheetFlanking = (attack.notes || []).some((n) => String(n).includes("Flanking"));
      const flankBonus = !attack.mode.isRanged && flanking && !sheetFlanking ? 2 : 0;

      const defense = target
        ? getTargetDefense(target.system, {
            isRanged: attack.mode.isRanged,
            isTouch: attack.mode.isTouch,
            acMode: this.state.acMode,
          })
        : null;

      const rolls = [];
      const chatLines = [];
      const rollData = attacker.getRollData?.() ?? {};
      const cfSettings = getCritFumbleSettings();
      let fumbleEndedTurn = false;
      let ammoLeft = attack.quantity;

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

        const bonus = bonuses[i] + tempAttack + flankBonus;
        const atkFormula = `1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`;
        const atkRoll = new foundry.dice.Roll(atkFormula, rollData);
        await atkRoll.evaluate();
        rolls.push(atkRoll);

        const natural = atkRoll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;

        let concealmentRollVal = null;
        if (defense?.concealment > 0) {
          const cRoll = new foundry.dice.Roll("1d100");
          await cRoll.evaluate();
          rolls.push(cRoll);
          concealmentRollVal = cRoll.total;
        }

        const evalRes = evaluateAttackRoll({
          total: atkRoll.total,
          natural,
          targetAc: defense ? defense.ac : null,
          threat: attack.threat,
          critImmune: defense?.critImmune ?? false,
          concealmentPct: defense?.concealment ?? 0,
          concealmentRoll: concealmentRollVal,
        });

        let confirmedCrit = false;
        let autoKilled = false;
        let swingFumbled = false;
        const extraChatHtml = [];
        const notes = [];
        if (flankBonus) notes.push("Flanking +2");
        if (tempAttack) notes.push(`Mod ${formatSigned(tempAttack)}`);
        if (defense?.concealment > 0 && concealmentRollVal != null) {
          notes.push(`Concealment ${defense.concealment}%: rolled ${concealmentRollVal}`);
        }

        if (cfSettings.enabled && evalRes.hit && evalRes.isNat20) {
          if (defense?.critImmune) {
            notes.push("Target is immune to critical hits");
          } else {
            let negated = false;
            if (defense?.fortification > 0) {
              const fortRoll = new foundry.dice.Roll("1d100");
              await fortRoll.evaluate();
              rolls.push(fortRoll);
              if (fortRoll.total <= defense.fortification) {
                negated = true;
                notes.push(`Fortification ${defense.fortification}% negated crit (${fortRoll.total})`);
              } else {
                notes.push(`Fortification ${defense.fortification}% bypassed (${fortRoll.total})`);
              }
            }
            if (!negated) {
              confirmedCrit = true;
              const confirmRoll = new foundry.dice.Roll(atkFormula, rollData);
              await confirmRoll.evaluate();
              rolls.push(confirmRoll);
              const confNat = confirmRoll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;

              let thirdNat = null;
              if (confNat === 20) {
                notes.push(`Confirm: ${confirmRoll.total} (Nat 20!)`);
                const thirdRoll = new foundry.dice.Roll("1d20");
                await thirdRoll.evaluate();
                rolls.push(thirdRoll);
                thirdNat = thirdRoll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? thirdRoll.total;
                notes.push(`3rd die: ${thirdNat}`);
              }

              const seq = evaluateNat20Sequence({
                confirmNatural: confNat,
                confirmTotal: confirmRoll.total,
                targetAc: defense ? defense.ac : null,
                thirdNatural: thirdNat,
              });

              if (seq.autoKill) {
                autoKilled = true;
                let killNote = "";
                if (target && cfSettings.autoApplyKill) {
                  const killRes = await applyAutoKill(target, targetToken);
                  killNote = killRes.ok
                    ? ` ${_escapeHtml(targetName)} is slain (HP set to −10).`
                    : ` (${_escapeHtml(killRes.error || "Apply kill manually.")})`;
                } else if (target) {
                  killNote = ` ${_escapeHtml(targetName)} is slain!`;
                }
                notes.push("TRIPLE NAT 20 — AUTO-KILL!");
                extraChatHtml.push(`<div class="cts-cf-banner cts-cf-banner--kill">TRIPLE NATURAL 20 — AUTO-KILL!${killNote}</div>`);
              } else if (seq.drawEffect) {
                if (confNat !== 20) notes.push(`Confirm: ${confirmRoll.total} (hit — crit effect)`);
                else notes.push("2nd Nat 20 confirms — crit effect");
                const effect = await drawCritFumbleEffect("crit");
                if (effect?.roll) rolls.push(effect.roll);
                if (effect) extraChatHtml.push(await renderEffectHtml("crit", effect));
              } else if (seq.needsManualConfirm) {
                notes.push(`Confirm: ${confirmRoll.total} (draw crit effect if hits)`);
                extraChatHtml.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="crit">Draw Critical Effect</button>`);
              } else {
                notes.push(`Confirm: ${confirmRoll.total} (missed — crit ×${attack.multiplier}, no extra effect)`);
              }
            }
          }
        } else if (cfSettings.enabled && evalRes.isNat1 && evalRes.missReason === "fumble") {
          swingFumbled = true;
          fumbleEndedTurn = true;
          const confirmRoll = new foundry.dice.Roll(atkFormula, rollData);
          await confirmRoll.evaluate();
          rolls.push(confirmRoll);
          const seq = evaluateNat1Sequence({
            confirmTotal: confirmRoll.total,
            targetAc: defense ? defense.ac : null,
          });
          if (seq.drawEffect) {
            notes.push(`Fumble check: ${confirmRoll.total} (below AC — fumble effect)`);
            const effect = await drawCritFumbleEffect("fumble");
            if (effect?.roll) rolls.push(effect.roll);
            if (effect) extraChatHtml.push(await renderEffectHtml("fumble", effect));
          } else if (seq.needsManualConfirm) {
            notes.push(`Fumble check: ${confirmRoll.total} (draw fumble effect if below AC)`);
            extraChatHtml.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="fumble">Draw Fumble Effect</button>`);
          } else {
            notes.push(`Fumble check: ${confirmRoll.total} (saved — no extra effect)`);
          }
          const remaining = bonuses.length - i - 1;
          const lostNote = remaining > 0 ? ` (${remaining} remaining attack${remaining === 1 ? "" : "s"} lost)` : "";
          notes.push(`Lost turn${lostNote}`);
          extraChatHtml.push(`<div class="cts-cf-banner cts-cf-banner--fumble">You lose your turn!${lostNote}</div>`);
        } else if (evalRes.isThreat) {
          let negated = false;
          if (defense?.fortification > 0) {
            const fortRoll = new foundry.dice.Roll("1d100");
            await fortRoll.evaluate();
            rolls.push(fortRoll);
            if (fortRoll.total <= defense.fortification) {
              negated = true;
              notes.push(`Fortification ${defense.fortification}% negated crit (${fortRoll.total})`);
            } else {
              notes.push(`Fortification ${defense.fortification}% bypassed (${fortRoll.total})`);
            }
          }
          if (!negated) {
            const confirmRoll = new foundry.dice.Roll(atkFormula, rollData);
            await confirmRoll.evaluate();
            rolls.push(confirmRoll);
            const confNat = confirmRoll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;
            if (defense) {
              confirmedCrit = confNat !== 1 && (confNat === 20 || confirmRoll.total >= defense.ac);
              notes.push(
                `Crit confirm: ${confirmRoll.total}${confirmedCrit ? ` (confirmed ×${attack.multiplier})` : " (not confirmed)"}`,
              );
            } else {
              notes.push(`Crit confirm: ${confirmRoll.total} (×${attack.multiplier} if hits)`);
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
        let applyResult = null;
        const dmgMult = confirmedCrit ? attack.multiplier : 1;

        if (evalRes.hit && !autoKilled) {
          const dmgFormula = composeDamageFormula(attack.damageFormula, tempDamage, dmgMult);
          if (dmgFormula && dmgFormula !== "0") {
            try {
              const dmgRoll = new foundry.dice.Roll(dmgFormula, rollData);
              await dmgRoll.evaluate();
              rolls.push(dmgRoll);
              if (defense) {
                const mitigated = resolveIncomingDamage({
                  rawAmount: dmgRoll.total,
                  damageType: attack.damageType,
                  derived: attack.derived,
                  targetDefense: defense,
                });
                finalDamage = mitigated.finalAmount;
                for (const mn of mitigated.notes) notes.push(mn);
              } else {
                finalDamage = Math.max(0, Math.floor(Number(dmgRoll.total) || 0));
              }
              const typeStr = attack.damageType ? ` ${attack.damageType}` : "";
              const nlStr = attack.nonlethal ? " nonlethal" : "";
              damageSummary = `${finalDamage}${typeStr}${nlStr}`;
            } catch (err) {
              console.warn("CTS DND 3.5 | Combat damage roll failed", err);
              notes.push(`Damage formula error (${dmgFormula})`);
            }
          }

          if (target && finalDamage > 0 && this.state.autoApplyDamage) {
            applyResult = await applyDamageToTarget(target, {
              amount: finalDamage,
              nonlethal: attack.nonlethal,
              sourceActorName: attacker.name,
              attackName: attack.name,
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
            outcomeLabel = `CRIT ×${attack.multiplier}`;
          } else if (evalRes.isNat20) {
            outcomeClass = "hit";
            outcomeLabel = "NAT 20 HIT";
          } else {
            outcomeClass = "hit";
            outcomeLabel = target ? "HIT" : "ROLLED";
          }
        } else if (evalRes.missReason === "fumble") {
          outcomeClass = "fumble";
          outcomeLabel = swingFumbled ? "FUMBLE (LOST TURN)" : "NAT 1 MISS";
        } else if (evalRes.missReason === "concealment") {
          outcomeClass = "miss";
          outcomeLabel = "CONCEALED";
        }

        const acText = defense ? (targetExact ? ` vs ${defense.ac} ${defense.acLabel}` : ` vs ${defense.acLabel}`) : "";
        const swingPrefix = bonuses.length > 1 ? `#${i + 1} ` : "";

        this._pushHistory({
          id: foundry.utils.randomID(),
          attackName: attack.name,
          swingLabel: bonuses.length > 1 ? `#${i + 1}` : "",
          targetName: targetName || "No target",
          targetTokenId: targetToken?.id ?? null,
          targetActorUuid: target?.uuid ?? null,
          rollTotal: atkRoll.total,
          natural,
          bonusLabel: formatSigned(bonus),
          acText,
          outcomeClass,
          outcomeLabel,
          damage: finalDamage,
          damageSummary,
          nonlethal: attack.nonlethal,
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
          multiplier: attack.multiplier,
          swingFumbled,
          missReason: evalRes.missReason,
          damageSummary,
          rollTotal: atkRoll.total,
        });
        const appliedNote = applyResult?.ok ? " · damage applied" : "";
        const noteChat = notes.length ? ` · ${notes.join("; ")}` : "";
        chatLines.push(
          `<p class="cts-chat-narrative">${swingPrefix ? `<strong>${swingPrefix}</strong>` : ""}${_escapeHtml(sentence)}</p>` +
            `<p class="notes"><strong>${outcomeLabel}</strong> — <strong>${atkRoll.total}</strong> (d20: ${natural}, ${formatSigned(bonus)})${_escapeHtml(acText)}${_escapeHtml(appliedNote)}${_escapeHtml(noteChat)}</p>`,
        );
        for (const block of extraChatHtml) chatLines.push(block);

        if (swingFumbled || autoKilled) break;
      }

      const speaker = foundry.documents.BaseChatMessage.getSpeaker({ actor: attacker, token: attackerToken?.document ?? attackerToken });
      const rollMode = game.settings.get("core", "rollMode");
      const flavor = targetName
        ? `${attackerName} attacks ${targetName} with ${attack.name}${fullAttack ? " (Full Attack)" : ""}`
        : `${attackerName} attacks with ${attack.name}${fullAttack ? " (Full Attack)" : ""}`;

      await foundry.documents.BaseChatMessage.create({
        speaker,
        rollMode,
        rolls,
        flavor,
        content: `<div class="cts-dnd-35 chat-card">${chatLines.join("")}</div>`,
      });

      if (fumbleEndedTurn && cfSettings.autoEndTurn) {
        await endActorTurnIfActive(attacker);
      }
    } finally {
      this._rolling = false;
      this.render(false);
    }
  }

  async _applyHistoryEntry(entryId) {
    const entry = this.history.find((e) => e.id === entryId);
    if (!entry || entry.applied || !entry.targetActorUuid) return;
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
    });
    if (res.ok) {
      entry.applied = true;
      entry.undone = false;
      entry.canApply = false;
      entry.canUndo = Boolean(res.undoState);
      entry.undoState = res.undoState ?? null;
    } else {
      ui.notifications.warn(res.error || "Could not apply damage.");
    }
    this.render(false);
  }

  async _undoHistoryEntry(entryId) {
    const entry = this.history.find((e) => e.id === entryId);
    if (!entry || !entry.applied || !entry.undoState || !entry.targetActorUuid) return;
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
    this.render(false);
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
    let autoOpen = true;
    try {
      autoOpen = game.settings.get("cts-dnd-35", "openCombatWindowOnTarget") !== false;
    } catch {
      autoOpen = true;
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
