/**
 * Shared runtime helpers for rules features: rolls, chat cards, dialogs,
 * and permission-safe updates to other actors.
 */

import { actorForPersist } from "./persist-actor.mjs";
import { durationTiming } from "../helpers/calendar.mjs";
import { saveBonusFor } from "../helpers/rules-shared.mjs";
import { situationalBonus } from "../helpers/item-changes.mjs";

const SOCKET = "system.cts-dnd-35";
const gmHandlers = new Map();
const pending = new Map();

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function signed(n) {
  const v = Math.trunc(Number(n) || 0);
  return v < 0 ? `- ${Math.abs(v)}` : `+ ${v}`;
}

/** Evaluate a roll. Returns { total, natural, roll }. */
export async function rollFormula(formula) {
  const RollCls = globalThis.foundry?.dice?.Roll ?? globalThis.Roll;
  const roll = new RollCls(String(formula));
  await roll.evaluate();
  const die = roll.dice?.[0];
  return { total: roll.total, natural: die?.total ?? null, roll };
}

export function rollD20(mod = 0) {
  return rollFormula(`1d20 ${signed(mod)}`);
}

/** Saving throw. Natural 20 succeeds and natural 1 fails. `tags` (e.g. ["poison"]) add situational bonuses. */
export async function rollSave(actor, save, dc, extra = 0, tags = []) {
  const mod = Math.trunc(Number(actor?.system?.attributes?.savingThrows?.[save]?.total) || 0)
    + Math.trunc(Number(extra) || 0)
    + saveBonusFor(actor?.system, save, tags, situationalBonus);
  const r = await rollD20(mod);
  const success = r.natural === 20 || (r.natural !== 1 && r.total >= Number(dc));
  const label = { fort: "Fortitude", ref: "Reflex", will: "Will" }[save] || save;
  return { ...r, mod, success, dc: Number(dc), text: `${label} save <strong>${r.total}</strong> vs DC ${dc}: ${success ? "saved" : "failed"}` };
}

export async function postCard(actor, title, bodyHtml, rolls = []) {
  const Doc = globalThis.foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  return Doc.create({
    speaker: actor ? Doc.getSpeaker({ actor }) : Doc.getSpeaker(),
    content: `<div class="cts-rules-card"><h3>${esc(title)}</h3>${bodyHtml}</div>`,
    rolls: rolls.map((r) => (r?.roll && typeof r.roll === "object" ? r.roll : r)).filter(Boolean),
  });
}

export function targetedActors() {
  return [...(globalThis.game?.user?.targets ?? [])].map((t) => t.actor).filter(Boolean);
}

export function selectedActor() {
  return globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? globalThis.game?.user?.character ?? null;
}

/** True on the single client that should run automatic world updates. */
export function isActiveGm() {
  const gm = globalThis.game?.users?.activeGM;
  return Boolean(gm && gm.id === globalThis.game.user?.id);
}

export async function confirmDialog(title, content) {
  return Boolean(await foundry.applications.api.DialogV2.confirm({ window: { title }, content, rejectClose: false, modal: false }));
}

/**
 * Ask for a few values.
 * fields: [{ name, label, type: "number"|"text"|"select"|"checkbox", value, options: [{value,label}] }]
 * Resolves to an object of values, or null when cancelled.
 */
export async function promptFields(title, fields, { intro = "", okLabel = "OK" } = {}) {
  const rows = fields.map((f) => {
    const name = esc(f.name);
    let input;
    if (f.type === "select") {
      input = `<select name="${name}">${(f.options || []).map((o) => {
        const v = typeof o === "object" ? o.value : o;
        const l = typeof o === "object" ? o.label : o;
        return `<option value="${esc(v)}"${String(v) === String(f.value) ? " selected" : ""}>${esc(l)}</option>`;
      }).join("")}</select>`;
    } else if (f.type === "checkbox") {
      input = `<input type="checkbox" name="${name}"${f.value ? " checked" : ""}>`;
    } else {
      input = `<input type="${f.type === "number" ? "number" : "text"}" name="${name}" value="${esc(f.value ?? "")}"${f.step ? ` step="${esc(f.step)}"` : ""}>`;
    }
    return `<div class="form-group"><label>${esc(f.label)}</label><div class="form-fields">${input}</div></div>`;
  }).join("");
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title },
    content: `${intro ? `<p>${intro}</p>` : ""}${rows}`,
    rejectClose: false,
    buttons: [
      {
        action: "ok", label: okLabel, default: true,
        callback: (_e, button) => {
          const out = {};
          for (const f of fields) {
            const el = button.form.elements[f.name];
            out[f.name] = f.type === "checkbox" ? el.checked : f.type === "number" ? Number(el.value) || 0 : el.value;
          }
          return out;
        },
      },
      { action: "cancel", label: "Cancel", callback: () => null },
    ],
  });
  return result && typeof result === "object" ? result : null;
}

