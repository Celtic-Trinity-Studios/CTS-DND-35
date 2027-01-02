/**
 * Incarnum, pact magic, shadow magic, and truenaming in play.
 */

import { esc, rollD20, promptFields, confirmDialog, addSheetPanel, chatButton, onChatAction } from "./rules-actions.mjs";
import { quickAttack, bestAttack } from "./quick-attack.mjs";
import { int, slug, SUB, subState, itemsOf, actorCtx, describePlan } from "../helpers/subsystems-effects.mjs";
import { actorHitDice, creatureTags, usesSpent, spendUsePatch } from "../helpers/rules-shared.mjs";
import { shapedEffects, soulmeldEffects, soulmeldSource, describeSoulmeld } from "../helpers/subsystems-incarnum.mjs";
import { describeGranted } from "../helpers/subsystems-passive.mjs";
import { classLevelsForSpecialClasses, essentiaCapacity } from "../helpers/special-classes.mjs";
import { storedSpecialClass } from "../helpers/martial-maneuvers.mjs";
import * as P from "../helpers/subsystems-pact.mjs";
import * as R from "./subsystems-runtime.mjs";

const { card, warn } = R;
const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);
const cut = (t, n = 400) => (t.length > n ? `${t.slice(0, n)}...` : t);
const details = (label, t) => (t ? `<div><details><summary>${esc(label)}</summary><p>${esc(t)}</p></details></div>` : "");
const planText = (p) => describePlan(p) || (p.alias && !p.aliasByName ? `as ${p.alias}` : "");

R.registerSpecial("freeAttack", async ({ target, rolls }) => {
  const foe = R.targetList().find((t) => t.actor.uuid !== target.uuid)?.actor || R.nearby(target, 10, "enemies")[0]?.actor;
  if (foe && target.isOwner) {
    const res = await quickAttack(target, foe, bestAttack(target));
    rolls.push(...res.rolls);
    return res.text;
  }
  return `may attack now ${chatButton("sub-free", "Make attack", { uuid: target.uuid })}`;
});
onChatAction("sub-free", async ({ uuid }, _m, btn) => {
  const actor = await R.actorFromUuid(uuid);
  if (!actor?.isOwner) return warn("Only the owner can make this attack.");
  const t = R.targetList()[0];
  if (!t) return warn("Target a creature first.");
  btn.disabled = true;
  const res = await quickAttack(actor, t.actor, bestAttack(actor));
  await card(actor, "Immediate attack", [res.text], res.rolls);
});

/* ---------- shared activation ---------- */

function useState(actor, key, a) {
  const cd = a.cooldown ? R.cooldownLeft(actor, key) : 0;
  const left = a.perDay ? Math.max(0, a.perDay - usesSpent(actor, key)) : null;
  return { cd, left, label: cd ? `${cd} rd` : left != null ? `Use (${left}/${a.perDay})` : "Use" };
}

/** Use an activated ability granted by a soulmeld or vestige. */
export async function useGranted(actor, { name, key, active, level, dc, rebuild, img }) {
  const st = useState(actor, key, active);
  if (st.cd) return warn(`${name} is ready in ${st.cd} round(s).`);
  if (st.left === 0 && !(await confirmDialog(name, "<p>No uses left today. Use anyway?</p>"))) return;
  const build = (choice) => {
    const a = (choice && rebuild?.(choice)) || active;
    return { ...structuredClone(a.plan), ...(a.alias ? { alias: a.alias, selfOnly: /\b(on yourself|self only|yourself only|affects only you)/i.test(a.text) } : {}) };
  };
  const res = await R.activateAbility(actor, { name, img, system: { description: "" } }, { name, level, dc, sr: false, text: active.text, build });
  if (!res) return;
  if (active.perDay) await actor.update(spendUsePatch(actor, key));
  if (active.cooldown) await R.startCooldown(actor, key, active.cooldown);
  const head = active.plan.hostile && active.plan.save?.ability ? [`${R.SAVE_NAMES[active.plan.save.ability]} DC <strong>${dc}</strong>.`] : [];
  await card(actor, name, [...head, ...res.lines], res.rolls);
}

