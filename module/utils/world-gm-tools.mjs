/** Treasure and encounter generation inside GM Tools. */

import {
  CLIMATES, ENCOUNTER_STYLES, ENVIRONMENTS, encounterDifficulty, encounterElFromCrs, formatEl, groupEncounter,
  parseCr, partyEncounterLevel, pickEncounterMonsters,
} from "../helpers/encounter-generate.mjs";
import { applyMaterialToArmor } from "../helpers/enhancements-materials.mjs";
import { actorHitDice } from "../helpers/rules-shared.mjs";
import { TREASURE_MODES, buildMagicCatalog, generateTreasure, parseTreasureText, specificGear } from "../helpers/treasure-generate.mjs";
import { chatButton, esc, spellData } from "./rules-actions.mjs";
import { info, int, isCreature, para, selectedOrNull, warn, worldCard } from "./world-common.mjs";
import { actorFolder } from "./world-traps.mjs";

const MAGIC = "cts-dnd-35.srd-items";
const GEAR = "cts-dnd-35.srd-equipment";
const MONSTERS = "cts-dnd-35.srd-monsters";
const ICONS = { gem: "icons/svg/frozen.svg", art: "icons/svg/statue.svg", scroll: "icons/svg/book.svg", wand: "icons/svg/lightning.svg", potion: "icons/svg/potion.svg" };

let catalog = null;
async function magicCatalog() {
  if (catalog) return catalog;
  const pack = game.packs.get(MAGIC);
  if (!pack) return {};
  const index = await pack.getIndex({ fields: ["system.price", "system.source", "system.category", "system.consumableType", "system.enhancement"] });
  catalog = buildMagicCatalog([...index]);
  return catalog;
}

const plain = (doc) => {
  const d = doc.toObject();
  delete d._id;
  delete d.folder;
  return d;
};

async function gearDoc(name) {
  const pack = game.packs.get(GEAR);
  if (!pack) return null;
  const index = await pack.getIndex();
  const hit = index.find((e) => e.name === name) || index.find((e) => e.name.toLowerCase() === name.toLowerCase());
  return hit ? plain(await pack.getDocument(hit._id)) : null;
}

function upgrade(data, { enhancement = 0, masterwork = false, material = "" }) {
  let s = data.system;
  if (data.type === "armor") {
    if (material) s = applyMaterialToArmor(s, material);
    else if (masterwork && !s.masterwork) {
      const acp = Math.max(0, Math.abs(int(s.checkPenalty ?? s.acp)) - 1);
      Object.assign(s, { checkPenalty: acp, acp });
    }
  } else if (material) s.material = material;
  if (masterwork || enhancement) s.masterwork = true;
  if (enhancement) Object.assign(s, { enhancement, magic: true });
  s.equipped = false;
  data.system = s;
  return data;
}

/** Item document data for one generated entry. */
export async function treasureItemData(e) {
  const base = { quantity: e.quantity || 1, price: e.price, weight: e.weight ?? 0, identified: true };
  if (e.kind === "gem" || e.kind === "art") {
    return { name: e.name, type: "equipment", img: ICONS[e.kind], system: { ...base, equipmentType: "treasure", description: `<p>${e.kind === "gem" ? "Gemstone" : "Art object"} worth ${e.price} gp.</p>` } };
  }
  if (e.base) {
    const doc = await gearDoc(e.base);
    if (doc) {
      upgrade(doc, e);
      doc.name = e.name;
      Object.assign(doc.system, { quantity: base.quantity, price: e.price });
      return doc;
    }
    return { name: e.name, type: "equipment", img: "icons/svg/item-bag.svg", system: { ...base, description: "" } };
  }
  const src = e.id ? await game.packs.get(MAGIC)?.getDocument(e.id) : null;
  if (!src) return { name: e.name, type: "equipment", img: "icons/svg/chest.svg", system: { ...base, description: "<p>Choose a suitable item.</p>" } };
  const doc = plain(src);
  const s = doc.system;
  if (!s.description || s.description === "None") s.description = "";
  const specific = doc.type === "equipment" ? specificGear(src.name) : null;
  if (specific) {
    const gear = await gearDoc(specific[0]);
    if (gear) {
      upgrade(gear, { enhancement: specific[1], masterwork: true, material: specific[2] });
      gear.name = src.name;
      Object.assign(gear.system, { price: s.price, description: s.description, source: s.source });
      if (s.changes) gear.system.changes = s.changes;
      return gear;
    }
  }
  doc.name = e.name;
  if (doc.type === "equipment" && e.type === "consumable") {
    doc.type = "consumable";
    doc.img = ICONS[e.kind] || doc.img;
    delete s.equipped;
    delete s.slot;
    s.consumableType ??= e.kind;
    if (e.kind === "wand") s.charges = { value: 50, max: 50 };
    if (!s.description && e.spell) {
      const spell = await spellData(e.spell);
      const d = spell?.system?.description;
      s.description = (typeof d === "object" ? d?.value : d) || `<p>${esc(e.spell)}</p>`;
      if (spell) Object.assign(s, { spellName: spell.name, spellLevel: spell.system.spellLevel ?? 0 });
    }
  }
  if (e.kind === "staff" && !s.charges?.max) s.charges = { value: 50, max: 50 };
  if ("equipped" in s) s.equipped = false;
  return doc;
}

