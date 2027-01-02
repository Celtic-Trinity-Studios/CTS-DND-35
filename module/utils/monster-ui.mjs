/**
 * Sheet panels and dialogs for monsters: full attack, special attacks,
 * spell-like abilities, advancement, and stat block recovery.
 */

import { advancementState, planAdvancement, undoFor, undoPatch } from "../helpers/monster-advance.mjs";
import { slaUsesPatch } from "../helpers/monster-combat.mjs";
import { heroLabData } from "../helpers/monster-herolab.mjs";
import { acCorrection, donorFits, matchKeys, planRebuild } from "../helpers/monster-rebuild.mjs";
import { describeSpecial } from "../helpers/monster-specials.mjs";
import { actorMonsterText, readMonsterText } from "../helpers/monster-text.mjs";
import { BASE_SIZE_ORDER, getSizeIndex, getSizeLabel } from "../helpers/size-rules.mjs";
import { fullAttack, monsterSpecials, releaseHeld, releaseSwallowed, routinesFor, useSpecial } from "./monster-actions.mjs";
import { actorForPersist } from "./persist-actor.mjs";
import { addSheetPanel, confirmDialog, esc, postCard, promptFields, rollFormula } from "./rules-actions.mjs";

const M = "system.rules.monsters";
const SRD_PACK = "cts-dnd-35.srd-monsters";
const n = (v) => Math.trunc(Number(v) || 0);
const sign = (v) => (v >= 0 ? `+${v}` : `${v}`);
const list = (rows) => `<ul>${rows.filter(Boolean).map((r) => `<li>${r}</li>`).join("")}</ul>`;
const docOf = (actor) => actorForPersist(actor) ?? actor;
const stateOf = (actor) => actor.system?.rules?.monsters || {};
const SAVE = { fort: "Fort", ref: "Ref", will: "Will" };

/** A panel of labelled rows, each with its own buttons. */
function rowPanel(root, tab, id, title, rows, buttons = [], intro = "", opts = {}) {
  const html = intro + rows.map((r, i) => `<div class="cts-monster-row"><span><strong>${esc(r.label)}</strong>${r.text ? ` <small>${esc(r.text)}</small>` : ""}</span><span data-row="${i}"></span></div>`).join("");
  const panel = addSheetPanel(root, tab, id, title, buttons, html, opts);
  if (!panel) return null;
  panel.classList.add("cts-monster-panel");
  rows.forEach((r, i) => {
    // The shared panel puts its own buttons in the first bar it finds, so tag row bars afterwards.
    const bar = panel.querySelector(`[data-row="${i}"]`);
    bar.className = "cts-rules-buttons";
    for (const b of r.buttons || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = b.label;
      if (b.title) btn.title = b.title;
      btn.disabled = Boolean(b.disabled);
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        try { await b.onClick(ev); } catch (err) { console.error(err); ui.notifications?.error(`${b.label}: ${err?.message || err}`); }
      });
      bar.appendChild(btn);
    }
  });
  return panel;
}

/* ---------------- Combat ---------------- */

function combatPanel(actor, root) {
  const st = stateOf(actor);
  const routines = routinesFor(actor);
  const hasBreath = [...actor.items].some((i) => i.type === "attack" && (i.system?.breathWeapon || /breath weapon/i.test(i.name)));
  const specials = monsterSpecials(actor).filter((s) => !(s.kind === "breath" && s.damage && hasBreath));
  const rows = [];
  for (const r of routines) {
    rows.push({ label: "Full attack", text: r.label, buttons: [{ label: "Attack", title: "Resolve every attack against your target. Shift-click to add a modifier.", onClick: (ev) => fullAttack(actor, { routine: r.id, ask: ev.shiftKey }) }] });
  }
  for (const s of specials) {
    rows.push({ label: s.name, text: describeSpecial(s), buttons: [{ label: "Use", title: s.text || s.name, onClick: () => useSpecial(actor, s.id) }] });
  }
  const buttons = [];
  if (st.held?.length) buttons.push({ label: `Release held (${st.held.length})`, onClick: () => releaseHeld(actor) });
  if (st.swallowed?.length) buttons.push({ label: `Release swallowed (${st.swallowed.length})`, onClick: () => releaseSwallowed(actor) });
  if (specials.some((s) => ["grab", "trip", "poison", "disease", "energyDrain", "ability", "effect", "rend"].includes(s.kind))) {
    const mode = st.noRiders ? "off" : st.autoRiders ? "all" : "auto";
    const next = { auto: { autoRiders: true, noRiders: false }, all: { autoRiders: false, noRiders: true }, off: { autoRiders: false, noRiders: false } }[mode];
    buttons.push({
      label: `On-hit effects: ${{ auto: "automatic, ask for grab and trip", all: "all automatic", off: "off" }[mode]}`,
      title: "Change how effects such as poison and improved grab trigger on a hit",
      onClick: () => docOf(actor).update({ [`${M}.autoRiders`]: next.autoRiders, [`${M}.noRiders`]: next.noRiders }),
    });
  }
  if (rows.length || buttons.length) rowPanel(root, "combat", "monster-combat", "Monster attacks", rows, buttons, "", { top: true });
}

