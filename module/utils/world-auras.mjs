/** Keeps aura effects on nearby creatures in sync with token positions. */

import { SAMPLE_AURAS, auraItemData, normalizeAura, planAuras, resolvedAuraChanges } from "../helpers/aura-rules.mjs";
import { CTSDND35 } from "../helpers/config.mjs";
import { CHANGE_TARGETS, normalizeItemChanges } from "../helpers/item-changes.mjs";
import { isImmune } from "../helpers/rules-shared.mjs";
import { actorForPersist } from "./persist-actor.mjs";
import { addSheetPanel, esc, isActiveGm, promptFields, rollSave, sheetRoot } from "./rules-actions.mjs";
import { actorName, isCreature, isDead, para, selectedOrNull, serial, warn, worldCard, worldState } from "./world-common.mjs";

const FLAG = "worldAura";
const meta = (item) => item?.flags?.["cts-dnd-35"]?.[FLAG];
const auraBuffs = (actor) => [...(actor?.items ?? [])].filter((i) => i.type === "buff" && meta(i));
const conds = (actor) => actor.system?.details?.status?.conditions || {};
const bearerDown = (actor) => isDead(actor) || ["unconscious", "dying", "petrified"].some((k) => conds(actor)[k]);

function snapshot(tok) {
  const actor = tok.actor;
  const auras = [];
  if (!bearerDown(actor)) {
    for (const item of actor.items) {
      if (item.type !== "aura") continue;
      const aura = normalizeAura(item.system);
      if (aura.active) auras.push({ id: item.id, name: item.name, img: item.img, aura, changes: resolvedAuraChanges(item, actor), bearer: actorName(actor) });
    }
  }
  return { id: tok.id, actorId: actor.uuid, x: tok.x, y: tok.y, width: tok.width, height: tok.height, disposition: tok.disposition, auras, skip: !isCreature(actor) || isDead(actor) };
}

async function syncTarget(actor, wanted) {
  const target = actorForPersist(actor) ?? actor;
  const have = auraBuffs(target);
  const saved = Array.isArray(worldState(target).auraResisted) ? worldState(target).auraResisted : [];
  const resisted = saved.filter((k) => wanted.has(k));
  const patch = {};
  const remove = [];
  const keep = new Set();
  for (const b of have) {
    const m = meta(b);
    const w = wanted.get(m.key);
    if (w && w.sig === m.sig && !keep.has(m.key)) { keep.add(m.key); continue; }
    remove.push(b.id);
    if (m.condition) patch[`system.details.status.conditions.${m.condition}`] = false;
  }
  const create = [];
  for (const [key, w] of wanted) {
    if (keep.has(key) || resisted.includes(key)) continue;
    if (w.aura.tags.some((t) => isImmune(target, t))) continue;
    const refreshed = have.some((b) => meta(b).key === key);
    if (!refreshed && w.aura.saveAbility && w.aura.saveDc != null) {
      const s = await rollSave(target, w.aura.saveAbility, w.aura.saveDc, 0, w.aura.tags);
      await worldCard(target, w.name, para([`${esc(actorName(target))} enters ${esc(w.bearer)}'s aura. ${s.text}.`]), [s]);
      if (s.success) { resisted.push(key); continue; }
    }
    let condition = w.aura.condition;
    if (condition && conds(target)[condition] && patch[`system.details.status.conditions.${condition}`] !== false) condition = "";
    if (condition) patch[`system.details.status.conditions.${condition}`] = true;
    create.push({
      name: `${w.name} (aura)`, type: "buff", img: w.img || "icons/svg/aura.svg",
      system: { active: true, description: `<p>From ${esc(w.bearer)}'s aura.</p>${w.aura.description}`, changes: w.changes },
      flags: { "cts-dnd-35": { [FLAG]: { key, sig: w.sig, condition } } },
    });
  }
  if (resisted.length !== saved.length || resisted.some((k, i) => k !== saved[i])) patch["system.rules.world.auraResisted"] = resisted;
  if (remove.length) await target.deleteEmbeddedDocuments("Item", remove);
  if (create.length) await target.createEmbeddedDocuments("Item", create);
  if (Object.keys(patch).length) await target.update(patch);
}

/** Recompute every aura on the viewed scene. */
export function applyAuras(scene = globalThis.canvas?.scene) {
  if (!scene || !isActiveGm()) return Promise.resolve();
  return serial(`auras:${scene.id}`, async () => {
    const tokens = [...scene.tokens].filter((t) => t.actor);
    const relevant = tokens.some((t) => t.actor.items.some((i) => i.type === "aura" || meta(i)) || worldState(t.actor).auraResisted?.length);
    if (!relevant) return;
    const plan = planAuras(tokens.map(snapshot), scene.grid?.size || 100, scene.grid?.distance || 5);
    const merged = new Map();
    for (const t of tokens) {
      if (!isCreature(t.actor)) continue;
      const entry = merged.get(t.actor.uuid) || { actor: t.actor, wanted: new Map() };
      for (const [k, v] of plan.get(t.id)) if (!entry.wanted.has(k)) entry.wanted.set(k, v);
      merged.set(t.actor.uuid, entry);
    }
    for (const { actor, wanted } of merged.values()) await syncTarget(actor, wanted);
  });
}

let timer = null;
export function scheduleAuras() {
  if (!isActiveGm()) return;
  clearTimeout(timer);
  timer = setTimeout(() => applyAuras().catch((err) => console.warn("CTS 3.5e SRD | Aura update failed", err)), 250);
}

export async function clearAurasFrom(actor) {
  if (actor && isCreature(actor) && (auraBuffs(actor).length || worldState(actor).auraResisted?.length)) await syncTarget(actor, new Map());
}