export async function treasureItems(result) {
  const out = [];
  for (const e of [...result.items, ...result.goods]) out.push(await treasureItemData(e));
  return out;
}

export async function giveTreasure(actor, result) {
  const cur = actor.system?.currency || {};
  const patch = {};
  for (const [k, v] of Object.entries(result.coins)) if (v) patch[`system.currency.${k}`] = int(cur[k]) + v;
  if (Object.keys(patch).length) await actor.update(patch);
  const items = await treasureItems(result);
  if (items.length) await actor.createEmbeddedDocuments("Item", items);
}

export async function createLootContainer(result, { place = true } = {}) {
  const img = "icons/svg/chest.svg";
  const actor = await Actor.create({
    name: `Treasure (EL ${result.el})`, type: "npc", img, folder: await actorFolder("Treasure"),
    system: { currency: { ...result.coins }, attributes: { hp: { value: 1, max: 1 } }, details: { creatureType: "Construct" } },
    items: await treasureItems(result),
    flags: { "cts-dnd-35": { lootable: true, worldLoot: true } },
    prototypeToken: { texture: { src: img }, actorLink: true, disposition: 0, displayName: 30 },
  });
  if (place && canvas?.scene) {
    const g = canvas.scene.grid.size;
    const td = await actor.getTokenDocument({ x: Math.round(canvas.stage.pivot.x / g) * g, y: Math.round(canvas.stage.pivot.y / g) * g });
    await canvas.scene.createEmbeddedDocuments("Token", [td.toObject()]);
  }
  return actor;
}

/* ---------- Encounters ---------- */

async function monsterIndex() {
  const pack = game.packs.get(MONSTERS);
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.details.cr", "system.details.environment", "system.details.creatureType", "system.details.treasure"] });
  return [...index].map((r) => {
    const d = r.system?.details || {};
    return { id: r._id, name: r.name, cr: d.cr, environment: d.environment || "", creatureType: d.creatureType || "", treasure: d.treasure || "" };
  });
}

async function worldMonster(id) {
  const uuid = `Compendium.${MONSTERS}.Actor.${id}`;
  const existing = game.actors.find((a) => (a._stats?.compendiumSource || a.flags?.core?.sourceId) === uuid && !a.hasPlayerOwner);
  if (existing) return existing;
  return game.actors.importFromCompendium(game.packs.get(MONSTERS), id, { folder: await actorFolder("Encounters") }, { renderSheet: false });
}

