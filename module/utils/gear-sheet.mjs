/** Item sheet sections: modifier editor, automatic effects, special abilities, and spell fields. */

import { BANE_TYPES, SPECIAL_MATERIALS, abilitiesPriceGp, abilityByKey, abilityFromName, abilityLabel, abilityList, adamantineDr } from "../helpers/enhancements-materials.mjs";
import { actionLabel, canUse, describeChange, describeEffects, gearActions } from "../helpers/gear-actions.mjs";
import { spellLink } from "../helpers/gear-build.mjs";
import { RACIAL_CONDITIONAL, conditionalForItem, racialConditionalKey } from "../helpers/gear-conditional.mjs";
import { spellItem } from "../helpers/gear-consumables.mjs";
import { attachAbilityPatch, changesFromRows, dropOnArms, removeAbilityPatch } from "../helpers/gear-edit.mjs";
import { ENERGIES, IOUN_STONES, NEUTRAL_CTX, armsFor, gearAbilities, gearEffects, isIounCatalog } from "../helpers/gear-effects.mjs";
import { autoEffectsOn, effectiveArmor, gearContext, gearMaterial, genericChanges, weaponEnhancement } from "../helpers/gear-runtime.mjs";
import { BONUS_TYPE_LABELS } from "../helpers/house-rules.mjs";
import { CHANGE_TARGETS, changeList, normalizeItemChanges } from "../helpers/item-changes.mjs";
import { askChoice } from "./gear-craft.mjs";
import { drawWeaponForm, useGear } from "./gear-use.mjs";
import { esc, promptFields, selectedActor } from "./rules-actions.mjs";

const GEAR = ["weapon", "armor", "equipment", "consumable"];
const EDITABLE = [...GEAR, "buff", "feat", "feature", "race"];
const cap = (s) => String(s).replace(/\b[a-z]/g, (c) => c.toUpperCase());
const opt = (v, l, cur) => `<option value="${esc(v)}"${String(v) === String(cur ?? "") ? " selected" : ""}>${esc(l)}</option>`;
const btn = (act, label, extra = "") => `<button type="button" data-gear="${act}" ${extra}>${esc(label)}</button>`;
const CONDS = ["vs:poison", "vs:disease", "vs:fear", "vs:spell", "vs:enchantment", "vs:illusion", "vs:mind-affecting", "vs:trap", "vs:fire", "vs:undead", "vs:evil", "vs:giant", "vs:ranged", "toggle:active"];
const choiceList = (c) => (c === "energy" ? ENERGIES : c === "fortification" ? ["light", "moderate", "heavy"] : BANE_TYPES);

function section(id, title, html) {
  const el = document.createElement("section");
  el.className = `cts-rules-panel cts-gear-panel cts-gear-${id}`;
  el.innerHTML = `<h3>${esc(title)}</h3>${html}`;
  return el;
}

/* ---------------- Modifier editor ---------------- */

