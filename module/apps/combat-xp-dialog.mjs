/**
 * CTS 3.5e SRD — Combat XP Distribution Dialog
 * Snapshots defeated enemies and party recipients from an encounter, computes
 * per-character XP (with optional 3.5e SRD multiclass XP penalty), updates actor
 * sheets, posts a chat summary, and optionally ends the encounter.
 */

import {
  calculateXpDistribution,
  classifyCombatant,
  isCombatantDefeated,
  xpForCombatant,
} from "../helpers/combat-xp.mjs";
import { splitXpByClassPercentage, xpLevelFromEcl, xpToReachNextLevelForCurve } from "../helpers/house-rules.mjs";
import { applyActorXpGain, getActorClassXpInputs, getActorEffectiveCharacterLevel, getActorLaBuyoffXp, getActorSpellCraftingPool, getActorXpSplitInputs, getClassXpOptions, getActorLaBuyoffPercent } from "../utils/class-xp.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";

const SYSTEM_ID = "cts-dnd-35";
const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _buildRecipientRow(id, actor, included, inCombat) {
  const details = actor?.system?.details ?? {};
  const level = Math.max(1, Math.floor(Number(details.level?.value) || 1));
  const classLevelXp = Boolean(getHouseRules().classLevelXp);
  const classXpInputs = getActorXpSplitInputs(actor);
  const currentXp = classLevelXp
    ? getActorClassXpInputs(actor).reduce((sum, c) => sum + c.xp, 0) + getActorSpellCraftingPool(actor) + getActorLaBuyoffXp(actor)
    : Math.max(0, Math.floor(Number(details.level?.xp) || 0));
  const ecl = xpLevelFromEcl(getActorEffectiveCharacterLevel(actor) || level);
  const xpNext = Math.max(0, Math.floor(Number(details.level?.xpNext) || 0)) || xpToReachNextLevelForCurve(ecl, getHouseRules().xpCurve, 1);
  const multiclassPenaltyPct = Math.max(0, Math.floor(Number(details.xpPenalty?.percent) || 0));
  return {
    id,
    actorUuid: actor?.uuid ?? "",
    name: actor?.name ?? "Unknown",
    img: actor?.img || "icons/svg/mystery-man.svg",
    level,
    currentXp,
    xpNext,
    multiclassPenaltyPct,
    classXpInputs,
    laPercent: getActorLaBuyoffPercent(actor),
    laXp: getActorLaBuyoffXp(actor),
    included,
    inCombat,
  };
}

function _splitOptsForRecipient(recip, classXpOpts) {
  return {
    ...(classXpOpts || getClassXpOptions()),
    laPercent: recip?.laPercent ?? 0,
    laXp: recip?.laXp ?? 0,
  };
}

function _splitPreviewParts(split) {
  const parts = (split.allocations || []).map((a) => `${a.name}: +${a.gained} (${a.percent}%)`);
  if (split.laGained > 0 || split.laPercent > 0) {
    parts.push(`LA Buyoff: +${split.laGained} (${split.laPercent}%)`);
  }
  if (split.poolGained > 0 || split.poolPercent > 0) {
    parts.push(`Spell & Crafting Pool: +${split.poolGained} (${split.poolPercent}%)`);
  }
  return parts;
}

export class CombatXpDialog extends BaseApplication {
  /** @type {CombatXpDialog | null} */
  static _instance = null;