export async function placeEncounter(picks, { hidden = true } = {}) {
  const scene = canvas?.scene;
  if (!scene) return warn("Open a scene first.");
  const g = scene.grid.size;
  const x0 = Math.round(canvas.stage.pivot.x / g) * g - 3 * g;
  let y = Math.round(canvas.stage.pivot.y / g) * g - 2 * g;
  let x = x0;
  let rowH = 1;
  const docs = [];
  for (const grp of groupEncounter(picks)) {
    const actor = await worldMonster(grp.id);
    if (!actor) continue;
    const w = Math.max(1, Number(actor.prototypeToken.width) || 1);
    const h = Math.max(1, Number(actor.prototypeToken.height) || 1);
    for (let i = 0; i < grp.count; i++) {
      if (x > x0 && x + w * g > x0 + 10 * g) { x = x0; y += rowH * g; rowH = 1; }
      const td = await actor.getTokenDocument({ x, y, hidden, actorLink: false, disposition: -1 });
      docs.push(td.toObject());
      x += w * g;
      rowH = Math.max(rowH, h);
    }
  }
  if (docs.length) await scene.createEmbeddedDocuments("Token", docs);
  info(`Placed ${docs.length} creature${docs.length === 1 ? "" : "s"}.`);
  return docs.length;
}

function partyLevels() {
  return [...game.actors].filter((a) => a.type === "character" && a.hasPlayerOwner).map((a) => actorHitDice(a) || 1);
}

/* ---------- UI ---------- */

const state = { treasure: null, encounter: null };
const opts = (list, cur = "") => list.map((o) => `<option value="${esc(o.value)}"${o.value === cur ? " selected" : ""}>${esc(o.label)}</option>`).join("");
const btn = (a, label) => `<button type="button" data-world="${a}">${label}</button>`;

function bind(root, handlers) {
  for (const b of root.querySelectorAll("[data-world]")) {
    b.addEventListener("click", async (ev) => {
      ev.preventDefault();
      b.disabled = true;
      try { await handlers[b.dataset.world](); } catch (err) { console.error(err); ui.notifications.error(err?.message || String(err)); } finally { b.disabled = false; }
    });
  }
}

function insertBefore(el, html) {
  const d = document.createElement("div");
  d.className = "cts-world-grid";
  d.innerHTML = html;
  el.before(d);
  return d;
}
function insertAfter(el, html) {
  const d = document.createElement("div");
  d.className = "cts-rules-buttons";
  d.innerHTML = html;
  el.after(d);
  return d;
}

async function rollTreasure(el, mode) {
  state.treasure = generateTreasure(el, Math.random, { mode, catalog: await magicCatalog() });
  return state.treasure;
}

