/**
 * Foundry runtime helpers for Critical Hit & Fumble card/table draws,
 * triple-nat-20 auto-kill, nat-1 turn skip, socket routing, and chat buttons.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { tokenDistanceFt } from "../helpers/combat-resolution.mjs";
import {
  BUILTIN_CRIT_EFFECTS,
  BUILTIN_FUMBLE_EFFECTS,
  classifyAttackTargeting,
  clearHealClearedEffects,
  computeBellRingerDc,
  computeSelfStrikeDamage,
  directionFromD8,
  extractBaseDamageFormula,
  isNaturalOrUnarmedWeapon,
  pickBuiltinEffect,
  resolveTargetDefenseForAttack,
  tickCritFumbleEffectsOnTurnStart,
} from "../helpers/crit-fumble.mjs";
import { executeApplyDamage } from "./combat-damage.mjs";
import { getHouseRules } from "./house-rules.mjs";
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
    console.warn("CTS 3.5e SRD | Text enrichment failed for crit/fumble effect.", err);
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
  const hr = getHouseRules();
  const enabled = Boolean(
    hr.nat20AutoCrit || hr.nat1Fumble || hr.critConfirmDrawsTable || hr.fumbleConfirmDrawsTable
  );
  return {
    enabled,
    nat20AutoCrit: hr.nat20AutoCrit,
    autoConfirmCrits: hr.autoConfirmCrits,
    critConfirmDrawsTable: hr.critConfirmDrawsTable,
    expandedCritDrawsTable: hr.expandedCritDrawsTable,
    triple20AutoKill: hr.triple20AutoKill,
    critDamageMode: hr.critDamageMode,
    nat1Fumble: hr.nat1Fumble,
    fumbleConfirmDrawsTable: hr.fumbleConfirmDrawsTable,
    fumbleLosesTurn: hr.fumbleLosesTurn,
    autoApplyKill: hr.triple20AutoKill,
    autoEndTurn: hr.fumbleLosesTurn,
    autoApplyEffects: hr.autoApplyCritFumbleEffects,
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
      effectId: entry.id,
      entryTitle: entry.title,
      title: `${entry.title} (${entry.index}/${entry.total})`,
      text: entry.effect,
      isHtml: false,
      img: null,
      roll,
    };
  }

  const doc = await resolveSourceDocument(sourceRef);
  if (!doc) {
    console.warn(`CTS 3.5e SRD | Configured ${kind} effect source not found: ${sourceRef}`);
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
      console.warn(`CTS 3.5e SRD | Failed rolling table ${doc.name}`, err);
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
      console.warn(`CTS 3.5e SRD | Failed drawing card from ${doc.name}`, err);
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
 * @param {{ summaryLines?: string[] }} [autoResult]
 * @returns {Promise<string>}
 */
export async function renderEffectHtml(kind, effect, autoResult = null) {
  if (!effect) return "";
  const isFumble = kind === "fumble";
  const cls = isFumble ? "cts-cf-card cts-cf-card--fumble" : "cts-cf-card cts-cf-card--crit";
  const badge = isFumble ? "Fumble Effect" : "Critical Effect";
  const imgHtml = effect.img
    ? `<img class="cts-cf-card-img" src="${escapeHtml(effect.img)}" alt="" width="36" height="36" />`
    : "";
  const bodyHtml = effect.isHtml ? await enrichText(effect.text) : `<p>${escapeHtml(effect.text)}</p>`;
  const lines = Array.isArray(autoResult?.summaryLines) ? autoResult.summaryLines.filter(Boolean) : [];
  const autoHtml = lines.length
    ? `<div class="cts-cf-card-auto">${lines.map((line) => `<div class="cts-cf-card-auto-line">${escapeHtml(line)}</div>`).join("")}</div>`
    : "";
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
      ${autoHtml}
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
        if (c.actor?.uuid && actor.uuid) return c.actor.uuid === actor.uuid;
        return !actor.isToken && (c.actorId === actor.id || c.actor === actor);
      });
      if (combatant && !combatant.defeated) {
        await combatant.update({ defeated: true });
      }
    }

    return { ok: true, targetName: tokenDoc?.name || actor.name };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Auto-kill update failed.", err);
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
    (actor.token?.id && current.tokenId === actor.token.id) ||
    (current.actor?.uuid && actor.uuid && current.actor.uuid === actor.uuid) ||
    (!actor.isToken && (current.actor === actor || (current.actorId && current.actorId === actor.id)));
  if (!matches) return false;

  const canAdvance = game.user?.isGM || current.isOwner || actor.isOwner;
  if (!canAdvance) return false;

  try {
    await combat.nextTurn();
    return true;
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not end actor turn on fumble.", err);
    return false;
  }
}

/**
 * Resolve an Actor (and optional TokenDocument) from UUIDs.
 */
async function resolveActorAndToken(actorUuid, tokenUuid = null) {
  let actor = null;
  let tokenDoc = null;
  if (tokenUuid && typeof fromUuid === "function") {
    try {
      const tDoc = await fromUuid(tokenUuid);
      if (tDoc?.documentName === "Token") {
        tokenDoc = tDoc;
        actor = tDoc.actor;
      }
    } catch {
      /* ignore */
    }
  }
  if (!actor && actorUuid && typeof fromUuid === "function") {
    try {
      const aDoc = await fromUuid(actorUuid);
      actor = aDoc?.documentName === "Token" ? aDoc.actor : aDoc;
    } catch {
      /* ignore */
    }
  }
  return { actor: actor?.documentName === "Actor" ? actor : null, tokenDoc };
}

/**
 * Execute structured crit/fumble actor mutations locally (requires owner or GM).
 */
