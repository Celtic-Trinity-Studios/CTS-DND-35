/**
 * Pure rules for monster full attacks and special attacks.
 */

import { isNatural } from "./monster-profile.mjs";

const sign = (v) => (v >= 0 ? `+${v}` : `${v}`);

export function routineLabel(rows) {
  return rows.map((r) => {
    const list = r.attackBonuses || [r.primaryBonus || 0];
    const same = list.every((b) => b === list[0]);
    if (r.derived?.autoHit) return r.name;
    return same ? `${list.length > 1 ? `${list.length}× ` : ""}${r.name} ${sign(list[0])}` : `${r.name} ${list.map(sign).join("/")}`;
  }).join(", ");
}

/**
 * Alternative full-attack routines from attack rows.
 * Rows with printed routines keep them; other natural attacks form one melee routine.
 */
export function fullAttackRoutines(rows) {
  const usable = rows.filter((r) => r.item?.type === "weapon" && !r.isUnarmedFallback);
  const out = [];
  const printed = usable.filter((r) => r.derived?.monster?.routines?.length && !r.derived.monster.best);
  const loose = usable.filter((r) => !printed.includes(r) && isNatural(r.item.system));
  const order = (list) => [...list].sort((a, b) => b.primaryBonus - a.primaryBonus);
  const ids = [...new Set(printed.flatMap((r) => r.derived.monster.routines))].sort((a, b) => a - b);
  for (const id of ids) {
    let list = order(printed.filter((r) => r.derived.monster.routines.includes(id)));
    if (list.some((r) => !r.mode?.isRanged)) list = [...list, ...order(loose.filter((r) => !r.mode?.isRanged))];
    out.push({ id: String(id), rows: list });
  }
  if (!out.length && loose.length) {
    const melee = order(loose.filter((r) => !r.mode?.isRanged));
    if (melee.length) out.push({ id: "melee", rows: melee });
    for (const r of loose.filter((x) => x.mode?.isRanged)) out.push({ id: `r-${r.id}`, rows: [r] });
  }
  return out.map((r) => ({ ...r, label: routineLabel(r.rows), swings: r.rows.reduce((t, x) => t + (x.attackBonuses?.length || 1), 0) }));
}

/** Condition frightful presence inflicts, or "" when unaffected. */
export function frightCondition(s, monsterHd, targetHd) {
  if (!s.anyHd && targetHd >= monsterHd) return "";
  if (s.dragon) return targetHd <= 4 ? "panicked" : "shaken";
  return s.condition || "shaken";
}

export const tooBig = (s, targetSizeIndex) => s.maxSize != null && targetSizeIndex > s.maxSize;

const IMMUNE = { paralyzed: "paralysis", stunned: "stun", petrified: "petrification", dead: "death", shaken: "fear", frightened: "fear", panicked: "fear", cowering: "fear", charmed: "charm", confused: "mind-affecting", fascinated: "mind-affecting", fatigued: "fatigue", exhausted: "fatigue" };
export function immunityTags(s, condition = s.condition) {
  const tags = new Set([s.tag, IMMUNE[condition]].filter(Boolean));
  if (s.kind === "gaze") tags.add("gaze");
  if (["fear", "charm", "compulsion"].some((t) => tags.has(t))) tags.add("mind-affecting");
  if (condition === "unconscious" && s.kind === "constrict") tags.delete("sleep");
  return [...tags];
}

export const AREA_KINDS = new Set(["trample", "gaze", "frightful", "breath", "crush", "tailSweep"]);
export const isAreaSpecial = (s) => AREA_KINDS.has(s.kind) || Boolean(s.area);

/** Patch that records remaining spell-like uses. */
export function slaUsesPatch(sla, value) {
  const v = Math.max(0, Math.min(sla.max, Math.trunc(Number(value) || 0)));
  return { "system.uses.value": v, "system.uses.max": sla.max, "system.uses.per": sla.per || "day", "system.prepared": v };
}

/** Changes that redirect a "prepared" edit on a spell-like ability to its uses. */
export function redirectSlaUpdate(sla, requested) {
  return sla?.max ? slaUsesPatch(sla, requested === true || requested === "true" ? 1 : requested) : null;
}

/** Rest hook: restore hourly uses and keep the prepared mirror in step. */
export function slaRestHook(actorData, plan, options = {}) {
  if (options.resetResources === false) return;
  let restored = 0;
  for (const item of actorData?.items ?? []) {
    const sla = item?.type === "spell" ? item.system?.derived?.sla : null;
    const id = item?.id ?? item?._id;
    if (!sla?.max || !id) continue;
    const row = plan.itemUpdates.find((u) => u._id === id);
    if (row && row["system.uses.value"] != null) { row["system.prepared"] = row["system.uses.value"]; continue; }
    const due = sla.per === "hour" || (plan.isLong && sla.per === "day");
    if (!due || sla.value >= sla.max) continue;
    const patch = slaUsesPatch(sla, sla.max);
    if (row) Object.assign(row, patch); else plan.itemUpdates.push({ _id: id, ...patch });
    restored++;
  }
  if (restored) plan.summaryLines.push(`${restored} spell-like abilit${restored > 1 ? "ies" : "y"} restored`);
}