function modifierEditor(item, editable) {
  const rows = normalizeItemChanges(item.system?.changes);
  const dis = editable ? "" : " disabled";
  const targetOpts = (cur) => (CHANGE_TARGETS.some((t) => t.key === cur) ? "" : opt(cur, cur, cur)) + CHANGE_TARGETS.map((t) => opt(t.key, t.label, cur)).join("");
  const typeOpts = (cur) => (cur in BONUS_TYPE_LABELS ? "" : opt(cur, cur, cur)) + Object.entries(BONUS_TYPE_LABELS).map(([k, l]) => opt(k, l, cur)).join("");
  const listId = `cts-gear-conds-${item.id || "x"}`;
  const el = section("changes", "Modifiers", `
    <p class="notes">Value can be a number or a formula such as floor(@level/2). Condition: <code>vs:poison</code> applies only against that effect or foe; <code>toggle:name</code> adds a switch on the Combat tab.</p>
    <datalist id="${listId}">${CONDS.map((c) => `<option value="${c}">`).join("")}</datalist>
    ${rows.length ? `<div class="cts-gear-row cts-gear-head"><span>Target</span><span>Value</span><span>Bonus type</span><span>Condition</span><span>Note</span><span></span></div>` : ""}
    ${rows.map((r, i) => `<div class="cts-gear-row" data-i="${i}">
      <select data-f="key"${dis}>${targetOpts(r.key)}</select>
      <input data-f="formula" type="text" value="${esc(r.formula)}" placeholder="+1"${dis}>
      <select data-f="bonusType"${dis}>${typeOpts(r.bonusType)}</select>
      <input data-f="condition" type="text" list="${listId}" value="${esc(r.condition || "")}" placeholder="always"${dis}>
      <input data-f="note" type="text" value="${esc(r.note || "")}" placeholder="${r.key === "dr" || r.key === "regeneration" ? "bypass" : ""}"${dis}>
      ${editable ? btn("del", "✕", 'title="Remove modifier"') : "<span></span>"}</div>`).join("")}
    ${editable ? `<div class="cts-rules-buttons">${btn("add", "Add modifier")}</div>` : ""}`);
  if (!editable) return el;
  const read = () => [...el.querySelectorAll(".cts-gear-row[data-i]")].map((row) => Object.fromEntries([...row.querySelectorAll("[data-f]")].map((f) => [f.dataset.f, f.value])));
  const save = (list) => item.update({ "system.changes": changesFromRows(list) });
  el.addEventListener("change", (ev) => { ev.stopPropagation(); save(read()); });
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-gear]");
    if (!b) return;
    ev.preventDefault();
    const list = read();
    if (b.dataset.gear === "add") list.push({ key: "ac", formula: "1", bonusType: "" });
    else list.splice(Number(b.closest("[data-i]").dataset.i), 1);
    save(list);
  });
  return el;
}

/* ---------------- Automatic effects ---------------- */