/* ---------------- Spell-like abilities ---------------- */

export const slaItems = (actor) => [...(actor.items || [])].filter((i) => i.type === "spell" && i.system?.derived?.sla);

async function castSla(item) {
  const sla = item.system.derived.sla;
  if (sla.max && sla.value <= 0) return ui.notifications?.warn(`${item.name} has no uses left.`);
  return item.roll();
}

function slaPanel(actor, root) {
  const items = slaItems(actor);
  if (!items.length) return;
  items.sort((a, b) => (a.system.derived.sla.max ? 1 : 0) - (b.system.derived.sla.max ? 1 : 0) || b.system.derived.sla.max - a.system.derived.sla.max || a.name.localeCompare(b.name));
  const rows = items.map((item) => {
    const d = item.system.derived;
    const s = d.sla;
    const bits = [d.slaLabel, `CL ${d.casterLevel}`];
    if (d.saveAbility && d.dc != null) bits.push(`${SAVE[d.saveAbility] || d.saveAbility} DC ${d.dc}`);
    const note = String(item.system.rules?.monsters?.note || "").replace(/(?:^|[,;]\s*)DC\s*\d+\s*[,;]?\s*/i, "").trim();
    if (note) bits.push(note);
    const buttons = [{ label: "Cast", disabled: s.max > 0 && s.value <= 0, onClick: () => castSla(item) }];
    if (s.max) {
      buttons.push({ label: "−", title: "Spend a use", disabled: s.value <= 0, onClick: () => item.update(slaUsesPatch(s, s.value - 1)) });
      buttons.push({ label: "+", title: "Restore a use", disabled: s.value >= s.max, onClick: () => item.update(slaUsesPatch(s, s.value + 1)) });
    }
    return { label: item.name, text: bits.join(" · "), buttons };
  });
  const spent = items.filter((i) => i.system.derived.sla.max && i.system.derived.sla.value < i.system.derived.sla.max);
  const buttons = spent.length ? [{ label: "Restore all uses", onClick: () => docOf(actor).updateEmbeddedDocuments("Item", spent.map((i) => ({ _id: i.id, ...slaUsesPatch(i.system.derived.sla, i.system.derived.sla.max) }))) }] : [];
  const psi = items.every((i) => i.system.derived.sla.psi);
  rowPanel(root, ["spells", "features", "combat"], "monster-sla", psi ? "Psi-like abilities" : "Spell-like abilities", rows, buttons, "", { top: true });
}

/* ---------------- Defenses ---------------- */

function defensePanel(actor, root) {
  const at = actor.system.attributes || {};
  const tags = Object.keys(at.immunities || {}).filter((k) => at.immunities[k]);
  const lines = [];
  if (tags.length) lines.push(`<p><strong>Immune:</strong> ${esc(tags.sort().join(", "))}</p>`);
  if (n(at.fastHealing)) lines.push(`<p><strong>Fast healing</strong> ${n(at.fastHealing)}</p>`);
  if (n(at.regeneration)) lines.push(`<p><strong>Regeneration</strong> ${n(at.regeneration)}${at.regenerationBypass ? ` (bypassed by ${esc(at.regenerationBypass)})` : ""}</p>`);
  if (lines.length) addSheetPanel(root, "resistances", "monster-defenses", "Creature defenses", [], lines.join(""));
}

/* ---------------- Advancement ---------------- */

