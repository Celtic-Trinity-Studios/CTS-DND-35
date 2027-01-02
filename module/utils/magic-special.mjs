/** Summoning, dispelling, polymorph, and spells cast on gear. */

import { currentWorldTime, durationTiming } from "../helpers/calendar.mjs";
import { formFromMonster, hitDiceOf, sizeKeyOf } from "../helpers/classes-forms.mjs";
import { makeItemStatusId } from "../helpers/item-status.mjs";
import { spellKey, srdSpell } from "../helpers/magic-meta.mjs";
import { activeMagicBuffs, creatureType, dispelInfo } from "../helpers/magic-resolve.mjs";
import { summonChoices } from "../helpers/magic-summons.mjs";
import { creatureTypeKey } from "../helpers/monster-defenses.mjs";
import { actorHitDice } from "../helpers/rules-shared.mjs";
import { getSizeIndex } from "../helpers/size-rules.mjs";
import { createActorFor, esc, findCompendiumDoc, monsterData, placeTokenNear, postCard, promptFields, registerGmAction, rollD20, runGmAction, selectedActor } from "./rules-actions.mjs";
import { actorFromUuid, warn } from "./world-common.mjs";
import { activeCombat, combatantOf, tokenOf } from "./combat-actions.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { dispelOnActor, fmtRounds, ongoingEffects } from "./magic-effects.mjs";
import { applySub, rollAmount } from "./magic-runtime.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const areas = () => import("../hooks/spell-areas.mjs");
const box = (rows) => `<div class="cts-spell-auto-box"><ul class="cts-spell-auto-list">${rows.map((r) => `<li>${r}</li>`).join("")}</ul></div>`;
const opt = (value, label) => ({ value, label });

let bestiary = null;
async function bestiaryIndex() {
  if (bestiary?.length) return bestiary;
  const out = [];
  const seen = new Set();
  const fields = ["system.details.creatureType", "system.details.creatureSubtype", "system.details.hitDice", "system.attributes.hp.formula", "system.traits.size", "system.traits.type"];
  const packs = [...game.packs].filter((p) => p.documentName === "Actor").sort((a, b) => (b.collection === "cts-dnd-35.srd-monsters") - (a.collection === "cts-dnd-35.srd-monsters"));
  for (const p of packs) {
    for (const e of await p.getIndex({ fields })) {
      const key = String(e.name).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const d = e.system?.details || {};
      out.push({ name: e.name, type: creatureTypeKey(d.creatureType || e.system?.traits?.type || ""), subtype: String(d.creatureSubtype || "").toLowerCase(), size: getSizeIndex(sizeKeyOf(e.system?.traits?.size)), hd: hitDiceOf(e.system) });
    }
  }
  bestiary = out.sort((a, b) => a.name.localeCompare(b.name));
  return bestiary;
}

async function pickCreature(title, filter, { prefer = "", intro = "" } = {}) {
  const list = (await bestiaryIndex()).filter(filter);
  if (!list.length) { warn("No eligible creatures were found in the bestiary."); return ""; }
  const r = await promptFields(title, [{ name: "c", label: "Creature", type: "select", value: prefer, options: list.map((c) => opt(c.name, `${c.name} (${c.hd} HD)`)) }], { intro });
  return r?.c || "";
}

/* ---------------- Summoning ---------------- */

export const summonInfo = (actor) => {
  const base = (actor?.id && globalThis.game?.actors?.get(actor.id)) || actor;
  const s = base?.system?.rules?.magic?.summon;
  return s?.active ? s : null;
};
export const activeSummons = () => [...(globalThis.game?.actors ?? [])].filter((a) => a.system?.rules?.magic?.summon?.active);