/* ---------- incarnum ---------- */

async function invest(actor, index, delta) {
  const shaped = structuredClone(actor.system.incarnum?.shaped || []);
  const row = shaped[index];
  if (!row) return;
  const next = Math.max(0, int(row.essentia) + delta);
  const cap = essentiaCapacity(actor.system.details?.level?.value || 1);
  if (next > cap) return warn(`Essentia capacity is ${cap}.`);
  if (delta > 0 && shaped.reduce((s, r) => s + int(r.essentia), 0) + delta > int(actor.system.specialClasses?.essentiaPool)) return warn("Not enough free essentia.");
  row.essentia = next;
  await actor.update({ "system.incarnum.shaped": shaped });
}

async function setMeldText(actor, name) {
  const v = await promptFields(name, [{ name: "text", label: "Effect text", value: subState(actor).melds?.[slug(name)] || "" }], { intro: "Describe the effect, for example: You gain a +2 insight bonus on Spot checks." });
  if (v) await R.setSub(actor, `melds.${slug(name)}`, v.text);
}

export function renderIncarnumPanel(actor, root) {
  const shapers = actor.system.specialClasses?.meldshapers || [];
  if (!shapers.length) return;
  const rows = shapedEffects(actor);
  const sc = actor.system.specialClasses;
  const panel = addSheetPanel(root, R.classTab(actor, new RegExp(shapers[0].kind, "i")), "sub-incarnum", "Soulmeld Effects", [],
    `<p>Essentia ${int(sc.essentiaInvested)}/${int(sc.essentiaPool)} invested.${rows.length ? "" : " Shape a soulmeld to see its effects."}</p>`);
  R.panelRows(panel, rows.map((r) => {
    const actions = [{ label: "-", title: "Remove essentia", disabled: !r.essentia, onClick: () => invest(actor, r.index, -1) }, { label: "+", title: "Invest essentia", onClick: () => invest(actor, r.index, 1) }];
    r.fx.active.forEach((a, i) => {
      const key = `meld-${slug(r.name)}-${i}`;
      const st = useState(actor, key, a);
      actions.push({
        label: st.label, disabled: Boolean(st.cd), title: describePlan(a.plan) || cut(a.text, 200),
        onClick: () => useGranted(actor, {
          name: r.name, key, active: a, level: r.level, dc: r.dc,
          rebuild: (choice) => soulmeldEffects(r.name, soulmeldSource(actor, r.name), r.essentia, r.bind, actorCtx(actor.system, r.level, { size: actor.system.traits?.size || "med", align: creatureTags(actor.system), choice })).active[i],
        }),
      });
    });
    if (!r.fx.known || subState(actor).melds?.[slug(r.name)]) actions.push({ label: "Text", onClick: () => setMeldText(actor, r.name) });
    const d = describeSoulmeld(r.fx) || (r.fx.known ? cut(r.fx.text, 160) || "manual" : "no description found");
    return { html: `<strong>${esc(r.name)}</strong> <small>${r.essentia} essentia${r.bind ? `, ${esc(r.bind)} bind` : ""}, DC ${r.dc}</small><br><small>${esc(d)}</small>`, actions };
  }));
}

/* ---------- importing ---------- */

const SOURCES = {
  binder: { parse: P.parseVestige, rx: /cHelpBin|binder|vestige/i, label: "vestige" },
  shadowcaster: { parse: P.parseMystery, rx: /cHelpShC|shadowcaster|mystery/i, label: "mystery" },
  truenamer: { parse: P.parseUtterance, rx: /EvoMind|CraftTool|PerfMap|Evolving Mind|Crafted Tool|Perfected Map|truenamer|utterance/i, label: "utterance" },
};

