/**
 * CTS DND 3.5 — Combat & Combatant Documents
 * Ensures initiative always resolves with a valid D&D 3.5 formula, applies
 * D&D 3.5 tie-breaking, and offers XP distribution when ending an encounter.
 */

import {
  buildInitiativeFormula,
  classifyCombatant,
  compareCombatants,
} from "../helpers/combat-xp.mjs";
import { CombatXpDialog } from "../apps/combat-xp-dialog.mjs";

const SYSTEM_ID = "cts-dnd-35";

export class CTSDND35Combatant extends Combatant {
  /** @override */
  _getInitiativeFormula() {
    const initTotal = this.actor?.system?.attributes?.init?.total;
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
  async endCombat() {
    if (!game.user?.isGM) return super.endCombat();

    const alreadyAwarded = Boolean(this.getFlag(SYSTEM_ID, "xpAwarded"));
    const hasEnemies = Array.from(this.combatants ?? []).some(
      (c) => classifyCombatant(c) === "enemy"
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