async function executeActorMutationLocal({ actorUuid, tokenUuid = null, operations = [] }) {
  try {
    const { actor } = await resolveActorAndToken(actorUuid, tokenUuid);
    if (!actor) return { ok: false, error: "Actor could not be found." };
    const target = actorForPersist(actor) ?? actor;

    const patch = {};
    let currentEffects = null;
    const ensureEffects = () => {
      if (currentEffects === null) {
        const raw = target.getFlag?.(SYSTEM_ID, "critFumbleEffects") ?? target.flags?.[SYSTEM_ID]?.critFumbleEffects;
        currentEffects = Array.isArray(raw) ? foundry.utils.deepClone(raw) : [];
      }
      return currentEffects;
    };

    const damageOps = [];
    const unequipIds = [];

    const validCondKeys = new Set((CTSDND35.statusConditions || []).map((c) => c.key));
    const clampNum = (v, min = -100, max = 100) => {
      if (v == null || v === "") return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : undefined;
    };

    for (const op of operations) {
      if (!op || typeof op !== "object") continue;
      if (op.type === "condition" && op.key && validCondKeys.has(String(op.key))) {
        const key = String(op.key);
        const active = op.active !== false;
        patch[`system.details.status.conditions.${key}`] = active;
        if (active && op.rounds != null && Number.isFinite(Number(op.rounds))) {
          patch[`system.details.status.durations.${key}`] = Math.max(1, Math.min(1000, Math.floor(Number(op.rounds))));
        } else if (!active) {
          patch[`system.details.status.durations.${key}`] = 0;
        }
      } else if (op.type === "abilityDamage" && (op.ability === "str" || op.ability === "dex")) {
        const cur = Math.floor(Number(target.system?.abilities?.[op.ability]?.damage) || 0);
        const add = Math.max(0, Math.min(100, Math.floor(Number(op.amount) || 0)));
        if (add > 0) patch[`system.abilities.${op.ability}.damage`] = cur + add;
      } else if (op.type === "addEffect" && op.effect && typeof op.effect === "object") {
        const list = ensureEffects();
        const raw = op.effect;
        const entry = {
          id: typeof raw.id === "string" && raw.id.length <= 64 ? raw.id : foundry.utils.randomID(),
          kind: raw.kind === "fumble" ? "fumble" : "crit",
          title: String(raw.title || "Effect").slice(0, 120),
          note: String(raw.note || "").slice(0, 300),
          effectKey: typeof raw.effectKey === "string" ? raw.effectKey.slice(0, 160) : undefined,
          roundsLeft: raw.roundsLeft == null ? null : clampNum(raw.roundsLeft, 0, 1000) ?? null,
          tickMode: raw.tickMode === "attacker" ? "attacker" : "self",
          sourceActorUuid: typeof raw.sourceActorUuid === "string" ? raw.sourceActorUuid.slice(0, 120) : undefined,
          clearOnHeal: Boolean(raw.clearOnHeal),
          clearOnRest: Boolean(raw.clearOnRest),
          flatFooted: Boolean(raw.flatFooted),
          acBonus: clampNum(raw.acBonus, -50, 50),
          attackBonus: clampNum(raw.attackBonus, -50, 50),
          damageBonus: clampNum(raw.damageBonus, -50, 50),
          speedHalves: clampNum(raw.speedHalves, 0, 4),
          bleedFormula: typeof raw.bleedFormula === "string" ? raw.bleedFormula.slice(0, 32) : undefined,
          followUpCondition: typeof raw.followUpCondition === "string" && validCondKeys.has(raw.followUpCondition) ? raw.followUpCondition : undefined,
          followUpRounds: clampNum(raw.followUpRounds, 1, 1000),
        };
        const key = entry.effectKey || `${entry.kind}:${entry.title}`;
        entry.effectKey = key;
        const filtered = list.filter((e) => (e?.effectKey || `${e?.kind}:${e?.title}`) !== key);
        filtered.push(entry);
        currentEffects = filtered;
      } else if (op.type === "removeEffect" && op.effectId) {
        const list = ensureEffects();
        currentEffects = list.filter((e) => e?.id !== op.effectId);
      } else if (op.type === "unequipItem" && op.itemId) {
        unequipIds.push(op.itemId);
      } else if (op.type === "damage") {
        damageOps.push({ amount: Math.max(0, Math.floor(Number(op.amount) || 0)), nonlethal: Boolean(op.nonlethal) });
      }
    }

    if (currentEffects !== null) {
      patch[`flags.${SYSTEM_ID}.critFumbleEffects`] = currentEffects;
    }

    if (Object.keys(patch).length) {
      await target.update(patch);
    }

    for (const itemId of unequipIds) {
      const item = target.items?.get(itemId);
      if (item && item.system?.equipped !== false) {
        await item.update({ "system.equipped": false });
      }
    }

    const damageResults = [];
    for (const dmg of damageOps) {
      if (dmg.amount > 0) {
        const res = await executeApplyDamage({
          targetActorUuid: target.uuid,
          amount: dmg.amount,
          nonlethal: dmg.nonlethal,
        });
        damageResults.push(res);
      }
    }

    return { ok: true, targetName: target.name, damageResults };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to apply crit/fumble mutation.", err);
    return { ok: false, error: err?.message || "Failed to apply effect." };
  }
}

async function mutateActor(actor, operations, token = null) {
  if (!actor || !operations?.length) return { ok: false, error: "No actor or operations." };
  const tokenDoc = token?.document ?? (token?.documentName === "Token" ? token : null);
  const payload = {
    actorUuid: actor.uuid,
    tokenUuid: tokenDoc?.uuid ?? null,
    operations,
  };
  if (actor.isOwner || game.user?.isGM) {
    return executeActorMutationLocal(payload);
  }
  return sendGmSocket({ action: "critFumbleMutateActor", ...payload });
}

/**
 * Remove a specific tracked crit/fumble effect from an actor by ID.
 * @param {Actor} actor
 * @param {string} effectId
 */
export async function removeCritFumbleEffectFromActor(actor, effectId) {
  if (!actor || !effectId) return { ok: false };
  return mutateActor(actor, [{ type: "removeEffect", effectId }]);
}

async function evalRoll(formula, rolls) {
  const roll = new foundry.dice.Roll(String(formula));
  await roll.evaluate();
  if (Array.isArray(rolls)) rolls.push(roll);
  return roll;
}

function getSaveTotal(actor, saveKey) {
  return Math.floor(Number(actor?.system?.attributes?.savingThrows?.[saveKey]?.total) || 0);
}