/** Register work that must run with GM permission. handler(payload, senderUser) -> result. */
export function registerGmAction(name, handler) {
  gmHandlers.set(name, handler);
}

/** Run a registered action here when this user is a GM, otherwise on the active GM. */
export async function runGmAction(name, payload = {}) {
  const handler = gmHandlers.get(name);
  if (!handler) return { ok: false, error: `Unknown action ${name}` };
  if (game.user?.isGM) return handler(payload, game.user);
  const gm = game.users?.activeGM;
  if (!gm) return { ok: false, error: "A GM must be connected." };
  const requestId = foundry.utils.randomID();
  return new Promise((resolve) => {
    pending.set(requestId, resolve);
    game.socket.emit(SOCKET, { ctsRules: "request", name, payload, requestId, userId: game.user.id, gmId: gm.id });
    setTimeout(() => {
      if (pending.delete(requestId)) resolve({ ok: false, error: "Timed out waiting for the GM." });
    }, 15000);
  });
}

export function registerRulesSocket() {
  game.socket?.on(SOCKET, async (data) => {
    if (!data?.ctsRules) return;
    if (data.ctsRules === "response" && data.userId === game.user.id) {
      const resolve = pending.get(data.requestId);
      if (resolve) {
        pending.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }
    if (data.ctsRules !== "request" || data.gmId !== game.user.id || !game.user.isGM) return;
    const sender = game.users.get(data.userId);
    const handler = gmHandlers.get(data.name);
    let result;
    try {
      result = sender && handler ? await handler(data.payload, sender) : { ok: false, error: "Rejected." };
    } catch (err) {
      console.error(err);
      result = { ok: false, error: err?.message || "Failed." };
    }
    game.socket.emit(SOCKET, { ctsRules: "response", requestId: data.requestId, userId: data.userId, result: result ?? { ok: true } });
  });
}

const ALLOWED_REMOTE = [
  /^system\.details\.status\.(conditions|durations|vitality|afflictions|timed)(\.|$)/,
  /^system\.abilities\.(str|dex|con|int|wis|cha)\.(damage|drain)$/,
  /^system\.attributes\.(negativeLevels|combat\.|hp\.(temp|nonlethal|tempSources))/,
  /^system\.rules\./,
  /^flags\.cts-dnd-35\./,
];

async function resolveActor(uuid) {
  const doc = await fromUuid(uuid);
  const actor = doc?.documentName === "Token" ? doc.actor : doc;
  return actorForPersist(actor) ?? actor;
}

registerGmAction("updateActor", async ({ uuid, patch }) => {
  const actor = await resolveActor(uuid);
  if (!actor || !patch || !Object.keys(patch).every((k) => ALLOWED_REMOTE.some((re) => re.test(k)))) return { ok: false, error: "Update not allowed." };
  await actor.update(patch);
  return { ok: true };
});
registerGmAction("addBuff", async ({ uuid, data }) => {
  const actor = await resolveActor(uuid);
  if (!actor || data?.type !== "buff") return { ok: false, error: "Only buffs can be added." };
  const same = actor.items.filter((i) => i.type === "buff" && i.name === data.name).map((i) => i.id);
  if (same.length) await actor.deleteEmbeddedDocuments("Item", same);
  await actor.createEmbeddedDocuments("Item", [data]);
  return { ok: true };
});
registerGmAction("removeBuff", async ({ uuid, name }) => {
  const actor = await resolveActor(uuid);
  if (!actor) return { ok: false };
  const ids = actor.items.filter((i) => i.type === "buff" && i.name === name).map((i) => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
  return { ok: true };
});

/** Update any actor, routing through the GM for actors this user does not own. */
export async function updateAnyActor(actor, patch) {
  if (!actor) return { ok: false };
  if (actor.isOwner || game.user?.isGM) {
    await (actorForPersist(actor) ?? actor).update(patch);
    return { ok: true };
  }
  return runGmAction("updateActor", { uuid: actor.uuid, patch });
}

/** Turn a condition on, optionally for a number of rounds. */
export function applyCondition(actor, key, rounds = 0) {
  const patch = { [`system.details.status.conditions.${key}`]: true };
  patch[`system.details.status.durations.${key}`] = Math.max(0, Math.floor(Number(rounds) || 0));
  return updateAnyActor(actor, patch);
}

export function clearCondition(actor, key) {
  return updateAnyActor(actor, {
    [`system.details.status.conditions.${key}`]: false,
    [`system.details.status.durations.${key}`]: 0,
  });
}

/** Add (or replace) a buff built from item Changes. `rounds` 0 means until removed. */
export async function addBuff(actor, { name, img = "icons/svg/aura.svg", changes = [], rounds = 0, description = "", modifiers = {}, caster = null }) {
  const r = Math.max(0, Math.floor(Number(rounds) || 0));
  const source = caster ?? actor;
  const timing = durationTiming(r || null);
  const meta = {
    spellName: name,
    casterName: source?.name || "",
    casterActorUuid: source?.uuid ?? null,
    casterTokenId: source?.token?.id ?? null,
    casterActorId: source?.id ?? null,
    roundsRemaining: r || null,
    durationLabel: r ? `${r} rounds` : "",
    createdRound: globalThis.game?.combat?.round ?? null,
    appliedAt: Date.now(),
    appliedAtWorldTime: timing.appliedAtWorldTime,
    durationSeconds: timing.durationSeconds,
    expiresAtWorldTime: timing.expiresAtWorldTime,
  };
  const data = {
    name, img, type: "buff",
    system: { active: true, description, changes, modifiers },
    flags: { "cts-dnd-35": { spellAutomation: meta, rulesBuff: true } },
  };
  if (actor.isOwner || game.user?.isGM) return gmHandlers.get("addBuff")({ uuid: actor.uuid, data });
  return runGmAction("addBuff", { uuid: actor.uuid, data });
}

export async function removeBuff(actor, name) {
  if (actor.isOwner || game.user?.isGM) return gmHandlers.get("removeBuff")({ uuid: actor.uuid, name });
  return runGmAction("removeBuff", { uuid: actor.uuid, name });
}

/** Root element of a rendered sheet, for v1 and v2 apps. */
export function sheetRoot(html) {
  if (!html) return null;
  return html instanceof HTMLElement ? html : html[0] ?? null;
}

/**
 * Add a panel of buttons to an actor sheet tab. `buttons`: [{ label, title, onClick, active }].
 * `tab` may be a list; the first tab present wins. Class tabs are `class-<itemId>`.
 * Returns the panel element, or null if the tab is missing.
 */
export function addSheetPanel(root, tab, id, title, buttons = [], extraHtml = "", { top = false } = {}) {
  const host = (Array.isArray(tab) ? tab : [tab]).map((t) => root?.querySelector(`.tab[data-tab="${t}"]`)).find(Boolean);
  if (!host) return null;
  host.querySelector(`[data-cts-panel="${id}"]`)?.remove();
  const panel = document.createElement("section");
  panel.className = "cts-rules-panel";
  panel.dataset.ctsPanel = id;
  panel.innerHTML = `<h3>${esc(title)}</h3>${extraHtml}<div class="cts-rules-buttons"></div>`;
  const bar = panel.querySelector(".cts-rules-buttons");
  for (const b of buttons) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = b.label;
    if (b.title) btn.title = b.title;
    if (b.active) btn.classList.add("active");
    if (b.disabled) btn.disabled = true;
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        await b.onClick(ev);
      } catch (err) {
        console.error(err);
        ui.notifications?.error(`${b.label}: ${err?.message || err}`);
      }
    });
    bar.appendChild(btn);
  }
  if (top) host.prepend(panel);
  else host.appendChild(panel);
  return panel;
}

