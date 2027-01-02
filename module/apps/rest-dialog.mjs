/**
 * CTS 3.5e SRD — Rest Dialog & Execution Helper
 * Lets players and GMs take a Short (1 hr), Night's (8 hr), or Complete Bed
 * (24 hr) rest, previewing HP/nonlethal healing, ability damage/burn recovery,
 * spell slots, power points, turn undead, and fatigue/exhaustion changes.
 */

import { REST_TYPES, canActorRest, computeRestPlan } from "../helpers/rest.mjs";
import { advanceWorldTime } from "../helpers/world-time.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Execute a rest directly on an actor (used by RestDialog and the public API/macros).
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.postChat=true]
 * @returns {Promise<object|null>} The computed rest plan, or null if blocked.
 */
export async function applyActorRest(actor, options = {}) {
  const isGM = Boolean(game.user?.isGM);
  if (!canActorRest(actor, { isGM })) {
    ui.notifications?.warn(game.i18n.localize("CTSDND35.Rest.NoPermission"));
    return null;
  }

  const target = actorForPersist(actor) ?? actor;
  const hr = getHouseRules();
  const plan = computeRestPlan(target, {
    restType: options.restType ?? "night",
    longTermCare: Boolean(options.longTermCare),
    restHealingRule: hr.restHealingRule || "raw",
    healHp: options.healHp !== false,
    healAbilities: options.healAbilities !== false,
    resetResources: options.resetResources !== false,
    clearFatigue: options.clearFatigue !== false,
    advanceCalendar: Boolean(options.advanceCalendar && game.user?.isGM),
  });

  if (plan.isDead) {
    ui.notifications?.warn(game.i18n.format("CTSDND35.Rest.DeadWarning", { name: target.name }));
    return plan;
  }

  if (Object.keys(plan.actorPatch).length > 0) {
    await target.update(plan.actorPatch);
  }
  if (plan.itemUpdates.length > 0) {
    await target.updateEmbeddedDocuments("Item", plan.itemUpdates);
  }
  globalThis.Hooks?.callAll?.("ctsRest", target, plan);

  if (options.advanceCalendar && game.user?.isGM) {
    const hours = Math.max(0, Number(plan.hours ?? REST_TYPES[plan.restType]?.hours) || 0);
    if (hours > 0) {
      try {
        await advanceWorldTime(hours * 3600);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Rest finished, but the calendar could not advance.", err);
      }
    }
  }

  if (options.postChat !== false) {
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    const careTag = plan.longTermCare ? ` · ${_escapeHtml(game.i18n.localize("CTSDND35.Rest.LongTermCareShort"))}` : "";
    const bodyHtml = plan.summaryLines.length
      ? `<ul class="cts-rest-chat-list">${plan.summaryLines.map((line) => `<li>${_escapeHtml(line)}</li>`).join("")}</ul>`
      : `<p class="cts-rest-chat-muted">${_escapeHtml(game.i18n.localize("CTSDND35.Rest.AlreadyRested"))}</p>`;
    const prepNote = plan.isLong && plan.hasPreparedCaster
      ? `<p class="cts-rest-chat-note">${_escapeHtml(game.i18n.localize("CTSDND35.Rest.PreparedReminder"))}</p>`
      : "";

    await ChatMessageDoc.create({
      speaker: ChatMessageDoc.getSpeaker({ actor: target }),
      flavor: `${_escapeHtml(target.name)} — ${_escapeHtml(plan.restLabel)}`,
      content: `
        <div class="cts-dnd-35 chat-card cts-rest-chat-card">
          <div class="cts-rest-chat-head">
            <i class="fas fa-bed"></i>
            <strong>${_escapeHtml(plan.restLabel)}</strong>
            <span class="cts-rest-chat-sub">${careTag}</span>
          </div>
          ${bodyHtml}
          ${prepNote}
        </div>
      `,
    });
  }

  ui.notifications?.info(
    game.i18n.format("CTSDND35.Rest.CompletedNotice", {
      name: target.name,
      rest: plan.restLabel,
    })
  );

  return plan;
}

export class RestDialog extends BaseApplication {
  /** @type {Map<string, RestDialog>} */
  static _instances = new Map();