function getPrimaryAttackBonus(actor) {
  const bab = Math.floor(Number(actor?.system?.attributes?.bab?.total) || 0);
  const str = Math.floor(Number(actor?.system?.abilities?.str?.mod) || 0);
  const dex = Math.floor(Number(actor?.system?.abilities?.dex?.mod) || 0);
  const items = actor?.items ?? [];
  let best = bab + Math.max(str, dex);
  for (const item of items) {
    if ((item.type === "weapon" || item.type === "attack") && item.system?.derived?.attackBonuses?.length) {
      if (item.type === "weapon" && item.system?.equipped === false) continue;
      best = Math.max(best, Math.floor(Number(item.system.derived.attackBonuses[0]) || 0));
    }
  }
  return best;
}

function findEquippedDisarmableWeapon(actor) {
  const items = actor?.items ?? [];
  for (const item of items) {
    if (item.type !== "weapon") continue;
    if (item.system?.equipped === false) continue;
    if (isNaturalOrUnarmedWeapon(item.system, item.name)) continue;
    return item;
  }
  return null;
}

function findAdjacentAllyToken(targetToken, attackerToken, attackerActor) {
  if (!targetToken || !canvas?.tokens?.placeables?.length) return null;
  const targetDoc = targetToken.document ?? targetToken;
  const attackerDoc = attackerToken?.document ?? attackerToken ?? null;
  const gridSize = Math.max(1, Number(canvas?.grid?.size) || Number(canvas?.dimensions?.size) || 100);
  const gridDist = Math.max(1, Number(canvas?.grid?.distance) || Number(canvas?.dimensions?.distance) || 5);
  const attackerDisp = attackerDoc?.disposition ?? attackerActor?.prototypeToken?.disposition ?? 1;

  let closest = null;
  let closestDist = Infinity;
  for (const tok of canvas.tokens.placeables) {
    if (!tok || tok.id === targetDoc?.id || (attackerDoc && tok.id === attackerDoc.id)) continue;
    if (!attackerDoc && attackerActor && tok.actor?.uuid === attackerActor.uuid) continue;
    if (tok.document?.disposition !== attackerDisp) continue;
    const a = tok.actor;
    if (!a) continue;
    if (a.statuses?.has?.("dead") || a.system?.details?.status?.conditions?.dead) continue;
    const dist = tokenDistanceFt(tok, targetToken, gridSize, gridDist);
    if (dist != null && dist <= gridDist && dist < closestDist) {
      closestDist = dist;
      closest = tok;
    }
  }
  return closest;
}

function formatDamageSuffix(dmgRes) {
  if (!dmgRes || !dmgRes.ok) return "";
  const parts = [];
  if (dmgRes.tempAbsorbed > 0) parts.push(`${dmgRes.tempAbsorbed} temp HP`);
  if (Array.isArray(dmgRes.statusAdded) && dmgRes.statusAdded.length) {
    parts.push(dmgRes.statusAdded.join(", "));
  }
  return parts.length ? ` (${parts.join(", ")})` : "";
}

/**
 * Automate a drawn built-in Critical Hit or Fumble effect.
 *
 * @param {"crit"|"fumble"} kind
 * @param {object} effect       Result of `drawCritFumbleEffect`.
 * @param {object} [ctx]
 * @param {Actor|null} [ctx.attacker]
 * @param {Token|TokenDocument|null} [ctx.attackerToken]
 * @param {Actor|null} [ctx.target]
 * @param {Token|TokenDocument|null} [ctx.targetToken]
 * @param {Item|null} [ctx.item]
 * @param {object|null} [ctx.itemSystem]
 * @param {string} [ctx.itemName]
 * @param {object|null} [ctx.derived]
 * @param {string} [ctx.baseDamageFormula]
 * @param {number|null} [ctx.attackBonus]
 * @param {boolean} [ctx.nonlethal]
 * @param {boolean} [ctx.applyExtraDamageNow]  When true (e.g. manual chat draw button), applies bonus damage immediately.
 * @returns {Promise<{
 *   applied: boolean,
 *   summaryLines: string[],
 *   rolls: Roll[],
 *   ignoreDr: boolean,
 *   extraCritMult: number,
 *   extraDamage: number,
 *   extraDamageLabel: string
 * }>}
 */