registerGmAction("magicDismiss", async ({ id }) => {
  const actor = game.actors.get(id);
  if (!actor?.system?.rules?.magic?.summon?.active) return { ok: false };
  for (const scene of game.scenes) {
    const ids = scene.tokens.filter((t) => t.actorId === id).map((t) => t.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
  }
  await actor.delete();
  return { ok: true };
});
export const dismissSummon = (actor) => runGmAction("magicDismiss", { id: actor.id });

registerGmAction("magicSummonSetup", async ({ id, template, casterUuid, tokenUuids }) => {
  const actor = game.actors.get(id);
  if (!actor?.system?.rules?.magic?.summon?.active) return { ok: false };
  if (template) {
    try {
      const doc = await findCompendiumDoc(`${template} Creature`, { type: "Item", pack: "cts-dnd-35.srd-templates" });
      if (doc) {
        const { applyTemplateToActor } = await import("./apply-template.mjs");
        const { normalizeTemplateSystem } = await import("../helpers/creature-templates.mjs");
        const data = doc.toObject();
        delete data._id;
        data.system = { ...normalizeTemplateSystem(data.system), applied: false, snapshot: null };
        const [embedded] = await actor.createEmbeddedDocuments("Item", [data]);
        if (embedded) await applyTemplateToActor(actor, embedded, { rename: false, promptChoices: false });
      }
    } catch (err) { console.warn("CTS 3.5e SRD | summon template failed", err); }
  }
  const caster = await actorFromUuid(casterUuid);
  const combat = activeCombat();
  const mine = combat && combatantOf(caster, combat);
  if (mine) {
    for (const u of tokenUuids || []) {
      const t = await fromUuid(u);
      if (t) await combat.createEmbeddedDocuments("Combatant", [{ tokenId: t.id, sceneId: t.parent.id, actorId: id, initiative: mine.initiative }]);
    }
  }
  return { ok: true };
});

/** Create summoned creatures. Returns { count, error }. */
export async function summonCreatures({ name, template = "", label = "", count = 1, caster = null, rounds = 0, cl = 0, spell = "", permanent = false }) {
  const data = await monsterData(name);
  if (!data) return { count: 0, error: `${name} was not found in the bestiary.` };
  const near = tokenOf(caster);
  const doc = near?.document ?? near;
  data.name = label || (template ? `${template} ${name}` : name);
  data.type = "npc";
  data.prototypeToken = { ...(data.prototypeToken || {}), name: data.name, actorLink: false, disposition: doc?.disposition ?? caster?.prototypeToken?.disposition ?? 1 };
  if (caster?.ownership && game.user.isGM) data.ownership = { ...caster.ownership, default: 0 };
  data.system ??= {};
  data.system.rules = { ...(data.system.rules || {}), magic: { summon: { active: true, casterUuid: caster?.uuid || "", cl, spell, permanent, expires: rounds > 0 ? currentWorldTime() + rounds * 6 : null } } };
  const res = await createActorFor(data, { folder: "Summons" });
  if (!res?.ok) return { count: 0, error: res?.error || "Could not create the summoned creature." };
  const tokenUuids = [];
  const g = globalThis.canvas?.grid?.size || 100;
  const w = Math.max(1, Number(data.prototypeToken.width) || 1);
  for (let i = 0; i < count; i++) {
    const extra = { name: count > 1 ? `${data.name} ${i + 1}` : data.name };
    if (doc) {
      const side = i % 2 ? -1 : 1;
      const row = Math.floor(i / 2);
      extra.x = side > 0 ? doc.x + g * (doc.width || 1) : doc.x - g * w;
      extra.y = doc.y + g * w * (row % 2 ? -Math.ceil(row / 2) : row / 2);
    }
    const t = await placeTokenNear(res.id, caster, extra);
    if (t?.uuid) tokenUuids.push(t.uuid);
  }
  await runGmAction("magicSummonSetup", { id: res.id, template, casterUuid: caster?.uuid || "", tokenUuids });
  return { count, placed: tokenUuids.length };
}

async function doSummon(ctx, sp) {
  const plan = ctx.plan;
  let pick;
  if (sp.list) {
    const list = summonChoices(sp.list, sp.level);
    const r = await promptFields(plan.spellName, [{ name: "c", label: "Creature", type: "select", options: list.map((c) => opt(c.id, `${c.label} × ${c.count.replace(/ /g, "")} (list ${c.level})`)) }], { okLabel: "Summon" });
    pick = list.find((c) => c.id === r?.c);
  } else if (sp.options) {
    let i = 0;
    if (sp.options.length > 1) {
      const r = await promptFields(plan.spellName, [{ name: "c", label: "Creature", type: "select", options: sp.options.map((o, j) => opt(j, `${o}${sp.counts ? ` × ${sp.counts[j]}` : ""}`)) }], { okLabel: "Summon" });
      if (!r) return ctx.lines.push("No creature summoned.");
      i = int(r.c);
    }
    pick = { name: sp.options[i], label: sp.rename || sp.options[i], count: sp.counts?.[i] ?? sp.count ?? "1" };
  } else {
    const re = sp.filter ? new RegExp(sp.filter, "i") : null;
    const name = await pickCreature(plan.spellName, (c) => (!sp.maxHd || c.hd <= sp.maxHd) && (!sp.filterType || c.type === sp.filterType) && (!re || re.test(c.name)));
    if (name) pick = { name, label: name, count: "1" };
  }
  if (!pick) return ctx.lines.push("No creature summoned.");
  const count = Math.min(12, Math.max(1, await rollAmount(pick.count, ctx.rolls)));
  const rounds = sp.rounds != null ? sp.rounds * (plan.magic.extended ? 2 : 1) : plan.durationRounds || int(plan.magic.rounds) || 0;
  const res = await summonCreatures({ ...pick, count, caster: ctx.caster, rounds, cl: ctx.cl, spell: plan.spellName, permanent: sp.rounds === 0 });
  if (res.error) return ctx.lines.push(esc(res.error));
  ctx.lines.push(`Summoned <strong>${count} × ${esc(pick.label)}</strong>${rounds ? ` for ${fmtRounds(rounds)}` : ""}.${res.placed ? "" : " (No scene is active, so no token was placed.)"}`);
  ctx.notes.push(`Summoned ${count} ${pick.label}`);
}

/** GM tool: summon any creature. */
export async function gmSummon() {
  const caster = selectedActor();
  const r = await promptFields("Summon creature", [
    { name: "src", label: "Source", type: "select", options: [opt("monster", "Summon Monster list"), opt("nature", "Summon Nature's Ally list"), opt("any", "Any creature")] },
    { name: "level", label: "List level (1-9)", type: "number", value: 1 },
    { name: "rounds", label: "Duration in rounds (0 = until dismissed)", type: "number", value: 5 },
  ], { intro: caster ? `Summoner: ${esc(caster.name)}` : "Select a token first to summon beside it." });
  if (!r) return;
  let pick;
  let count = 1;
  const rolls = [];
  if (r.src === "any") {
    const name = await pickCreature("Summon creature", () => true);
    if (!name) return;
    const n = await promptFields("Summon creature", [{ name: "n", label: "How many", type: "number", value: 1 }]);
    if (!n) return;
    pick = { name, label: name };
    count = n.n;
  } else {
    const list = summonChoices(r.src, Math.max(1, Math.min(9, r.level)));
    const c = await promptFields("Summon creature", [{ name: "c", label: "Creature", type: "select", options: list.map((x) => opt(x.id, `${x.label} × ${x.count.replace(/ /g, "")}`)) }]);
    pick = list.find((x) => x.id === c?.c);
    if (!pick) return;
    count = await rollAmount(pick.count, rolls);
  }
  count = Math.min(20, Math.max(1, count));
  const res = await summonCreatures({ ...pick, count, caster, rounds: r.rounds, cl: r.rounds, spell: "Summon" });
  if (res.error) return warn(res.error);
  await postCard(caster, "Summon", `<p>Summoned <strong>${count} × ${esc(pick.label)}</strong>${r.rounds ? ` for ${fmtRounds(r.rounds)}` : ""}.</p>`, rolls);
}

export async function expireSummons(now = currentWorldTime()) {
  for (const a of activeSummons()) {
    const s = summonInfo(a);
    if (s.expires != null && now >= s.expires) {
      const name = a.name;
      await dismissSummon(a);
      globalThis.ui?.notifications?.info(`${name} vanishes as the summoning ends.`);
    }
  }
}

/* ---------------- Dispel ---------------- */

registerGmAction("magicDispel", async ({ uuid, total, limit, curses, only }) => {
  const actor = await actorFromUuid(uuid);
  if (!actor) return { removed: [], held: [] };
  return dispelOnActor(actor, { total, limit, curses, only });
});

export async function chooseDispelMode(name) {
  const r = await promptFields(name, [{ name: "m", label: "Mode", type: "select", options: [opt("target", "Targeted dispel"), opt("area", "Area dispel (20-ft. burst)"), opt("counter", "Ready as a counterspell")] }]);
  return r?.m || "";
}

const describe = (r) => [r.removed?.length ? `dispelled <strong>${r.removed.map(esc).join(", ")}</strong>` : "", r.held?.length ? `held: ${r.held.map(esc).join(", ")}` : ""].filter(Boolean).join("; ") || "no ongoing spells.";

async function dispelSummon(actor, total) {
  const s = summonInfo(actor);
  if (!s || s.permanent) return "";
  const dc = 11 + Math.max(1, int(s.cl));
  if (total < dc) return `held: ${esc(s.spell || "summoning")} (DC ${dc})`;
  await dismissSummon(actor);
  return "summoning <strong>dispelled</strong>";
}

async function doDispel(ctx, sp, targets) {
  const plan = ctx.plan;
  let mode = sp.areaOnly ? "area" : ctx.opts.dispel || (ctx.hasArea ? "area" : "target");
  if (!sp.areaOnly && !ctx.opts.dispel && !ctx.hasArea && !targets.length) {
    const r = await promptFields(plan.spellName, [{ name: "m", label: "Mode", type: "select", options: [opt("target", "Targeted dispel"), opt("area", "Area dispel")] }]);
    mode = r?.m || "target";
  }
  const check = await rollD20(int(sp.bonus));
  ctx.rolls.push(check.roll);
  const total = check.total;
  ctx.lines.push(sp.all ? "All spells in the area are disjoined." : `Dispel check: <strong>${total}</strong>`);
  ctx.notes.push(`Dispel ${total}`);
  const rows = [];
  const A = globalThis.canvas?.scene ? await areas() : null;
  const active = A ? A.getActiveSpellAreas() : [];
  const tryArea = async (a) => {
    const info = dispelInfo(a.spellName, a.casterLevel, { curses: sp.curses });
    if (!info.dispellable && !sp.all) return rows.push(`<strong>${esc(a.spellName)}</strong>: cannot be dispelled.`);
    if (total >= 11 + info.cl) { await A.removeSpellArea(a.id); rows.push(`<strong>${esc(a.spellName)}</strong> area dispelled.`); } else rows.push(`<strong>${esc(a.spellName)}</strong> area holds (DC ${11 + info.cl}).`);
  };

  if (mode === "area") {
    for (const t of targets) {
      const name = esc(t.token?.name || t.actor.name);
      const sum = await dispelSummon(t.actor, total);
      if (sum) { rows.push(`<strong>${name}</strong>: ${sum}`); if (sum.includes("dispelled")) continue; }
      const r = await runGmAction("magicDispel", { uuid: t.actor.uuid, total, limit: sp.all ? 0 : 1, curses: Boolean(sp.curses) });
      if (r.removed?.length || r.held?.length) rows.push(`<strong>${name}</strong>: ${describe(r)}`);
    }
    if (ctx.squares?.length) {
      const set = new Set(ctx.squares.map((s) => `${s.gx},${s.gy}`));
      for (const a of active) if (a.squares?.some((s) => set.has(`${s.gx},${s.gy}`))) await tryArea(a);
    }
    if (!rows.length) rows.push("No ongoing spells in the area.");
  } else {
    const t = targets[0] || (ctx.caster ? { actor: ctx.caster } : null);
    const effects = t ? ongoingEffects(t.actor, { curses: sp.curses }) : [];
    let only = "";
    let area = null;
    if (effects.length || active.length) {
      const options = [];
      if (t) options.push(opt("", `All effects on ${t.actor.name}, strongest first`));
      for (const e of effects) options.push(opt(`e:${e.id}`, `Only ${e.name}`));
      for (const a of active) options.push(opt(`a:${a.id}`, `Area: ${a.spellName} (${a.casterName})`));
      const r = await promptFields(plan.spellName, [{ name: "w", label: "Dispel", type: "select", options }], { okLabel: "Dispel" });
      const w = r?.w || "";
      if (w.startsWith("e:")) only = w.slice(2);
      if (w.startsWith("a:")) area = active.find((a) => a.id === w.slice(2));
    }
    if (area) await tryArea(area);
    else if (t) {
      const name = esc(t.token?.name || t.actor.name);
      const sum = only ? "" : await dispelSummon(t.actor, total);
      if (sum) rows.push(`<strong>${name}</strong>: ${sum}`);
      if (!sum.includes("dispelled")) rows.push(`<strong>${name}</strong>: ${describe(await runGmAction("magicDispel", { uuid: t.actor.uuid, total, limit: 0, curses: Boolean(sp.curses), only }))}`);
    }
  }
  if (rows.length) ctx.lines.push(box(rows));
  if (sp.backlash && ctx.caster) {
    const n = await rollAmount(sp.backlash, ctx.rolls);
    await applyDamageToTarget(ctx.caster, { amount: n, attackName: plan.spellName });
    ctx.lines.push(`${esc(ctx.caster.name)} takes <strong>${n}</strong> backlash damage.`);
  }
}

/* ---------------- Polymorph ---------------- */

const POLY_TYPES = ["aberration", "animal", "dragon", "fey", "giant", "humanoid", "magical beast", "monstrous humanoid", "ooze", "plant", "vermin"];

async function chooseForm(plan, sp, target) {
  if (sp.form) return sp.form;
  const own = creatureType(target) || "humanoid";
  const cap = sp.hostile || plan.magic.key === "shapechange" ? sp.maxHd : Math.min(sp.maxHd || 99, actorHitDice(target) || sp.maxHd || 99);
  const filter = (c) => {
    if (c.hd > cap || /incorporeal|swarm/.test(c.subtype)) return false;
    if (sp.hostile) return c.type === "animal" && c.size <= 3;
    if (sp.only) return c.type === sp.only;
    if (sp.sameType) return c.type === own && c.size >= 1 && c.size <= 6;
    if (plan.magic.key === "shapechange") return !["construct", "undead"].includes(c.type);
    return POLY_TYPES.includes(c.type);
  };
  return pickCreature(plan.spellName, filter, { prefer: sp.hostile ? "Toad" : "", intro: `New form for ${esc(target.name)} (up to ${cap} HD).` });
}

async function applyForm(ctx, e, plan, sp, name) {
  const doc = await findCompendiumDoc(name, { type: "Actor", pack: "cts-dnd-35.srd-monsters" });
  if (!doc) return `${esc(name)} was not found in the bestiary.`;
  const form = { ...formFromMonster(doc), keepAbilities: Boolean(sp.keepAbilities) };
  const stats = sp.keepAbilities ? "" : ` Str ${form.str}, Dex ${form.dex}, Con ${form.con}.`;
  return applySub(ctx, { ...e, name: e.actor.name }, plan, { fx: { form: JSON.parse(JSON.stringify(form)) }, notes: [`Takes the form of ${form.name}.${stats} Natural armor +${form.naturalArmor}.`] });
}

async function doPolymorph(ctx, sp, targets) {
  const plan = ctx.plan;
  const list = sp.self || !targets.length ? (ctx.caster ? [{ actor: ctx.caster, token: ctx.casterToken }] : []) : targets;
  const rows = [];
  let shared = "";
  for (const t of list) {
    const name = shared || (await chooseForm(plan, sp, t.actor));
    if (!name) continue;
    if (sp.only) shared = name;
    rows.push(`<strong>${esc(t.actor.name)}</strong>: ${esc(name)} — ${await applyForm(ctx, t, plan, sp, name)}`);
    ctx.affected.push(t);
  }
  ctx.lines.push(rows.length ? box(rows) : "No form chosen.");
}

/* ---------------- Gear ---------------- */

function gearFits(item, need) {
  const s = item.system || {};
  if (need === "armorOrShield") return item.type === "armor";
  if (item.type !== "weapon" || on(s.breathWeapon) || on(s.spellLike)) return false;
  const natural = on(s.natural) || s.weaponType === "natural";
  if (need === "natural") return natural || /unarmed/i.test(item.name);
  if (need === "ranged") return !natural && /ranged|rwak|thrown/i.test(`${s.weaponSubtype || ""} ${s.actionType || ""}`);
  return !natural;
}

async function doGear(ctx, sp, targets) {
  const plan = ctx.plan;
  const owners = [...targets.map((t) => t.actor)];
  if (ctx.caster && !owners.some((a) => a.uuid === ctx.caster.uuid)) owners.push(ctx.caster);
  const options = [];
  const rank = (i) => (sp.prefer?.test?.(i.name) ? 0 : 2) + (on(i.system?.equipped) ? 0 : 1);
  owners.forEach((a, ai) => {
    [...(a.items ?? [])].filter((i) => gearFits(i, sp.need)).sort((x, y) => rank(x) - rank(y))
      .forEach((i) => options.push({ value: `${ai}:${i.id}`, label: owners.length > 1 ? `${i.name} (${a.name})` : i.name }));
  });
  if (!options.length) return ctx.lines.push(`No suitable ${sp.need === "armorOrShield" ? "armor or shield" : sp.need === "natural" ? "natural weapon" : "weapon"} was found.`);
  const fields = [{ name: "i", label: "Item", type: "select", options }];
  if (sp.choices) fields.push({ name: "c", label: "Choice", type: "select", value: sp.choice, options: sp.choices });
  const r = options.length > 1 || sp.choices ? await promptFields(plan.spellName, fields) : { i: options[0].value };
  if (!r) return ctx.lines.push("No item chosen.");
  const [ai, id] = r.i.split(":");
  const owner = owners[int(ai)];
  const item = owner.items.get(id);
  const choice = r.c || sp.choice || "";
  const rounds = plan.durationRounds || null;
  const timing = durationTiming(rounds);
  const status = {
    id: makeItemStatusId(), key: `spell-${plan.magic.key}`, label: sp.choices ? `${plan.spellName}: ${choice}` : plan.spellName,
    source: "spell", spellName: plan.spellName, choice, enhancement: sp.enhancement ?? null,
    roundsRemaining: rounds, durationLabel: plan.durationLabel || "",
    casterActorId: ctx.caster?.id ?? null, casterActorUuid: ctx.caster?.uuid ?? null, casterTokenId: ctx.casterToken?.id ?? null,
    createdRound: globalThis.game?.combat?.round ?? null,
    appliedAtWorldTime: timing.appliedAtWorldTime, durationSeconds: timing.durationSeconds, expiresAtWorldTime: timing.expiresAtWorldTime,
  };
  const res = await ctx.engine.itemStatus(owner, { itemId: id, addStatus: status });
  if (!res?.ok) return ctx.lines.push(esc(res?.error || "Could not enchant that item."));
  ctx.affected.push({ actor: owner });
  ctx.lines.push(`<strong>${esc(item.name)}</strong> gains ${esc(status.label)}${sp.enhancement ? ` (+${sp.enhancement})` : ""}${rounds ? ` for ${fmtRounds(rounds)}` : ""}.`);
  ctx.notes.push(`Applied to ${item.name}`);
}

/* ---------------- Spell immunity ---------------- */

async function doImmunity(ctx, sp, targets) {
  const t = targets[0] || (ctx.caster ? { actor: ctx.caster, token: ctx.casterToken } : null);
  if (!t) return;
  const r = await promptFields(ctx.plan.spellName, Array.from({ length: sp.count }, (_, i) => ({ name: `s${i}`, label: `Spell ${i + 1}`, type: "text" })), { intro: `Name up to ${sp.count} spell${sp.count > 1 ? "s" : ""} of level ${sp.max} or lower.` });
  if (!r) return ctx.lines.push("No spells chosen.");
  const keys = [];
  for (const v of Object.values(r)) {
    const k = spellKey(v);
    if (!k) continue;
    const row = srdSpell(k);
    const lv = row ? Math.min(...Object.values(row.levels)) : 0;
    if (Number.isFinite(lv) && lv > sp.max) { ctx.lines.push(`${esc(v)} is above level ${sp.max}.`); continue; }
    keys.push(k);
  }
  if (!keys.length) return ctx.lines.push("No spells chosen.");
  const res = await applySub(ctx, { ...t, name: t.actor.name }, ctx.plan, { fx: { blockSpells: keys }, notes: [`Immune to: ${keys.join(", ")}.`] });
  ctx.affected.push(t);
  ctx.lines.push(`<strong>${esc(t.actor.name)}</strong> is immune to ${esc(keys.join(", "))}. ${res}`);
}

/* ---------------- Entry points ---------------- */

export async function resolveSpecial(ctx, targets) {
  const sp = ctx.plan.magic.special;
  if (sp.kind === "summon") return doSummon(ctx, sp);
  if (sp.kind === "dispel") return doDispel(ctx, sp, targets);
  if (sp.kind === "polymorph") return doPolymorph(ctx, sp, targets);
  if (sp.kind === "gear") return doGear(ctx, sp, targets);
  if (sp.kind === "spellImmunity") return doImmunity(ctx, sp, targets);
  if (sp.kind === "roll") ctx.lines.push(`<strong>${await rollAmount(sp.formula, ctx.rolls)}</strong> ${esc(sp.label)}.`);
}

export async function resolveTargetSpecial(ctx, e, plan) {
  const sp = plan.magic.special;
  if (sp.kind === "polymorph") {
    for (const b of activeMagicBuffs(e.actor)) if (b.fx.form && b.key !== plan.magic.key) return `already transformed by ${esc(b.item.name)}.`;
    const name = await chooseForm(plan, sp, e.actor);
    return name ? `transformed into ${esc(name)} — ${await applyForm(ctx, e, plan, sp, name)}` : "no form chosen.";
  }
  if (sp.kind === "banish") {
    if (!summonInfo(e.actor) && e.facts.type && !["outsider", "elemental"].includes(e.facts.type) && !e.facts.has("extraplanar")) return "unaffected (not extraplanar).";
    if (sp.maxHd) {
      ctx.banished = (ctx.banished || 0) + e.facts.hd;
      if (ctx.banished > sp.maxHd) return "beyond the spell's Hit Dice limit.";
    }
    if (summonInfo(e.actor)) { await dismissSummon(e.actor); return "<strong>sent back</strong> to its home plane."; }
    const doc = e.token?.document ?? e.token;
    if (doc && game.user.isGM) await doc.update({ hidden: true });
    return `<strong>sent back</strong> to its home plane${doc && game.user.isGM ? " (token hidden)" : ""}.`;
  }
  return "no effect.";
}