function effectsSection(item, editable, ctx) {
  const s = item.system || {};
  const dis = editable ? "" : " disabled";
  const toggle = `<label class="cts-gear-check"><input type="checkbox" data-g="autoEffects"${autoEffectsOn(item) ? " checked" : ""}${dis}> Apply automatic effects</label>`;
  let lines = [];
  let extra = "";
  if (GEAR.includes(item.type)) {
    const fx = gearEffects(item, ctx);
    lines = describeEffects(fx);
    if (!fx.known) lines.push(...genericChanges(item).map(describeChange));
    const arms = armsFor(item, ctx);
    if (arms?.kind === item.type) {
      if (arms.enh) lines.unshift(`+${arms.enh} ${arms.base}`);
      for (const [t, v] of arms.vs || []) lines.push(`+${v} more against ${t}`);
      for (const [f, , t, c] of arms.extra || []) lines.push(`${f.startsWith("@x") ? "extra weapon damage" : `+${f} damage`}${t ? ` against ${t}` : ""}${c ? " on a critical hit" : ""}`);
      if (arms.riders?.length) lines.push("special effect on a hit");
      if (arms.toggle) lines.push(`stronger while "${arms.toggle.key}" is on (Combat tab)`);
    }
    if (isIounCatalog(item)) extra = `<label>Stone <select data-g="gearChoice"${dis}>${opt("", "Choose…", s.gearChoice)}${Object.keys(IOUN_STONES).map((k) => opt(k, cap(k), s.gearChoice)).join("")}</select></label>`;
    else if (fx.needsChoice || ENERGIES.includes(s.gearChoice)) extra = `<label>Energy <select data-g="gearChoice"${dis}>${opt("", "Choose…", s.gearChoice)}${ENERGIES.map((k) => opt(k, cap(k), s.gearChoice)).join("")}</select></label>`;
  } else {
    const key = item.type === "race" ? racialConditionalKey(item.name) : "";
    lines = (key ? RACIAL_CONDITIONAL[key] : conditionalForItem(item)).map(describeChange);
  }
  if (!lines.length && !extra && autoEffectsOn(item)) return null;
  const el = section("effects", "Automatic effects", `${lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}${extra}${toggle}
    ${GEAR.includes(item.type) ? `<p class="notes">Applies while equipped. A modifier you add below for the same target replaces the automatic one.</p>` : ""}`);
  el.addEventListener("change", (ev) => {
    const k = ev.target.dataset.g;
    if (!k) return;
    ev.stopPropagation();
    item.update({ [`system.${k}`]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
  });
  return el;
}

/* ---------------- Special abilities ---------------- */

function abilitiesSection(item, editable, ctx) {
  const s = item.system || {};
  if (s.weaponType === "natural") return null;
  const abs = gearAbilities(item, ctx);
  const dis = editable ? "" : " disabled";
  const cost = (d) => (d.bonus ? `+${d.bonus}` : d.price ? `${d.price.toLocaleString("en-US")} gp` : "");
  const enh = weaponEnhancement(item);
  const total = enh + abs.reduce((t, a) => t + (a.def.bonus || 0), 0);
  const mat = gearMaterial(item);
  let html = abs.map((a, i) => `<div class="cts-gear-ability" data-i="${i}">
    <span><b>${esc(abilityLabel(a))}</b> <small>${esc(cost(a.def))}${a.from !== "attached" ? ` · from ${esc(a.from === "specific" ? "this item" : a.from)}` : ""}</small><br><small>${esc(a.def.notes || a.def.extraDamage || "")}</small></span>
    ${a.def.choice && editable ? `<select data-g="choice">${opt("", "Choose…", a.choice)}${[...new Set([...choiceList(a.def.choice), ...(a.choice ? [a.choice] : [])])].map((c) => opt(c, cap(c), a.choice)).join("")}</select>` : ""}
    ${editable && a.from !== "infusion" ? btn("del", "✕", 'title="Remove"') : ""}</div>`).join("");
  if (editable) {
    const list = abilityList(item.type).filter((d) => d.key !== "fortification" && (!d.shield || s.armorType === "shield"));
    html += `<div class="cts-rules-row"><select data-g="pick">${opt("", "Add a special ability…", "")}${list.map((d) => opt(d.key, `${d.label} (${cost(d)})`, "")).join("")}</select></div>
      <p class="notes">You can also drop a special ability or material from the compendium onto this sheet.</p>`;
  }
  if (abs.length) html += `<p>Total bonus +${total}${total > 10 ? " (epic)" : ""} · market value of enchantments ${abilitiesPriceGp(enh, abs, { armor: item.type === "armor" }).toLocaleString("en-US")} gp</p>`;
  if (abs.some((a) => a.key === "defending")) html += `<label class="cts-rules-row"><span>Bonus moved to AC</span><input type="number" data-g="defendShift" min="0" max="${enh}" value="${Number(s.defendShift) || 0}"${dis}></label>`;
  if (abs.some((a) => a.key === "spellStoring")) html += `<div class="cts-rules-row"><input type="text" data-g="storedSpell" value="${esc(s.storedSpell || "")}" placeholder="Stored spell"${dis}><input type="number" data-g="storedSpellCl" min="1" value="${Number(s.storedSpellCl) || 5}" title="Caster level"${dis}></div>`;
  if (mat && SPECIAL_MATERIALS[mat]) {
    let t = `<b>${esc(SPECIAL_MATERIALS[mat].label)}:</b> ${esc(SPECIAL_MATERIALS[mat].notes)}`;
    if (item.type === "armor") {
      const e = effectiveArmor(item);
      t += ` In use: ${esc(e.armorType)}, max Dex ${e.maxDex ?? "—"}, check penalty ${Math.abs(Number(e.checkPenalty) || 0)}, spell failure ${Number(e.arcaneSpellFailure) || 0}%${mat === "adamantine" && adamantineDr(s.armorType) ? `, DR ${adamantineDr(s.armorType)}/—` : ""}.`;
    }
    html += `<p>${t}</p>`;
  }
  if (!html) return null;
  const el = section("abilities", "Special abilities", html);
  if (!editable) return el;
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-gear=del]");
    if (!b) return;
    ev.preventDefault();
    const patch = removeAbilityPatch(item, Number(b.closest("[data-i]").dataset.i), ctx);
    if (patch && Object.keys(patch).length) item.update(patch);
  });
  el.addEventListener("change", async (ev) => {
    const k = ev.target.dataset.g;
    if (!k) return;
    ev.stopPropagation();
    const v = ev.target.value;
    if (k === "pick") {
      const def = abilityByKey(item.type, v);
      if (!def) return;
      const choice = await askChoice(def);
      ev.target.value = "";
      if (choice != null) await item.update(attachAbilityPatch(item, { key: def.key, choice }));
    } else if (k === "choice") {
      const a = abs[Number(ev.target.closest("[data-i]").dataset.i)];
      const rest = changeList(s.gearAbilities).filter((r) => !(r.key === a.key && (r.choice || "") === a.choice));
      await item.update({ "system.gearAbilities": [...rest, { key: a.key, choice: v }] });
    } else await item.update({ [`system.${k}`]: ev.target.type === "number" ? Number(v) || 0 : v.trim() });
  });
  return el;
}