async function addFromCompendium(actor, kind) {
  const src = SOURCES[kind];
  const { getCompendiumItemDocuments } = await import("../helpers/compendium-packs.mjs");
  const fits = (d) => src.rx.test(`${d?.system?.classSource || ""} ${d?.system?.featureType || ""}`) || /tome of magic/i.test(String(d?.system?.source || ""));
  const docs = [...(await getCompendiumItemDocuments(game.packs, { itemType: "feature", fields: ["system.classSource", "system.featureType", "system.source"], filter: fits, filterKey: `sub-${kind}` })), ...(game.items ?? [])];
  const have = new Set(itemsOf(actor).map((i) => i.name.toLowerCase()));
  const list = docs.filter((d) => d.type === "feature" && !have.has(String(d.name).toLowerCase())).map((doc) => ({ doc, v: src.parse(doc) })).filter((r) => r.v)
    .sort((a, b) => a.v.level - b.v.level || a.v.name.localeCompare(b.v.name));
  if (!list.length) return warn(`No imported ${src.label} entries found. Drag one onto the sheet instead.`);
  const v = await promptFields(`Add ${src.label}`, [{ name: "i", label: src.label, type: "select", options: list.map((r, i) => ({ value: i, label: `${r.v.level}: ${r.v.name}${r.v.path ? ` (${r.v.path})` : r.v.lexicon ? ` (${r.v.lexicon})` : ""}` })) }], { okLabel: "Add" });
  if (!v) return;
  const doc = list[int(v.i)].doc;
  const data = doc.toObject ? doc.toObject() : structuredClone(doc);
  delete data._id;
  delete data.folder;
  await actor.update({ [`system.specialClasses.${kind}.known`]: [...(storedSpecialClass(actor, kind).known || []), data.name] });
  await actor.createEmbeddedDocuments("Item", [data]);
}
const addButton = (actor, kind) => ({ label: `Add ${SOURCES[kind].label}`, onClick: () => addFromCompendium(actor, kind) });

/* ---------- binder ---------- */

const boundNames = (actor) => [...(storedSpecialClass(actor, "binder").active || [])];

export async function bindVestige(actor, item) {
  const v = P.parseVestige(item);
  const l = P.binderLevel(actor);
  if (!v || !l) return;
  const names = boundNames(actor);
  if (names.length >= P.maxVestiges(l)) return warn(`You can bind ${P.maxVestiges(l)} vestige(s) at a time.`);
  const tried = `bind-${slug(item.name)}`;
  if (usesSpent(actor, tried) && !(await confirmDialog(v.short, "<p>You already tried to bind this vestige today. Try again?</p>"))) return;
  if (v.level > P.maxVestigeLevel(l) && !(await confirmDialog(v.short, `<p>This is a level ${v.level} vestige; your limit is ${P.maxVestigeLevel(l)}. Bind anyway?</p>`))) return;
  const o = await promptFields(`Bind ${v.short}`, [
    { name: "dc", label: "Binding DC", type: "number", value: v.dc },
    { name: "rush", label: "Rushed binding (-10)", type: "checkbox" },
    { name: "mod", label: "Other modifier", type: "number", value: 0 },
  ], { intro: `Binding check ${sign(P.bindingBonus(actor))}.${v.requirement ? `<br>Requirement: ${esc(cut(v.requirement, 300))}` : ""}`, okLabel: "Bind" });
  if (!o) return;
  const r = await rollD20(P.bindingBonus(actor) + int(o.mod) - (o.rush ? 10 : 0));
  const good = r.total >= int(o.dc);
  const lines = [`Binding check <strong>${r.total}</strong> vs DC ${int(o.dc)}: ${good ? "<strong>good pact</strong>" : "poor pact"}.`];
  await actor.update(spendUsePatch(actor, tried));
  if (!good && !(await confirmDialog(v.short, `<p>Rolled ${r.total} against DC ${int(o.dc)}. Accept a poor pact and fall under its influence?</p>`))) {
    return card(actor, `Binding ${v.short}`, [...lines, "The pact is refused."], [r]);
  }
  await actor.update({ "system.specialClasses.binder.active": [...names, item.name], [`${SUB}.pact.bound.${slug(item.name)}`]: { good, penalty: 0 } });
  const ctx = P.binderCtx(actor);
  for (const ab of v.abilities) {
    const d = describeGranted(P.vestigeAbility(ab, ctx));
    lines.push(`<strong>${esc(ab.name)}</strong>${d ? `: ${esc(d)}` : ""}`);
  }
  if (!good) lines.push(details("Influence", v.influence));
  lines.push(details("Sign", v.sign));
  return card(actor, `Binding ${v.short}`, lines, [r]);
}

