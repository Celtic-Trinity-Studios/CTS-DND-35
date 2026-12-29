/**
 * Cast a breath weapon from the spellcasting screen: aim a cone or line,
 * then apply damage and saves to every token in that area.
 */

import { breathWeaponArea, breathWeaponSpellProxy, isBreathWeaponItem } from "../helpers/breath-weapons.mjs";
import { applySpellAutomation } from "./spell-automation.mjs";
import {
  flashSpellArea,
  pickSpellSquare,
  resolveAreaSquares,
  resolveTokenSquare,
  tokensInSquares,
} from "./spell-areas.mjs";

function escapeHtml(value) {
  const fn = foundry?.utils?.escapeHTML;
  if (typeof fn === "function") return fn(String(value ?? ""));
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function angleBetween(from, to) {
  if (!from || !to || (from.gx === to.gx && from.gy === to.gy)) return 0;
  return (Math.atan2(to.gy - from.gy, to.gx - from.gx) * 180) / Math.PI;
}

async function promptHalfDragonShape() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const dlg = new foundry.appv1.api.Dialog({
      title: "Breath Weapon Shape",
      content: "<p>This breath weapon can be a cone or a line. Choose the shape for this creature.</p>",
      buttons: {
        cone: {
          label: "30-ft cone",
          callback: () => finish({ shape: "cone", size: 30 }),
        },
        line: {
          label: "60-ft line",
          callback: () => finish({ shape: "line", size: 60 }),
        },
      },
      default: "cone",
      close: () => finish(null),
    });
    dlg.render(true);
  });
}

async function ensureBreathShape(item) {
  const area = breathWeaponArea(item);
  if (area) return area;
  const chosen = await promptHalfDragonShape();
  if (!chosen) return null;
  if (typeof item.update === "function") {
    await item.update({
      "system.breath.shape": chosen.shape,
      "system.breath.size": chosen.size,
      "system.range": chosen.size,
    });
  } else {
    item.system = item.system || {};
    item.system.breath = { ...(item.system.breath || {}), shape: chosen.shape, size: chosen.size };
    item.system.range = chosen.size;
  }
  return breathWeaponArea(item);
}

/**
 * @param {object} opts
 * @param {Actor} opts.caster
 * @param {Token | null} [opts.casterToken]
 * @param {Item} opts.item
 * @param {Token | null} [opts.targetToken]
 * @param {{ gx: number, gy: number, angleDeg?: number } | null} [opts.targetSquare]
 * @param {(opts: object) => Promise<object | null>} [opts.pickArea]
 * @returns {Promise<{ ok: boolean, lines: string[], notes: string[], rolls: Roll[], areaLabel: string }>}
 */