export async function applyBuiltinCritFumbleEffect(kind, effect, ctx = {}) {
  const result = {
    applied: false,
    summaryLines: [],
    rolls: [],
    ignoreDr: false,
    extraCritMult: 0,
    extraDamage: 0,
    extraDamageLabel: "",
  };

  if (!effect || effect.sourceType !== "builtin" || !effect.effectId) return result;
  const settings = getCritFumbleSettings();
  if (!settings.autoApplyEffects) return result;

  const {
    attacker = null,
    attackerToken = null,
    target = null,
    targetToken = null,
    item = null,
    itemSystem = item?.system ?? null,
    itemName = item?.name ?? "",
    derived = item?.system?.derived ?? null,
    baseDamageFormula = "",
    attackBonus = null,
    nonlethal = Boolean(derived?.nonlethal || itemSystem?.nonlethal),
    applyExtraDamageNow = false,
  } = ctx;

  const attackerName = attackerToken?.name || attacker?.name || "Attacker";
  const targetName = targetToken?.name || target?.name || "Target";
  const { isRanged } = classifyAttackTargeting(itemSystem || {});
  const isNatural = isNaturalOrUnarmedWeapon(itemSystem || {}, itemName);
  const id = effect.effectId;
  const entryTitle = effect.entryTitle || effect.title || id;

  const noteMutation = (res, successText) => {
    if (res?.ok) {
      result.applied = true;
      result.summaryLines.push(`Applied: ${successText}`);
    } else if (res?.error) {
      result.summaryLines.push(`Could not auto-apply (${res.error}).`);
    }
  };

  try {
    if (kind === "crit") {
      switch (id) {
        case "bleeding-wound": {
          if (!target) {
            result.summaryLines.push("No target selected — apply 1d6 bleed manually.");
            break;
          }
          const res = await mutateActor(
            target,
            [{
              type: "addEffect",
              effect: {
                effectKey: "crit:bleeding-wound",
                title: "Bleeding Wound",
                kind: "crit",
                roundsLeft: null,
                tickOn: "self",
                bleedFormula: "1d6",
                clearOnHeal: true,
                note: "1d6 bleed each turn (DC 15 Heal or magical healing)",
              },
            }],
            targetToken
          );
          noteMutation(res, `${targetName} is bleeding (1d6 damage at start of each turn until healed).`);
          break;
        }

        case "bell-ringer": {
          if (!target) {
            result.summaryLines.push("No target selected — target must make a Fortitude save or be stunned 1 round.");
            break;
          }
          const dc = computeBellRingerDc(attacker, isRanged);
          const fortBonus = getSaveTotal(target, "fort");
          const save = await evalRoll(`1d20 + ${fortBonus}`, result.rolls);
          const passed = save.total >= dc;
          const cond = passed ? "dazed" : "stunned";
          const res = await mutateActor(target, [{ type: "condition", key: cond, active: true, rounds: 1 }], targetToken);
          noteMutation(
            res,
            `${targetName} Fort save ${save.total} vs DC ${dc} (${passed ? "success" : "failed"}) — ${cond} for 1 round.`
          );
          break;
        }

        case "knockdown": {
          if (!target) {
            result.summaryLines.push("No target selected — target must make a Reflex save DC 15 or fall prone.");
            break;
          }
          const refBonus = getSaveTotal(target, "ref");
          const save = await evalRoll(`1d20 + ${refBonus}`, result.rolls);
          if (save.total >= 15) {
            result.applied = true;
            result.summaryLines.push(`${targetName} Reflex save ${save.total} vs DC 15 — saved (not knocked prone).`);
          } else {
            const res = await mutateActor(target, [{ type: "condition", key: "prone", active: true }], targetToken);
            noteMutation(res, `${targetName} Reflex save ${save.total} vs DC 15 — failed, knocked prone.`);
          }
          break;
        }

        case "disarming-strike": {
          if (!target) {
            result.summaryLines.push("No target selected — roll an opposed disarm check manually.");
            break;
          }
          const atkBon = attackBonus != null && Number.isFinite(Number(attackBonus))
            ? Math.floor(Number(attackBonus))
            : getPrimaryAttackBonus(attacker);
          const defBon = getPrimaryAttackBonus(target);
          const atkRoll = await evalRoll(`1d20 + ${atkBon}`, result.rolls);
          const defRoll = await evalRoll(`1d20 + ${defBon}`, result.rolls);
          if (atkRoll.total > defRoll.total) {
            const weapon = findEquippedDisarmableWeapon(target);
            if (weapon) {
              const res = await mutateActor(target, [{ type: "unequipItem", itemId: weapon.id }], targetToken);
              noteMutation(
                res,
                `Disarm check ${atkRoll.total} vs ${defRoll.total} — ${targetName} disarmed (${weapon.name} unequipped).`
              );
            } else {
              result.applied = true;
              result.summaryLines.push(
                `Disarm check ${atkRoll.total} vs ${defRoll.total} — ${attackerName} wins (no equipped weapon to unequip).`
              );
            }
          } else {
            result.applied = true;
            result.summaryLines.push(`Disarm check ${atkRoll.total} vs ${defRoll.total} — ${targetName} keeps their weapon.`);
          }
          break;
        }

        case "hamstring": {
          if (!target) {
            result.summaryLines.push("No target selected — halve target's speed manually.");
            break;
          }
          const res = await mutateActor(
            target,
            [{
              type: "addEffect",
              effect: {
                effectKey: "crit:hamstring",
                title: "Hamstring",
                kind: "crit",
                roundsLeft: null,
                tickOn: "none",
                speedHalf: true,
                clearOnHeal: true,
                note: "Land speed halved (until healed or DC 15 Heal)",
              },
            }],
            targetToken
          );
          noteMutation(res, `${targetName}'s base land speed is halved until healed.`);
          break;
        }

        case "staggering-blow": {
          const dur = await evalRoll("1d4", result.rolls);
          if (!target) {
            result.summaryLines.push(`Rolled ${dur.total} round(s) staggered — no target selected.`);
            break;
          }
          const res = await mutateActor(
            target,
            [{ type: "condition", key: "staggered", active: true, rounds: dur.total }],
            targetToken
          );
          noteMutation(res, `${targetName} is staggered for ${dur.total} round${dur.total === 1 ? "" : "s"}.`);
          break;
        }

        case "blinding-slash": {
          const dazzleDur = await evalRoll("1d4", result.rolls);
          if (!target) {
            result.summaryLines.push(`Blinded 1 round, then dazzled ${dazzleDur.total} round(s) — no target selected.`);
            break;
          }
          const res = await mutateActor(
            target,
            [
              { type: "condition", key: "blinded", active: true, rounds: 1 },
              {
                type: "addEffect",
                effect: {
                  effectKey: "crit:blinding-slash",
                  title: "Blinding Slash",
                  kind: "crit",
                  roundsLeft: 1,
                  tickOn: "self",
                  onExpireCondition: { key: "dazzled", rounds: dazzleDur.total },
                  note: `Blinded 1r, then dazzled ${dazzleDur.total}r`,
                },
              },
            ],
            targetToken
          );
          noteMutation(
            res,
            `${targetName} is blinded for 1 round (then dazzled for ${dazzleDur.total} round${dazzleDur.total === 1 ? "" : "s"}).`
          );
          break;
        }

        case "sundered-guard": {
          if (!target) {
            result.summaryLines.push("No target selected — apply −4 AC until start of your next turn.");
            break;
          }
          const res = await mutateActor(
            target,
            [{
              type: "addEffect",
              effect: {
                effectKey: "crit:sundered-guard",
                title: "Sundered Guard",
                kind: "crit",
                roundsLeft: 1,
                tickOn: "source",
                sourceActorUuid: attacker?.uuid ?? null,
                acBonus: -4,
                note: `−4 AC until start of ${attackerName}'s next turn`,
              },
            }],
            targetToken
          );
          noteMutation(res, `${targetName} takes −4 AC until the start of ${attackerName}'s next turn.`);
          break;
        }

        case "pinpoint-strike": {
          const extra = await evalRoll("1d10", result.rolls);
          result.extraDamage = Math.max(0, Math.floor(Number(extra.total) || 0));
          result.extraDamageLabel = "precision";
          if (applyExtraDamageNow && target && result.extraDamage > 0) {
            const res = await mutateActor(target, [{ type: "damage", amount: result.extraDamage, nonlethal }], targetToken);
            const suffix = formatDamageSuffix(res.damageResults?.[0]);
            noteMutation(res, `+${result.extraDamage} extra precision damage applied to ${targetName}${suffix}.`);
          } else {
            result.applied = true;
            result.summaryLines.push(`Rolled +${result.extraDamage} extra precision damage (1d10).`);
          }
          break;
        }

        case "winded": {
          const mins = await evalRoll("1d4", result.rolls);
          const rounds = mins.total * 10;
          if (!target) {
            result.summaryLines.push(`Fatigued for ${mins.total} min (${rounds} rounds) — no target selected.`);
            break;
          }
          const alreadyFatigued = Boolean(target.system?.details?.status?.conditions?.fatigued);
          const cond = alreadyFatigued ? "exhausted" : "fatigued";
          const res = await mutateActor(
            target,
            [{ type: "condition", key: cond, active: true, rounds }],
            targetToken
          );
          noteMutation(
            res,
            `${targetName} is ${cond} for ${mins.total} minute${mins.total === 1 ? "" : "s"} (${rounds} rounds).`
          );
          break;
        }

        case "ringing-ears": {
          const dur = await evalRoll("1d4", result.rolls);
          if (!target) {
            result.summaryLines.push(`Deafened for ${dur.total} round(s) — no target selected.`);
            break;
          }
          const res = await mutateActor(
            target,
            [{ type: "condition", key: "deafened", active: true, rounds: dur.total }],
            targetToken
          );
          noteMutation(res, `${targetName} is deafened for ${dur.total} round${dur.total === 1 ? "" : "s"}.`);
          break;
        }

        case "off-balance-crit": {
          if (!target) {
            result.summaryLines.push("No target selected — apply −2 attack rolls manually.");
            break;
          }
          const res = await mutateActor(
            target,
            [{
              type: "addEffect",
              effect: {
                effectKey: "crit:off-balance",
                title: "Off-Balance",
                kind: "crit",
                roundsLeft: 2,
                tickOn: "self",
                attackBonus: -2,
                note: "−2 attack rolls until end of next turn",
              },
            }],
            targetToken
          );
          noteMutation(res, `${targetName} takes −2 on attack rolls until the end of its next turn.`);
          break;
        }

        case "armor-gap": {
          const extra = await evalRoll("1d6", result.rolls);
          result.ignoreDr = true;
          result.extraDamage = Math.max(0, Math.floor(Number(extra.total) || 0));
          result.extraDamageLabel = "armor gap";
          if (applyExtraDamageNow && target && result.extraDamage > 0) {
            const res = await mutateActor(target, [{ type: "damage", amount: result.extraDamage, nonlethal }], targetToken);
            const suffix = formatDamageSuffix(res.damageResults?.[0]);
            noteMutation(res, `DR ignored; +${result.extraDamage} extra damage applied to ${targetName}${suffix}.`);
          } else {
            result.applied = true;
            result.summaryLines.push(`Attack ignores DR and adds +${result.extraDamage} extra damage (1d6).`);
          }
          break;
        }

        case "intimidating-strike": {
          if (!target) {
            result.summaryLines.push("No target selected — target must make a Will save DC 15 or be shaken 1d4 rounds.");
            break;
          }
          const willBonus = getSaveTotal(target, "will");
          const save = await evalRoll(`1d20 + ${willBonus}`, result.rolls);
          if (save.total >= 15) {
            result.applied = true;
            result.summaryLines.push(`${targetName} Will save ${save.total} vs DC 15 — saved (not shaken).`);
          } else {
            const dur = await evalRoll("1d4", result.rolls);
            const res = await mutateActor(
              target,
              [{ type: "condition", key: "shaken", active: true, rounds: dur.total }],
              targetToken
            );
            noteMutation(
              res,
              `${targetName} Will save ${save.total} vs DC 15 — failed, shaken for ${dur.total} round${dur.total === 1 ? "" : "s"}.`
            );
          }
          break;
        }

        case "numbing-blow": {
          const dmg = await evalRoll("1d2", result.rolls);
          if (!target) {
            result.summaryLines.push(`Rolled ${dmg.total} Dex damage — no target selected.`);
            break;
          }
          const res = await mutateActor(target, [{ type: "abilityDamage", ability: "dex", amount: dmg.total }], targetToken);
          noteMutation(res, `${targetName} takes ${dmg.total} Dexterity damage.`);
          break;
        }

        case "crushing-force": {
          const dmg = await evalRoll("1d2", result.rolls);
          if (!target) {
            result.summaryLines.push(`Rolled ${dmg.total} Str damage — no target selected.`);
            break;
          }
          const res = await mutateActor(target, [{ type: "abilityDamage", ability: "str", amount: dmg.total }], targetToken);
          noteMutation(res, `${targetName} takes ${dmg.total} Strength damage.`);
          break;
        }

        case "opening-the-guard": {
          result.summaryLines.push(`Prompt: choose one threatening ally to take a free AoO against ${targetName}.`);
          break;
        }

        case "deep-gash": {
          const dur = await evalRoll("1d4", result.rolls);
          if (!target) {
            result.summaryLines.push(`Sickened for ${dur.total} round(s) — no target selected.`);
            break;
          }
          const res = await mutateActor(
            target,
            [{ type: "condition", key: "sickened", active: true, rounds: dur.total }],
            targetToken
          );
          noteMutation(res, `${targetName} is sickened for ${dur.total} round${dur.total === 1 ? "" : "s"}.`);
          break;
        }

        case "momentum": {
          if (!attacker) break;
          const res = await mutateActor(
            attacker,
            [{
              type: "addEffect",
              effect: {
                effectKey: "crit:momentum",
                title: "Momentum",
                kind: "crit",
                roundsLeft: 2,
                tickOn: "self",
                attackBonus: 2,
                note: "+2 morale on attack rolls until end of next turn",
              },
            }],
            attackerToken
          );
          noteMutation(res, `${attackerName} gains +2 on attack rolls until the end of their next turn.`);
          break;
        }

        case "devastating-blow": {
          result.extraCritMult = 1;
          result.applied = true;
          result.summaryLines.push("Applied: critical multiplier increased by +1 for this attack.");
          break;
        }
      }
      return result;
    }

    // --- FUMBLE EFFECTS ---
    switch (id) {
      case "dropped-weapon": {
        if (!attacker) break;
        if (isNatural || !item || item.type !== "weapon") {
          result.summaryLines.push(`${attackerName} is using an unarmed/natural attack — nothing to drop.`);
          break;
        }
        let dirNote = "in your square";
        if (isRanged) {
          const d8 = await evalRoll("1d8", result.rolls);
          dirNote = `to the adjacent ${directionFromD8(d8.total)} square (1d8 = ${d8.total})`;
        }
        const res = await mutateActor(attacker, [{ type: "unequipItem", itemId: item.id }], attackerToken);
        noteMutation(res, `${item.name} dropped ${dirNote} (unequipped).`);
        break;
      }

      case "stumbled": {
        if (!attacker) break;
        const res = await mutateActor(attacker, [{ type: "condition", key: "prone", active: true }], attackerToken);
        noteMutation(res, `${attackerName} falls prone.`);
        break;
      }

      case "wide-open": {
        result.summaryLines.push(`Prompt: GM chooses one threatening foe to take an AoO against ${attackerName}.`);
        break;
      }

      case "off-balance-fumble": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:off-balance",
              title: "Off-Balance",
              kind: "fumble",
              roundsLeft: 2,
              tickOn: "self",
              attackBonus: -2,
              note: "−2 attack rolls until end of next turn",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName} takes −2 on attack rolls until the end of their next turn.`);
        break;
      }

      case "overextended": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:overextended",
              title: "Overextended",
              kind: "fumble",
              roundsLeft: 1,
              tickOn: "self",
              acBonus: -4,
              note: "−4 AC until start of next turn",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName} takes −4 AC until the start of their next turn.`);
        break;
      }

      case "twisted-wrist": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:twisted-wrist",
              title: "Twisted Wrist",
              kind: "fumble",
              roundsLeft: 10,
              tickOn: "self",
              damageBonus: -2,
              clearOnHeal: true,
              note: "−2 weapon damage (1 min / until healed)",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName} takes −2 on damage rolls for 10 rounds (or until healed).`);
        break;
      }

      case "self-strike": {
        if (!attacker) break;
        const formula = baseDamageFormula && baseDamageFormula !== "0"
          ? baseDamageFormula
          : extractBaseDamageFormula(itemSystem || {}, derived || {});
        const dmgRoll = await evalRoll(formula, result.rolls);
        const half = computeSelfStrikeDamage(dmgRoll.total);
        if (half <= 0) {
          result.applied = true;
          result.summaryLines.push(`Rolled base damage ${formula} = ${dmgRoll.total} → half is 0 damage.`);
          break;
        }
        const res = await mutateActor(attacker, [{ type: "damage", amount: half, nonlethal }], attackerToken);
        const suffix = formatDamageSuffix(res.damageResults?.[0]);
        const nlText = nonlethal ? " nonlethal" : "";
        noteMutation(
          res,
          `Base damage ${formula} = ${dmgRoll.total} → ${half}${nlText} damage applied to ${attackerName}${suffix}.`
        );
        break;
      }

      case "tangled-footing": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:tangled-footing",
              title: "Tangled Footing",
              kind: "fumble",
              roundsLeft: 2,
              tickOn: "self",
              speedHalf: true,
              note: "Speed halved on next turn",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName}'s speed is halved for their next turn.`);
        break;
      }

      case "dazed-moment": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:dazed-moment",
              title: "Dazed Moment",
              kind: "fumble",
              roundsLeft: 1,
              tickOn: "self",
              flatFooted: true,
              note: "Flat-footed until start of next turn",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName} is flat-footed until the start of their next turn.`);
        break;
      }

      case "weapon-wedged": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:weapon-wedged",
              title: "Weapon Wedged",
              kind: "fumble",
              roundsLeft: null,
              tickOn: "none",
              note: "Move action (or DC 12 Str check) to free",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName}'s weapon is wedged (move action or DC 12 Str check to free).`);
        break;
      }

      case "pulled-muscle": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [
            { type: "condition", key: "fatigued", active: true, rounds: 10 },
            {
              type: "addEffect",
              effect: {
                effectKey: "fumble:pulled-muscle",
                title: "Pulled Muscle",
                kind: "fumble",
                roundsLeft: 10,
                tickOn: "self",
                clearOnHeal: true,
                clearsCondition: "fatigued",
                note: "Fatigued (1 min rest or magical healing)",
              },
            },
          ],
          attackerToken
        );
        noteMutation(res, `${attackerName} is fatigued for 10 rounds (or until healed).`);
        break;
      }

      case "blinded-by-sweat": {
        const dur = await evalRoll("1d4", result.rolls);
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{ type: "condition", key: "dazzled", active: true, rounds: dur.total }],
          attackerToken
        );
        noteMutation(res, `${attackerName} is dazzled for ${dur.total} round${dur.total === 1 ? "" : "s"}.`);
        break;
      }

      case "broken-grip": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:broken-grip",
              title: "Broken Grip",
              kind: "fumble",
              roundsLeft: null,
              tickOn: "none",
              note: "Spend swift/move action to readjust weapon",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName} has a broken grip (swift/move action to readjust).`);
        break;
      }

      case "spinning-wildly": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{ type: "condition", key: "sickened", active: true, rounds: 1 }],
          attackerToken
        );
        noteMutation(res, `${attackerName} is sickened for 1 round.`);
        break;
      }

      case "friendly-fire": {
        const allyTok = findAdjacentAllyToken(targetToken, attackerToken, attacker);
        if (!allyTok?.actor) {
          if (!attacker) break;
          const res = await mutateActor(
            attacker,
            [{
              type: "addEffect",
              effect: {
                effectKey: "fumble:friendly-fire-ff",
                title: "Friendly Fire (Flat-Footed)",
                kind: "fumble",
                roundsLeft: 1,
                tickOn: "self",
                flatFooted: true,
                note: "Flat-footed until start of next turn",
              },
            }],
            attackerToken
          );
          noteMutation(res, `No adjacent ally — ${attackerName} is flat-footed until their next turn.`);
          break;
        }
        const ally = allyTok.actor;
        const allyName = allyTok.name || ally.name;
        const atkBon = (attackBonus != null && Number.isFinite(Number(attackBonus))
          ? Math.floor(Number(attackBonus))
          : getPrimaryAttackBonus(attacker)) - 4;
        const atkRoll = await evalRoll(`1d20 + ${atkBon}`, result.rolls);
        const nat = atkRoll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;
        const allyDef = resolveTargetDefenseForAttack(ally.system, itemSystem || {});
        const hit = nat !== 1 && (nat === 20 || atkRoll.total >= allyDef.ac);
        if (!hit) {
          result.applied = true;
          result.summaryLines.push(`Stray attack vs ${allyName}: ${atkRoll.total} vs AC ${allyDef.ac} — miss!`);
          break;
        }
        const dmgFormula = String(derived?.damageFormula || baseDamageFormula || extractBaseDamageFormula(itemSystem || {}, derived || {}));
        const dmgRoll = await evalRoll(dmgFormula, result.rolls);
        const dmgAmt = Math.max(1, Math.floor(Number(dmgRoll.total) || 0));
        const res = await mutateActor(ally, [{ type: "damage", amount: dmgAmt, nonlethal }], allyTok);
        const suffix = formatDamageSuffix(res.damageResults?.[0]);
        noteMutation(
          res,
          `Stray attack vs ${allyName}: ${atkRoll.total} vs AC ${allyDef.ac} — HIT for ${dmgAmt}${nonlethal ? " nonlethal" : ""} damage${suffix}!`
        );
        break;
      }

      case "snapped-strap": {
        if (!attacker) break;
        const res = await mutateActor(
          attacker,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:snapped-strap",
              title: "Snapped Strap",
              kind: "fumble",
              roundsLeft: null,
              tickOn: "none",
              acBonus: -2,
              note: "−2 AC (move action to adjust)",
            },
          }],
          attackerToken
        );
        noteMutation(res, `${attackerName} takes −2 AC until they spend a move action to adjust.`);
        break;
      }

      case "bad-footing": {
        const d8 = await evalRoll("1d8", result.rolls);
        const dir = directionFromD8(d8.total);
        result.applied = true;
        result.summaryLines.push(`Random direction: stumble 5 ft ${dir} (1d8 = ${d8.total}; provokes AoOs as normal).`);
        break;
      }

      case "jarring-miss": {
        if (!attacker) break;
        const dmgRoll = await evalRoll("1d4", result.rolls);
        const dmg = Math.max(0, Math.floor(Number(dmgRoll.total) || 0));
        const res = await mutateActor(attacker, [{ type: "damage", amount: dmg, nonlethal: true }], attackerToken);
        const suffix = formatDamageSuffix(res.damageResults?.[0]);
        noteMutation(res, `${attackerName} takes ${dmg} nonlethal damage${suffix}.`);
        break;
      }

      case "clumsy-follow-through": {
        if (!target) {
          result.summaryLines.push("No target selected — target gains +2 on next attack against you.");
          break;
        }
        const res = await mutateActor(
          target,
          [{
            type: "addEffect",
            effect: {
              effectKey: "fumble:clumsy-follow-through",
              title: "Clumsy Follow-Through",
              kind: "fumble",
              roundsLeft: 2,
              tickOn: "self",
              attackBonus: 2,
              note: `+2 on next attack vs ${attackerName}`,
            },
          }],
          targetToken
        );
        noteMutation(res, `${targetName} gains +2 on its next attack roll until the end of its next turn.`);
        break;
      }

      case "damaged-edge": {
        if (!attacker) break;
        if (isNatural) {
          const dmgRoll = await evalRoll("1d6", result.rolls);
          const dmg = Math.max(0, Math.floor(Number(dmgRoll.total) || 0));
          const res = await mutateActor(attacker, [{ type: "damage", amount: dmg, nonlethal: true }], attackerToken);
          const suffix = formatDamageSuffix(res.damageResults?.[0]);
          noteMutation(res, `Natural weapon — ${attackerName} takes ${dmg} nonlethal damage${suffix}.`);
        } else {
          const res = await mutateActor(
            attacker,
            [{
              type: "addEffect",
              effect: {
                effectKey: "fumble:damaged-edge",
                title: "Damaged Edge / String",
                kind: "fumble",
                roundsLeft: null,
                tickOn: "none",
                attackBonus: -1,
                damageBonus: -1,
                note: "−1 attack & damage (repair 1 min out of combat)",
              },
            }],
            attackerToken
          );
          noteMutation(res, `${attackerName} takes −1 attack and damage until weapon is repaired (1 min out of combat).`);
        }
        break;
      }

      default: {
        result.summaryLines.push(`No automated handler for ${entryTitle}.`);
        break;
      }
    }
  } catch (err) {
    console.warn(`CTS 3.5e SRD | Error automating ${kind} effect "${id}".`, err);
    result.summaryLines.push("Could not auto-apply effect; apply manually.");
  }

  return result;
}

/**
 * Process bleed damage and timed crit/fumble effect expirations when a combatant's turn starts.
 * Intended to be called by the active GM (or owner if no GM) from `updateCombat`.
 */
export async function processCritFumbleTurnStart(combat, activeActor) {
  if (!activeActor) return;
  const target = actorForPersist(activeActor) ?? activeActor;
  const rawSelf = target.getFlag?.(SYSTEM_ID, "critFumbleEffects") ?? target.flags?.[SYSTEM_ID]?.critFumbleEffects ?? [];
  const selfTick = tickCritFumbleEffectsOnTurnStart(rawSelf, { mode: "self" });

  // Roll & apply bleed damage
  for (const bleed of selfTick.bleeds) {
    try {
      const roll = await evalRoll(bleed.formula);
      const amt = Math.max(0, Math.floor(Number(roll.total) || 0));
      if (amt > 0) {
        const res = await executeApplyDamage({ targetActorUuid: target.uuid, amount: amt, nonlethal: false });
        const suffix = formatDamageSuffix(res);
        const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
        await ChatMessageDoc.create({
          speaker: ChatMessageDoc.getSpeaker({ actor: target }),
          rolls: [roll],
          flavor: `${escapeHtml(bleed.title)} — Bleed`,
          content: `<div class="cts-dnd-35 chat-card"><div class="cts-cf-card cts-cf-card--fumble"><div class="cts-cf-card-body"><p><strong>${escapeHtml(target.name)}</strong> takes <strong>${amt}</strong> bleed damage${escapeHtml(suffix)}.</p></div></div></div>`,
        });
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Bleed tick failed.", err);
    }
  }

  // Update self crit/fumble effects + apply follow-up conditions (e.g. Blinding Slash -> dazzled)
  if (selfTick.changed || selfTick.followUpConditions.length) {
    const patch = { [`flags.${SYSTEM_ID}.critFumbleEffects`]: selfTick.nextEffects };
    for (const fu of selfTick.followUpConditions) {
      patch[`system.details.status.conditions.${fu.key}`] = true;
      patch[`system.details.status.durations.${fu.key}`] = fu.rounds;
    }
    try {
      await target.update(patch);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not update crit/fumble effects on turn start.", err);
    }
  }

  // Expire source-linked effects on other combatants (e.g. Sundered Guard)
  const sourceUuid = activeActor.uuid;
  if (combat?.combatants && sourceUuid) {
    for (const c of combat.combatants) {
      const other = c.actor;
      if (!other || other === activeActor) continue;
      const otherTarget = actorForPersist(other) ?? other;
      const rawOther = otherTarget.getFlag?.(SYSTEM_ID, "critFumbleEffects") ?? otherTarget.flags?.[SYSTEM_ID]?.critFumbleEffects ?? [];
      if (!Array.isArray(rawOther) || !rawOther.length) continue;
      const otherTick = tickCritFumbleEffectsOnTurnStart(rawOther, { mode: "source", sourceActorUuid: sourceUuid });
      if (otherTick.changed) {
        try {
          await otherTarget.update({ [`flags.${SYSTEM_ID}.critFumbleEffects`]: otherTick.nextEffects });
        } catch (err) {
          console.warn("CTS 3.5e SRD | Could not expire source-linked crit/fumble effect.", err);
        }
      }
    }
  }
}

/**
 * Register socket listener for GM-routed crit/fumble actions (e.g. triple-20 auto-kill, effect automation).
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
    if (data.action !== "critFumbleAutoKill" && data.action !== "critFumbleMutateActor") return;
    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;
    if (!data.userId || !game.users?.get?.(data.userId)) {
      game.socket.emit(`system.${SYSTEM_ID}`, {
        type: "critFumbleResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result: { ok: false, error: "Unauthorized crit/fumble request." },
      });
      return;
    }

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
      return;
    }

    if (data.action === "critFumbleMutateActor") {
      const result = await executeActorMutationLocal({
        actorUuid: data.actorUuid,
        tokenUuid: data.tokenUuid,
        operations: data.operations,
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
 * and actor healing hook to auto-clear heal-cleared crit/fumble effects (e.g. bleed, hamstring).
 */
export function registerCritFumbleChatHooks() {
  Hooks.on("preUpdateActor", (actor, changed) => {
    if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
    if (!foundry.utils.hasProperty(changed, "system.attributes.hp.value")) return;
    const prevHp = Math.floor(Number(actor.system?.attributes?.hp?.value) || 0);
    const nextHp = Math.floor(Number(foundry.utils.getProperty(changed, "system.attributes.hp.value")) || 0);
    if (nextHp <= prevHp) return;

    const raw = actor.getFlag?.(SYSTEM_ID, "critFumbleEffects") ?? actor.flags?.[SYSTEM_ID]?.critFumbleEffects;
    if (!Array.isArray(raw) || !raw.length) return;
    const { nextEffects, cleared, clearedConditions } = clearHealClearedEffects(raw);
    if (!cleared.length) return;
    foundry.utils.setProperty(changed, `flags.${SYSTEM_ID}.critFumbleEffects`, nextEffects);
    for (const cond of clearedConditions) {
      foundry.utils.setProperty(changed, `system.details.status.conditions.${cond}`, false);
      foundry.utils.setProperty(changed, `system.details.status.durations.${cond}`, 0);
    }
  });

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

          let attacker = null;
          if (btn.dataset.ctsCfAttackerUuid && typeof fromUuid === "function") {
            try {
              const doc = await fromUuid(btn.dataset.ctsCfAttackerUuid);
              attacker = doc?.documentName === "Token" ? doc.actor : doc;
            } catch { /* ignore */ }
          }
          if (!attacker && message.speaker?.actor) {
            attacker = game.actors?.get(message.speaker.actor) ?? null;
          }
          let item = null;
          if (btn.dataset.ctsCfItemUuid && typeof fromUuid === "function") {
            try { item = await fromUuid(btn.dataset.ctsCfItemUuid); } catch { /* ignore */ }
          }
          const targetToken = game.user?.targets?.size ? Array.from(game.user.targets)[0] : null;
          const target = targetToken?.actor ?? null;
          const attackerToken = attacker?.getActiveTokens?.()?.[0] ?? null;

          const autoResult = await applyBuiltinCritFumbleEffect(kind, effect, {
            attacker,
            attackerToken,
            target,
            targetToken,
            item,
            baseDamageFormula: btn.dataset.ctsCfBaseDamage || "",
            applyExtraDamageNow: true,
          });

          const cardHtml = await renderEffectHtml(kind, effect, autoResult);
          const rolls = [...(effect.roll ? [effect.roll] : []), ...(autoResult.rolls || [])];
          const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
          await ChatMessageDoc.create({
            speaker: message.speaker,
            rolls,
            flavor: kind === "fumble" ? "Critical Fumble Effect" : "Critical Hit Effect",
            content: `<div class="cts-dnd-35 chat-card">${cardHtml}</div>`,
          });
          btn.textContent = kind === "fumble" ? "Fumble effect drawn" : "Critical effect drawn";
        } catch (err) {
          console.warn("CTS 3.5e SRD | Failed drawing crit/fumble effect from chat button.", err);
          btn.disabled = false;
        }
      });
    }
  });
}