const release = (actor, item) => actor.update({ "system.specialClasses.binder.active": boundNames(actor).filter((n) => String(n).toLowerCase() !== item.name.toLowerCase()) });

async function chooseAugments(actor) {
  const n = P.pactAugments(P.binderLevel(actor));
  const cur = subState(actor).pact?.augments || [];
  const options = Object.entries(P.PACT_AUGMENTS).map(([value, a]) => ({ value, label: a.label }));
  const v = await promptFields("Pact Augmentation", Array.from({ length: n }, (_, i) => ({ name: `a${i}`, label: `Augmentation ${i + 1}`, type: "select", value: cur[i] || "hp", options })));
  if (v) await R.setSub(actor, "pact.augments", Array.from({ length: n }, (_, i) => v[`a${i}`]));
}

async function binderSettings(actor) {
  const st = subState(actor).pact || {};
  const v = await promptFields("Binding", [
    { name: "eblBonus", label: "Extra effective binder levels", type: "number", value: int(st.eblBonus) },
    { name: "bindBonus", label: "Extra binding check bonus", type: "number", value: int(st.bindBonus) },
  ]);
  if (v) await actor.update({ [`${SUB}.pact.eblBonus`]: int(v.eblBonus), [`${SUB}.pact.bindBonus`]: int(v.bindBonus) });
}

export function renderBinderPanel(actor, root) {
  const l = P.binderLevel(actor);
  if (!l) return;
  const bound = P.boundVestiges(actor);
  const dc = P.vestigeDc(actor);
  const ctx = P.binderCtx(actor);
  const aug = (subState(actor).pact?.augments || []).slice(0, P.pactAugments(l)).map((k) => P.PACT_AUGMENTS[k]?.label).filter(Boolean);
  const buttons = [addButton(actor, "binder")];
  if (P.pactAugments(l)) buttons.push({ label: `Augmentation (${aug.length}/${P.pactAugments(l)})`, onClick: () => chooseAugments(actor) });
  buttons.push({ label: "Adjust", onClick: () => binderSettings(actor) });
  const count = bound.filter((b) => !b.loose).length;
  const panel = addSheetPanel(root, R.classTab(actor, /^binder/i), "sub-binder", "Soul Binding", buttons,
    `<p>Binder level ${l}, binding check ${sign(P.bindingBonus(actor))}. ${count}/${P.maxVestiges(l)} bound, up to level ${P.maxVestigeLevel(l)}. Save DC ${dc}.${aug.length ? ` Augmentation: ${esc(aug.join(", "))}.` : ""}</p>`, { top: true });
  const rows = [];
  for (const b of bound) {
    if (!b.loose) {
      const pen = int(b.pact.penalty);
      const setPen = (n) => R.setSub(actor, `pact.bound.${slug(b.item.name)}.penalty`, Math.max(0, n));
      const actions = [];
      if (!b.pact.good) {
        actions.push({ label: "Defy -1", title: "Take the cumulative penalty for ignoring the influence", onClick: () => setPen(pen + 1) });
        if (pen) actions.push({ label: "Undo", onClick: () => setPen(pen - 1) });
      }
      actions.push({ label: "Release", onClick: () => release(actor, b.item) });
      rows.push({ html: `<strong>${esc(b.v.short)}</strong> <small>${b.pact.good ? "good pact" : "under influence"}${pen ? `, -${pen}` : ""}</small>${!b.pact.good && b.v.influence ? `<br><small>${esc(cut(b.v.influence, 300))}</small>` : ""}`, actions });
    }
    for (const ab of b.v.abilities) {
      const g = P.vestigeAbility(ab, ctx);
      const key = `ves-${slug(b.v.short)}-${slug(ab.name)}`;
      const st = g.active ? useState(actor, key, g.active) : null;
      rows.push({
        html: `&nbsp;&nbsp;${esc(ab.name)} <small>${esc(describeGranted(g) || cut(ab.text, 140))}</small>`,
        actions: st ? [{ label: st.label, disabled: Boolean(st.cd), title: cut(ab.text, 300), onClick: () => useGranted(actor, { name: ab.name, key, active: g.active, level: l, dc, img: b.item?.img, rebuild: (choice) => P.vestigeAbility(ab, { ...ctx, choice }).active }) }] : [],
      });
    }
  }
  const taken = new Set(bound.map((b) => b.item));
  for (const { item, v } of P.knownVestiges(actor).filter((r) => !taken.has(r.item)).sort((a, b) => a.v.level - b.v.level)) {
    rows.push({ html: `${esc(v.short)} <small>level ${v.level}, DC ${v.dc}</small>`, actions: [{ label: "Bind", onClick: () => bindVestige(actor, item) }] });
  }
  R.panelRows(panel, rows);
}

