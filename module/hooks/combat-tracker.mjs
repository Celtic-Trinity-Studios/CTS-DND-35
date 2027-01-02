/**
 * CTS 3.5e SRD — Combat Tracker Toolbar & Initiative Prompt Hooks
 * Adds quick GM controls to Foundry's Combat Tracker:
 *   - Add Selected tokens (creates & activates a combat if none exists)
 *   - Prompt players with unrolled combatants to roll initiative via chat button
 *   - Award XP dialog
 */

import { CombatXpDialog } from "../apps/combat-xp-dialog.mjs";

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function _addSelectedToCombat(viewedCombat) {
  const controlled = canvas?.tokens?.controlled ?? [];
  if (!controlled.length) {
    ui.notifications?.warn(game.i18n.localize("CTSDND35.Combat.NoTokensSelected"));
    return;
  }

  let combat = viewedCombat ?? game.combat;
  if (!combat) {
    const sceneId = canvas?.scene?.id ?? null;
    combat = await Combat.create({ scene: sceneId, active: true });
  }
  if (!combat) return;

  const existingTokenIds = new Set(
    Array.from(combat.combatants ?? []).map((c) => c.tokenId).filter(Boolean)
  );
  const toCreate = [];
  for (const token of controlled) {
    const doc = token.document;
    if (!doc?.id || existingTokenIds.has(doc.id)) continue;
    toCreate.push({
      tokenId: doc.id,
      sceneId: doc.parent?.id ?? canvas?.scene?.id ?? null,
      actorId: doc.actorId ?? null,
      hidden: Boolean(doc.hidden),
    });
  }

  if (!toCreate.length) {
    ui.notifications?.info(game.i18n.localize("CTSDND35.Combat.AllSelectedInCombat"));
    return;
  }

  await combat.createEmbeddedDocuments("Combatant", toCreate);
}

async function _promptPlayersForInitiative(combat) {
  if (!combat) return;
  const unrolled = Array.from(combat.combatants ?? []).filter((c) => {
    if (Number.isFinite(c.initiative)) return false;
    if (c.hidden) return false;
    return Boolean(c.actor?.hasPlayerOwner || c.actor?.type === "character");
  });

  if (!unrolled.length) {
    ui.notifications?.info(game.i18n.localize("CTSDND35.Combat.AllPlayersRolled"));
    return;
  }

  const names = unrolled.map((c) => _escapeHtml(c.name || c.actor?.name || "Unknown")).join(", ");
  const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  await ChatMessageDoc.create({
    speaker: { alias: game.i18n.localize("CTSDND35.Combat.InitPromptTitle") },
    content: `
      <div class="cts-dnd-35 chat-card cts-xp-chat-card">
        <div class="cts-xp-chat-head">
          <i class="fas fa-dice-d20"></i>
          <strong>${_escapeHtml(game.i18n.localize("CTSDND35.Combat.InitPromptTitle"))}</strong>
        </div>
        <p class="cts-init-prompt-names">${game.i18n.format("CTSDND35.Combat.InitPromptWaiting", { names })}</p>
        <button type="button" class="cts-btn cts-ct-prompt-roll-btn" data-combat-id="${_escapeHtml(combat.id)}">
          <i class="fas fa-dice-d20"></i> ${_escapeHtml(game.i18n.localize("CTSDND35.Combat.RollMyInitiative"))}
        </button>
      </div>
    `,
  });
}

export function registerCombatTrackerHooks() {
  Hooks.on("renderCombatTracker", (app, html) => {
    if (!game.user?.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    root.querySelector(".cts-ct-toolbar")?.remove();

    const combat = app?.viewed ?? game.combat ?? null;
    const bar = document.createElement("div");
    bar.className = "cts-ct-toolbar";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "cts-ct-btn";
    addBtn.title = game.i18n.localize("CTSDND35.Combat.AddSelectedHint");
    addBtn.innerHTML = `<i class="fas fa-user-plus"></i> <span>${_escapeHtml(
      combat
        ? game.i18n.localize("CTSDND35.Combat.AddSelected")
        : game.i18n.localize("CTSDND35.Combat.EnterCombat")
    )}</span>`;
    addBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      _addSelectedToCombat(combat);
    });
    bar.appendChild(addBtn);

    if (combat) {
      const promptBtn = document.createElement("button");
      promptBtn.type = "button";
      promptBtn.className = "cts-ct-btn";
      promptBtn.title = game.i18n.localize("CTSDND35.Combat.PromptInitHint");
      promptBtn.innerHTML = `<i class="fas fa-dice-d20"></i> <span>${_escapeHtml(
        game.i18n.localize("CTSDND35.Combat.PromptInit")
      )}</span>`;
      promptBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        _promptPlayersForInitiative(combat);
      });
      bar.appendChild(promptBtn);

      if (!combat.started) {
        const surpriseBtn = document.createElement("button");
        surpriseBtn.type = "button";
        surpriseBtn.className = "cts-ct-btn";
        surpriseBtn.title = "Start combat with a surprise round. Selected tokens are marked aware.";
        surpriseBtn.innerHTML = `<i class="fas fa-user-ninja"></i> <span>Surprise</span>`;
        surpriseBtn.addEventListener("click", async (ev) => {
          ev.preventDefault();
          const { startSurpriseRound } = await import("../utils/combat-initiative.mjs");
          await startSurpriseRound(combat);
        });
        bar.appendChild(surpriseBtn);
      }

      const xpBtn = document.createElement("button");
      xpBtn.type = "button";
      xpBtn.className = "cts-ct-btn cts-ct-btn-xp";
      xpBtn.title = game.i18n.localize("CTSDND35.Combat.AwardXpHint");
      xpBtn.innerHTML = `<i class="fas fa-star"></i> <span>${_escapeHtml(
        game.i18n.localize("CTSDND35.Combat.AwardXp")
      )}</span>`;
      xpBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        CombatXpDialog.open(combat);
      });
      bar.appendChild(xpBtn);
    }

    const header = root.querySelector(".combat-tracker-header, header.directory-header, header");
    if (header) {
      header.insertAdjacentElement("afterend", bar);
    } else {
      root.prepend(bar);
    }
  });

  Hooks.on("renderChatMessageHTML", (_message, html) => {
    const buttons = html?.querySelectorAll?.(".cts-ct-prompt-roll-btn");
    if (!buttons?.length) return;
    for (const btn of buttons) {
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        const combatId = btn.dataset.combatId;
        const combat = combatId ? game.combats?.get(combatId) : game.combat;
        if (!combat) {
          ui.notifications?.warn(game.i18n.localize("CTSDND35.CombatXp.NoCombat"));
          btn.disabled = true;
          return;
        }
        const ids = Array.from(combat.combatants ?? [])
          .filter((c) => {
            if (Number.isFinite(c.initiative)) return false;
            if (game.user?.isGM) return Boolean(c.actor?.hasPlayerOwner || c.actor?.type === "character");
            return Boolean(c.isOwner);
          })
          .map((c) => c.id);

        if (!ids.length) {
          ui.notifications?.info(game.i18n.localize("CTSDND35.Combat.AlreadyRolled"));
          btn.disabled = true;
          return;
        }

        btn.disabled = true;
        try {
          await combat.rollInitiative(ids);
        } catch (err) {
          console.error("CTS 3.5e SRD | Initiative roll failed.", err);
          ui.notifications?.error("Could not roll initiative. See console for details.");
          btn.disabled = false;
        }
      });
    }
  });
}
