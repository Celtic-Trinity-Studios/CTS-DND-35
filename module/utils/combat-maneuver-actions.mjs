/** Opposed combat maneuvers resolved against a targeted creature. */

import { evaluateAttackRoll } from "../helpers/combat-resolution.mjs";
import { attackMatchup, rollMissChance } from "../helpers/combat-attack-mods.mjs";
import { combatFeats } from "../helpers/combat-feats.mjs";
import {
  buildManeuverDefense, buildManeuverRoll, heldWeapon, maneuverBlocked, maneuverProvokes, maneuverTargetInfo,
  maneuverTitle, opposedWins, pickManeuverWeapon, weaponDurability,
} from "../helpers/combat-maneuvers.mjs";
import { actorKey, canBeFlanked, combatState, conditionOn, int, isIncorporeal } from "../helpers/combat-traits.mjs";
import { upsertItemStatus } from "../helpers/item-status.mjs";
import { getHouseRules } from "./house-rules.mjs";
import { bestAttack, quickAttack, rollHitDamage, usableAttacks } from "./quick-attack.mjs";
import { chatButton, confirmDialog, esc, postCard, registerGmAction, rollD20, runGmAction, updateAnyActor } from "./rules-actions.mjs";
import {
  S, activeCombat, actorFrom, aooCandidates, distFt, isDown, isUnarmedAttack, setState, spendAction, takeAoo, tokenOf, warn,
} from "./combat-actions.mjs";

const cond = (key, on) => ({ [`system.details.status.conditions.${key}`]: on, [`system.details.status.durations.${key}`]: 0 });

registerGmAction("combatDisarm", async ({ uuid, itemId }) => {
  const item = (await actorFrom(uuid))?.items?.get(itemId);
  if (!item || item.type !== "weapon") return { ok: false };
  await item.update({ "system.equipped": false });
  return { ok: true };
});

registerGmAction("combatSunder", async ({ uuid, itemId, damage }) => {
  const actor = await actorFrom(uuid);
  const item = actor?.items?.get(itemId);
  if (!item || item.type !== "weapon") return { ok: false };
  const { hardness, hp } = weaponDurability(item);
  const dealt = Math.max(0, int(damage) - hardness);
  const total = int(combatState(actor).sundered?.[itemId]) + dealt;
  const broken = total >= hp;
  await actor.update({ [`${S}.sundered.${itemId}`]: broken ? 0 : total });
  if (broken) await item.update({ "system.equipped": false, "system.statuses": upsertItemStatus(item.system.statuses, { key: "broken", label: "Broken", source: "Sunder" }) });
  return { ok: true, hardness, hp, dealt, left: Math.max(0, hp - total), broken };
});

registerGmAction("combatPush", async ({ from, to, feet }) => {
  const a = await fromUuid(from);
  const b = await fromUuid(to);
  if (!a || !b) return { ok: false };
  const g = b.parent?.grid?.size || 100;
  const steps = Math.max(1, Math.round(feet / (Number(b.parent?.grid?.distance) || 5)));
  const dx = Math.sign(Math.round((b.x - a.x) / g));
  const dy = Math.sign(Math.round((b.y - a.y) / g));
  if (!dx && !dy) return { ok: false };
  await b.update({ x: b.x + dx * steps * g, y: b.y + dy * steps * g }, { ctsTeleport: true, animate: true });
  return { ok: true };
});

async function releaseGrapple(actor, other) {
  const patch = { ...cond("grappled", false), ...cond("pinned", false), [`${S}.grappleWith`]: "" };
  await updateAnyActor(actor, patch);
  if (other) await updateAnyActor(other, patch);
}

const unarmedOf = (actor) => usableAttacks(actor, { meleeOnly: true }).find(isUnarmedAttack) || bestAttack(actor, { meleeOnly: true });
const attackFor = (actor, item) => usableAttacks(actor, { meleeOnly: true }).find((a) => item && a.id === item.id) || unarmedOf(actor);