/* ---------- shadowcaster ---------- */

const castCtx = (actor, level, more = {}) => actorCtx(actor.system, level, { hd: actorHitDice(R.targetList()[0]?.actor || actor), size: actor.system.traits?.size || "med", ...more });

export async function castMystery(actor, item) {
  const m = P.parseMystery(item);
  const cl = P.shadowLevel(actor);
  if (!m || !cl) return;
  const how = P.mysteryCasting(m.tier, cl);
  const key = P.mysteryKey(m.name);
  const left = how.uses - usesSpent(actor, key);
  if (left <= 0 && !(await confirmDialog(m.name, `<p>${how.allowed ? "No uses left today." : `You cannot yet cast ${m.tier} mysteries.`} Cast anyway?</p>`))) return;
  const level = Math.max(1, cl + int(actor.system.attributes?.changeTotals?.casterLevel));
  const dc = P.mysteryDc(actor, m.level);
  const ctx = castCtx(actor, level);
  const lines = [`${m.tier[0].toUpperCase()}${m.tier.slice(1)} mystery ${m.level || ""}, cast as a ${how.kind || "spell"}${how.kind === "supernatural" ? " ability" : ""} at caster level ${level}.`];
  const rolls = [];
  let failed = false;
  if (how.kind === "spell") {
    const asf = int(actor.system.spellcasting?.arcaneSpellFailureTotal);
    if (asf > 0) {
      const r = await R.roll("1d100", rolls);
      failed = r <= asf;
      lines.push(`Arcane failure ${asf}%: rolled ${r}${failed ? ", the mystery fails" : ""}.`);
    }
  }
  const def = actor.system.attributes?.combat?.castDefensively;
  if (!failed && how.kind !== "supernatural" && (def === true || def === "true")) {
    const r = await rollD20(int(actor.system.skills?.con?.total));
    rolls.push(r);
    failed = r.total < 15 + m.level;
    lines.push(`Defensive casting: ${r.total} vs DC ${15 + m.level}${failed ? ", the mystery is lost" : ""}.`);
  }
  if (!failed) {
    const su = how.kind === "supernatural";
    const res = await R.activateAbility(actor, item, {
      name: m.name, level, dc, sr: !su && /^yes/i.test(m.headers["spell resistance"] || ""), tags: su ? m.tags : ["spell", ...m.tags],
      text: m.body, viaSpell: true, build: (choice) => P.mysteryPlan(m, { ...ctx, choice }),
    });
    if (!res) return;
    if (/fort|ref|will/i.test(m.headers["saving throw"] || "")) lines.push(`Save DC <strong>${dc}</strong>.`);
    lines.push(...res.lines);
    rolls.push(...res.rolls);
  }
  await actor.update(spendUsePatch(actor, key));
  return card(actor, m.name, lines, rolls);
}