/** Attach a dropped enhancement or material. */
export async function attachDropped(item, dropped) {
  const r = dropOnArms(item, dropped);
  if (r.error) { ui.notifications?.warn(r.error); return false; }
  if (r.def?.choice) {
    const choice = await askChoice(r.def);
    if (choice == null) return false;
    r.patch = attachAbilityPatch(item, { ...r.row, choice });
  }
  await item.update(r.patch);
  ui.notifications?.info(`${dropped.name} applied to ${item.name}.`);
  return true;
}

function enhancementSection(item) {
  const kind = item.system?.slot === "armor" ? "armor" : "weapon";
  const def = abilityByKey(kind, item.system?.abilityKey) || abilityFromName(item.name, kind)?.def;
  const el = section("attach", "Apply to an item", `<p>${esc(def?.notes || def?.extraDamage || "Custom ability.")}</p>
    <p class="notes">Drop this onto a ${kind} sheet, or pick one carried by the selected character.</p><div class="cts-rules-buttons">${btn("attach", `Add to ${kind}`)}</div>`);
  el.addEventListener("click", async (ev) => {
    if (!ev.target.closest("[data-gear]")) return;
    ev.preventDefault();
    const actor = item.actor || selectedActor();
    const list = actor ? actor.items.filter((i) => i.type === kind && i.system?.weaponType !== "natural") : [];
    if (!list.length) return ui.notifications?.warn(`Select a character carrying ${kind === "armor" ? "armor" : "a weapon"}.`);
    const v = await promptFields(item.name, [{ name: "id", label: "Item", type: "select", options: list.map((i) => ({ value: i.id, label: i.name })) }]);
    if (v) await attachDropped(actor.items.get(v.id), item);
  });
  return el;
}

/* ---------------- Spell fields ---------------- */