  constructor(combat, options = {}) {
    super(options);
    this.combatId = combat?.id ?? null;
    this.alreadyAwarded = Boolean(combat?.getFlag?.(SYSTEM_ID, "xpAwarded"));
    this.endCombatOnAward = Boolean(options.endCombatOnAward);
    this.bonusXp = 0;
    this.mode = "even";
    this.applyMulticlassPenalty = true;
    this._submitting = false;

    const enemies = [];
    const recipients = [];
    const seenRecipientKeys = new Set();
    const seenBaseActorIds = new Set();
    const xpCurve = getHouseRules().xpCurve;

    for (const combatant of combat?.combatants ?? []) {
      const role = classifyCombatant(combatant);
      const actor = combatant.actor;
      if (role === "recipient" && actor) {
        const persist = actorForPersist(actor) ?? actor;
        const persistKey = persist.uuid || persist.id;
        if (seenRecipientKeys.has(persistKey)) continue;
        seenRecipientKeys.add(persistKey);
        if (persist.id) seenBaseActorIds.add(persist.id);
        if (combatant.actorId) seenBaseActorIds.add(combatant.actorId);
        recipients.push(_buildRecipientRow(combatant.id, persist, true, true));
      } else {
        const defeated = isCombatantDefeated(combatant);
        const cr = actor?.system?.details?.cr ?? actor?.system?.details?.challengeRating ?? "";
        enemies.push({
          id: combatant.id,
          name: combatant.name || actor?.name || "Unknown",
          img: combatant.img || actor?.img || "icons/svg/mystery-man.svg",
          cr: cr !== "" && cr != null ? String(cr) : "—",
          xp: xpForCombatant(combatant, xpCurve),
          defeated,
          isNeutral: role === "neutral",
          included: role === "enemy" && defeated,
        });
      }
    }

    // Also include other player-owned characters from the world (unchecked) in case they weren't in the tracker.
    for (const actor of game.actors ?? []) {
      if (actor.type !== "character" || !actor.hasPlayerOwner) continue;
      const actorKey = actor.uuid || actor.id;
      if (seenRecipientKeys.has(actorKey) || (actor.id && seenBaseActorIds.has(actor.id))) continue;
      seenRecipientKeys.add(actorKey);
      if (actor.id) seenBaseActorIds.add(actor.id);
      recipients.push(_buildRecipientRow(`world-${actor.id}`, actor, false, false));
    }

    // Sort enemies: defeated enemies first, then active enemies, then neutrals.
    enemies.sort((a, b) => {
      if (a.included !== b.included) return a.included ? -1 : 1;
      if (a.isNeutral !== b.isNeutral) return a.isNeutral ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

    recipients.sort((a, b) => {
      if (a.inCombat !== b.inCombat) return a.inCombat ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    this.enemies = enemies;
    this.recipients = recipients;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-combat-xp-dialog",
      classes: ["cts-dnd-35", "cts-xp-dialog"],
      template: "systems/cts-dnd-35/templates/apps/combat-xp-dialog.hbs",
      width: 560,
      height: "auto",
      resizable: true,
      scrollY: [".window-content"],
    });
  }

  /** @override */
  get title() {
    return game.i18n.localize("CTSDND35.CombatXp.Title");
  }

  /**
   * Open the XP distribution dialog for the given (or active) combat.
   */
  static open(combat = null, options = {}) {
    if (!game.user?.isGM) {
      ui.notifications?.warn(game.i18n.localize("CTSDND35.CombatXp.GmOnly"));
      return null;
    }
    const target = combat ?? game.combat;
    if (!target) {
      ui.notifications?.warn(game.i18n.localize("CTSDND35.CombatXp.NoCombat"));
      return null;
    }
    if (this._instance) {
      this._instance.close({ force: true });
    }
    const app = new CombatXpDialog(target, options);
    this._instance = app;
    app.render(true);
    return app;
  }

  /** @override */
  async close(options) {
    if (CombatXpDialog._instance === this) CombatXpDialog._instance = null;
    return super.close(options);
  }

  /** @override */
  getData() {
    const calc = calculateXpDistribution({
      enemies: this.enemies,
      recipients: this.recipients,
      bonusXp: this.bonusXp,
      mode: this.mode,
      applyMulticlassPenalty: this.applyMulticlassPenalty,
    });
    const hr = getHouseRules();
    const classXpOpts = getClassXpOptions(hr);
    const rowById = new Map(calc.rows.map((r) => [r.id, r]));
    return {
      alreadyAwarded: this.alreadyAwarded,
      hasCombat: Boolean(this.combatId && game.combats?.get(this.combatId)),
      endCombatOnAward: this.endCombatOnAward,
      bonusXp: this.bonusXp,
      mode: this.mode,
      isEven: this.mode === "even",
      isFull: this.mode === "full",
      applyMulticlassPenalty: this.applyMulticlassPenalty,
      enemies: this.enemies,
      hasEnemies: this.enemies.length > 0,
      recipients: this.recipients.map((r) => {
        const preview = { ...rowById.get(r.id) };
        if (r.classXpInputs?.length) {
          const split = splitXpByClassPercentage(preview.awarded, r.classXpInputs, _splitOptsForRecipient(r, classXpOpts));
          preview.leveledUp = preview.included && split.allocations.some((a) => a.leveledUp);
          preview.displayText = _splitPreviewParts(split).join(", ");
        } else {
          preview.displayText = `${preview.newXp} / ${preview.xpNext}`;
        }
        return { ...r, preview };
      }),
      hasRecipients: this.recipients.length > 0,
      summary: calc,
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    const root = html?.[0] ?? html;
    if (!root) return;

    root.addEventListener("submit", (ev) => ev.preventDefault());

    const recalc = () => this._updateSummaryDom(root);
    recalc();

    root.addEventListener("change", (ev) => {
      const el = ev.target;
      if (!(el instanceof HTMLElement)) return;
      if (el.matches(".cts-xp-enemy-check")) {
        const row = this.enemies.find((e) => e.id === el.dataset.id);
        if (row) row.included = el.checked;
        recalc();
      } else if (el.matches(".cts-xp-enemy-val")) {
        const row = this.enemies.find((e) => e.id === el.dataset.id);
        if (row) row.xp = Math.max(0, Math.floor(Number(el.value) || 0));
        recalc();
      } else if (el.matches(".cts-xp-recip-check")) {
        const row = this.recipients.find((r) => r.id === el.dataset.id);
        if (row) row.included = el.checked;
        recalc();
      } else if (el.matches("#cts-xp-bonus")) {
        this.bonusXp = Math.floor(Number(el.value) || 0);
        recalc();
      } else if (el.matches("#cts-xp-mode")) {
        this.mode = el.value === "full" ? "full" : "even";
        recalc();
      } else if (el.matches("#cts-xp-multiclass")) {
        this.applyMulticlassPenalty = el.checked;
        recalc();
      } else if (el.matches("#cts-xp-end-combat")) {
        this.endCombatOnAward = el.checked;
      }
    });

    root.addEventListener("input", (ev) => {
      const el = ev.target;
      if (!(el instanceof HTMLElement)) return;
      if (el.matches(".cts-xp-enemy-val")) {
        const row = this.enemies.find((e) => e.id === el.dataset.id);
        if (row) row.xp = Math.max(0, Math.floor(Number(el.value) || 0));
        recalc();
      } else if (el.matches("#cts-xp-bonus")) {
        this.bonusXp = Math.floor(Number(el.value) || 0);
        recalc();
      }
    });

    root.querySelector(".cts-xp-select-defeated")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      for (const e of this.enemies) e.included = !e.isNeutral && e.defeated;
      for (const cb of root.querySelectorAll(".cts-xp-enemy-check")) {
        const row = this.enemies.find((e) => e.id === cb.dataset.id);
        if (row) cb.checked = row.included;
      }
      recalc();
    });

    root.querySelector(".cts-xp-select-all-enemies")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      for (const e of this.enemies) e.included = !e.isNeutral;
      for (const cb of root.querySelectorAll(".cts-xp-enemy-check")) {
        const row = this.enemies.find((e) => e.id === cb.dataset.id);
        if (row) cb.checked = row.included;
      }
      recalc();
    });