export async function resolveManeuver(kind, actor, target, options = {}) {
  const title = maneuverTitle(kind);
  const rolls = [];
  const lines = [];
  let built = { kind, rolls: [], notes: [] };
  const done = async (success, summary) => {
    lines.push(`<strong>${esc(summary)}</strong>`);
    const message = await postCard(actor, title, lines.map((l) => `<p>${l}</p>`).join(""), rolls);
    return { built, rolls: rolls.map((r) => (r?.roll && typeof r.roll === "object" ? r.roll : r)), title, message, lines, success, summary };
  };
  const cancel = (msg) => { if (msg) warn(msg); return { built, rolls: [], title, message: null, lines: [], cancelled: true }; };

  const follow = kind.startsWith("grapple-");
  if (follow) {
    const partner = await actorFrom(combatState(actor).grappleWith);
    if (partner) target = partner;
    if (target === actor) target = null;
    if (kind === "grapple-release") {
      await releaseGrapple(actor, target);
      return done(true, `${actor.name} lets go of the grapple.`);
    }
    if (!target) {
      await releaseGrapple(actor, null);
      return done(true, `${actor.name} is no longer grappling.`);
    }
  }

  const aTok = tokenOf(actor, options.speakerToken);
  const tTok = tokenOf(target, options.targetToken?.actor?.uuid === target.uuid ? options.targetToken : null);
  const aName = aTok?.name || actor.name;
  const tName = tTok?.name || target.name;
  const d = distFt(aTok, tTok);
  const feats = combatFeats(actor);
  const info = maneuverTargetInfo(target, tTok);
  built = buildManeuverRoll(kind, actor, info);

  const blocked = maneuverBlocked(kind, actor, target)
    || (!follow && kind !== "feint" && isIncorporeal(target) !== isIncorporeal(actor) && ["trip", "grapple", "bullrush", "overrun"].includes(kind) ? "Corporeal and incorporeal creatures cannot grapple or trip each other." : "");
  if (blocked) {
    if (kind === "disarm" || kind === "sunder") return cancel(blocked);
    if (!(await confirmDialog(title, `<p>${esc(blocked)} Try anyway?</p>`))) return cancel();
  }

  const provokes = maneuverProvokes(kind, actor) && activeCombat() && aTok && tTok && aooCandidates(aTok, tTok).length > 0;
  if (provokes && !(await confirmDialog(title, `<p>${esc(title)} provokes an attack of opportunity from ${esc(tName)}. Continue?</p>`))) return cancel();
  const charging = actor.system?.attributes?.combat?.posture === "charge";
  await spendAction(actor, kind === "feint" ? (feats.improvedFeint ? "move" : "standard") : charging && kind === "bullrush" ? "full" : "attack");

  if (provokes) {
    const hit = await takeAoo(target, actor, { attackerToken: tTok, targetToken: aTok });
    if (isDown(actor)) return done(false, `${aName} is dropped before completing the ${title.toLowerCase()}.`);
    if (kind === "grapple" && hit?.damage > 0) return done(false, `The attack of opportunity deals damage, so ${aName}'s grapple fails.`);
  }

  const rows = [...built.rolls];
  if (rows.length > 1) {
    const touch = rows.shift();
    const m = attackMatchup(actor, target, { mode: { isRanged: false, isTouch: true }, name: "Unarmed Strike", derived: {} }, { distanceFt: d });
    let flank = 0;
    if (aTok && tTok && canBeFlanked(target, actor)) {
      const { detectFlanking } = await import("../hooks/token-combat.mjs");
      if (detectFlanking(actor, aTok, tTok)) flank = getHouseRules().flankingBonus ?? 2;
    }
    const r = await rollD20(touch.bonus + m.attackMod + flank);
    rolls.push(r);
    const miss = rollMissChance(m.missChance, { reroll: m.blindFight });
    const ev = evaluateAttackRoll({ total: r.total, natural: r.natural, targetAc: m.defense.ac, concealmentPct: m.missChance, concealmentRoll: miss.roll });
    lines.push(`${esc(touch.label)}: <strong>${r.total}</strong> vs ${esc(m.defense.acLabel)}${game.user?.isGM ? ` ${m.defense.ac}` : ""} — ${ev.hit ? "hit" : "miss"}`);
    if (!ev.hit) return done(false, `${aName} fails to touch ${tName}.`);
  }

  const mine = rows[0];
  const theirs = buildManeuverDefense(kind, target);
  const a = await rollD20(mine.bonus);
  const b = await rollD20(theirs.bonus);
  rolls.push(a, b);
  const won = opposedWins(a.total, mine.bonus, b.total, theirs.bonus);
  lines.push(`${esc(aName)}: <strong>${a.total}</strong> <small>(${esc(mine.breakdown)})</small>`);
  lines.push(`${esc(tName)}: <strong>${b.total}</strong> <small>(${esc(theirs.breakdown)})</small>`);

  const showAc = Boolean(game.user?.isGM);
  const strike = async (attack) => {
    const r = await quickAttack(actor, target, attack, { distanceFt: d, sneak: true, origin: "maneuver", showAc });
    rolls.push(...r.rolls);
    lines.push(r.text);
    return r;
  };
  const weapon = pickManeuverWeapon(actor.items);

  switch (kind) {
    case "trip":
      if (won) {
        await updateAnyActor(target, cond("prone", true));
        if (feats.improvedTrip) {
          lines.push(`${esc(tName)} is knocked prone. Improved Trip grants a free attack.`);
          await strike(attackFor(actor, weapon));
        }
        return done(true, `${tName} is prone.`);
      }
      lines.push(chatButton("combat-counter-trip", `${tName} trips back`, { a: target.uuid, t: actor.uuid }));
      return done(false, `${tName} stays standing.`);

    case "overrun":
      if (won) {
        await updateAnyActor(target, cond("prone", true));
        return done(true, `${tName} is knocked prone.`);
      }
      if (!feats.improvedOverrun) lines.push(chatButton("combat-counter-trip", `${tName} knocks ${aName} down`, { a: target.uuid, t: actor.uuid, k: "overrun" }));
      return done(false, `${tName} blocks the overrun.`);

    case "bullrush": {
      if (!won) return done(false, `${tName} holds ground and ${aName} moves back 5 ft.`);
      const max = 5 + 5 * Math.floor(Math.max(0, a.total - b.total) / 5);
      if (aTok?.document?.uuid && tTok?.document?.uuid) {
        const data = { from: aTok.document.uuid, to: tTok.document.uuid };
        lines.push(`${chatButton("combat-push", "Push 5 ft", { ...data, a: actor.uuid, feet: 5 })} ${max > 5 ? chatButton("combat-push", `Follow and push ${max} ft`, { ...data, a: actor.uuid, feet: max }) : ""}`);
      }
      return done(true, `${tName} is pushed back 5 ft${max > 5 ? `, or up to ${max} ft if ${aName} follows` : ""}.`);
    }

    case "disarm": {
      const held = heldWeapon(target);
      if (won) {
        const r = await runGmAction("combatDisarm", { uuid: target.uuid, itemId: held.id });
        return done(true, r?.ok ? `${tName} drops ${held.name}.` : `${tName} drops ${held.name}. ${r?.error || "Unequip it manually."}`);
      }
      const own = heldWeapon(actor);
      if (own && !feats.improvedDisarm && weapon) lines.push(chatButton("combat-counter-disarm", `${tName} disarms back`, { a: target.uuid, t: actor.uuid }));
      return done(false, `${tName} keeps hold of ${held.name}.`);
    }

    case "sunder": {
      const held = heldWeapon(target);
      if (!won) return done(false, `${aName} fails to strike ${held.name}.`);
      const attack = attackFor(actor, weapon);
      const dmg = await rollHitDamage({ ...attack, derived: { ...attack.derived, sneakDamageFormula: "", extraDamage: [] } }, null, null);
      rolls.push(...dmg.rolls);
      const adamantine = /adamantine/i.test(`${attack.derived?.material || ""} ${(attack.derived?.bypass || []).join(" ")}`);
      const amount = adamantine && weaponDurability(held).hardness < 20 ? dmg.damage + weaponDurability(held).hardness : dmg.damage;
      const r = await runGmAction("combatSunder", { uuid: target.uuid, itemId: held.id, damage: amount });
      if (!r?.ok) return done(true, `${held.name} is struck for ${dmg.damage} damage before hardness.`);
      lines.push(`${esc(attack.name)} deals ${dmg.damage} damage; ${esc(held.name)} has hardness ${r.hardness} and ${r.hp} hp.`);
      return done(true, r.broken ? `${held.name} is destroyed.` : `${held.name} takes ${r.dealt} damage (${r.left} hp left).`);
    }

    case "grapple": {
      if (!won) return done(false, `${tName} avoids the hold.`);
      await updateAnyActor(actor, { ...cond("grappled", true), [`${S}.grappleWith`]: target.uuid });
      await updateAnyActor(target, { ...cond("grappled", true), [`${S}.grappleWith`]: actor.uuid });
      await grappleDamage(actor, target, lines, rolls);
      return done(true, `${aName} and ${tName} are grappling.`);
    }
    case "grapple-damage":
      if (!won) return done(false, `${aName} fails to hurt ${tName}.`);
      await grappleDamage(actor, target, lines, rolls);
      return done(true, `${aName} wins the grapple check.`);
    case "grapple-pin":
      if (!won) return done(false, `${tName} avoids the pin.`);
      await updateAnyActor(target, cond("pinned", true));
      return done(true, `${tName} is pinned.`);
    case "grapple-escape":
      if (!won) return done(false, `${aName} cannot break free.`);
      if (conditionOn(actor, "pinned")) {
        await updateAnyActor(actor, { ...cond("pinned", false), ...cond("grappled", true) });
        return done(true, `${aName} breaks the pin but is still grappling.`);
      }
      await releaseGrapple(actor, target);
      return done(true, `${aName} escapes the grapple.`);

    case "feint":
      if (!won) return done(false, `${tName} sees through the feint.`);
      await setState(target, { feintedBy: actorKey(actor), feintedName: aName, feintRound: activeCombat()?.round ?? 0 });
      return done(true, `${tName} is denied Dexterity against ${aName}'s next melee attack.`);
  }
  return done(won, won ? "Success." : "Failure.");
}