function advanceSummary(p) {
  const rows = [`Hit Dice ${p.from} → ${p.hd}`, `Hit points ${sign(p.hp)}`, `Base attack ${sign(p.bab)}`, `Saves: Fort ${sign(p.saves.fort)}, Ref ${sign(p.saves.ref)}, Will ${sign(p.saves.will)}`];
  if (p.steps) rows.push(`Size increases to ${esc(p.sizeLabel)}${p.natural ? `, natural armor +${p.natural}` : ""}`);
  const ab = Object.keys(p.scores).filter((k) => p.scores[k] !== p.before[k]).map((k) => `${k[0].toUpperCase()}${k.slice(1)} ${p.before[k]} → ${p.scores[k]}`);
  if (ab.length) rows.push(ab.join(", "));
  rows.push(`Estimated CR ${esc(p.oldCr)} → ${esc(p.cr)}`);
  return list(rows) + (p.reminders.length ? `<p><strong>Reminders</strong></p>${list(p.reminders.map(esc))}` : "");
}

export async function advanceDialog(actor) {
  const doc = docOf(actor);
  const s = advancementState(doc);
  const sizes = BASE_SIZE_ORDER.filter((k) => getSizeIndex(k) >= getSizeIndex(s.size)).map((k) => ({ value: k, label: getSizeLabel(k) }));
  const v = await promptFields(`Advance ${actor.name}`, [
    { name: "add", label: "Hit Dice to add", type: "number", value: 1 },
    { name: "size", label: "Size", type: "select", value: "", options: [{ value: "", label: "Follow advancement line" }, ...sizes] },
    { name: "ability", label: "Ability increase (every 4 HD)", type: "select", value: "", options: [{ value: "", label: "Remind me" }, ...["str", "dex", "con", "int", "wis", "cha"].map((k) => ({ value: k, label: k.toUpperCase() }))] },
    { name: "roll", label: "Roll hit points", type: "checkbox", value: false },
  ], { intro: `${s.hd} HD, ${esc(s.type || "unknown type (treated as aberration)")}. ${s.profile.advancement ? `Advancement: ${esc(s.profile.advancement)}` : "No advancement line found."}`, okLabel: "Preview" });
  if (!v || v.add < 1) return;
  const add = Math.min(100, Math.floor(v.add));
  const rolled = v.roll ? await rollFormula(`${add}d${s.die}`) : null;
  const plan = planAdvancement(doc, { add, size: v.size, ability: v.ability, hpRoll: rolled ? rolled.total : null });
  const html = advanceSummary(plan);
  if (!(await confirmDialog(`Advance ${actor.name}`, html))) return;
  await doc.update({ ...plan.patch, [`${M}.advUndo`]: undoFor(doc, plan.patch) });
  await postCard(actor, `${actor.name} advanced to ${plan.hd} HD`, html, rolled ? [rolled] : []);
}

async function undoAdvance(actor) {
  const doc = docOf(actor);
  const rows = stateOf(doc).advUndo;
  if (!rows?.length) return;
  await doc.update({ ...undoPatch(rows), [`${M}.advUndo`]: [] });
}

/* ---------------- Stat block recovery ---------------- */

let donorIndex = null;
async function loadDonorIndex() {
  if (donorIndex) return donorIndex;
  const index = new Map();
  const add = (name, entry) => { for (const k of matchKeys(name)) { if (!index.has(k)) index.set(k, []); index.get(k).push(entry); } };
  const packs = [...(game.packs || [])].filter((p) => p.documentName === "Actor").sort((a, b) => (b.collection === SRD_PACK) - (a.collection === SRD_PACK));
  for (const pack of packs) {
    try {
      for (const e of await pack.getIndex()) if (!e.type || e.type === "npc") add(e.name, { pack, id: e._id });
    } catch (err) { console.warn("CTS 3.5e SRD | Could not index", pack.collection, err); }
  }
  for (const a of game.actors || []) if (a.type === "npc") add(a.name, { actor: a });
  donorIndex = index;
  setTimeout(() => { donorIndex = null; }, 60000);
  return index;
}