  constructor(actor, options = {}) {
    super(options);
    this.actorUuid = actor?.uuid ?? null;
    this.actorId = actor?.id ?? null;
    this.state = {
      restType: REST_TYPES[options.restType] ? options.restType : "night",
      longTermCare: Boolean(options.longTermCare),
      healHp: true,
      healAbilities: true,
      resetResources: true,
      clearFatigue: true,
      advanceCalendar: Boolean(game.user?.isGM),
    };
    this._submitting = false;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "cts-rest-dialog"],
      template: "systems/cts-dnd-35/templates/apps/rest-dialog.hbs",
      width: 440,
      height: "auto",
      resizable: false,
    });
  }

  /** @override */
  get id() {
    return `cts-rest-dialog-${this.actorId || "actor"}`;
  }

  /** @override */
  get title() {
    const actor = this._getActorSync();
    const base = game.i18n.localize("CTSDND35.Rest.Title");
    return actor ? `${base}: ${actor.name}` : base;
  }

  static open(actor = null, options = {}) {
    let resolved = actor;
    if (!resolved) {
      resolved = canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
    }
    if (!resolved) {
      ui.notifications?.warn(game.i18n.localize("CTSDND35.Rest.NoActor"));
      return null;
    }
    if (!canActorRest(resolved, { isGM: Boolean(game.user?.isGM) })) {
      ui.notifications?.warn(game.i18n.localize("CTSDND35.Rest.NoPermission"));
      return null;
    }

    const key = resolved.uuid || resolved.id;
    const existing = this._instances.get(key);
    if (existing) {
      if (options.restType && REST_TYPES[options.restType]) {
        existing.state.restType = options.restType;
      }
      existing.render(true);
      existing.bringToTop?.();
      return existing;
    }

    const app = new RestDialog(resolved, options);
    this._instances.set(key, app);
    app.render(true);
    return app;
  }

  /** @override */
  async close(options) {
    const key = this.actorUuid || this.actorId;
    if (key && RestDialog._instances.get(key) === this) {
      RestDialog._instances.delete(key);
    }
    return super.close(options);
  }

  _getActorSync() {
    if (this.actorUuid && typeof fromUuidSync === "function") {
      try {
        const doc = fromUuidSync(this.actorUuid);
        if (doc) return doc.actor ?? doc;
      } catch {
        // fall through
      }
    }
    return this.actorId ? game.actors?.get(this.actorId) ?? null : null;
  }

  async _getActor() {
    if (this.actorUuid && typeof fromUuid === "function") {
      try {
        const doc = await fromUuid(this.actorUuid);
        if (doc) return doc.actor ?? doc;
      } catch {
        // fall through
      }
    }
    return this.actorId ? game.actors?.get(this.actorId) ?? null : null;
  }

  _computePlan(actor) {
    const hr = getHouseRules();
    return computeRestPlan(actor, {
      ...this.state,
      restHealingRule: hr.restHealingRule || "raw",
    });
  }

  /** @override */
  getData() {
    const actor = this._getActorSync();
    const plan = actor ? this._computePlan(actor) : null;
    return {
      actorName: actor?.name ?? "Character",
      actorImg: actor?.img || "icons/svg/mystery-man.svg",
      state: { ...this.state },
      isShort: this.state.restType === "short",
      isNight: this.state.restType === "night",
      isBed: this.state.restType === "bed",
      restTypes: Object.values(REST_TYPES).map((t) => ({
        ...t,
        selected: t.id === this.state.restType,
      })),
      plan,
      canConfirm: Boolean(actor && plan && !plan.isDead),
      isGM: Boolean(game.user?.isGM),
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    const root = html?.[0] ?? html;
    if (!root) return;

    root.addEventListener("submit", (ev) => ev.preventDefault());

    root.querySelectorAll("input[name='restType']").forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        const val = ev.currentTarget.value;
        if (REST_TYPES[val]) {
          this.state.restType = val;
          this.render(false);
        }
      });
    });

    const bindCheck = (selector, key) => {
      root.querySelector(selector)?.addEventListener("change", (ev) => {
        this.state[key] = Boolean(ev.currentTarget.checked);
        this.render(false);
      });
    };

    bindCheck("#cts-rest-care", "longTermCare");
    bindCheck("#cts-rest-hp", "healHp");
    bindCheck("#cts-rest-abilities", "healAbilities");
    bindCheck("#cts-rest-resources", "resetResources");
    bindCheck("#cts-rest-fatigue", "clearFatigue");
    bindCheck("#cts-rest-calendar", "advanceCalendar");

    root.querySelector(".cts-rest-cancel")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      this.close();
    });

    root.querySelector(".cts-rest-confirm")?.addEventListener("click", async (ev) => {
      ev.preventDefault();
      if (this._submitting) return;
      this._submitting = true;
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const actor = await this._getActor();
        if (!actor) {
          await this.close();
          return;
        }
        await applyActorRest(actor, { ...this.state, postChat: true });
        await this.close();
      } catch (err) {
        console.error("CTS 3.5e SRD | Failed to complete rest.", err);
        ui.notifications?.error("Failed to complete rest. See console for details.");
        this._submitting = false;
        btn.disabled = false;
      }
    });
  }
}
