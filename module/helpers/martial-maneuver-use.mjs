/**
 * Initiate martial maneuvers, enter stances, and recover expended maneuvers.
 */

import {
  activeMartialStances,
  actorClassLevel,
  actorHasClassFeature,
  isMartialManeuverItem,
  isSpellShapedManeuver,
  martialManeuverItemData,
  martialAdeptProgression,
  martialManeuverKindForActor,
  martialStanceIsActive,
  parseMartialManeuver,
  storedSpecialClass,
} from "./martial-maneuvers.mjs";

function nameKey(value) {
  return String(value || "").trim().toLowerCase();
}

const runtime = () => import("../utils/martial-runtime.mjs");

function stanceLimit(actor) {
  const warblade = Array.from(actor?.items || []).find((item) => item?.type === "class" && /warblade/i.test(item.name));
  const level = Math.max(0, Math.floor(Number(warblade?.system?.level) || 0));
  return level >= 20 ? 2 : 1;
}

async function postManeuverCard(actor, item, lines, rolls = []) {
  const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
  return ChatMessageDoc.create({
    speaker: ChatMessageDoc.getSpeaker({ actor }),
    rolls: rolls.map((r) => (r?.roll && typeof r.roll === "object" ? r.roll : r)).filter(Boolean),
    content: `<div class="cts-dnd-35 chat-card"><h3>${esc(item.name)}</h3>${lines.map((line) => (/^<(p|div|ul|table|h\d)/.test(String(line).trim()) ? line : `<p>${line}</p>`)).join("")}</div>`,
  });
}

export async function setMartialStance(actor, item, nextOn) {
  if (!actor || !item) return false;
  const parsed = parseMartialManeuver(item);
  if (!parsed?.stance) return false;
  const limit = stanceLimit(actor);
  if (nextOn) {
    const active = activeMartialStances(actor).filter((row) => row.id !== item.id);
    const drop = active.slice(0, Math.max(0, active.length - (limit - 1)));
    for (const row of drop) {
      await row.update({ "system.toggleable": true, "system.active": false });
    }
  }
  await item.update({ "system.toggleable": true, "system.active": Boolean(nextOn) });
  const { effectsFor } = await runtime();
  const { describeManeuver } = await import("./martial-effects.mjs");
  const fx = effectsFor(actor, item);
  const summary = describeManeuver(fx);
  const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
  await postManeuverCard(actor, item, [
    nextOn ? `Entered stance${fx?.action ? ` (${esc(fx.action)})` : ""}.` : "Left stance.",
    nextOn && summary ? `While active: ${esc(summary)}.` : "",
    nextOn ? item.system?.description || "" : "",
  ].filter(Boolean));
  return true;
}

export async function recoverMartialManeuvers(actor, kind) {
  if (!actor || !kind) return false;
  return (await runtime()).recoverManeuvers(actor, kind);
}

export async function initiateMartialManeuver(actor, item) {
  if (!actor || !isMartialManeuverItem(item)) return null;
  if (isSpellShapedManeuver(item) && actor.items?.get?.(item.id)) {
    // Stances and counters need a feature, so convert a maneuver dragged in as a spell.
    const [made] = await actor.createEmbeddedDocuments("Item", [martialManeuverItemData(item)]);
    if (!made) return null;
    await item.delete();
    item = made;
  }
  const parsed = parseMartialManeuver(item);
  if (parsed.stance) {
    await setMartialStance(actor, item, !martialStanceIsActive(item));
    return item;
  }

  const kind = martialManeuverKindForActor(actor, item.name);
  const stored = kind ? storedSpecialClass(actor, kind) : {};
  const readied = Array.isArray(stored.maneuversReadied) ? stored.maneuversReadied : [];
  const expended = Array.isArray(stored.maneuversExpended) ? [...stored.maneuversExpended] : [];
  if (kind && readied.length && !readied.some((name) => nameKey(name) === nameKey(item.name))) {
    ui.notifications?.warn(`${item.name} is not readied.`);
    return null;
  }
  if (expended.some((name) => nameKey(name) === nameKey(item.name))) {
    ui.notifications?.warn(`${item.name} is expended. Recover maneuvers before using it again.`);
    return null;
  }

  const rt = await runtime();
  if (kind === "crusader" && !(await rt.crusaderAllows(actor, item.name))) return null;
  const dual = actorClassLevel(actor, "swordsage") >= 20 && actorHasClassFeature(actor, /^dual boost$/i);
  const res = await rt.resolveManeuver(actor, item, { dual });
  if (!res) return null;
  const lines = res.lines.length ? res.lines : ["Maneuver initiated."];
  if (kind) {
    expended.push(item.name);
    await actor.update({ [`system.specialClasses.${kind}.maneuversExpended`]: expended });
    lines.push("This maneuver is expended until recovered.");
  }
  await postManeuverCard(actor, item, lines.filter(Boolean), res.rolls);
  return item;
}

export async function clearMartialBoosts(actor) {
  if (actor?.system?.rules?.subsystems?.martial?.boosts?.length && game.user?.isGM) await (await runtime()).clearBoosts(actor);
  if (!actor?.getFlag?.("cts-dnd-35", "martialBoosts")?.length && !actor?.flags?.["cts-dnd-35"]?.martialBoosts?.length) {
    return false;
  }
  await actor.unsetFlag("cts-dnd-35", "martialBoosts");
  return true;
}

export function martialRecoveryLabel(kind, level) {
  const progression = martialAdeptProgression(kind, level);
  if (!progression.kind) return "";
  if (kind === "warblade") return "Recover Maneuvers";
  if (kind === "swordsage") return "Recover One Maneuver";
  return "Refresh Granted Maneuvers";
}