export function registerAuraHooks() {
  Hooks.on("createToken", scheduleAuras);
  Hooks.on("updateToken", (_t, c) => { if (["x", "y", "width", "height", "disposition"].some((k) => k in c)) scheduleAuras(); });
  Hooks.on("moveToken", scheduleAuras);
  Hooks.on("deleteToken", (t) => {
    if (!isActiveGm()) return;
    if (t.actorLink) clearAurasFrom(t.actor).finally(scheduleAuras);
    else scheduleAuras();
  });
  for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, (item) => { if (item.type === "aura") scheduleAuras(); });
  Hooks.on("updateActor", (actor, c) => {
    if (c.system?.details?.status && actor.items?.some((i) => i.type === "aura")) scheduleAuras();
  });
  Hooks.on("renderItemSheet", (app, html) => {
    try { renderAuraEditor(app, html); } catch (err) { console.error(err); }
  });
}

/* ---------- Editor on the aura item sheet ---------- */

const BONUS_TYPES = ["", "morale", "luck", "sacred", "profane", "resistance", "enhancement", "deflection", "dodge", "insight", "competence", "circumstance", "shield", "armor"];

function renderAuraEditor(app, html) {
  const item = app?.item ?? app?.document;
  if (item?.type !== "aura" || app.isEditable === false) return;
  const root = sheetRoot(html);
  const host = root?.querySelector('.tab[data-tab="details"]');
  if (!host || host.querySelector(".cts-world-aura")) return;
  const rows = normalizeItemChanges(item.system.changes);
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`;
  const box = document.createElement("section");
  box.className = "cts-rules-panel cts-world-panel cts-world-aura";
  const self = !(item.system.affectsSelf === false || item.system.affectsSelf === "false");
  box.innerHTML = `<h3>Aura effects</h3>
  <div class="cts-world-grid">
    <label>Condition applied<select name="system.auraCondition">${opt("", "None", item.system.auraCondition || "")}${CTSDND35.statusConditions.filter((c) => !["dead", "dying", "disabled", "levelup"].includes(c.key)).map((c) => opt(c.key, c.label || c.key, item.system.auraCondition)).join("")}</select></label>
    <label>Effect tags<input type="text" name="system.auraTags" value="${esc(item.system.auraTags || "")}" placeholder="fear, poison"></label>
    <label>Affects bearer<select name="system.affectsSelf">${opt("true", "Yes (not for enemy auras)", String(self))}${opt("false", "No", String(self))}</select></label>
  </div>
  ${rows.map((r, i) => `<div class="cts-world-aura-row" data-i="${i}">
    <select data-f="key">${CHANGE_TARGETS.map((t) => opt(t.key, t.label, r.key)).join("")}</select>
    <input data-f="formula" type="text" value="${esc(r.formula)}" title="Value or formula">
    <select data-f="bonusType">${[...new Set([...BONUS_TYPES, r.bonusType])].map((t) => opt(t, t || "untyped", r.bonusType)).join("")}</select>
    <input data-f="condition" type="text" value="${esc(r.condition || "")}" placeholder="vs:fear">
    <input data-f="note" type="text" value="${esc(r.note || "")}" placeholder="note">
    <button type="button" data-del title="Remove">✕</button></div>`).join("")}
  <div class="cts-rules-buttons"><button type="button" data-add>Add modifier</button></div>`;
  host.appendChild(box);
  const read = () => [...box.querySelectorAll(".cts-world-aura-row")].map((row) => Object.fromEntries([...row.querySelectorAll("[data-f]")].map((el) => [el.dataset.f, el.value])));
  const save = (list) => item.update({ "system.changes": normalizeItemChanges(list) });
  box.addEventListener("change", (ev) => {
    if (!ev.target.dataset.f) return;
    ev.stopPropagation();
    save(read());
  });
  box.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    ev.preventDefault();
    ev.stopPropagation();
    const list = read();
    if (b.hasAttribute("data-add")) list.push({ key: "saves", formula: "1", bonusType: "morale" });
    else list.splice(Number(b.closest("[data-i]").dataset.i), 1);
    save(list);
  });
}

export async function promptAddAura(actor = selectedOrNull()) {
  if (!actor) return warn("Select the creature that projects the aura.");
  const v = await promptFields(`Add aura to ${actor.name}`, [
    { name: "pick", label: "Aura", type: "select", value: "0", options: [...SAMPLE_AURAS.map((a, i) => ({ value: String(i), label: `${a.name} (${a.radiusFt} ft, ${a.affects})` })), { value: "new", label: "Blank aura" }] },
  ], { okLabel: "Add" });
  if (!v) return;
  const data = v.pick === "new" ? auraItemData({ name: "New Aura", description: "", radiusFt: 10, affects: "allies", changes: [] }) : auraItemData(SAMPLE_AURAS[Number(v.pick)]);
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  if (v.pick === "new") item?.sheet?.render(true);
}

export function renderAuraPanel(actor, root) {
  const auras = actor.items.filter((i) => i.type === "aura");
  if (!auras.length) return;
  const buttons = auras.map((i) => {
    const a = normalizeAura(i.system);
    return { label: `${a.active ? "On" : "Off"}: ${i.name} (${a.radiusFt} ft, ${a.affects})`, active: a.active, onClick: () => i.update({ "system.active": !a.active }) };
  });
  for (const i of auras) buttons.push({ label: `Edit ${i.name}`, onClick: () => i.sheet.render(true) });
  addSheetPanel(root, ["status", "combat"], "world-auras", "Auras", buttons);
}