    root.querySelector(".cts-xp-cancel-btn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      this.close();
    });

    root.querySelector(".cts-xp-award-btn")?.addEventListener("click", async (ev) => {
      ev.preventDefault();
      await this._onAward(root);
    });
  }

  _updateSummaryDom(root) {
    const calc = calculateXpDistribution({
      enemies: this.enemies,
      recipients: this.recipients,
      bonusXp: this.bonusXp,
      mode: this.mode,
      applyMulticlassPenalty: this.applyMulticlassPenalty,
    });
    const setText = (sel, text) => {
      const node = root.querySelector(sel);
      if (node) node.textContent = text;
    };
    setText("[data-cts-xp='enemy']", String(calc.enemyXp));
    setText("[data-cts-xp='total']", String(calc.totalPool));
    setText("[data-cts-xp='share']", String(calc.baseShare));
    setText("[data-cts-xp='count']", String(calc.recipientCount));

    const hr = getHouseRules();
    const classXpOpts = getClassXpOptions(hr);
    const recipById = new Map(this.recipients.map((r) => [r.id, r]));
    const rowById = new Map(calc.rows.map((r) => [r.id, r]));
    for (const tr of root.querySelectorAll(".cts-xp-recip-row")) {
      const preview = rowById.get(tr.dataset.id);
      if (!preview) continue;
      const recip = recipById.get(tr.dataset.id);
      tr.classList.toggle("is-excluded", !preview.included);
      const awardEl = tr.querySelector("[data-cts-xp='award']");
      if (awardEl) awardEl.textContent = preview.included ? `+${preview.awarded}` : "—";
      const totalEl = tr.querySelector("[data-cts-xp='new']");
      let leveledUp = preview.leveledUp;
      if (recip?.classXpInputs?.length) {
        const split = splitXpByClassPercentage(preview.awarded, recip.classXpInputs, _splitOptsForRecipient(recip, classXpOpts));
        leveledUp = preview.included && split.allocations.some((a) => a.leveledUp);
        if (totalEl) totalEl.textContent = _splitPreviewParts(split).join(", ");
      } else if (totalEl) {
        totalEl.textContent = `${preview.newXp} / ${preview.xpNext}`;
      }
      const badgeEl = tr.querySelector(".cts-xp-lvl-badge");
      if (badgeEl) badgeEl.hidden = !leveledUp;
    }

    const hasAnyAward = calc.rows.some((r) => r.included && r.awarded > 0);
    const btn = root.querySelector(".cts-xp-award-btn");
    if (btn) btn.disabled = !hasAnyAward;
  }

  async _onAward(root) {
    if (this._submitting) return;
    const calc = calculateXpDistribution({
      enemies: this.enemies,
      recipients: this.recipients,
      bonusXp: this.bonusXp,
      mode: this.mode,
      applyMulticlassPenalty: this.applyMulticlassPenalty,
    });

    if (calc.recipientCount === 0) {
      ui.notifications?.warn(game.i18n.localize("CTSDND35.CombatXp.NoRecipients"));
      return;
    }
    if (!calc.rows.some((r) => r.included && r.awarded > 0)) {
      return;
    }

    this._submitting = true;
    const btn = root.querySelector(".cts-xp-award-btn");
    if (btn) btn.disabled = true;

    const rowById = new Map(calc.rows.map((r) => [r.id, r]));
    const awardedLines = [];

    try {
      for (const recip of this.recipients) {
        const preview = rowById.get(recip.id);
        if (!preview?.included || preview.awarded <= 0) continue;
        let actor = recip.actorUuid ? await fromUuid(recip.actorUuid) : null;
        if (actor?.actor) actor = actor.actor;
        actor = actorForPersist(actor);
        if (!actor) continue;

        const split = await applyActorXpGain(actor, preview.awarded);
        if (split.totalAllocated > 0) {
          const parts = (split.allocations || [])
            .filter((a) => a.gained > 0 || a.percent > 0)
            .map((a) => `${_escapeHtml(a.name)} +${a.gained} (${a.percent}%)`);
          if (split.laGained > 0 || split.laPercent > 0) {
            parts.push(`LA Buyoff +${split.laGained} (${split.laPercent}%)`);
          }
          if (split.poolGained > 0 || split.poolPercent > 0) {
            parts.push(`Spell &amp; Crafting Pool +${split.poolGained} (${split.poolPercent}%)`);
          }
          const readyNames = (split.allocations || []).filter((a) => a.leveledUp).map((a) => _escapeHtml(a.name));
          const lvlNote = readyNames.length
            ? ` <strong class="cts-xp-lvl-text">${readyNames.join(", ")} Level Up!</strong>`
            : "";
          const penNote = preview.penaltyPct > 0 ? ` <span class="cts-xp-muted">(-${preview.penaltyPct}% multiclass)</span>` : "";
          awardedLines.push(
            `<li><strong>${_escapeHtml(actor.name)}</strong>: +${preview.awarded} XP${penNote} <span class="cts-xp-muted">(${parts.join(", ")})</span>${lvlNote}</li>`
          );
          continue;
        }

        const current = Math.max(0, Math.floor(Number(actor.system?.details?.level?.xp) || 0));
        const nextTotal = current + preview.awarded;
        await actor.update({ "system.details.level.xp": nextTotal });

        const penNote = preview.penaltyPct > 0 ? ` <span class="cts-xp-muted">(-${preview.penaltyPct}% multiclass)</span>` : "";
        const leveledUp = preview.xpNext > 0 && nextTotal >= preview.xpNext;
        const lvlNote = leveledUp ? ` <strong class="cts-xp-lvl-text">Level Up!</strong>` : "";
        awardedLines.push(
          `<li><strong>${_escapeHtml(actor.name)}</strong>: +${preview.awarded} XP${penNote} <span class="cts-xp-muted">(${nextTotal} / ${preview.xpNext})</span>${lvlNote}</li>`
        );
      }

      const combat = this.combatId ? game.combats?.get(this.combatId) : null;
      if (combat) {
        await combat.setFlag(SYSTEM_ID, "xpAwarded", true);
      }

      if (awardedLines.length > 0) {
        const defeatedCount = this.enemies.filter((e) => e.included).length;
        const subtitle = this.mode === "full"
          ? `${calc.totalPool} XP each`
          : `${calc.totalPool} XP total (${defeatedCount} foe${defeatedCount === 1 ? "" : "s"}${calc.bonusXp ? `, ${calc.bonusXp > 0 ? "+" : ""}${calc.bonusXp} bonus` : ""})`;
        const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
        await ChatMessageDoc.create({
          speaker: { alias: game.i18n.localize("CTSDND35.CombatXp.Title") },
          content: `
            <div class="cts-dnd-35 chat-card cts-xp-chat-card">
              <div class="cts-xp-chat-head">
                <i class="fas fa-star"></i>
                <strong>${_escapeHtml(game.i18n.localize("CTSDND35.CombatXp.ChatHeading"))}</strong>
                <span class="cts-xp-chat-sub">${_escapeHtml(subtitle)}</span>
              </div>
              <ul class="cts-xp-chat-list">${awardedLines.join("")}</ul>
            </div>
          `,
        });
        ui.notifications?.info(
          game.i18n.format("CTSDND35.CombatXp.AwardedNotice", {
            xp: calc.totalPool,
            count: awardedLines.length,
          })
        );
      }

      if (this.endCombatOnAward && combat) {
        await combat.delete();
      }
      await this.close();
    } catch (err) {
      console.error("CTS 3.5e SRD | Failed to distribute XP.", err);
      ui.notifications?.error("Failed to distribute XP. See console for details.");
      this._submitting = false;
      if (btn) btn.disabled = false;
    }
  }
}
