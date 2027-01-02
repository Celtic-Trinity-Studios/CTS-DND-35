/** Take 10, take 20, opposed checks, and trained-only enforcement on the sheet. */

import { CTSDND35 } from "../helpers/config.mjs";
import { actorSkillKeys, skillDefinitionForKey } from "../helpers/skill-specialties.mjs";
import { OPPOSED_BY, opposedSide, opposedWinner, takeCheck, trainingGate } from "../helpers/world-skills.mjs";
import { addSheetPanel, confirmDialog, esc, promptFields, targetedActors } from "./rules-actions.mjs";
import { actorName, int, para, rollCheck, warn, worldCard } from "./world-common.mjs";

const modes = new Map();
const MODES = [["roll", "Roll"], ["10", "Take 10"], ["20", "Take 20"], ["opposed", "Opposed"], ["custom", "DC / modifier"]];

const inCombat = (actor) => Boolean(actor.inCombat ?? globalThis.game?.combat?.started);
const labelOf = (actor, key) => skillDefinitionForKey(key, actor.system?.skills)?.label || key;

function skillOptions(actor) {
  return actorSkillKeys(actor.system?.skills)
    .filter((k) => actor.system.skills[k] && !actor.system.skills[k].noCheck)
    .map((k) => ({ value: k, label: `${labelOf(actor, k)} (${int(actor.system.skills[k].total) >= 0 ? "+" : ""}${int(actor.system.skills[k].total)})` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Ask before breaking a rule. Returns true to continue. */
async function override(title, reason) {
  return confirmDialog(title, `<p>${esc(reason)}</p><p>Override and continue anyway?</p>`);
}

async function gate(actor, key) {
  const g = trainingGate(actor, key);
  if (g.blocked && !(await override("Trained only", g.reason))) return null;
  return g;
}

const capped = (total, g) => (g?.cap != null && total > g.cap ? g.cap : total);
const capNote = (total, g) => (g?.cap != null && total > g.cap ? `Rolled ${total}. ${esc(g.reason)}` : g?.reason && !g.blocked && g.cap == null ? esc(g.reason) : "");

export async function takeSkill(actor, key, value, { mod = 0, dc = null } = {}) {
  const g = await gate(actor, key);
  if (!g) return;
  const t = takeCheck(actor, key, value, { inCombat: inCombat(actor), mod });
  if (!t.ok && !(await override(`Take ${value}`, t.reason))) return;
  const total = capped(t.total, g);
  await worldCard(actor, `${labelOf(actor, key)}: take ${value}`, para([
    `Result <strong>${total}</strong>${dc != null ? ` vs DC ${dc}: ${total >= dc ? "success" : "failure"}` : ""}`,
    capNote(t.total, g),
    value === 20 ? "Takes 20 times as long as one check." : "",
  ]));
}

export async function customSkillCheck(actor, key) {
  const v = await promptFields(`${labelOf(actor, key)} check`, [
    { name: "mode", label: "Method", type: "select", value: "roll", options: [{ value: "roll", label: "Roll d20" }, { value: "10", label: "Take 10" }, { value: "20", label: "Take 20" }] },
    { name: "dc", label: "DC (blank for none)", value: "" },
    { name: "mod", label: "Situational modifier", type: "number", value: 0 },
  ], { okLabel: "Check" });
  if (!v) return;
  const dc = String(v.dc).trim() === "" ? null : int(v.dc);
  if (v.mode !== "roll") return takeSkill(actor, key, int(v.mode), { mod: v.mod, dc });
  const g = await gate(actor, key);
  if (!g) return;
  const r = await rollCheck(int(actor.system.skills[key]?.total) + v.mod, dc);
  const total = capped(r.total, g);
  const text = total === r.total ? r.text : `<strong>${total}</strong>${dc != null ? ` vs DC ${dc}: ${total >= dc ? "success" : "failure"}` : ""}`;
  await worldCard(actor, `${labelOf(actor, key)} check`, para([text, capNote(r.total, g)]), [r]);
}

export async function opposedCheck(actor, key = "blf") {
  const targets = targetedActors().filter((t) => t.uuid !== actor.uuid);
  if (!targets.length) return warn("Target the opposing creature first.");
  const base = String(key).split("--")[0];
  const extra = [
    { value: "grapple", label: "Grapple check" },
    { value: "intimidate", label: "Resist Intimidate (HD + Wis)" },
    ...Object.entries(CTSDND35.abilities).map(([k, l]) => ({ value: `ab:${k}`, label: `${l} check` })),
  ];
  const v = await promptFields("Opposed check", [
    { name: "mine", label: "Your check", type: "select", value: key, options: [...skillOptions(actor), ...extra] },
    { name: "mod", label: "Your modifier", type: "number", value: 0 },
    { name: "theirs", label: "Opposing check", type: "select", value: OPPOSED_BY[base] || base, options: [...skillOptions(targets[0]), ...extra] },
    { name: "theirMod", label: "Their modifier", type: "number", value: 0 },
    { name: "take10", label: "Take 10 on your check", type: "checkbox", value: false },
  ], { intro: `Against ${targets.map((t) => esc(actorName(t))).join(", ")}`, okLabel: "Roll" });
  if (!v) return;
  const g = actor.system.skills?.[v.mine] ? await gate(actor, v.mine) : {};
  if (!g) return;
  if (v.take10 && actor.system.skills?.[v.mine]) {
    const t = takeCheck(actor, v.mine, 10, { inCombat: inCombat(actor) });
    if (!t.ok && !(await override("Take 10", t.reason))) return;
  }
  const mine = opposedSide(actor, v.mine);
  const myMod = mine.mod + v.mod;
  const rolls = [];
  const mineRoll = async () => {
    if (v.take10) return { total: capped(10 + myMod, g), mod: myMod };
    const r = await rollCheck(myMod);
    rolls.push(r);
    return { total: capped(r.total, g), mod: myMod };
  };
  const a = await mineRoll();
  const lines = [`${esc(actorName(actor))} ${esc(mine.label)}: <strong>${a.total}</strong>${v.take10 ? " (take 10)" : ""}`];
  for (const t of targets) {
    const side = opposedSide(t, v.theirs);
    const theirMod = side.mod + v.theirMod;
    let b;
    let w;
    let tries = 0;
    let cur = a;
    do {
      if (tries) cur = await mineRoll();
      b = await rollCheck(theirMod);
      rolls.push(b);
      w = opposedWinner(cur, b);
      tries += 1;
    } while (w === "tie" && tries < 5);
    lines.push(`${esc(actorName(t))} ${esc(side.label)}: <strong>${b.total}</strong>${tries > 1 ? ` (rerolled tie, you ${cur.total})` : ""} — ${w === "a" ? `<strong>${esc(actorName(actor))} wins</strong>` : w === "b" ? `<strong>${esc(actorName(t))} wins</strong>` : "tie"}.`);
  }
  await worldCard(actor, `Opposed ${mine.label}`, para(lines), rolls);
}

/** Called by the sheet before a normal skill roll. Returns true when handled here. */
export async function handleSkillRoll(actor, key, event) {
  const mode = event?.shiftKey ? "10" : event?.altKey ? "opposed" : modes.get(actor.uuid) || "roll";
  if (mode === "10" || mode === "20") { await takeSkill(actor, key, int(mode)); return true; }
  if (mode === "opposed") { await opposedCheck(actor, key); return true; }
  if (mode === "custom") { await customSkillCheck(actor, key); return true; }
  const g = trainingGate(actor, key);
  if (g.blocked) return !(await override("Trained only", g.reason));
  if (g.cap != null) {
    const r = await rollCheck(int(actor.system.skills[key]?.total));
    await worldCard(actor, `${labelOf(actor, key)} check`, para([`<strong>${capped(r.total, g)}</strong>`, capNote(r.total, g)]), [r]);
    return true;
  }
  return false;
}

export function renderSkillPanel(actor, root) {
  const current = modes.get(actor.uuid) || "roll";
  const allow = Boolean(actor.system?.rules?.world?.allowUntrained);
  const titles = { roll: "Click a skill to roll", 10: "Click a skill to take 10 (or Shift-click)", 20: "Click a skill to take 20", opposed: "Click a skill to oppose your target (or Alt-click)", custom: "Click a skill to set a DC and modifier" };
  const buttons = MODES.map(([id, label]) => ({
    label, title: titles[id], active: id === current,
    onClick: (ev) => {
      modes.set(actor.uuid, id);
      for (const b of ev.currentTarget.parentElement.children) if (b.dataset.mode) b.classList.toggle("active", b.dataset.mode === id);
    },
  }));
  buttons.push({
    label: allow ? "Untrained: allowed" : "Untrained: restricted",
    title: "Toggle enforcement of trained-only skills for this creature",
    active: allow,
    onClick: () => actor.update({ "system.rules.world.allowUntrained": !allow }),
  });
  const panel = addSheetPanel(root, "skills", "world-skills", "Skill checks", buttons, "", { top: true });
  if (!panel) return;
  panel.classList.add("cts-world-skills");
  [...panel.querySelectorAll("button")].forEach((b, i) => { if (MODES[i]) b.dataset.mode = MODES[i][0]; });
  for (const el of root.querySelectorAll(".skill-name .skill-roll")) {
    if (trainingGate(actor, el.dataset.skill).blocked) {
      el.classList.add("cts-world-untrained");
      el.title = `${el.title} Trained only.`;
    }
  }
}