/** Wire the treasure and encounter panes. */
export function bindWorldGmTools(root) {
  const val = (name) => root.querySelector(`[name='${name}']`)?.value;
  const tOut = root.querySelector("[data-output='treasure']");
  const tBtn = root.querySelector("[data-action='roll-treasure']");
  const showT = () => { if (tOut) tOut.textContent = state.treasure?.summary || ""; };
  const needT = () => {
    if (!state.treasure || state.treasure.empty) { warn("Generate some treasure first."); return null; }
    return state.treasure;
  };
  if (tBtn && tOut) {
    const input = root.querySelector("[name='treasureEl']");
    if (input) input.max = 30;
    insertBefore(tBtn, `<label>Treasure rating<select name="worldTreasureMode">${opts(Object.entries(TREASURE_MODES).map(([value, m]) => ({ value, label: m.label })), "standard")}</select></label>`);
    tBtn.addEventListener("click", () => rollTreasure(val("treasureEl"), val("worldTreasureMode")).then(showT));
    insertAfter(tOut, btn("fromActor", "Roll for selected creature") + btn("chest", "Create loot chest") + btn("give", "Give to selected actor") + btn("post", "Post to chat"));
    showT();
  }

  const eOut = root.querySelector("[data-output='encounter']");
  const eBtn = root.querySelector("[data-action='roll-encounter']");
  if (eBtn && eOut) {
    const input = root.querySelector("[name='encounterEl']");
    const levels = partyLevels();
    if (input) { input.max = 40; if (levels.length) input.value = partyEncounterLevel(levels); }
    const types = ["Aberration", "Animal", "Construct", "Dragon", "Elemental", "Fey", "Giant", "Humanoid", "Magical Beast", "Monstrous Humanoid", "Ooze", "Outsider", "Plant", "Undead", "Vermin"];
    insertBefore(eBtn, `<label>Environment<select name="worldEnv">${opts(ENVIRONMENTS)}</select></label>
      <label>Climate<select name="worldClimate">${opts(CLIMATES)}</select></label>
      <label>Group<select name="worldStyle">${opts(ENCOUNTER_STYLES)}</select></label>
      <label>Creature type<select name="worldType">${opts([{ value: "", label: "Any type" }, ...types.map((t) => ({ value: t, label: t }))])}</select></label>`);
    eBtn.addEventListener("click", async () => {
      const el = Number(val("encounterEl")) || 1;
      const picks = pickEncounterMonsters(await monsterIndex(), el, Math.random, { environment: val("worldEnv"), climate: val("worldClimate"), style: val("worldStyle"), type: val("worldType") });
      if (!picks.length) { state.encounter = null; eOut.textContent = "No monsters match those filters at this level."; return; }
      const got = encounterElFromCrs(picks.map((p) => p.cr));
      const party = partyLevels();
      const text = [`EL ${formatEl(got)}${party.length ? ` — ${encounterDifficulty(partyEncounterLevel(party), got)} for your party (level ${partyEncounterLevel(party)})` : ""}`,
        ...groupEncounter(picks).map((g) => `  ${g.count} × ${g.name} (CR ${g.cr}, ${g.creatureType}; ${g.environment.split("\n")[0]}; treasure: ${g.treasure || "?"})`)].join("\n");
      state.encounter = { picks, el: got, text };
      eOut.textContent = text;
    });
    insertAfter(eOut, btn("place", "Place on scene (hidden)") + btn("placeShown", "Place on scene (visible)") + btn("loot", "Roll its treasure"));
    if (state.encounter) eOut.textContent = state.encounter.text;
  }

  const needE = () => state.encounter || (warn("Build an encounter first."), null);
  bind(root, {
    fromActor: async () => {
      const a = selectedOrNull();
      if (!a) return warn("Select a creature's token first.");
      const d = a.system?.details || {};
      await rollTreasure(Math.max(1, Math.ceil(parseCr(d.cr))), parseTreasureText(d.treasure));
      showT();
    },
    chest: async () => { const t = needT(); if (t) { const a = await createLootContainer(t); info(`${a.name} created.`); } },
    give: async () => {
      const t = needT();
      const a = selectedOrNull();
      if (!t) return;
      if (!isCreature(a)) return warn("Select the receiving actor's token first.");
      await giveTreasure(a, t);
      info(`Treasure given to ${a.name}.`);
    },
    post: async () => { const t = needT(); if (t) await worldCard(null, "Treasure", para(t.summary.split("\n").map(esc))); },
    place: async () => { const e = needE(); if (e) await placeEncounter(e.picks, { hidden: true }); },
    placeShown: async () => { const e = needE(); if (e) await placeEncounter(e.picks, { hidden: false }); },
    loot: async () => {
      const e = needE();
      if (!e) return;
      const lead = e.picks.find((p) => !/^none/i.test(p.treasure)) || e.picks[0];
      const t = await rollTreasure(Math.max(1, Math.round(e.el)), parseTreasureText(lead.treasure));
      showT();
      await worldCard(null, "Encounter treasure", `${para(t.summary.split("\n").map(esc))}${t.empty ? "" : chatButton("world-loot", "Create loot chest", { result: { ...t, summary: "" } })}`, [], { gmOnly: true });
    },
  });
}

/** Roll treasure for one creature and whisper it with buttons to hand it out. */
export async function postTreasureFor(actor, el = 0) {
  const d = actor?.system?.details || {};
  const level = el || Math.max(1, Math.ceil(parseCr(d.cr)) || actorHitDice(actor) || 1);
  const t = await rollTreasure(level, parseTreasureText(d.treasure));
  const result = { ...t, summary: "" };
  const buttons = t.empty ? "" : `<p>${chatButton("world-loot", "Create loot chest", { result })} ${chatButton("world-loot", `Give to ${actor.name}`, { result, uuid: actor.uuid })}</p>`;
  return worldCard(null, "Treasure", `${para(t.summary.split("\n").map(esc))}${buttons}`, [], { gmOnly: true });
}