const hasAttackText = (doc) => {
  const src = doc._source?.system || doc.system || {};
  const f = { ...readMonsterText(actorMonsterText(src)).fields, ...(src.rules?.monsters?.fields || {}) };
  return /\(\s*\d/.test(`${f.fullAttack || ""} ${f.attack || ""} ${f.melee || ""}`);
};

async function findDonor(actor) {
  const index = await loadDonorIndex();
  const seen = new Set();
  for (const k of matchKeys(actor.name)) {
    for (const e of index.get(k) || []) {
      if (seen.has(e)) continue;
      seen.add(e);
      if (e.actor && (e.actor.id === actor.id || e.actor.uuid === actor.uuid)) continue;
      if (e.pack && actor.pack === e.pack.collection && e.id === actor.id) continue;
      const doc = e.actor || await e.pack.getDocument(e.id).catch(() => null);
      if (doc && doc.type === "npc" && hasAttackText(doc) && donorFits(actor, doc)) return doc;
    }
  }
  return null;
}

const needsDonor = (plan) => !plan.items.length || plan.found.estimated > 0 || plan.found.missingAc;

async function planFor(actor, opts) {
  let plan = planRebuild(actor, opts);
  if (opts.borrow && !plan.found.skipped && needsDonor(plan)) {
    const donor = await findDonor(actor);
    if (donor) plan = { ...planRebuild(actor, { ...opts, donor }), donorName: donor.name };
  }
  return plan;
}

async function applyPlan(actor, plan) {
  const doc = docOf(actor);
  const items = [...plan.items];
  if (plan.slas.length) {
    const { buildSlaItems } = await import("./monster-cast-sync.mjs");
    items.push(...(await buildSlaItems(plan.slas)));
  }
  if (Object.keys(plan.patch).length) await doc.update(plan.patch);
  if (items.length) await doc.createEmbeddedDocuments("Item", items);
  const fix = acCorrection(plan.target, doc.system?.attributes?.ac, doc._source?.system?.rules?.monsters);
  if (fix) await doc.update(fix);
}

const rebuildFields = () => [
  { name: "borrow", label: "Borrow missing details from a same-named creature in another bestiary", type: "checkbox", value: true },
  { name: "estimate", label: "Estimate damage dice the text leaves out", type: "checkbox", value: true },
  { name: "estimateAc", label: "Estimate missing AC from CR", type: "checkbox", value: false },
];

const attackLine = (i) => {
  const m = i.system.rules.monsters;
  return `${m.count > 1 ? `${m.count}× ` : ""}${esc(i.name)} ${m.auto ? "auto" : m.attack != null ? sign(m.attack) : ""} (${esc(m.damage === "0" ? "no damage" : m.damage)}${m.estimated ? ", estimated" : ""})`;
};

export async function rebuildDialog(actor) {
  const doc = docOf(actor);
  const opts = await promptFields("Build attacks from stat block", rebuildFields(), { intro: "Creates attacks and fills missing statistics from this creature's text. Existing attacks are kept.", okLabel: "Preview" });
  if (!opts) return;
  const plan = await planFor(doc, opts);
  const f = plan.found;
  if (f.skipped) return ui.notifications?.warn(`Nothing to build: ${f.skipped}.`);
  if (!plan.items.length && !plan.slas.length && !f.filled.length && !f.donor) return ui.notifications?.info("No new attacks or missing statistics were found in this creature's text.");
  const html = [
    plan.donorName ? `<p>Borrowing details from <strong>${esc(plan.donorName)}</strong>.</p>` : "",
    plan.items.length ? `<p><strong>Attacks</strong></p>${list(plan.items.map(attackLine))}` : "",
    plan.slas.length ? `<p><strong>Spell-like abilities:</strong> ${esc(plan.slas.map((s) => s.name).join(", "))}</p>` : "",
    f.filled.length ? `<p><strong>Fills or corrects:</strong> ${esc(f.filled.join(", "))}</p>` : "",
  ].join("");
  if (!(await confirmDialog(`Build ${actor.name}`, html))) return;
  await applyPlan(doc, plan);
  ui.notifications?.info(`${actor.name}: ${plan.items.length} attack${plan.items.length === 1 ? "" : "s"} built.`);
}

const rebuildable = (a) => a.type === "npc" && !stateOf(a).built && !stateOf(a).rebuilt && ![...a.items].some((i) => i.type === "weapon");

export async function rebuildAllDialog() {
  if (!game.user?.isGM) return;
  const pool = [...game.actors].filter(rebuildable);
  if (!pool.length) return ui.notifications?.info("Every NPC in this world already has attacks or was already rebuilt.");
  const folders = [...new Set(pool.map((a) => a.folder).filter(Boolean))];
  const opts = await promptFields("Build attacks from stat blocks", [
    { name: "folder", label: "Which NPCs", type: "select", value: "", options: [{ value: "", label: `All ${pool.length} NPCs without attacks` }, ...folders.map((f) => ({ value: f.id, label: `${f.name} (${pool.filter((a) => a.folder?.id === f.id).length})` }))] },
    ...rebuildFields(),
  ], { intro: "Builds attacks and fills missing statistics for world NPCs that have no attacks.", okLabel: "Build" });
  if (!opts) return;
  const chosen = pool.filter((a) => !opts.folder || a.folder?.id === opts.folder);
  const t = { actors: 0, attacks: 0, estimated: 0, slas: 0, failed: 0, none: 0 };
  const filled = {};
  let i = 0;
  for (const a of chosen) {
    if (++i % 50 === 0) ui.notifications?.info(`Building monster attacks: ${i}/${chosen.length}`);
    try {
      const plan = await planFor(a, opts);
      if (plan.found.skipped || (!plan.items.length && !plan.slas.length && !plan.found.filled.length && !plan.found.donor)) { t.none++; continue; }
      await applyPlan(a, plan);
      t.actors++;
      t.attacks += plan.items.length;
      t.estimated += plan.found.estimated;
      t.slas += plan.slas.length;
      for (const k of plan.found.filled) filled[k] = (filled[k] || 0) + 1;
    } catch (err) {
      t.failed++;
      console.error("CTS 3.5e SRD | rebuild failed for", a.name, err);
    }
  }
  await postCard(null, "Monster attacks built", list([
    `${t.actors} NPCs updated, ${t.none} had nothing to add${t.failed ? `, ${t.failed} failed (see console)` : ""}`,
    `${t.attacks} attacks created${t.estimated ? ` (${t.estimated} with estimated damage)` : ""}`,
    t.slas ? `${t.slas} spell-like abilities created` : "",
    ...Object.entries(filled).map(([k, c]) => `${esc(k)}: ${c}`),
  ]));
}

function gmPanel(actor, root) {
  if (!game.user?.isGM) return;
  const st = stateOf(actor);
  const s = advancementState(actor);
  const buttons = [{ label: "Advance Hit Dice", title: "Add Hit Dice with HP, BAB, saves, size, and CR", onClick: () => advanceDialog(actor) }];
  if (st.advUndo?.length) buttons.push({ label: "Undo last advancement", onClick: () => undoAdvance(actor) });
  const hasWeapons = [...actor.items].some((i) => i.type === "weapon");
  const hasText = Boolean(actorMonsterText(actor.system).trim()) || Boolean(heroLabData(actor));
  const canBuild = !st.built && hasText;
  if (canBuild) buttons.push({ label: "Build attacks from stat block", title: "Create attacks and fill missing statistics from this creature's text", onClick: () => rebuildDialog(actor) });
  buttons.push({
    label: st.off ? "Stat block matching: off" : "Stat block matching: on",
    active: !st.off,
    title: "Turn off to stop adjusting this creature's numbers to its stat block",
    onClick: () => docOf(actor).update({ [`${M}.off`]: !st.off }),
  });
  const info = `<p>${s.hd} HD${s.profile.advancement ? ` · Advancement: ${esc(s.profile.advancement)}` : ""}</p>`;
  addSheetPanel(root, ["features", "biography", "main"], "monster-gm", "Monster tools", buttons, info, { top: true });
  if (canBuild && !hasWeapons && !st.rebuilt) {
    const f = readMonsterText(actorMonsterText(actor.system)).fields;
    if (f.attack || f.fullAttack || f.melee || heroLabData(actor)) {
      addSheetPanel(root, "combat", "monster-build", "Monster attacks", [buttons.find((b) => b.label.startsWith("Build"))], "<p>This creature has no attacks yet.</p>", { top: true });
    }
  }
}

export function renderMonsterPanels(actor, root) {
  if (actor.type !== "npc" && actor.type !== "character") return;
  const run = (fn) => { try { fn(actor, root); } catch (err) { console.error("CTS 3.5e SRD | monster panel failed", err); } };
  if (actor.type === "npc") { run(combatPanel); run(gmPanel); }
  run(slaPanel);
  run(defensePanel);
}
