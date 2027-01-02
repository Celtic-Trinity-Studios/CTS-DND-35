/**
 * Field lists and update patches for the progression editors on the actor sheet.
 */

import { ADVANCE_MODES, trackLabel } from "./progression-casting.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const ROOT = "system.rules.progression";
const ABILITIES = [["", "Automatic"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"], ["con", "Constitution"]];
const opts = (list) => list.map(([value, label]) => ({ value, label }));

export function casterSummary(c, row) {
  const word = c.psionic ? "manifester level" : "caster level";
  const parts = [`${word} ${row?.casterLevel ?? c.casterLevel}`];
  if (c.effectiveLevel !== c.classLevel) parts.push(`${c.psionic ? "powers" : "spells"} as level ${c.effectiveLevel}`);
  for (const s of c.sources) parts.push(`+${s.count} from ${s.name}`);
  if (c.profile.half) parts.push("half caster");
  if (c.psionic) parts.push(`${c.psionic.total || 0} power points`, `${c.psionic.known} powers known`, `max power level ${c.psionic.maxLevel}`);
  else if (row?.preparation || c.preparation) parts.push(row?.preparation || c.preparation);
  if (int(c.edit.casterLevel) > 0 || c.legacyCasterLevel) parts.push("set manually");
  return parts.join(", ");
}

export function casterFields(c) {
  const e = c.edit || {};
  const word = c.psionic ? "manifester" : "caster";
  const fields = [
    { name: "casterLevel", label: `Fixed ${word} level (0 = automatic, ${c.autoCasterLevel})`, type: "number", value: int(e.casterLevel) },
    { name: "clBonus", label: `Bonus to automatic ${word} level`, type: "number", value: int(e.clBonus) },
    { name: "extraLevels", label: "Extra effective class levels", type: "number", value: int(e.extraLevels) },
    { name: "ability", label: "Ability", type: "select", value: e.ability || "", options: opts(ABILITIES) },
  ];
  if (c.psionic) fields.push({ name: "ppBonus", label: "Extra power points", type: "number", value: int(e.ppBonus) });
  else if (!c.profile.special) {
    fields.push({ name: "preparation", label: "Casting", type: "select", value: e.preparation || "", options: opts([["", `Automatic${c.profile.preparation ? ` (${c.profile.preparation})` : ""}`], ["prepared", "Prepared"], ["spontaneous", "Spontaneous"]]) });
  }
  if (c.legacyCasterLevel) fields.push({ name: "clearLegacy", label: "Discard the caster level saved earlier", type: "checkbox", value: false });
  return fields;
}

export function casterPatch(c, v) {
  const base = `${ROOT}.casting.${c.key}`;
  const patch = {
    [`${base}.casterLevel`]: Math.max(0, int(v.casterLevel)),
    [`${base}.clBonus`]: int(v.clBonus),
    [`${base}.extraLevels`]: int(v.extraLevels),
    [`${base}.ability`]: v.ability || "",
  };
  if ("ppBonus" in v) patch[`${base}.ppBonus`] = int(v.ppBonus);
  if ("preparation" in v) patch[`${base}.preparation`] = v.preparation || "";
  if (v.clearLegacy) patch[`system.spellcasting.classes.${c.key}.autoCasterLevel`] = 0;
  return patch;
}

export function advanceSummary(a, plan) {
  if (!a.tracks.length) return "Does not advance another class.";
  return a.tracks.map((t) => {
    const got = Object.entries(t.gained).map(([k, n]) => `${plan.byKey[k]?.name || k} +${n}`);
    const target = plan.byKey[t.target]?.name;
    return `${trackLabel(t)}: ${got.join(", ") || (target ? `${target} +0` : "none")}`;
  }).join("; ");
}

export function advanceFields(a) {
  const fields = [{ name: "mode", label: "Advancement", type: "select", value: a.choice?.mode || "auto", options: ADVANCE_MODES }];
  for (const t of a.tracks) {
    fields.push({
      name: t.id, label: trackLabel(t), type: "select", value: t.target || "none",
      options: [...t.candidates.map((c) => ({ value: c.key, label: c.name })), { value: "none", label: "None" }],
    });
    if (Object.keys(a.choice?.byLevel?.[t.id] || {}).length) fields.push({ name: `all_${t.id}`, label: "Apply to every level already taken", type: "checkbox", value: false });
    if (t.mode === "bonusSpells") fields.push({ name: "bonusSlot", label: "Spell level for bonus spells (0 = highest)", type: "number", value: int(a.choice?.bonusSlot) });
  }
  return fields;
}

export function advancePatch(a, v) {
  const base = `${ROOT}.advance.${a.key}`;
  const patch = { [`${base}.mode`]: v.mode || "auto" };
  for (const t of a.tracks) {
    const pick = v[t.id];
    if (!pick) continue;
    patch[`${base}.targets.${t.id}`] = pick;
    if (v[`all_${t.id}`] || pick !== (t.target || "none")) {
      for (const l of Object.keys(a.choice?.byLevel?.[t.id] || {})) patch[`${base}.byLevel.${t.id}.-=${l}`] = null;
    }
  }
  if ("bonusSlot" in v) patch[`${base}.bonusSlot`] = Math.max(0, Math.min(9, int(v.bonusSlot)));
  return patch;
}

export function racialFields(r, choice = {}) {
  return [
    { name: "saves", label: "Add racial saves", type: "select", value: choice.saves || "auto", options: opts([["auto", "Automatic"], ["on", "Always"], ["off", "Never"]]) },
    ...[["fort", "Fortitude"], ["ref", "Reflex"], ["will", "Will"]].map(([k, l]) => ({ name: k, label: `Good ${l} save`, type: "checkbox", value: r.good.includes(k) })),
    { name: "hitDie", label: "Hit die", type: "select", value: r.hitDie, options: [4, 6, 8, 10, 12].map((d) => ({ value: d, label: `d${d}` })) },
  ];
}

export function racialPatch(v) {
  const good = ["fort", "ref", "will"].filter((k) => v[k]).join(",") || "none";
  return { [`${ROOT}.racial.saves`]: v.saves || "auto", [`${ROOT}.racial.good`]: good, [`${ROOT}.racial.hitDie`]: int(v.hitDie) };
}

/** Bring stored HP in line with `want` hit points from racial Hit Dice. */
export function racialHpPatch(hp, applied, want) {
  const delta = int(want) - int(applied);
  const max = Math.max(0, int(hp?.max) + delta);
  return {
    "system.attributes.hp.max": max,
    "system.attributes.hp.value": Math.min(max, int(hp?.value) + delta),
    [`${ROOT}.racial.hpApplied`]: int(want),
  };
}