/** Call fn(actor, rootElement, app) whenever an editable actor sheet renders. */
export function onActorSheet(fn) {
  Hooks.on("renderActorSheet", (app, html) => {
    const actor = app?.actor ?? app?.document;
    const root = sheetRoot(html);
    if (!actor || !root || app.isEditable === false) return;
    try {
      fn(actor, root, app);
    } catch (err) {
      console.error("CTS 3.5e SRD | sheet panel failed", err);
    }
  });
}

/**
 * Buttons inside chat cards. Build markup with chatButton(action, label, data)
 * and handle clicks with onChatAction(action, async (data, message, button) => ...).
 */
const chatActions = new Map();
export function chatButton(action, label, data = {}) {
  return `<button type="button" data-cts-rules="${esc(action)}" data-payload="${esc(JSON.stringify(data))}">${esc(label)}</button>`;
}
export function onChatAction(action, fn) {
  chatActions.set(action, fn);
}
export function registerChatActions() {
  const bind = (message, html) => {
    const root = sheetRoot(html);
    for (const btn of root?.querySelectorAll?.("[data-cts-rules]") ?? []) {
      if (btn.dataset.bound) continue;
      btn.dataset.bound = "1";
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const fn = chatActions.get(btn.dataset.ctsRules);
        if (!fn) return;
        try {
          await fn(JSON.parse(btn.dataset.payload || "{}"), message, btn);
        } catch (err) {
          console.error(err);
          ui.notifications?.error(err?.message || String(err));
        }
      });
    }
  };
  Hooks.on("renderChatMessageHTML", bind);
}