function spellSection(item, editable) {
  const s = item.system || {};
  const info = spellItem(item);
  const dis = editable ? "" : " disabled";
  const field = (k, label, type, val, ph = "") => `<label>${label}<input type="${type}" data-g="${k}" value="${esc(s[k] ?? "")}" placeholder="${esc(val ?? ph)}"${dis}></label>`;
  const row = info?.spells[0];
  const multi = info && (info.staff || changeList(s.spells).length);
  let html = `<div class="cts-gear-grid">`;
  if (item.type === "consumable") html += `<label>Kind<select data-g="consumableType"${dis}>${[["", "Other"], ["potion", "Potion"], ["oil", "Oil"], ["scroll", "Scroll"], ["wand", "Wand"], ["staff", "Staff"], ["wondrous", "Single-use magic"], ["ammunition", "Ammunition"], ["alchemical", "Alchemical"]].concat(s.consumableType && !["potion", "oil", "scroll", "wand", "staff", "wondrous", "ammunition", "alchemical"].includes(s.consumableType) ? [[s.consumableType, s.consumableType]] : []).map(([k, l]) => opt(k, l, s.consumableType || "")).join("")}</select></label>`;
  if (!multi) html += field("spellName", "Spell", "text", row?.spell, "e.g. Cure Light Wounds") + field("spellLevel", "Spell level", "number", row?.level);
  html += field("casterLevel", "Caster level", "number", info?.casterLevel);
  if (!multi) html += field("saveDc", "Save DC", "number", row?.dc);
  html += `</div>`;
  if (editable && !multi && item.type === "consumable") html += `<p class="notes">Type a spell name or drop a spell onto this sheet. Blank fields use the values shown in gray.</p>`;
  if (multi || ["staff"].includes(s.consumableType || s.equipmentType)) {
    const text = (multi ? info.spells : []).map((r) => `${r.spell} (${r.cost}${r.fixedDc ? `, DC ${r.dc}` : ""})`).join("\n");
    html += `<label>Spells, one per line as "Fireball (1, DC 14)"<textarea data-g="spells" rows="5" style="width:100%"${dis}>${esc(text)}</textarea></label>`;
  }
  const el = section("spell", "Spell cast on use", html);
  el.addEventListener("change", (ev) => {
    const k = ev.target.dataset.g;
    if (!k) return;
    ev.stopPropagation();
    const v = ev.target.value.trim();
    const patch = {};
    if (k === "spells") {
      patch["system.spells"] = v.split("\n").map((l) => /^\s*([^()]+?)\s*(?:\(([^)]*)\))?\s*$/.exec(l)).filter(Boolean).map((m) => {
        const r = { spell: m[1], cost: Number(/\d+/.exec(m[2] || "1")?.[0] ?? 1) };
        const dc = /dc\s*(\d+)/i.exec(m[2] || "");
        if (dc) r.dc = Number(dc[1]);
        return r;
      });
    } else if (k === "consumableType") {
      patch["system.consumableType"] = v;
      if (s.category) patch["system.category"] = v || "wondrous";
    } else if (k === "spellName") {
      patch["system.spellName"] = v;
      if (s.spellUuid) patch["system.spellUuid"] = "";
    } else patch[`system.${k}`] = v === "" ? null : Number(v);
    item.update(patch);
  });
  return el;
}

function factsSection(item) {
  const s = item.system || {};
  const bits = [];
  if (s.aura) bits.push(`<b>Aura:</b> ${esc(s.aura)}`);
  if (s.casterLevel) bits.push(`<b>CL</b> ${esc(s.casterLevel)}`);
  if (s.prerequisites) bits.push(`<b>Prerequisites:</b> ${esc(s.prerequisites)}`);
  if (s.craftCost?.gold) bits.push(`<b>Cost:</b> ${Number(s.craftCost.gold).toLocaleString("en-US")} gp + ${Number(s.craftCost.xp).toLocaleString("en-US")} XP`);
  return bits.length ? `<p class="notes">${bits.join(" · ")}</p>` : "";
}

/* ---------------- Use bar ---------------- */

function useBar(item, editable, ctx) {
  const actions = gearActions(item, item.actor);
  const fx = gearEffects(item, ctx);
  const canAct = editable && item.actor;
  const form = canAct && (fx.weaponForm || fx.legacyArms);
  if (!actions.length && !form) return null;
  const el = document.createElement("div");
  el.className = "cts-gear-use";
  const info = actions.find((a) => a.charges?.max > 1);
  el.innerHTML = `${info ? `<span>${info.left}/${info.charges.max} charges</span>` : ""}<div class="cts-rules-buttons">${actions.map((a) => {
    const link = a.spell ? spellLink(a.choices?.[0] || a.spell, a.label) : "";
    if (!canAct) return `<span class="cts-gear-chip">${link || esc(a.label)}${a.spell ? ` <small>CL ${a.casterLevel}, DC ${a.dc}</small>` : ""}</span>`;
    return `<span class="cts-gear-chip">${btn("use", actionLabel(a), `data-id="${a.id}"${canUse(a) ? "" : " disabled"}${a.spell ? ` title="CL ${a.casterLevel}, DC ${a.dc}"` : ""}`)}${a.spell ? spellLink(a.choices?.[0] || a.spell, "").replace("<a ", '<a title="Open spell" ') : ""}</span>`;
  }).join("")}${form ? btn("form", fx.weaponForm ? "Wield as weapon" : `Convert to ${fx.legacyArms.kind}`) : ""}</div>`;
  el.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-gear]");
    if (!b) return;
    ev.preventDefault();
    try {
      if (b.dataset.gear === "form") await drawWeaponForm(item);
      else await useGear(item, item.actor, b.dataset.id);
    } catch (err) {
      console.error(err);
      ui.notifications?.error(err?.message || String(err));
    }
  });
  return el;
}

