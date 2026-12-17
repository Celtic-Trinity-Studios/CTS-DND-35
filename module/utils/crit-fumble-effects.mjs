/**
 * Foundry runtime helpers for Critical Hit & Fumble card/table draws,
 * triple-nat-20 auto-kill, nat-1 turn skip, socket routing, and chat buttons.
 */

import {
  BUILTIN_CRIT_EFFECTS,
  BUILTIN_FUMBLE_EFFECTS,
  pickBuiltinEffect,
} from "../helpers/crit-fumble.mjs";
import { actorForPersist } from "./persist-actor.mjs";

const SYSTEM_ID = "cts-dnd-35";

/** @type {Map<string, (result: object) => void>} */
const pendingSocketRequests = new Map();

function escapeHtml(value) {
  const str = String(value ?? "");
  if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(str);
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function enrichText(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return "";
  try {
    const enricher =
      foundry?.applications?.ux?.TextEditor?.implementation?.enrichHTML ??
      globalThis.TextEditor?.enrichHTML;
    if (typeof enricher === "function") {
      return await enricher(raw, { async: true });
    }
  } catch (err) {
    console.warn("CTS DND 3.5 | Text enrichment failed for crit/fumble effect.", err);
  }
  return escapeHtml(raw);
}

/**
 * Read the current world settings for Critical Hits & Fumbles.
 */
export function getCritFumbleSettings() {
  const get = (key, fallback) => {
    try {
      return game.settings.get(SYSTEM_ID, key);
    } catch {
      return fallback;
    }
  };
  return {
    enabled: Boolean(get("enableCritFumbleRules", true)),
    autoApplyKill: Boolean(get("critFumbleAutoApplyKill", true)),
    autoEndTurn: Boolean(get("critFumbleAutoEndTurn", true)),
    critSource: String(get("critEffectSource", "builtin") || "builtin").trim(),
    fumbleSource: String(get("fumbleEffectSource", "builtin") || "builtin").trim(),
    critDiscardPile: String(get("critDiscardPile", "") || "").trim(),
    fumbleDiscardPile: String(get("fumbleDiscardPile", "") || "").trim(),
  };
}

/**
 * Resolve a configured RollTable or Cards document by UUID, ID, or name.
 * @param {string} ref
 * @returns {Promise<Document|null>}
 */
async function resolveSourceDocument(ref) {
  const key = String(ref || "").trim();
  if (!key) return null;
  if (key.includes(".") && typeof fromUuid === "function") {
    try {
      const doc = await fromUuid(key);
      if (doc) return doc;
    } catch {
      /* fall through */
    }
  }
  return (
    game.tables?.get(key) ??
    game.tables?.getName?.(key) ??
    game.cards?.get(key) ??
    game.cards?.getName?.(key) ??
    null
  );
}

/**
 * Draw a critical hit or fumble effect from the configured source
 * (built-in table, Foundry RollTable, or Foundry Cards deck).
 * @param {"crit"|"fumble"} kind
 * @returns {Promise<{
 *   sourceType: "builtin"|"table"|"cards"|"missing",
 *   sourceName: string,
 *   title: string,
 *   text: string,
 *   isHtml?: boolean,
 *   img?: string|null,
 *   roll?: Roll|null,
 *   note?: string
 * }|null>}
 */
export async function drawCritFumbleEffect(kind) {
  const isFumble = kind === "fumble";
  const settings = getCritFumbleSettings();
  const sourceRef = isFumble ? settings.fumbleSource : settings.critSource;
  const discardRef = isFumble ? settings.fumbleDiscardPile : settings.critDiscardPile;

  if (sourceRef === "none") return null;

  if (!sourceRef || sourceRef === "builtin") {
    const list = isFumble ? BUILTIN_FUMBLE_EFFECTS : BUILTIN_CRIT_EFFECTS;
    const roll = new foundry.dice.Roll(`1d${list.length}`);
    await roll.evaluate();
    const entry = pickBuiltinEffect(kind, roll.total);
    return {
      sourceType: "builtin",
      sourceName: isFumble ? "Built-in Fumble Table" : "Built-in Critical Table",
      title: `${entry.title} (${entry.index}/${entry.total})`,
      text: entry.effect,
      isHtml: false,
      img: null,
      roll,
    };
  }

  const doc = await resolveSourceDocument(sourceRef);
  if (!doc) {
    console.warn(`CTS DND 3.5 | Configured ${kind} effect source not found: ${sourceRef}`);
    return {
      sourceType: "missing",
      sourceName: sourceRef,
      title: isFumble ? "Fumble source not found" : "Critical source not found",
      text: `Could not find "${sourceRef}". Check System Settings → Critical Hits & Fumbles.`,
      isHtml: false,
      img: null,
      roll: null,
    };
  }

  if (doc.documentName === "RollTable") {
    try {
      const canDraw = (doc.isOwner || game.user?.isGM) && doc.replacement === false && !doc.pack;
      const drawRes = canDraw ? await doc.draw({ displayChat: false }) : await doc.roll();
      const results = drawRes?.results ?? [];
      if (!results.length) {
        return {
          sourceType: "table",
          sourceName: doc.name,
          title: doc.name,
          text: "No result drawn from table (it may be empty or all results already drawn).",
          isHtml: false,
          img: doc.img || null,
          roll: drawRes?.roll ?? null,
        };
      }
      const first = results[0];
      const title = results.length === 1 ? (first.name || doc.name) : doc.name;
      const parts = results.map((r) => {
        const body = r.description || r.text || r.name || "";
        return results.length > 1 && r.name && body !== r.name ? `<strong>${escapeHtml(r.name)}</strong>: ${body}` : body;
      });
      return {
        sourceType: "table",
        sourceName: doc.name,
        title,
        text: parts.join("<hr />"),
        isHtml: true,
        img: first.img || doc.img || null,
        roll: drawRes?.roll ?? null,
      };
    } catch (err) {
      console.warn(`CTS DND 3.5 | Failed rolling table ${doc.name}`, err);
      return {
        sourceType: "missing",
        sourceName: doc.name,
        title: `Error rolling ${doc.name}`,
        text: err?.message || "Table draw failed.",
        isHtml: false,
        img: null,
        roll: null,
      };
    }
  }

  if (doc.documentName === "Cards") {
    try {
      let note = "";
      let card = null;
      let roll = null;

      const discardPile = discardRef ? await resolveSourceDocument(discardRef) : null;
      const canPass =
        discardPile?.documentName === "Cards" &&
        (doc.isOwner || game.user?.isGM) &&
        (discardPile.isOwner || game.user?.isGM) &&
        !doc.pack &&
        !discardPile.pack;

      if (canPass) {
        if (!doc.availableCards?.length) {
          await doc.recall({ chatNotification: false });
          await doc.shuffle({ chatNotification: false });
          note = "Deck recalled and shuffled.";
        }
        const how = foundry?.CONST?.CARD_DRAW_MODES?.RANDOM ?? CONST?.CARD_DRAW_MODES?.RANDOM ?? 2;
        const drawn = await doc.draw(discardPile, 1, { how, chatNotification: false });
        card = Array.isArray(drawn) ? drawn[0] : drawn;
      } else {
        const pool = doc.availableCards?.length ? [...doc.availableCards] : Array.from(doc.cards ?? []);
        if (!pool.length) {
          return {
            sourceType: "cards",
            sourceName: doc.name,
            title: doc.name,
            text: "This deck has no cards.",
            isHtml: false,
            img: doc.img || null,
            roll: null,
          };
        }
        roll = new foundry.dice.Roll(`1d${pool.length}`);
        await roll.evaluate();
        card = pool[roll.total - 1];
      }

      if (!card) {
        return {
          sourceType: "cards",
          sourceName: doc.name,
          title: doc.name,
          text: "No card could be drawn from this deck.",
          isHtml: false,
          img: doc.img || null,
          roll,
        };
      }

      const face = card.currentFace ?? card.faces?.[0] ?? null;
      const title = face?.name || card.name || doc.name;
      const body = face?.text || card.description || "";
      const img = face?.img || card.img || doc.img || null;
      return {
        sourceType: "cards",
        sourceName: doc.name,
        title,
        text: body,
        isHtml: true,
        img,
        roll,
        note,
      };
    } catch (err) {
      console.warn(`CTS DND 3.5 | Failed drawing card from ${doc.name}`, err);
      return {
        sourceType: "missing",
        sourceName: doc.name,
        title: `Error drawing from ${doc.name}`,
        text: err?.message || "Card draw failed.",
        isHtml: false,
        img: null,
        roll: null,
      };
    }
  }

  return {
    sourceType: "missing",
    sourceName: doc.name || sourceRef,
    title: "Unsupported source type",
    text: `Expected a RollTable or Cards deck, but "${doc.name}" is a ${doc.documentName}.`,
    isHtml: false,
    img: null,
    roll: null,
  };
}

/**
 * Render a drawn crit/fumble effect into HTML suitable for a chat card.
 * @param {"crit"|"fumble"} kind
 * @param {object} effect
 * @returns {Promise<string>}
 */
export async function renderEffectHtml(kind, effect) {
  if (!effect) return "";
  const isFumble = kind === "fumble";
  const cls = isFumble ? "cts-cf-card cts-cf-card--fumble" : "cts-cf-card cts-cf-card--crit";
  const badge = isFumble ? "Fumble Effect" : "Critical Effect";
  const imgHtml = effect.img
    ? `<img class="cts-cf-card-img" src="${escapeHtml(effect.img)}" alt="" width="36" height="36" />`
    : "";
  const bodyHtml = effect.isHtml ? await enrichText(effect.text) : `<p>${escapeHtml(effect.text)}</p>`;
  const noteHtml = effect.note ? `<p class="cts-cf-card-note">${escapeHtml(effect.note)}</p>` : "";
  return `
    <div class="${cls}">
      <div class="cts-cf-card-head">
        ${imgHtml}
        <div>
          <div class="cts-cf-card-badge">${badge} · ${escapeHtml(effect.sourceName)}</div>
          <div class="cts-cf-card-title">${escapeHtml(effect.title)}</div>
        </div>
      </div>
      <div class="cts-cf-card-body">${bodyHtml}</div>
      ${noteHtml}
    </div>
  `.trim();
}

/**
 * Execute an auto-kill update locally (sets HP to -10, marks dead status, marks combatant defeated).
 * @param {{ targetActorUuid: string, targetTokenUuid?: string|null }} params
 */
async function executeAutoKillLocal({ targetActorUuid, targetTokenUuid = null }) {
  try {
    let actor = null;
    let tokenDoc = null;

    if (targetTokenUuid && typeof fromUuid === "function") {
      const tDoc = await fromUuid(targetTokenUuid);
      if (tDoc?.documentName === "Token") {
        tokenDoc = tDoc;
        actor = tDoc.actor;
      }
    }
    if (!actor && targetActorUuid && typeof fromUuid === "function") {
      const aDoc = await fromUuid(targetActorUuid);
      actor = aDoc?.documentName === "Token" ? aDoc.actor : aDoc;
    }
    if (!actor || actor.documentName !== "Actor") {
      return { ok: false, error: "Target actor could not be found." };
    }

    const persistTarget = actorForPersist(actor) ?? actor;
    const curHp = Math.floor(Number(persistTarget.system?.attributes?.hp?.value) || 0);
    if (curHp > -10) {
      await persistTarget.update({ "system.attributes.hp.value": -10 });
    }

    try {
      if (typeof persistTarget.toggleStatusEffect === "function") {
        await persistTarget.toggleStatusEffect("dead", { active: true, overlay: true });
      }
    } catch {
      /* optional status icon */
    }

    if (game.combat?.combatants) {
      const combatant = game.combat.combatants.find((c) => {
        if (tokenDoc && c.tokenId) return c.tokenId === tokenDoc.id;
        return c.actorId === actor.id || c.actor === actor;
      });
      if (combatant && !combatant.defeated) {
        await combatant.update({ defeated: true });
      }
    }

    return { ok: true, targetName: tokenDoc?.name || actor.name };
  } catch (err) {
    console.warn("CTS DND 3.5 | Auto-kill update failed.", err);
    return { ok: false, error: err?.message || "Auto-kill failed." };
  }
}

function sendGmSocket(payload) {
  const activeGm = game.users?.activeGM ?? game.users?.find((u) => u.active && u.isGM);
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "No active GM connected." });
  }
  const requestId = foundry.utils.randomID();
  return new Promise((resolve) => {
    pendingSocketRequests.set(requestId, resolve);
    game.socket.emit(`system.${SYSTEM_ID}`, {
      ...payload,
      requestId,
      userId: game.user.id,
      gmUserId: activeGm.id,
    });
    window.setTimeout(() => {
      if (pendingSocketRequests.has(requestId)) {
        pendingSocketRequests.delete(requestId);
        resolve({ ok: false, error: "Timed out waiting for GM." });
      }
    }, 10000);
  });
}

