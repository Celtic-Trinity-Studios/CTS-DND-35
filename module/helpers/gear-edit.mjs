/** Editing gear: modifier rows and attaching special abilities. */

import { SPECIAL_MATERIALS, abilityByKey, abilityFromName, abilitiesPriceGp, materialKeyFromName } from "./enhancements-materials.mjs";
import { gearAbilities } from "./gear-effects.mjs";
import { changeList, isChangeTarget, normalizeItemChanges } from "./item-changes.mjs";

/** "poison" -> "vs:poison"; "Toggle: Rage" -> "toggle:Rage". */
export function normalizeCondition(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const m = /^(vs|versus|toggle)\s*[:.]\s*(.+)$/i.exec(s) || /^(vs|versus)\s+(.+)$/i.exec(s);
  if (m) {
    return /^toggle/i.test(m[1]) ? `toggle:${m[2].replace(/\./g, " ").trim()}` : `vs:${m[2].trim().toLowerCase()}`;
  }
  return `vs:${s.toLowerCase()}`;
}

/** Rows from the editor as the array stored on the item. */
export function changesFromRows(rows) {
  return normalizeItemChanges(changeList(rows).filter((r) => r && isChangeTarget(r.key) && String(r.formula ?? "").trim() !== "")
    .map((r) => ({ ...r, condition: normalizeCondition(r.condition) })));
}

const stored = (item) => changeList(item?.system?.gearAbilities).filter(Boolean).map((r) => ({ ...r }));

/** Ability row described by an enhancement item. */
export function abilityFromEnhancement(enh, kind) {
  const s = enh?.system || {};
  const slot = s.slot === "armor" || s.slot === "shield" ? "armor" : "weapon";
  if (slot !== kind) return { error: `${enh.name} is ${slot === "armor" ? "an armor" : "a weapon"} ability.` };
  const def = abilityByKey(kind, s.abilityKey) || abilityFromName(enh.name, kind)?.def;
  if (def) return { row: { key: def.key, choice: "" }, def };
  return { row: { key: `custom-${String(enh.name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, label: enh.name, bonus: Number(s.bonus) || 0, extraDamage: s.extraDamage || "" }, def: null };
}

export function attachAbilityPatch(item, row) {
  const list = stored(item).filter((r) => !(r.key === row.key && (r.choice || "") === (row.choice || "")));
  list.push({ ...row, choice: row.choice || "" });
  const patch = { "system.gearAbilities": list };
  const ignored = changeList(item.system?.gearIgnored);
  if (ignored.includes(row.key)) patch["system.gearIgnored"] = ignored.filter((k) => k !== row.key);
  return patch;
}

export function removeAbilityPatch(item, index, ctx) {
  const ab = gearAbilities(item, ctx)[index];
  if (!ab) return null;
  const patch = {};
  const tier = /^fortification(Light|Moderate|Heavy)$/.exec(ab.key)?.[1]?.toLowerCase();
  const list = stored(item);
  const keep = list.filter((r) => !((r.key === ab.key && (r.choice || "") === ab.choice) || (tier && r.key === "fortification" && r.choice === tier)));
  if (keep.length !== list.length) patch["system.gearAbilities"] = keep;
  const after = { type: item.type, name: item.name, system: { ...item.system, gearAbilities: keep } };
  if (ab.key === "keen" && (item.system.keen === true || item.system.keen === "true")) { patch["system.keen"] = false; after.system.keen = false; }
  if (ab.key === "returning" && (item.system.returning === true || item.system.returning === "true")) { patch["system.returning"] = false; after.system.returning = false; }
  if (gearAbilities(after, ctx).some((r) => r.key === ab.key)) patch["system.gearIgnored"] = [...new Set([...changeList(item.system.gearIgnored), ab.key])];
  return patch;
}

/** Patch for dropping an enhancement or material item onto a weapon or armor. */
export function dropOnArms(item, dropped) {
  if (dropped?.type === "material") {
    const key = SPECIAL_MATERIALS[dropped.system?.materialKey] ? dropped.system.materialKey : materialKeyFromName(dropped.name);
    return key ? { patch: { "system.material": key } } : { error: `${dropped.name} is not a known material.` };
  }
  if (dropped?.type !== "enhancement") return { error: "Drop a special ability or material here." };
  const r = abilityFromEnhancement(dropped, item.type);
  if (r.error) return r;
  if (r.def?.shield || dropped.system?.shieldOnly) {
    if (item.system?.armorType !== "shield") return { error: `${dropped.name} only goes on a shield.` };
  }
  return { row: r.row, def: r.def, patch: attachAbilityPatch(item, r.row) };
}

/** Cost of raising an item's enhancement and adding abilities. */
export function enchantCost(item, enhancement, added = []) {
  const armor = item.type === "armor";
  const have = gearAbilities(item);
  const cur = Math.max(0, Math.trunc(Number(item.system?.enhancement) || 0));
  const next = Math.max(cur, Math.trunc(Number(enhancement) || 0));
  const total = next + [...have, ...added].reduce((s, a) => s + (Number(a.def?.bonus) || 0), 0);
  let price = abilitiesPriceGp(next, [...have, ...added], { armor }) - (cur ? abilitiesPriceGp(cur, have, { armor }) : 0);
  if (!cur && !armor && materialKeyFromName(item.system?.material || item.name) === "coldIron") price += 2000;
  const mw = item.system?.masterwork === true || item.system?.masterwork === "true" || cur > 0;
  return { price, total, enhancement: next, masterworkGp: mw ? 0 : armor ? 150 : 300 };
}

/** Patch that applies an enchantment. */
export function enchantPatch(item, enhancement, added, price) {
  const s = item.system || {};
  const patch = { "system.enhancement": enhancement, "system.masterwork": true, "system.magic": true, "system.price": (Number(s.price) || 0) + price };
  if (added.length) patch["system.gearAbilities"] = [...stored(item), ...added.map((a) => ({ key: a.key, choice: a.choice || "" }))];
  if (item.type === "armor" && !s.masterwork && !(Number(s.enhancement) > 0) && !s.materialApplied) {
    const acp = Math.max(0, Math.abs(Number(s.checkPenalty ?? s.acp) || 0) - 1);
    patch["system.checkPenalty"] = patch["system.acp"] = acp;
  }
  if (/^\+\d+\s/.test(item.name)) patch.name = item.name.replace(/^\+\d+/, `+${enhancement}`);
  return patch;
}