function bindDrop(item, root) {
  if (root.dataset.gearDrop) return;
  root.dataset.gearDrop = "1";
  root.addEventListener("dragover", (ev) => ev.preventDefault());
  root.addEventListener("drop", async (ev) => {
    const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE?.getDragEventData?.(ev);
    if (data?.type !== "Item" || !data.uuid || data.uuid === item.uuid) return;
    ev.preventDefault();
    ev.stopPropagation();
    const doc = await fromUuid(data.uuid);
    if (!doc) return;
    if (item.type !== "consumable") { await attachDropped(item, doc); return; }
    if (doc.type !== "spell") { ui.notifications?.warn("Drop a spell here."); return; }
    const uuid = doc.parent ? doc._stats?.compendiumSource || "" : doc.uuid;
    await item.update({ "system.spellName": doc.name, "system.spellUuid": uuid, "system.spellLevel": Math.floor(Number(doc.system?.spellLevel) || 0), "system.saveDc": null });
  }, true);
}

export function renderGearSheet(app, root) {
  const item = app?.item ?? app?.document;
  if (!item || !root) return;
  root.querySelectorAll(".cts-gear-panel, .cts-gear-use").forEach((e) => e.remove());
  const details = root.querySelector('.tab[data-tab="details"]') || root.querySelector(".sheet-body");
  if (!details) return;
  const editable = app.isEditable !== false;
  if (item.type === "enhancement") {
    const el = enhancementSection(item);
    el.insertAdjacentHTML("beforeend", factsSection(item));
    details.appendChild(el);
    return;
  }
  if (!EDITABLE.includes(item.type)) return;
  const gear = GEAR.includes(item.type);
  if (gear && !game.user?.isGM && (item.system?.identified === false || item.system?.identified === "false")) return;
  if (editable && ["weapon", "armor", "consumable"].includes(item.type)) bindDrop(item, root);
  const ctx = item.actor ? gearContext(item.actor) : NEUTRAL_CTX;
  const parts = [];
  if (gear) {
    const bar = useBar(item, editable, ctx);
    const host = root.querySelector(".cts-item-writeup");
    if (bar && host) (host.querySelector(".cts-item-writeup-head") || host.firstElementChild)?.after(bar);
    const s = item.system || {};
    if (item.type === "weapon" || item.type === "armor") parts.push(abilitiesSection(item, editable, ctx));
    if (item.type === "consumable" || (item.type === "equipment" && (spellItem(item) || s.equipmentType === "staff"))) parts.push(spellSection(item, editable));
  }
  parts.push(effectsSection(item, editable, ctx));
  parts.push(modifierEditor(item, editable));
  const anchor = details.querySelector(".cts-item-gear-extras");
  let at = anchor;
  for (const p of parts.filter(Boolean)) {
    if (at) { at.after(p); at = p; } else details.appendChild(p);
  }
  const facts = gear ? factsSection(item) : "";
  if (facts && anchor && !anchor.querySelector(".cts-gear-facts")) anchor.insertAdjacentHTML("beforeend", facts.replace('class="notes"', 'class="notes cts-gear-facts"'));
}
