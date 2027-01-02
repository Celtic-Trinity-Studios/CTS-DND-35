/**
 * Progression helpers shared by the character and level-up wizards.
 */

import { isRepeatableChoiceFeat } from "./feat-choices.mjs";
import { isRepeatableFeat } from "./progression-advancement.mjs";
import { ADVANCE_MODES, buildCastingPlan, castingKey, classCastingProfile, storedCastingRow, trackLabel } from "./progression-casting.mjs";
import { extractSpellLevelLine, formatSpellClassLevelEntries, getPowerPickAllowance, getSpellPickCapsByLevel, parseSpellClassLevelEntries, resolveSpellLevelForClass } from "./spell-list.mjs";

const lower = (v) => String(v ?? "").trim().toLowerCase();

/** A second copy of a feat may be added. Choice feats must pick a different option. */
export function canAddFeatCopy(featData) {
  return !isRepeatableChoiceFeat(featData?.name) && isRepeatableFeat(featData);
}

/** Wizard pick mode for ordinary casters, or "" to leave the caller's own handling. */
export function wizardCastingMode(classDoc) {
  if (!classDoc?.system) return "";
  const p = classCastingProfile(classDoc);
  if (p.special) return "";
  if (p.psionic) return "spontaneous";
  if (!p.ownCaster) return p.type ? "none" : "";
  if (p.knowsAll || classDoc.system.spellcasting?.knowsAllSpells === true) return "prepared";
  // A guessed mode, or one with no table to count picks from, keeps picks optional.
  if (p.preparationSource === "default" || !p.hasTable) return "prepared";
  return p.preparation || "prepared";
}

export function isWizardCaster(classDoc) {
  if (!classDoc) return false;
  const p = classCastingProfile(classDoc);
  return p.ownCaster || p.special;
}

/** Per-level caps. Powers may be taken at any level up to the maximum. */
export function wizardPickCaps(classDoc, from, to) {
  const powers = getPowerPickAllowance(classDoc, from, to);
  if (!powers) return getSpellPickCapsByLevel(classDoc?.system, from, to);
  const caps = {};
  if (powers.picks > 0) for (let l = 1; l <= powers.maxLevel; l++) caps[String(l)] = powers.picks;
  return caps;
}

export function wizardPickTotal(classDoc, from, to) {
  const powers = getPowerPickAllowance(classDoc, from, to);
  if (powers) return powers.picks;
  return Object.values(getSpellPickCapsByLevel(classDoc?.system, from, to)).reduce((s, n) => s + (Number(n) || 0), 0);
}

export function isManifester(classDoc) {
  return Boolean(classDoc && classCastingProfile(classDoc).psionic);
}

/** Pick which class a spell belongs to. entries: [{ doc, maxLevel }]. */
export function casterForSpell(spell, entries, preferred = "") {
  const want = lower(preferred);
  const fits = [];
  for (const e of entries) {
    const level = resolveSpellLevelForClass(spell, e.doc);
    if (level === null) continue;
    fits.push({ ...e, level, ok: level <= e.maxLevel });
  }
  const usable = fits.filter((f) => f.ok);
  const pool = usable.length ? usable : fits;
  return pool.find((f) => want && lower(f.doc.name) === want) || [...pool].sort((a, b) => a.level - b.level)[0] || null;
}

export function assignCasterClass(spellData, className) {
  if (!spellData || !className) return spellData;
  spellData.system ??= {};
  spellData.system.casterClass = className;
  return spellData;
}

/** View model for the advancement pickers. */
export function advancementView(advancer, plan, { level = 0 } = {}) {
  if (!advancer) return null;
  const others = plan.casters.filter((c) => c.key !== advancer.key && c.classLevel > 0);
  const optIn = advancer.profile.canOptIn && others.length > 0;
  if (!advancer.tracks.length && !optIn) return null;
  const mode = advancer.choice?.mode || "auto";
  return {
    key: advancer.key,
    name: advancer.name,
    optIn,
    modes: ADVANCE_MODES.filter((m) => m.value !== "none").map((m) => ({
      ...m, label: m.value === "auto" ? "No advancement" : m.label, selected: m.value === mode || (m.value === "auto" && mode === "none"),
    })),
    tracks: advancer.tracks.map((t) => {
      const pick = (level && advancer.choice?.byLevel?.[t.id]?.[`l${level}`]) || t.target || "none";
      return {
        id: t.id,
        key: advancer.key,
        label: trackLabel(t),
        note: level && !t.levels.includes(level) ? "No advancement at this level." : t.candidates.length ? "" : "No eligible class.",
        options: [...t.candidates.map((c) => ({ value: c.key, label: c.name, selected: c.key === pick })), { value: "none", label: "None", selected: pick === "none" }],
      };
    }),
  };
}

/** Rows to store for the given casters. */
export function castingRowsFor(plan, keys = null) {
  const out = {};
  for (const c of plan.casters) {
    if (c.standalone || c.classLevel <= 0 || (keys && !keys.includes(c.key))) continue;
    out[c.key] = storedCastingRow(c);
  }
  return out;
}

export function planFor(classes, system, rules) {
  return buildCastingPlan(classes, system || {}, rules);
}

export function cleanRequirementWarnings(warnings) {
  return (warnings || []).map((w) => String(w).replace(/^Verify (?:spell requirement )?manually:\s*/i, ""));
}

/** Ask the player to confirm requirements the sheet cannot check. */
export async function confirmRequirements(className, warnings) {
  const list = cleanRequirementWarnings(warnings);
  if (!list.length) return true;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== "function") return true;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const content = `<p>These requirements for <strong>${esc(className)}</strong> can't be checked automatically. Does this character meet them?</p><ul>${list.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`;
  return Boolean(await DialogV2.confirm({ window: { title: `Confirm ${className} requirements` }, content, rejectClose: false, modal: false }));
}

const levelCache = new Map();

/**
 * SRD spells and powers keep their class levels only in the description, which the
 * wizard index omits. Fill them in from the system's own packs.
 */
export async function backfillSpellClassLevels(rows) {
  const missing = (rows || []).filter((r) => !r.classLevels && !r.description && /^Compendium\.cts-dnd-35\./.test(String(r.uuid || "")));
  if (!missing.length) return rows;
  const packs = new Set(missing.map((r) => r.uuid.split(".").slice(1, 3).join(".")));
  for (const id of packs) {
    if (levelCache.has(id)) continue;
    const pack = globalThis.game?.packs?.get?.(id);
    if (typeof pack?.getDocuments !== "function") continue;
    const map = new Map();
    try {
      for (const doc of await pack.getDocuments()) {
        const raw = doc.system?.description;
        const line = extractSpellLevelLine(typeof raw === "string" ? raw : raw?.value || "");
        map.set(doc.uuid, formatSpellClassLevelEntries(parseSpellClassLevelEntries(line)));
      }
      levelCache.set(id, map);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not read spell class levels", err);
    }
  }
  for (const r of missing) r.classLevels = levelCache.get(r.uuid.split(".").slice(1, 3).join("."))?.get(r.uuid) || "";
  return rows;
}

export { castingKey };
