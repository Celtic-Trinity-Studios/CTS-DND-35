/** Foundry hooks for progression. */
import { addSheetPanel, confirmDialog, esc, onActorSheet, promptFields, updateAnyActor } from "../../utils/rules-actions.mjs";
import { buildCastingPlan } from "../../helpers/progression-casting.mjs";
import { advanceFields, advancePatch, advanceSummary, casterFields, casterPatch, casterSummary, racialFields, racialHpPatch, racialPatch } from "../../helpers/progression-edit.mjs";

const line = (html) => `<div class="cts-rules-row">${html}</div>`;

async function edit(actor, title, fields, toPatch, intro = "") {
  const values = await promptFields(title, fields, { intro, okLabel: "Save" });
  if (values) await updateAnyActor(actor, toPatch(values));
}

function castingPanels(actor, root) {
  const classes = Array.from(actor.items || []).filter((i) => i.type === "class");
  if (!classes.length) return;
  const plan = actor.ctsCastingPlan || buildCastingPlan(classes, actor.system);
  const summary = actor.system.spellcasting?.summary || [];
  const casters = plan.casters.filter((c) => c.classLevel > 0 || c.standalone);
  const fallback = actor.type === "npc" ? ["spells", "features"] : ["features", "details"];

  for (const c of casters) {
    const row = summary.find((r) => r.key === c.key);
    const buttons = [{ label: "Edit", title: "Change caster level, ability, and casting mode", onClick: () => edit(actor, `${c.name} casting`, casterFields(c), (v) => casterPatch(c, v)) }];
    let html = line(`<strong>${esc(c.name)}</strong>: ${esc(casterSummary(c, row))}`);
    for (const a of plan.advancers) {
      if (!a.tracks.some((t) => t.candidates.some((x) => x.key === c.key))) continue;
      html += line(`<strong>${esc(a.name)}</strong>: ${esc(advanceSummary(a, plan))}`);
      buttons.push(advanceButton(actor, a));
    }
    addSheetPanel(root, [`class-${c.id}`, ...fallback], `progression-cast-${c.key}`, c.psionic ? "Manifester level" : "Caster level", buttons, html);
  }
  for (const a of plan.advancers) {
    if (a.level <= 0 || (!a.tracks.length && !a.profile.tracks.length && !casters.some((c) => c.key !== a.key))) continue;
    addSheetPanel(root, [`class-${a.id}`, ...fallback], `progression-adv-${a.key}`, `${a.name} advancement`, [advanceButton(actor, a)], line(esc(advanceSummary(a, plan))));
  }
}

function advanceButton(actor, a) {
  return {
    label: a.tracks.length ? `${a.name} advancement` : "Set up advancement",
    title: "Choose which class this prestige class advances",
    onClick: () => edit(actor, `${a.name} advancement`, advanceFields(a), (v) => advancePatch(a, v),
      a.tracks.length ? "" : "Choose how often this class advances another. You can pick the class after saving."),
  };
}

function progressionPanels(actor, root) {
  const state = actor.system.attributes?.progression;
  if (!state) return;
  if (state.epic) {
    const e = state.epic;
    const text = e.off ? "Epic rules are off for this character." : `${e.levels} epic levels: +${e.attack} attack, +${e.save} on all saves. Base attack and saves stop growing at 20th level.`;
    addSheetPanel(root, "combat", "progression-epic", "Epic progression", [{
      label: e.off ? "Turn on" : "Turn off",
      onClick: () => updateAnyActor(actor, { "system.rules.progression.epic.off": !e.off }),
    }], line(esc(text)));
  }
  const r = state.racial;
  if (!r) return;
  const choice = actor.system.rules?.progression?.racial || {};
  const saves = `Fort +${r.saves.fort}, Ref +${r.saves.ref}, Will +${r.saves.will}`;
  const status = r.applied ? "added to base saves" : r.manual ? "not added, because your misc save bonuses appear to include them" : "not added";
  const html = line(esc(`${r.hd}d${r.hitDie} ${r.type}. Saves ${saves} (${status}).`))
    + line(esc(r.hpApplied ? `${r.hpApplied} HP from racial Hit Dice included.` : `Racial Hit Dice are worth ${r.hp} HP, not yet added.`));
  const buttons = [{ label: "Edit", onClick: () => edit(actor, "Racial Hit Dice", racialFields(r, choice), racialPatch) }];
  if (r.hpApplied !== r.hp) {
    buttons.push({
      label: r.hpApplied ? `Update HP to ${r.hp}` : `Add ${r.hp} HP`,
      onClick: async () => {
        if (!r.hpApplied && !(await confirmDialog("Racial Hit Dice", `<p>Add ${r.hp} hit points? Skip this if your maximum HP already includes them.</p>`))) return;
        await updateAnyActor(actor, racialHpPatch(actor.system.attributes.hp, r.hpApplied, r.hp));
      },
    });
  }
  if (r.hpApplied) buttons.push({ label: `Remove ${r.hpApplied} HP`, onClick: () => updateAnyActor(actor, racialHpPatch(actor.system.attributes.hp, r.hpApplied, 0)) });
  addSheetPanel(root, ["details", "combat"], "progression-racial", "Racial Hit Dice", buttons, html);
}

export function register() {
  onActorSheet((actor, root) => {
    if (actor.type !== "character" && actor.type !== "npc") return;
    castingPanels(actor, root);
    progressionPanels(actor, root);
  });
}