/**
 * Apply auto-kill to a target actor/token, routing through the GM socket if the player does not own it.
 * @param {Actor|null} targetActor
 * @param {Token|TokenDocument|null} [targetToken]
 */
export async function applyAutoKill(targetActor, targetToken = null) {
  if (!targetActor) return { ok: false, error: "No target selected." };
  const tokenDoc = targetToken?.document ?? (targetToken?.documentName === "Token" ? targetToken : null);
  const payload = {
    targetActorUuid: targetActor.uuid,
    targetTokenUuid: tokenDoc?.uuid ?? null,
  };
  if (targetActor.isOwner || game.user?.isGM) {
    return executeAutoKillLocal(payload);
  }
  return sendGmSocket({ action: "critFumbleAutoKill", ...payload });
}

/**
 * If an active combat is currently on this actor's turn, advance to the next turn.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
export async function endActorTurnIfActive(actor) {
  const combat = game.combat;
  if (!combat?.started || !combat.combatant || !actor) return false;
  const current = combat.combatant;
  const matches =
    current.actor === actor ||
    (current.actorId && current.actorId === actor.id);
  if (!matches) return false;

  const canAdvance = game.user?.isGM || current.isOwner || actor.isOwner;
  if (!canAdvance) return false;

  try {
    await combat.nextTurn();
    return true;
  } catch (err) {
    console.warn("CTS DND 3.5 | Could not end actor turn on fumble.", err);
    return false;
  }
}

/**
 * Register socket listener for GM-routed crit/fumble actions (e.g. triple-20 auto-kill).
 */
