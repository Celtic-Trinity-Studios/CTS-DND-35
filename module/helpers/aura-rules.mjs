/**
 * Aura items: radius, optional save, and bonus payload.
 */

import { evaluateChanges, normalizeItemChanges } from "./item-changes.mjs";

const on = (v) => v === true || v === "true";

function saveKey(v) {
  const s = String(v || "").trim().toLowerCase();
  return s.startsWith("f") ? "fort" : s.startsWith("r") ? "ref" : s.startsWith("w") ? "will" : "";
}

export function normalizeAura(system = {}) {
  return {
    active: on(system.active),
    radiusFt: Math.max(0, Math.floor(Number(system.radiusFt ?? system.radius) || 10)),
    saveAbility: saveKey(system.saveAbility),
    saveDc: system.saveDc == null || system.saveDc === "" ? null : Math.floor(Number(system.saveDc)),
    affects: String(system.affects || "allies"),
    description: String(system.description || ""),
    changes: normalizeItemChanges(system.changes),
    condition: String(system.auraCondition || "").trim().toLowerCase(),
    tags: String(system.auraTags || "").toLowerCase().split(",").map((t) => t.trim()).filter(Boolean),
  };
}

/**
 * Distance in feet between the nearest squares of two tokens.
 * Positions are in pixels; `gridSize` is pixels per square and width/height are in squares.
 */
export function auraDistanceFt(a, b, gridSize = 100, gridDistanceFt = 5) {
  const span = (t, axis, size) => {
    const start = (Number(t[axis]) || 0) / gridSize;
    return [start, start + Math.max(1, Number(t[size]) || 1)];
  };
  const gap = (p, q) => Math.max(0, q[0] - p[1], p[0] - q[1]);
  const gx = gap(span(a, "x", "width"), span(b, "x", "width"));
  const gy = gap(span(a, "y", "height"), span(b, "y", "height"));
  const ox = Math.max(0, Math.min(span(a, "x", "width")[1], span(b, "x", "width")[1]) - Math.max(span(a, "x", "width")[0], span(b, "x", "width")[0]));
  const oy = Math.max(0, Math.min(span(a, "y", "height")[1], span(b, "y", "height")[1]) - Math.max(span(a, "y", "height")[0], span(b, "y", "height")[0]));
  if (ox > 0 && oy > 0) return 0;
  const dx = Math.round(gx) + (ox > 0 ? 0 : 1);
  const dy = Math.round(gy) + (oy > 0 ? 0 : 1);
  const diag = Math.min(dx, dy);
  return (Math.max(dx, dy) + Math.floor(diag / 2)) * gridDistanceFt;
}

/** Without `gridSize`, positions are in squares (legacy form). */
export function tokenInAura(origin, target, radiusFt, gridDistanceFt = 5, gridSize = 0) {
  if (!origin || !target) return false;
  if (gridSize) return auraDistanceFt(origin, target, gridSize, gridDistanceFt) <= radiusFt + 0.01;
  const dx = Math.abs(Number(origin.x) - Number(target.x));
  const dy = Math.abs(Number(origin.y) - Number(target.y));
  const squares = Math.max(dx, dy) / Math.max(1, Number(origin.size) || 1);
  return squares * gridDistanceFt <= radiusFt + 0.01;
}

export function auraAppliesTo({ sourceDisposition = 1, targetDisposition = 1, affects = "allies" } = {}) {
  if (affects === "all") return true;
  const same = Math.sign(sourceDisposition || 0) === Math.sign(targetDisposition || 0);
  if (affects === "enemies") return !same;
  return same;
}

/** Aura changes with formulas resolved against the bearer. */
export function resolvedAuraChanges(item, bearer) {
  const probe = { type: "aura", name: item.name, system: { active: true, changes: item.system?.changes } };
  const { active, situational } = evaluateChanges([probe], bearer);
  return [...active, ...situational].map((r) => ({
    key: r.key, formula: String(r.value), bonusType: r.bonusType,
    ...(r.condition ? { condition: r.condition } : {}), ...(r.note ? { note: r.note } : {}),
  }));
}

/**
 * Which auras reach which tokens.
 * tokens: [{ id, actorId, x, y, width, height, disposition, auras: [{ id, name, aura, changes }] }]
 * @returns {Map<string, Map<string, object>>} target id -> aura key -> entry
 */
export function planAuras(tokens, gridSize = 100, gridDistanceFt = 5) {
  const out = new Map(tokens.map((t) => [t.id, new Map()]));
  for (const src of tokens) {
    for (const a of src.auras || []) {
      if (!a.aura.active || (!a.changes.length && !a.aura.condition)) continue;
      for (const dst of tokens) {
        if (dst.id === src.id || (dst.actorId && dst.actorId === src.actorId) || dst.skip) continue;
        if (!auraAppliesTo({ sourceDisposition: src.disposition, targetDisposition: dst.disposition, affects: a.aura.affects })) continue;
        if (!tokenInAura(src, dst, a.aura.radiusFt, gridDistanceFt, gridSize)) continue;
        // Same-named auras do not stack.
        const key = String(a.name).trim().toLowerCase();
        const map = out.get(dst.id);
        if (map.has(key)) continue;
        map.set(key, { ...a, key, source: src.id, sig: JSON.stringify([a.changes, a.aura.condition]) });
      }
    }
  }
  return out;
}

const ch = (key, formula, bonusType = "", extra = {}) => ({ key, formula: String(formula), bonusType, ...extra });
export const SAMPLE_AURAS = [
  { name: "Aura of Courage", radiusFt: 10, affects: "allies", changes: [ch("saves", 4, "morale", { condition: "vs:fear" })], description: "Allies within 10 ft gain a +4 morale bonus on saves against fear." },
  { name: "Aura of Despair", radiusFt: 10, affects: "enemies", changes: [ch("saves", -2)], description: "Enemies within 10 ft take a −2 penalty on all saving throws." },
  { name: "Stench", radiusFt: 30, affects: "enemies", saveAbility: "fort", saveDc: 13, auraCondition: "sickened", auraTags: "poison", changes: [], description: "Creatures within 30 ft must succeed on a Fortitude save or be sickened." },
  { name: "Frightful Presence", radiusFt: 60, affects: "enemies", saveAbility: "will", saveDc: 18, auraCondition: "shaken", auraTags: "fear, mind-affecting", changes: [], description: "Enemies must succeed on a Will save or be shaken." },
  { name: "Prayer", radiusFt: 40, affects: "allies", changes: [ch("attack", 1, "luck"), ch("damage", 1, "luck"), ch("saves", 1, "luck"), ch("allSkills", 1, "luck")], description: "Allies gain a +1 luck bonus on attacks, damage, saves, and skill checks." },
  { name: "Prayer (enemies)", radiusFt: 40, affects: "enemies", changes: [ch("attack", -1), ch("damage", -1), ch("saves", -1), ch("allSkills", -1)], description: "Enemies take a −1 penalty on attacks, damage, saves, and skill checks." },
];

export function auraItemData({ name, description, ...rest }) {
  return { name, type: "aura", img: "icons/svg/aura.svg", system: { active: true, description, ...rest } };
}