export function renderShadowPanel(actor, root) {
  const cl = P.shadowLevel(actor);
  if (!cl) return;
  const list = P.knownMysteries(actor);
  const buttons = [addButton(actor, "shadowcaster")];
  if (list.some(({ m }) => usesSpent(actor, P.mysteryKey(m.name)))) buttons.push({ label: "Restore uses", onClick: () => actor.update(Object.fromEntries(list.map(({ m }) => [`system.rules.used.${P.mysteryKey(m.name)}`, 0]))) });
  const panel = addSheetPanel(root, R.classTab(actor, /^shadowcaster/i), "sub-shadow", "Shadow Magic", buttons, `<p>Caster level ${cl}. Save DC ${P.mysteryDc(actor, 0)} + mystery level.</p>`, { top: true });
  R.panelRows(panel, list.map(({ item, m }) => {
    const how = P.mysteryCasting(m.tier, cl);
    const left = Math.max(0, how.uses - usesSpent(actor, P.mysteryKey(m.name)));
    const d = planText(P.mysteryPlan(m, castCtx(actor, cl)));
    return {
      html: `<strong>${esc(m.name)}</strong> <small>${esc(m.tier)} ${m.level || ""}${how.kind ? `, ${how.kind}` : ""}${d ? ` · ${esc(d)}` : ""}</small>`,
      actions: [{ label: how.allowed ? `Cast (${left}/${how.uses})` : "Cast", onClick: () => castMystery(actor, item) }],
    };
  }));
}

/* ---------- truenamer ---------- */

export async function speakUtterance(actor, item, which = "") {
  const u = P.parseUtterance(item);
  const level = P.truenamerLevel(actor);
  if (!u || !level) return;
  const skill = P.truespeakSkill(actor);
  const key = P.utteranceKey(u.name);
  const repeats = usesSpent(actor, key);
  const targets = R.targetList();
  const first = targets[0]?.actor || actor;
  const mind = u.lexicon === "mind";
  const extra = mind && level >= 17 ? Math.max(0, targets.length - 1) : 0;
  const fields = [];
  if (u.reverse) fields.push({ name: "which", label: "Form", type: "select", value: which || "normal", options: [{ value: "normal", label: "Normal" }, { value: "reverse", label: "Reverse" }] });
  if (mind) {
    fields.push({ name: "cr", label: `CR of ${first.name}`, type: "number", value: Math.max(...(extra ? targets.slice(0, extra + 1).map((t) => P.creatureCr(t.actor)) : [P.creatureCr(first)])) });
    fields.push({ name: "personal", label: first.uuid === actor.uuid ? "Use your personal truename (+2 DC, +4 check)" : "Use the target's personal truename (+2 DC)", type: "checkbox" });
  }
  if (u.lexicon === "tool") fields.push({ name: "itemCl", label: "Item caster level (0 if mundane)", type: "number", value: 0 });
  fields.push({ name: "mod", label: "Other DC modifier", type: "number", value: 0 });
  const v = await promptFields(u.name, fields, { intro: `Truespeak ${sign(skill.total)}.${repeats ? ` Law of Resistance: +${2 * repeats} DC.` : ""}${extra ? ` ${extra} extra target(s): +${2 * extra} DC.` : ""}`, okLabel: "Speak" });
  if (!v) return;
  const form = v.which || "normal";
  const dc = P.truespeakDc(u, { cr: Number(v.cr) || 0, itemCl: v.itemCl, repeats, personal: v.personal, extraTargets: extra, mod: v.mod });
  const r = await rollD20(skill.total + (v.personal && first.uuid === actor.uuid ? 4 : 0));
  const ok = r.total >= dc;
  const lines = [`Truespeak <strong>${r.total}</strong> vs DC ${dc}: ${ok ? "<strong>success</strong>" : "failure"}.`];
  const title = form === "reverse" ? `${u.name} (reversed)` : u.name;
  if (!ok) return card(actor, title, lines, [r]);
  const save = P.utteranceDc(actor);
  const ctx = castCtx(actor, level);
  const build = (choice) => {
    const p = P.utterancePlan(u, form, { ...ctx, choice });
    if (extra) p.maxTargets = extra + 1;
    return p;
  };
  const res = await R.activateAbility(actor, item, {
    name: title, level, dc: save, sr: /^yes/i.test(u.headers["spell resistance"] || ""), text: form === "reverse" ? u.reverse : u.normal,
    targets: targets.length ? targets : undefined, build, viaSpell: true,
  });
  await actor.update(spendUsePatch(actor, key));
  if (build("").hostile) lines.push(`Save DC <strong>${save}</strong>.`);
  return card(actor, title, [...lines, ...(res?.lines || [])], [r, ...(res?.rolls || [])]);
}