/** Run fn(actor, combat) at the start of each combatant's turn, on the active GM only. */
export function onTurnStart(fn) {
  Hooks.on("updateCombat", async (combat, changed, options) => {
    if (changed.turn === undefined && changed.round === undefined) return;
    if (!combat?.round || options?.direction < 0 || !isActiveGm()) return;
    const actor = combat.combatant?.actor;
    if (!actor) return;
    try {
      await fn(actor, combat);
    } catch (err) {
      console.error("CTS 3.5e SRD | turn start failed", err);
    }
  });
}

/**
 * Find a compendium document by name. Tries the preferred pack, then other packs of that type.
 * `name` may be a string or a list of candidates.
 */
export async function findCompendiumDoc(name, { type = "Item", pack = "" } = {}) {
  const wanted = (Array.isArray(name) ? name : [name]).map((n) => String(n).toLowerCase().trim());
  const packs = [...game.packs].filter((p) => p.documentName === type);
  packs.sort((a, b) => (b.collection === pack) - (a.collection === pack) || (b.collection.startsWith("cts-dnd-35.") - a.collection.startsWith("cts-dnd-35.")));
  for (const p of packs) {
    const index = await p.getIndex();
    for (const w of wanted) {
      const hit = index.find((e) => String(e.name).toLowerCase() === w);
      if (hit) return p.getDocument(hit._id);
    }
  }
  return null;
}

/** Plain data for a new actor copied from a compendium monster, or null. */
export async function monsterData(name) {
  const doc = await findCompendiumDoc(name, { type: "Actor", pack: "cts-dnd-35.srd-monsters" });
  if (!doc) return null;
  const data = game.actors.fromCompendium(doc, { clearFolder: true });
  delete data._id;
  return data;
}

/** Plain item data for a compendium spell or power, or null. */
export async function spellData(name, pack = "cts-dnd-35.srd-spells") {
  const doc = await findCompendiumDoc(name, { type: "Item", pack });
  if (!doc) return null;
  const data = doc.toObject();
  delete data._id;
  delete data.folder;
  return data;
}

/** Create an actor even when the current user is a player; the player gets ownership. */
export async function createActorFor(data, { folder = "" } = {}) {
  return runGmAction("createActor", { data, folder });
}
registerGmAction("createActor", async ({ data, folder }, sender) => {
  if (!data?.name) return { ok: false, error: "No actor data." };
  const doc = { ...data, type: data.type || "npc" };
  delete doc._id;
  if (!sender.isGM) doc.ownership = { default: 0, [sender.id]: 3 };
  if (folder) {
    let f = game.folders.find((x) => x.type === "Actor" && x.name === folder);
    f ??= await Folder.create({ name: folder, type: "Actor" });
    doc.folder = f.id;
  }
  const actor = await Actor.create(doc);
  return { ok: Boolean(actor), id: actor?.id, uuid: actor?.uuid };
});

/** Place a token for an actor next to another actor's token (or at the view center). */
export async function placeTokenNear(actorId, nearActor = null, extra = {}) {
  const near = nearActor?.token ?? nearActor?.getActiveTokens?.()[0]?.document ?? null;
  return runGmAction("placeToken", { actorId, sceneId: canvas?.scene?.id, x: near?.x, y: near?.y, w: near?.width || 1, extra });
}
registerGmAction("placeToken", async ({ actorId, sceneId, x, y, w, extra }, sender) => {
  const actor = game.actors.get(actorId);
  const scene = game.scenes.get(sceneId);
  if (!actor || !scene) return { ok: false, error: "No scene." };
  if (!sender.isGM && !actor.testUserPermission(sender, "OWNER")) return { ok: false, error: "Not allowed." };
  const g = scene.grid.size;
  const px = x != null ? x + g * w : Math.round((canvas.stage?.pivot?.x ?? g * 5) / g) * g;
  const py = y != null ? y : Math.round((canvas.stage?.pivot?.y ?? g * 5) / g) * g;
  const td = await actor.getTokenDocument({ x: px, y: py, ...extra });
  const [t] = await scene.createEmbeddedDocuments("Token", [td.toObject()]);
  return { ok: Boolean(t), uuid: t?.uuid };
});