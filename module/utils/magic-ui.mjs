/** Sheet panels and Spellcasting Window buttons for magic features. */

import { currentWorldTime } from "../helpers/calendar.mjs";
import { conversionKind, conversionOptions, isSpellLike, specialization, wizardRow } from "../helpers/magic-casting.mjs";
import { activeMagicBuffs, magicFx } from "../helpers/magic-resolve.mjs";
import { addSheetPanel, esc } from "./rules-actions.mjs";
import { chooseSpecialization, convertSpell, editCastOptions, editMetamagic, readiedCounter, readyCounterspell } from "./magic-cast.mjs";
import { endTimed, fmtRounds, ongoingEffects, removeEffect, timedList } from "./magic-effects.mjs";
import { dropBuff } from "./magic-runtime.mjs";
import { activeSummons, dismissSummon, summonInfo } from "./magic-special.mjs";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const left = (t) => (t == null ? "" : fmtRounds(Math.max(1, Math.ceil((t - currentWorldTime()) / 6))));

export async function consumeOneShot(actor) {
  const b = magicFx(actor, "oneShot");
  if (b) await dropBuff(actor, b);
}

const casterRows = (actor) => (actor.system?.spellcasting?.summary || []).filter((r) => r.key !== "combined" && ["prepared", "spontaneous"].includes(r.preparation) && (r.perDay || []).some((s) => s.total > 0));

function casterButtons(actor, castFn = null) {
  const rows = casterRows(actor);
  if (!rows.length) return [];
  const out = [];
  const kind = rows.filter((r) => r.preparation === "prepared").map((r) => conversionKind(actor, r)).find(Boolean);
  if (kind) out.push({ label: kind === "summon" ? "Convert to summon" : `Convert to ${kind}`, title: "Give up a prepared spell to cast another spontaneously", disabled: !conversionOptions(actor).length, onClick: () => convertSpell(actor, castFn) });
  const c = readiedCounter(actor);
  out.push({ label: c ? `Countering: ${c.spell}` : "Ready counterspell", title: c ? "Cancel the readied counterspell" : "Ready a spell to counter the next matching spell", active: Boolean(c), onClick: () => readyCounterspell(actor) });
  if ([...actor.items].some((i) => i.type === "spell" && !isSpellLike(i))) out.push({ label: "Metamagic", title: "Apply metamagic to a spell", onClick: () => editMetamagic(actor) });
  if (wizardRow(actor)) out.push({ label: "Specialization", title: "Choose a specialist school", onClick: () => chooseSpecialization(actor) });
  out.push({ label: "Options", title: "Casting options", onClick: () => editCastOptions(actor) });
  return out;
}

export function bindWindowTools(root, actor, { cast, refresh }) {
  const bar = root?.querySelector?.(".cts-sw-quick-touch");
  if (!bar || !actor || !(actor.isOwner || game.user.isGM) || root.querySelector(".cts-magic-tools")) return;
  const buttons = casterButtons(actor, cast);
  if (!buttons.length) return;
  const box = document.createElement("div");
  box.className = "cts-magic-tools";
  for (const b of buttons) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `cts-btn secondary${b.active ? " active" : ""}`;
    el.textContent = b.label;
    el.title = b.title;
    el.disabled = Boolean(b.disabled);
    el.addEventListener("click", async (ev) => {
      ev.preventDefault();
      try { await b.onClick(); } catch (err) { console.error(err); ui.notifications?.error(err?.message || String(err)); }
      refresh();
    });
    box.appendChild(el);
  }
  bar.after(box);
}

export function addMagicPanels(actor, root) {
  if (actor.type !== "character" && actor.type !== "npc") return;
  const buttons = casterButtons(actor);
  const summons = activeSummons().filter((a) => summonInfo(a).casterUuid === actor.uuid);
  for (const s of summons) buttons.push({ label: `Dismiss ${s.name}`, title: left(summonInfo(s).expires) || "Until dismissed", onClick: () => dismissSummon(s) });
  if (buttons.length) {
    const sp = wizardRow(actor) && specialization(actor.system);
    const rows = casterRows(actor);
    const cls = [...actor.items].find((i) => i.type === "class" && rows.some((r) => String(r.className).toLowerCase() === i.name.toLowerCase()));
    const tabs = [...(actor.type === "npc" ? ["spells"] : []), ...(cls ? [`class-${cls.id}`] : []), "features", "main"];
    const html = sp ? `<p>Specialist in <strong>${cap(sp.school)}</strong> (+1 slot per level). Prohibited: ${sp.prohibited.map(cap).join(", ")}.</p>` : "";
    addSheetPanel(root, tabs, "magic-casting", "Spellcasting", buttons, html, { top: true });
  }

  const effects = [];
  const end = [];
  for (const t of timedList(actor)) {
    const what = t.kind === "temp" ? "temporary HP" : t.cond;
    effects.push(`<li>${esc(t.name)}: ${esc(what)}${t.expires != null ? ` (${left(t.expires)})` : ""}</li>`);
    end.push({ label: `End ${what}`, onClick: () => endTimed(actor, (x) => x === t) });
  }
  for (const e of ongoingEffects(actor)) {
    if (e.kind !== "status") continue;
    effects.push(`<li>${esc(e.name)}</li>`);
    end.push({ label: `End ${e.name}`, onClick: () => removeEffect(actor, e) });
  }
  for (const b of activeMagicBuffs(actor)) {
    const f = b.fx;
    const bits = [f.form && `form of ${f.form.name}`, f.images && `${f.images} images`, f.ward && `${f.ward.amount} ${f.ward.type} absorption left`, f.absorb && `${f.absorb} absorption left`, f.turning && f.turning < 1000 && `${f.turning} levels left`, f.blockSpells && `blocks ${f.blockSpells.join(", ")}`].filter(Boolean);
    if (bits.length) effects.push(`<li>${esc(b.item.name)}: ${esc(bits.join(", "))}</li>`);
    if (f.form) end.push({ label: "End transformation", onClick: () => dropBuff(actor, b) });
  }
  const mine = summonInfo(actor);
  if (mine) {
    effects.push(`<li>Summoned${mine.spell ? ` by ${esc(mine.spell)}` : ""}${mine.expires != null ? ` (${left(mine.expires)})` : ""}</li>`);
    end.push({ label: "Dismiss", onClick: () => dismissSummon(actor) });
  }
  if (effects.length) addSheetPanel(root, ["status", "main"], "magic-effects", "Spell effects", end, `<ul class="cts-magic-list">${effects.join("")}</ul>`, { top: true });
}