async function truespeakCheck(actor) {
  const t = R.targetList()[0]?.actor;
  const v = await promptFields("Truespeak", [{ name: "dc", label: t ? `DC (15 + 2 x CR of ${t.name})` : "DC", type: "number", value: t ? 15 + 2 * P.creatureCr(t) : 15 }]);
  if (!v) return;
  const r = await rollD20(P.truespeakSkill(actor).total);
  await card(actor, "Truespeak", [`<strong>${r.total}</strong> vs DC ${int(v.dc)}: ${r.total >= int(v.dc) ? "success" : "failure"}.`], [r]);
}

async function truespeakSettings(actor) {
  const s = P.truespeakSkill(actor);
  const v = await promptFields("Truespeak", [
    { name: "ranks", label: "Ranks", type: "number", value: s.ranks },
    { name: "misc", label: "Other bonuses", type: "number", value: int(subState(actor).true?.misc) },
  ]);
  if (v) await R.setSub(actor, "true", { ranks: int(v.ranks), misc: int(v.misc) });
}

export function renderTruenamerPanel(actor, root) {
  const level = P.truenamerLevel(actor);
  if (!level) return;
  const s = P.truespeakSkill(actor);
  const list = P.knownUtterances(actor);
  const buttons = [addButton(actor, "truenamer"), { label: "Truespeak check", onClick: () => truespeakCheck(actor) }];
  if (!s.onSheet) buttons.push({ label: "Edit Truespeak", onClick: () => truespeakSettings(actor) });
  if (list.some(({ u }) => usesSpent(actor, P.utteranceKey(u.name)))) buttons.push({ label: "Reset resistance", onClick: () => actor.update(Object.fromEntries(list.map(({ u }) => [`system.rules.used.${P.utteranceKey(u.name)}`, 0]))) });
  const panel = addSheetPanel(root, R.classTab(actor, /^truenamer/i), "sub-true", "Truenaming", buttons, `<p>Truespeak ${sign(s.total)} (${s.ranks} ranks). Save DC ${P.utteranceDc(actor)}. Target a creature, then speak.</p>`, { top: true });
  const ctx = castCtx(actor, level);
  R.panelRows(panel, list.map(({ item, u }) => {
    const rep = usesSpent(actor, P.utteranceKey(u.name));
    const d = [planText(P.utterancePlan(u, "normal", ctx)), u.reverse && planText(P.utterancePlan(u, "reverse", ctx))].filter(Boolean).join(" / ");
    const fixed = u.lexicon === "mind" ? `DC ${15 + 2 * rep} + 2xCR` : `DC ${P.truespeakDc(u, { repeats: rep })}`;
    return {
      html: `<strong>${esc(u.name)}</strong> <small>${u.lexicon} ${u.level}, ${fixed}${d ? ` · ${esc(d)}` : ""}</small>`,
      actions: [{ label: "Speak", onClick: () => speakUtterance(actor, item, "normal") }, ...(u.reverse ? [{ label: "Reverse", onClick: () => speakUtterance(actor, item, "reverse") }] : [])],
    };
  }));
}

/** Item use from the sheet. */
export async function usePactItem(item, actor) {
  if (item?.type !== "feature" && item?.type !== "spell") return false;
  const l = classLevelsForSpecialClasses({ items: itemsOf(actor) });
  if (l.binder && P.parseVestige(item)) {
    if (boundNames(actor).some((n) => String(n).toLowerCase() === item.name.toLowerCase())) return false;
    await bindVestige(actor, item);
    return true;
  }
  if (l.shadowcaster && P.parseMystery(item)) { await castMystery(actor, item); return true; }
  if (l.truenamer && P.parseUtterance(item)) { await speakUtterance(actor, item); return true; }
  return false;
}