export async function castBreathWeapon({
  caster,
  casterToken = null,
  item,
  targetToken = null,
  targetSquare = null,
  pickArea = pickSpellSquare,
} = {}) {
  const empty = { ok: false, lines: [], notes: [], rolls: [], areaLabel: "" };
  if (!caster || !isBreathWeaponItem(item)) return empty;

  const area = await ensureBreathShape(item);
  if (!area) return empty;

  const casterSq = resolveTokenSquare(casterToken);
  let placement = null;
  if (targetSquare && canvas?.scene) {
    const origin = area.fromCaster && casterSq ? casterSq : { gx: targetSquare.gx, gy: targetSquare.gy };
    const angleDeg = area.needsDirection
      ? (area.fromCaster && casterSq ? angleBetween(casterSq, targetSquare) : (Number(targetSquare.angleDeg) || 0))
      : 0;
    placement = { origin, angleDeg, targetSq: targetSquare };
  } else if (area.centeredOnCaster && !area.needsDirection && casterSq) {
    placement = { origin: casterSq, angleDeg: 0, targetSq: casterSq };
  }

  if (!placement && canvas?.ready && canvas?.scene) {
    const picked = await pickArea({
      spellName: item.name,
      area,
      color: 0xe85d04,
      casterToken,
      rangeFt: area.fromCaster ? (area.lengthFt || area.radiusFt || null) : null,
    });
    if (!picked) return empty;
    placement = {
      origin: picked.origin,
      angleDeg: picked.angleDeg,
      targetSq: picked,
      squares: picked.squares ?? null,
    };
  }

  if (!placement) {
    ui.notifications?.warn("Place the breath weapon on the map before using it.");
    return empty;
  }

  const squares = Array.isArray(placement.squares)
    ? placement.squares
    : resolveAreaSquares(placement.origin, area, { angleDeg: placement.angleDeg });
  if (squares.length) flashSpellArea(squares, { color: 0xe85d04, origin: placement.origin });

  const proxy = breathWeaponSpellProxy(item);
  const saveDc = proxy?.system?.derived?.dc ?? null;
  const hits = tokensInSquares(squares, undefined, { casterToken, area });
  const targets = hits.map((token) => ({ actor: token.actor, token }));

  const lines = [];
  const notes = [];
  const rolls = [];
  const sqWord = squares.length === 1 ? "square" : "squares";
  lines.push(`Area: <strong>${escapeHtml(area.label)}</strong> (${squares.length} ${sqWord})`);
  notes.push(`Area: ${squares.length} ${sqWord}`);
  if (saveDc != null) {
    const saveKey = proxy.system.derived.saveAbility;
    const abbr = saveKey === "fort" ? "Fort" : saveKey === "will" ? "Will" : "Ref";
    const half = proxy.system.derived.halfOnSave ? " (half)" : "";
    lines.push(`Save DC <strong>${saveDc}</strong> ${abbr}${half}`);
    notes.push(`DC ${saveDc} ${abbr}${half}`);
  }

  const autoRes = await applySpellAutomation({
    spell: proxy,
    caster,
    casterToken,
    targets,
    casterLevel: 1,
    saveDc,
    rangeKind: "area",
    hasArea: true,
  });
  if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
  if (autoRes.lines?.length) lines.push(...autoRes.lines);
  if (autoRes.notes?.length) notes.push(...autoRes.notes);
  if (autoRes.enabled && !autoRes.lines.length) {
    if (!targets.length) {
      lines.push(`<div class="cts-spell-auto-box">No creatures in the breath weapon's area — nothing was applied automatically.</div>`);
    } else if (saveDc != null) {
      const saveKey = proxy.system.derived.saveAbility;
      const saveAbbr = saveKey === "fort" ? "Fort" : saveKey === "will" ? "Will" : "Ref";
      const targetLines = [];
      for (const entry of targets) {
        const target = entry.actor;
        const tName = entry.token?.name || target?.name || "Target";
        const bonus = Math.floor(Number(target?.system?.attributes?.savingThrows?.[saveKey]?.total) || 0);
        const saveRoll = new Roll(`1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`);
        await saveRoll.evaluate();
        rolls.push(saveRoll);
        const saved = saveRoll.total >= saveDc;
        targetLines.push(`<li><strong>${escapeHtml(tName)}</strong>: ${saveAbbr} save <strong>${saveRoll.total}</strong> vs DC ${saveDc}: ${saved ? "saved" : "failed"}.</li>`);
        notes.push(`${tName} ${saved ? "saved" : "failed"}`);
      }
      lines.push(`<div class="cts-spell-auto-box"><ul class="cts-spell-auto-list">${targetLines.join("")}</ul></div>`);
      for (const note of proxy.system.automation?.notes || []) {
        lines.push(`<span class="notes">${escapeHtml(note)}</span>`);
      }
    }
  }

  const recharge = String(item.system?.breath?.recharge || "");
  if (recharge) {
    if (/^\d+d\d+/i.test(recharge)) {
      const ready = new Roll(recharge);
      await ready.evaluate();
      rolls.push(ready);
      lines.push(`Recharge: <strong>${ready.total}</strong> round${ready.total === 1 ? "" : "s"} (${escapeHtml(recharge)}).`);
      notes.push(`Recharge ${ready.total}`);
    } else {
      lines.push(`Recharge: ${escapeHtml(recharge)}.`);
      notes.push(`Recharge ${recharge}`);
    }
  }

  return { ok: true, lines, notes, rolls, areaLabel: area.label };
}
