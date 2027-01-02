/**
 * Chat-card action payloads for apply damage, healing, saves, and spell resistance.
 */

export function buildChatCardFlags({
  kind = "attack",
  damage = 0,
  critDamage = 0,
  heal = 0,
  saveAbility = "",
  saveDc = null,
  saveHalf = false,
  sr = 0,
  actorUuid = "",
  itemUuid = "",
  targetUuids = [],
  nonlethal = false,
  damageType = "",
  followUp = null,
} = {}) {
  return {
    kind,
    nonlethal: Boolean(nonlethal),
    damageType: String(damageType || ""),
    ...(followUp ? { followUp } : {}),
    damage: Math.max(0, Math.floor(Number(damage) || 0)),
    critDamage: Math.max(0, Math.floor(Number(critDamage) || 0)),
    heal: Math.max(0, Math.floor(Number(heal) || 0)),
    saveAbility: String(saveAbility || "").toLowerCase(),
    saveDc: saveDc == null || saveDc === "" ? null : Math.floor(Number(saveDc)),
    saveHalf: Boolean(saveHalf),
    sr: Math.max(0, Math.floor(Number(sr) || 0)),
    actorUuid: String(actorUuid || ""),
    itemUuid: String(itemUuid || ""),
    targetUuids: Array.isArray(targetUuids) ? targetUuids.map(String) : [],
  };
}

export function chatCardButtonsHtml(flags) {
  const data = buildChatCardFlags(flags);
  const buttons = [];
  const extra = `${data.nonlethal ? ' data-nonlethal="true"' : ""}${data.damageType ? ` data-damage-type="${data.damageType.replace(/[<>"&]/g, "")}"` : ""}`;
  if (data.damage > 0) {
    buttons.push(`<button type="button" class="cts-chat-btn" data-cts-chat="damage" data-amount="${data.damage}"${extra}>Apply ${data.damage} ${data.nonlethal ? "nonlethal " : ""}damage</button>`);
  }
  if (data.critDamage > 0 && data.critDamage !== data.damage) {
    buttons.push(`<button type="button" class="cts-chat-btn" data-cts-chat="damage" data-amount="${data.critDamage}"${extra}>Apply ${data.critDamage} critical${data.nonlethal ? " nonlethal" : ""}</button>`);
  }
  if (data.heal > 0) {
    buttons.push(`<button type="button" class="cts-chat-btn" data-cts-chat="heal" data-amount="${data.heal}">Apply ${data.heal} healing</button>`);
  }
  if (data.saveAbility && data.saveDc != null) {
    const label = data.saveAbility === "fort" ? "Fort" : data.saveAbility === "ref" ? "Ref" : "Will";
    buttons.push(`<button type="button" class="cts-chat-btn" data-cts-chat="save" data-save="${data.saveAbility}" data-dc="${data.saveDc}">${label} DC ${data.saveDc}</button>`);
  }
  if (data.sr > 0) {
    buttons.push(`<button type="button" class="cts-chat-btn" data-cts-chat="sr" data-sr="${data.sr}">Spell resistance ${data.sr}</button>`);
  }
  if (!buttons.length) return "";
  return `<div class="cts-chat-actions">${buttons.join("")}</div>`;
}

export function parseDamageFromChatHtml(html) {
  const text = String(html || "");
  const crit = text.match(/Critical Damage[^<]*<strong>(\d+)<\/strong>/i);
  const normal = text.match(/Damage[^<]*<strong>(\d+)<\/strong>/i);
  return {
    damage: normal ? Math.floor(Number(normal[1]) || 0) : 0,
    critDamage: crit ? Math.floor(Number(crit[1]) || 0) : 0,
    nonlethal: /Damage[^<]*\bnonlethal[^<]*<strong>/i.test(text),
  };
}

export function spellResistanceSucceeds(casterLevel, sr, d20) {
  const cl = Math.max(0, Math.floor(Number(casterLevel) || 0));
  const resistance = Math.max(0, Math.floor(Number(sr) || 0));
  const roll = Math.floor(Number(d20) || 0);
  if (resistance <= 0) return { passed: true, total: roll + cl, needed: 0 };
  const total = roll + cl;
  return { passed: total >= resistance, total, needed: resistance };
}