export function registerCritFumbleSockets() {
  game.socket.on(`system.${SYSTEM_ID}`, async (data) => {
    if (!data) return;

    if (data.type === "critFumbleResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingSocketRequests.get(data.requestId);
      if (resolve) {
        pendingSocketRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (!game.user?.isGM) return;
    if (data.gmUserId && data.gmUserId !== game.user.id) return;

    if (data.action === "critFumbleAutoKill") {
      const result = await executeAutoKillLocal({
        targetActorUuid: data.targetActorUuid,
        targetTokenUuid: data.targetTokenUuid,
      });
      game.socket.emit(`system.${SYSTEM_ID}`, {
        type: "critFumbleResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    }
  });
}

/**
 * Register chat message click handlers for manual crit/fumble draw buttons
 * (shown when rolling a nat 20 or nat 1 without a targeted token).
 */
export function registerCritFumbleChatHooks() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const buttons = html.querySelectorAll?.(".cts-cf-draw-btn");
    if (!buttons?.length) return;
    for (const btn of buttons) {
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        const kind = btn.dataset.ctsCfKind === "fumble" ? "fumble" : "crit";
        btn.disabled = true;
        try {
          const effect = await drawCritFumbleEffect(kind);
          if (!effect) {
            ui.notifications?.info("No critical/fumble effect source is configured.");
            btn.disabled = false;
            return;
          }
          const cardHtml = await renderEffectHtml(kind, effect);
          const rolls = effect.roll ? [effect.roll] : [];
          await foundry.documents.BaseChatMessage.create({
            speaker: message.speaker,
            rolls,
            flavor: kind === "fumble" ? "Critical Fumble Effect" : "Critical Hit Effect",
            content: `<div class="cts-dnd-35 chat-card">${cardHtml}</div>`,
          });
          btn.textContent = kind === "fumble" ? "Fumble effect drawn" : "Critical effect drawn";
        } catch (err) {
          console.warn("CTS DND 3.5 | Failed drawing crit/fumble effect from chat button.", err);
          btn.disabled = false;
        }
      });
    }
  });
}
