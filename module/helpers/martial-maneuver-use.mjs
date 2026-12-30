/**
 * Initiate martial maneuvers, enter stances, and recover expended maneuvers.
 */

import {
  activeMartialBoosts,
  activeMartialStances,
  actorClassLevel,
  actorHasClassFeature,
  isMartialManeuverItem,
  martialAdeptProgression,
  martialExtraDamageFormula,
  martialManeuverKindForActor,
  martialStanceIsActive,
  parseMartialManeuver,
  parseMartialMechanics,
  storedSpecialClass,
} from "./martial-maneuvers.mjs";

function nameKey(value) {
  return String(value || "").trim().toLowerCase();
}

function equippedMeleeWeapon(actor) {
  return Array.from(actor?.items || []).find((item) => {
    if (item?.type !== "weapon") return false;
    if (item.system?.equipped === false || item.system?.equipped === "false") return false;
    return String(item.system?.weaponSubtype || "melee").toLowerCase() !== "ranged";
  }) || null;
}

function stanceLimit(actor) {
  const warblade = Array.from(actor?.items || []).find((item) => item?.type === "class" && /warblade/i.test(item.name));
  const level = Math.max(0, Math.floor(Number(warblade?.system?.level) || 0));
  return level >= 20 ? 2 : 1;
}

async function postManeuverCard(actor, item, lines) {
  const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
  return ChatMessageDoc.create({
    speaker: ChatMessageDoc.getSpeaker({ actor }),
    content: `<div class="cts-dnd-35 chat-card"><h3>${esc(item.name)}</h3>${lines.map((line) => (/^</.test(String(line).trim()) ? line : `<p>${line}</p>`)).join("")}</div>`,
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
  const mechanics = parseMartialMechanics(item);
  const extraDamage = martialExtraDamageFormula(item, actor);
  const bits = [];
  if (extraDamage) bits.push(`extra ${extraDamage} melee damage`);
  if (mechanics.ac) bits.push(`${mechanics.ac > 0 ? "+" : ""}${mechanics.ac} AC`);
  if (mechanics.dodge) bits.push(`+${mechanics.dodge} dodge AC`);
  if (mechanics.meleeAttack) bits.push(`${mechanics.meleeAttack > 0 ? "+" : ""}${mechanics.meleeAttack} melee attack`);
  if (mechanics.meleeDamage) bits.push(`${mechanics.meleeDamage > 0 ? "+" : ""}${mechanics.meleeDamage} melee damage`);
  await postManeuverCard(actor, item, [
    nextOn ? `Entered stance${mechanics.initiation ? ` (${mechanics.initiation})` : ""}.` : "Left stance.",
    bits.length ? `While active: ${bits.join(", ")}.` : "",
    item.system?.description || "",
  ].filter(Boolean));
  return true;
}

export async function recoverMartialManeuvers(actor, kind) {
  if (!actor || !kind) return false;
  const stored = storedSpecialClass(actor, kind);
  const expended = Array.isArray(stored.maneuversExpended) ? stored.maneuversExpended : [];
  if (!expended.length) {
    ui.notifications?.info("No expended maneuvers to recover.");
    return false;
  }
  let next = [];
  let recovered = expended;
  if (kind === "swordsage") {
    recovered = expended.slice(0, 1);
    next = expended.slice(1);
  }
  await actor.update({ [`system.specialClasses.${kind}.maneuversExpended`]: next });
  const action = kind === "warblade"
    ? "swift action"
    : kind === "swordsage"
      ? "full-round action"
      : "recovery";
  await postManeuverCard(actor, { name: `${kind[0].toUpperCase()}${kind.slice(1)} recovery` }, [
    `Recovered ${recovered.join(", ")} (${action}).`,
  ]);
  return true;
}

export async function initiateMartialManeuver(actor, item) {
  if (!actor || !isMartialManeuverItem(item)) return null;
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

  const mechanics = parseMartialMechanics(item);
  const extraDamage = martialExtraDamageFormula(item, actor);
  const lines = [
    mechanics.initiation ? `Initiation: ${mechanics.initiation}` : "Maneuver initiated.",
  ];

  if (parsed.type === "strike" && mechanics.meleeAttackManeuver) {
    const weapon = equippedMeleeWeapon(actor);
    if (weapon) {
      const attacks = mechanics.twoMeleeAttacks ? 2 : 1;
      lines.push(`Strike with ${foundry.utils.escapeHTML(weapon.name)}${attacks > 1 ? ` (${attacks} attacks)` : ""}.`);
      for (let i = 0; i < attacks; i++) await weapon.roll();
    } else {
      lines.push("No melee weapon is equipped. Resolve the strike attack from the weapon.");
    }
  }

  if (extraDamage && parsed.type === "boost" && mechanics.lastsUntilEndOfTurn) {
    const dual = actorClassLevel(actor, "swordsage") >= 20 && actorHasClassFeature(actor, /^dual boost$/i);
    const next = dual ? [...activeMartialBoosts(actor), { name: item.name, extraDamage }] : [{ name: item.name, extraDamage }];
    await actor.setFlag("cts-dnd-35", "martialBoosts", next);
    lines.push(`Until the end of your turn, melee attacks deal extra ${extraDamage} damage.`);
  } else if (extraDamage) {
    const roll = new foundry.dice.Roll(extraDamage);
    await roll.evaluate();
    lines.push(`Extra damage: <strong>${roll.total}</strong> (${extraDamage})`);
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    await ChatMessageDoc.create({
      speaker: ChatMessageDoc.getSpeaker({ actor }),
      rolls: [roll],
      flavor: `${item.name} extra damage`,
      content: `<div class="cts-dnd-35 chat-card"><h3>${foundry.utils.escapeHTML(item.name)}</h3><p>Extra damage: <strong>${roll.total}</strong> (${extraDamage})</p></div>`,
    });
  }

  lines.push(item.system?.description || "");
  if (kind) {
    expended.push(item.name);
    await actor.update({ [`system.specialClasses.${kind}.maneuversExpended`]: expended });
    lines.push("This maneuver is expended until recovered.");
  }
  await postManeuverCard(actor, item, lines.filter(Boolean));
  return item;
}

export async function clearMartialBoosts(actor) {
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
