/**
 * CTS 3.5e SRD — Combat & Combatant Documents
 * Ensures initiative always resolves with a valid 3.5e SRD formula, applies
 * 3.5e SRD tie-breaking, and offers XP distribution when ending an encounter.
 */

import {
  buildInitiativeFormula,
  classifyCombatant,
  compareCombatants,
} from "../helpers/combat-xp.mjs";
import { findNextActiveTurn, isCombatantTurnSkipped } from "../helpers/combat-resolution.mjs";
import { firstAwareIndex, sitsOutSurprise } from "../helpers/combat-flow.mjs";
import { buildHouseRuleInitiativeFormula } from "../helpers/house-rules.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { CombatXpDialog } from "../apps/combat-xp-dialog.mjs";

const SYSTEM_ID = "cts-dnd-35";

export class CTSDND35Combatant extends Combatant {
  /** @override */
  _getInitiativeFormula() {
    const initTotal = this.actor?.system?.attributes?.init?.total;
    const hr = getHouseRules();
    if (hr.initiativeDie && hr.initiativeDie !== "1d20") {
      return buildHouseRuleInitiativeFormula(initTotal, hr.initiativeDie);
    }
    return buildInitiativeFormula(initTotal, CONFIG.Combat?.initiative?.formula);
  }

  /** @override */
  getInitiativeRoll(formula) {
    const resolved = String(formula ?? "").trim() || this._getInitiativeFormula();
    return super.getInitiativeRoll(resolved);
  }
}

export class CTSDND35Combat extends Combat {
  /** @override */
  _sortCombatants(a, b) {
    return compareCombatants(a, b);
  }

  /** @override */
  async startCombat() {
    const surprise = this.getFlag?.(SYSTEM_ID, "surprise");
    if (surprise?.active) {
      this.setupTurns?.();
      const turn = firstAwareIndex(this.turns ?? [], surprise, isCombatantTurnSkipped);
      if (turn >= 0) {
        const updateData = { round: 1, turn };
        const updateOptions = { direction: 1 };
        Hooks.callAll("combatStart", this, updateData);
        return this.update(updateData, updateOptions);
      }
    }
    return super.startCombat();
  }

  /** @override */
  async _preUpdate(changed, options, user) {
    const allowed = await super._preUpdate(changed, options, user);
    if (allowed !== false && !this.round && changed.round > 0) options.ctsCombatStart = true;
    return allowed;
  }

  /** @override */
  async nextTurn() {
    const turns = this.turns ?? [];
    if (!turns.length || this.turn === null || this.turn === undefined) {
      return super.nextTurn();
    }

    const surprise = this.round <= 1 ? this.getFlag?.(SYSTEM_ID, "surprise") : null;
    let next = findNextActiveTurn(turns, this.turn, surprise?.active ? (c) => isCombatantTurnSkipped(c) || sitsOutSurprise(c, surprise) : undefined);
    if (surprise?.active && (!next || next.wrapped)) {
      const first = findNextActiveTurn(turns, -1);
      if (first) next = { turn: first.turn, wrapped: true, skippedCount: 1 };
    }
    if (!next) {
      ui.notifications?.info(game.i18n.localize("CTSDND35.Combat.NoActiveCombatants"));
      return this;
    }

    if (next.skippedCount === 0) {
      return super.nextTurn();
    }

    const round = this.round ?? 1;
    const nextRound = next.wrapped ? round + 1 : round;
    const roundTime = Number(CONFIG?.time?.roundTime) || 0;
    const turnTime = Number(CONFIG?.time?.turnTime) || 0;
    const advanceTime = next.wrapped
      ? roundTime
      : Math.max(1, next.turn - this.turn) * turnTime;

    const updateData = { round: nextRound, turn: next.turn };
    const updateOptions = { direction: 1, worldTime: { delta: advanceTime } };
    Hooks.callAll(next.wrapped ? "combatRound" : "combatTurn", this, updateData, updateOptions);
    return this.update(updateData, updateOptions);
  }

  /** @override */
  async endCombat() {
    if (!game.user?.isGM) return super.endCombat();

    const alreadyAwarded = Boolean(this.getFlag(SYSTEM_ID, "xpAwarded"));
    const hasEnemies = Array.from(this.combatants ?? []).some(
      (c) => classifyCombatant(c, game.actors) === "enemy"
    );

    if (alreadyAwarded || !hasEnemies) {
      return super.endCombat();
    }

    const DialogV2 = foundry?.applications?.api?.DialogV2;
    if (!DialogV2?.wait) {
      return super.endCombat();
    }

    const choice = await DialogV2.wait({
      window: { title: game.i18n.localize("CTSDND35.Combat.EndTitle") },
      content: `<p>${game.i18n.localize("CTSDND35.Combat.EndPrompt")}</p>`,
      buttons: [
        {
          action: "xp",
          label: game.i18n.localize("CTSDND35.Combat.EndAndAwardXp"),
          icon: "fas fa-star",
          default: true,
        },
        {
          action: "end",
          label: game.i18n.localize("CTSDND35.Combat.EndWithoutXp"),
          icon: "fas fa-trash",
        },
        {
          action: "cancel",
          label: game.i18n.localize("Cancel"),
          icon: "fas fa-times",
        },
      ],
      rejectClose: false,
    });

    if (choice === "xp") {
      CombatXpDialog.open(this, { endCombatOnAward: true });
      return this;
    }
    if (choice === "end") {
      return this.delete();
    }
    return this;
  }
}