async function grappleDamage(actor, target, lines, rolls) {
  const attack = unarmedOf(actor);
  if (!attack) return;
  const m = attackMatchup(actor, target, attack);
  const dmg = await rollHitDamage(attack, target, m.defense, { bonus: m.damageMod });
  rolls.push(...dmg.rolls);
  if (dmg.damage > 0) {
    const { applyDamageToTarget } = await import("./combat-damage.mjs");
    await applyDamageToTarget(target, { amount: dmg.damage, nonlethal: Boolean(attack.nonlethal), sourceActorName: actor.name, attackName: "Grapple", damageType: dmg.damageType });
  }
  lines.push(`${esc(target.name)} takes <strong>${dmg.damage}</strong>${attack.nonlethal ? " nonlethal" : ""} damage.`);
}

/** The defender's free counterattack after a failed trip, overrun, or disarm. */
export async function counterManeuver(kind, actor, target) {
  const built = buildManeuverRoll(kind, actor, maneuverTargetInfo(target));
  const mine = built.rolls.at(-1);
  const theirs = buildManeuverDefense(kind, target);
  const a = await rollD20(mine.bonus);
  const b = await rollD20(theirs.bonus);
  const won = opposedWins(a.total, mine.bonus, b.total, theirs.bonus);
  let out = `${target.name} resists.`;
  if (won && kind === "disarm") {
    const held = heldWeapon(target);
    if (held) { await runGmAction("combatDisarm", { uuid: target.uuid, itemId: held.id }); out = `${target.name} drops ${held.name}.`; }
  } else if (won) {
    await updateAnyActor(target, cond("prone", true));
    out = `${target.name} is knocked prone.`;
  }
  await postCard(actor, `Counter ${maneuverTitle(kind).toLowerCase()}`, `<p>${esc(actor.name)} <strong>${a.total}</strong> vs ${esc(target.name)} <strong>${b.total}</strong>.</p><p><strong>${esc(out)}</strong></p>`, [a, b]);
}
