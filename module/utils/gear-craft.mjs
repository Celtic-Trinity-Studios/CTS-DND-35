/** Crafting dialog: pick an item, pay gold and XP, and receive it. */

import { MAX_SPELL_LEVEL, craftFeatFor, craftPayment, craftPlan, crafterFeats, missingFeats } from "../helpers/crafting-rules.mjs";
import { BANE_TYPES, abilityByKey, abilityLabel, abilityList } from "../helpers/enhancements-materials.mjs";
import { GEAR_ICONS, spellItemData } from "../helpers/gear-build.mjs";
import { levelsFromPrice, minCasterLevel, spellItem } from "../helpers/gear-consumables.mjs";
import { enchantCost, enchantPatch } from "../helpers/gear-edit.mjs";
import { ENERGIES, gearAbilities, gearKey, slotForName } from "../helpers/gear-effects.mjs";
import { saveAbilityFromText, spellMeta } from "../helpers/magic-meta.mjs";
import { classifyMagicItem } from "../helpers/treasure-generate.mjs";
import { getActorClassXpSummary, setActorCharacterXp, setActorSpellCraftingPool, syncActorTotalXpFromClasses } from "./class-xp.mjs";
import { subtractCpFromActorCurrency, walletToCp } from "./currency.mjs";
import { card, findSpell } from "./gear-use.mjs";
import { confirmDialog, esc, promptFields, selectedActor } from "./rules-actions.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const warn = (m) => ui.notifications?.warn(m);
const cap = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
const fmt = (v) => Number(v).toLocaleString("en-US");
const MODES = [["scroll", "Scribe a scroll"], ["potion", "Brew a potion"], ["wand", "Craft a wand"], ["enchant", "Enchant a weapon or armor"], ["catalog", "Craft a magic item from the compendium"], ["custom", "Craft a custom item"]];
const modeFeat = (m) => (m === "enchant" ? craftFeatFor("weapon") : craftFeatFor(m));

const casterRows = (a) => (a.system?.spellcasting?.summary || []).filter((r) => r.key !== "combined" && n(r.casterLevel) > 0);
const bestCl = (a) => Math.max(0, ...casterRows(a).map((r) => n(r.casterLevel)));

/** Searchable picker. entries: [{ value, label }]. */
async function pick(title, entries) {
  if (!entries.length) return null;
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title }, position: { width: 460 }, rejectClose: false,
    content: `<input type="search" name="q" placeholder="Search" autofocus style="margin-bottom:6px"><select name="v" size="14" style="width:100%;height:320px">${entries.map((e, i) => `<option value="${esc(e.value)}"${i ? "" : " selected"}>${esc(e.label)}</option>`).join("")}</select>`,
    render: (_e, dialog) => {
      const root = dialog.element ?? dialog;
      const q = root.querySelector("[name=q]");
      const sel = root.querySelector("[name=v]");
      q.addEventListener("input", () => {
        const t = q.value.toLowerCase();
        let first = null;
        for (const o of sel.options) {
          o.hidden = !o.textContent.toLowerCase().includes(t);
          if (!o.hidden) first ??= o;
        }
        if (first && sel.selectedOptions[0]?.hidden !== false) sel.value = first.value;
      });
      sel.addEventListener("dblclick", () => root.querySelector("button[data-action=ok]")?.click());
    },
    buttons: [
      { action: "ok", label: "Choose", default: true, callback: (_e, b) => ({ v: b.form.elements.v.value }) },
      { action: "cancel", label: "Cancel", callback: () => null },
    ],
  });
  return res && typeof res === "object" ? res.v : null;
}

function xpSources(actor) {
  const sum = getActorClassXpSummary(actor);
  const rows = (sum.classLevelXp ? sum.rows : [sum.characterRow]).filter(Boolean).map((r) => ({ id: r.id, xp: n(r.xp), floor: n(r.xpCurrent) }));
  return { pool: n(sum.poolXp), rows, classXp: sum.classLevelXp };
}

/** Confirm, charge, and deliver. job: { name, plan, notes, deliver() } */
async function settle(actor, job) {
  const { plan } = job;
  const src = xpSources(actor);
  const args = { walletCp: walletToCp(actor.system?.currency), pool: src.pool, rows: src.rows, missing: missingFeats(actor, plan.feats) };
  let pay = craftPayment(plan, args);
  const problems = [...pay.problems, ...(job.problems || [])];
  const summary = `<p><b>${esc(job.name)}</b> for ${esc(actor.name)}</p><ul>
    <li>Market price: ${fmt(plan.price)} gp</li><li>Cost: <b>${fmt(plan.gold)} gp</b> and <b>${fmt(plan.xp)} XP</b></li>
    <li>Time: ${plan.days} day${plan.days === 1 ? "" : "s"}</li>${plan.feats.length ? `<li>Requires: ${esc(plan.feats.join(", "))}</li>` : ""}</ul>
    ${(job.notes || []).map((t) => `<p><small>${esc(t)}</small></p>`).join("")}`;
  const issues = problems.length ? `<p style="color:#c33"><b>${problems.map(esc).join("<br>")}</b></p>` : "";
  if (problems.length) {
    if (!game.user.isGM) {
      await foundry.applications.api.DialogV2.prompt({ window: { title: "Cannot craft" }, content: summary + issues, rejectClose: false, ok: { label: "Close" } });
      return;
    }
    if (!(await confirmDialog("Craft anyway?", `${summary}${issues}<p>Craft anyway? Whatever gold and XP the crafter has will be spent.</p>`))) return;
    pay = craftPayment(plan, { ...args, waive: true });
  } else if (!(await confirmDialog("Craft item", summary))) return;

  if (pay.cp) {
    const wallet = subtractCpFromActorCurrency(actor, pay.cp);
    if (!wallet) return warn("Not enough gold.");
    await actor.update({ "system.currency": wallet });
  }
  if (pay.fromPool) await setActorSpellCraftingPool(actor, pay.pool);
  if (pay.spend.length) {
    if (src.classXp) {
      await actor.updateEmbeddedDocuments("Item", pay.spend.map((r) => ({ _id: r.id, "system.xp": r.xp })));
      await syncActorTotalXpFromClasses(actor);
    } else await setActorCharacterXp(actor, pay.spend[0].xp);
  }
  await job.deliver();
  await card(actor, "Item crafted", [`${esc(actor.name)} crafts <b>${esc(job.name)}</b> over ${plan.days} day${plan.days === 1 ? "" : "s"}.`, `Spent ${fmt(pay.cp / 100)} gp and ${fmt(plan.xp)} XP.`]);
}

const give = (actor, data) => () => actor.createEmbeddedDocuments("Item", [data]);

async function spellJob(actor, mode) {
  const max = MAX_SPELL_LEVEL[mode];
  const known = actor.items.filter((i) => i.type === "spell" && n(i.system?.spellLevel) <= max && !spellMeta(i).isPower);
  let spell = null;
  if (known.length) {
    const opts = known.map((i) => ({ value: i.id, label: `${i.system.spellLevel ?? 0}: ${i.name}` })).sort((a, b) => a.label.localeCompare(b.label));
    if (game.user.isGM) opts.unshift({ value: "*", label: "Any spell…" });
    const id = await pick("Choose a spell", opts);
    if (!id) return null;
    if (id !== "*") spell = actor.items.get(id);
  } else if (!game.user.isGM) { warn(`${actor.name} knows no spells that fit.`); return null; }
  if (!spell) {
    const v = await promptFields("Choose a spell", [{ name: "s", label: "Spell name" }]);
    if (!v?.s) return null;
    spell = await findSpell(v.s);
    if (!spell) { warn(`Spell "${v.s}" was not found.`); return null; }
  }
  const meta = spellMeta(spell);
  const row = casterRows(actor).find((r) => r.key === spell.system?.derived?.classKey) || casterRows(actor)[0];
  const cls = String(row?.className || "").toLowerCase();
  const guess = levelsFromPrice(mode, 0, meta);
  const level = spell.parent ? n(spell.system.spellLevel) : guess.level;
  const minCl = minCasterLevel(level, cls || guess.cls);
  const fields = [
    { name: "level", label: "Spell level", type: "number", value: level },
    { name: "cl", label: `Caster level (min ${minCl}${row ? `, yours ${row.casterLevel}` : ""})`, type: "number", value: minCl },
  ];
  if (mode === "potion") fields.push({ name: "oil", label: "Make it an oil", type: "checkbox", value: false });
  const v = await promptFields(spell.name, fields, { okLabel: "Next" });
  if (!v) return null;
  const kind = v.oil ? "oil" : mode;
  const problems = [];
  if (v.level > max) problems.push(`A ${kind} holds spells up to level ${max}.`);
  if (v.cl < minCasterLevel(v.level, cls || guess.cls)) problems.push(`Caster level must be at least ${minCasterLevel(v.level, cls || guess.cls)}.`);
  if (row && v.cl > n(row.casterLevel)) problems.push(`${actor.name}'s caster level is only ${row.casterLevel}.`);
  const divine = /divine/i.test(row?.type || "") || /cleric|druid|paladin|ranger/.test(cls || guess.cls);
  const compGp = meta.gpArcaneOnly && divine ? 0 : meta.gp;
  const plan = craftPlan({ kind, spellLevel: v.level, casterLevel: v.cl, componentGp: compGp, componentXp: meta.xp });
  const times = kind === "wand" ? 50 : 1;
  const d = spell.system?.description;
  const data = spellItemData({
    kind, spell: spell.name, level: v.level, cl: v.cl, price: plan.price, tradition: kind === "scroll" ? (divine ? "divine" : "arcane") : "",
    school: meta.school, description: (typeof d === "object" ? d?.value : d) || "", source: `Crafted by ${actor.name}`,
    uuid: spell.parent ? spell._stats?.compendiumSource || "" : spell.uuid, hasSave: Boolean(saveAbilityFromText(meta.save)) && !/harmless/i.test(meta.save),
    componentGp: compGp * times, componentXp: meta.xp * times,
  });
  return { name: data.name, plan, problems, deliver: give(actor, data) };
}

export async function askChoice(def) {
  if (!def?.choice) return "";
  const list = def.choice === "energy" ? ENERGIES : def.choice === "fortification" ? ["light", "moderate", "heavy"] : BANE_TYPES;
  const v = await promptFields(def.label, [{ name: "c", label: "Choose", type: "select", options: list.map((c) => ({ value: c, label: cap(c) })) }]);
  return v ? v.c : null;
}

async function enchantJob(actor) {
  const items = actor.items.filter((i) => (i.type === "weapon" || i.type === "armor") && i.system?.weaponType !== "natural");
  if (!items.length) { warn(`${actor.name} has no weapon or armor to enchant.`); return null; }
  const id = await pick("Choose an item to enchant", items.map((i) => ({ value: i.id, label: i.name })));
  const item = id && actor.items.get(id);
  if (!item) return null;
  const have = gearAbilities(item);
  const cur = n(item.system.enhancement);
  const opts = [{ value: "", label: "None" }, ...abilityList(item.type)
    .filter((d) => !d.epic && d.key !== "fortification" && (!d.shield || item.system.armorType === "shield") && !have.some((h) => h.key === d.key))
    .map((d) => ({ value: d.key, label: `${d.label} (${d.bonus ? `+${d.bonus}` : `${fmt(d.price)} gp`})` }))];
  const v = await promptFields(`Enchant ${item.name}`, [
    { name: "e", label: "Enhancement bonus", type: "number", value: Math.max(1, cur) },
    { name: "a", label: "Special ability", type: "select", options: opts },
    { name: "b", label: "Second ability", type: "select", options: opts },
  ], { intro: have.length ? `Already has: ${esc(have.map(abilityLabel).join(", "))}` : "", okLabel: "Next" });
  if (!v) return null;
  const added = [];
  for (const key of new Set([v.a, v.b].filter(Boolean))) {
    const def = abilityByKey(item.type, key);
    const choice = await askChoice(def);
    if (choice == null) return null;
    added.push({ key, def, choice });
  }
  const cost = enchantCost(item, v.e, added);
  if (cost.price <= 0) { warn("Nothing to add."); return null; }
  const plan = craftPlan({ kind: item.type, price: cost.price });
  plan.gold += cost.masterworkGp;
  plan.price += cost.masterworkGp;
  const problems = [];
  if (cost.enhancement < 1 || cost.enhancement > 5) problems.push("The enhancement bonus must be between +1 and +5.");
  if (cost.total > 10) problems.push(`Total bonus +${cost.total} is over the +10 limit.`);
  if (bestCl(actor) < cost.enhancement * 3) problems.push(`+${cost.enhancement} needs caster level ${cost.enhancement * 3}.`);
  const notes = cost.masterworkGp ? [`Includes ${cost.masterworkGp} gp to make the item masterwork.`] : [];
  const patch = enchantPatch(item, cost.enhancement, added, plan.price);
  const name = `+${cost.enhancement} ${item.name.replace(/^\+\d+\s+/, "")}${added.length ? ` (${added.map(abilityLabel).join(", ")})` : ""}`;
  return { name, plan, problems, notes, deliver: () => item.update(patch) };
}

function kindOf(doc) {
  const s = doc.system || {};
  const k = String(s.category || s.consumableType || s.equipmentType || "").toLowerCase();
  if (craftFeatFor(k)) return k;
  if (doc.type === "weapon" || doc.type === "armor") return doc.type;
  return spellItem(doc)?.kind || classifyMagicItem(doc)?.kind || /^(ring|rod|staff) of /.exec(gearKey(doc))?.[1] || "wondrous";
}

async function catalogJob(actor) {
  const entries = [];
  const feats = crafterFeats(actor);
  const fits = (doc) => game.user.isGM || feats.has(craftFeatFor(kindOf(doc)).toLowerCase()) || doc.system?.psionic;
  const usable = (doc) => ["weapon", "armor", "equipment", "consumable"].includes(doc.type) && Number(doc.system?.price) > 0 && !doc.system?.cursed && !doc.system?.artifact;
  for (const i of game.items) if (usable(i) && (i.system?.category || i.system?.prerequisites || /ring|rod|staff|wondrous/.test(i.system?.equipmentType || "")) && fits(i)) entries.push({ value: i.uuid, label: `${i.name} — ${fmt(i.system.price)} gp` });
  const pack = game.packs.get("cts-dnd-35.srd-items");
  if (pack) {
    const index = await pack.getIndex({ fields: ["system.price", "system.source", "system.category", "system.consumableType", "system.equipmentType", "system.cursed", "system.artifact", "system.psionic"] });
    for (const e of index) {
      if (!usable(e) || /MagicItemsVI$/.test(e.system?.source || "") || !fits(e)) continue;
      entries.push({ value: e.uuid, label: `${classifyMagicItem(e)?.name || e.name} — ${fmt(e.system.price)} gp` });
    }
  }
  if (!entries.length) { warn(`${actor.name} has no feat for crafting these items.`); return null; }
  entries.sort((a, b) => a.label.localeCompare(b.label));
  const uuid = await pick("Choose a magic item", entries);
  const doc = uuid && (await fromUuid(uuid));
  if (!doc) return null;
  const data = doc.toObject();
  delete data._id;
  delete data.folder;
  const s = data.system;
  const kind = kindOf(data);
  data.name = classifyMagicItem(data)?.name || data.name;
  if (kind in MAX_SPELL_LEVEL && data.type === "equipment") {
    data.type = "consumable";
    s.consumableType = kind;
    delete s.equipped;
    delete s.slot;
  }
  if ((kind === "wand" || kind === "staff") && !s.charges?.max) s.charges = { value: 50, max: 50 };
  Object.assign(s, { quantity: 1, identified: true });
  if ("equipped" in s) s.equipped = false;
  const plan = craftPlan({ kind, price: s.price, cost: s.craftCost, prerequisites: s.prerequisites, epic: Boolean(s.epic) });
  const notes = s.prerequisites ? [`Prerequisites: ${s.prerequisites}${s.casterLevel ? ` (CL ${s.casterLevel})` : ""}`] : [];
  return { name: data.name, plan, notes, deliver: give(actor, data) };
}

async function customJob(actor) {
  const v = await promptFields("Custom magic item", [
    { name: "name", label: "Name", value: "" },
    { name: "kind", label: "Kind", type: "select", options: ["wondrous", "ring", "rod", "staff"].map((k) => ({ value: k, label: cap(k) })) },
    { name: "price", label: "Market price (gp)", type: "number", value: 2000 },
    { name: "cl", label: "Caster level", type: "number", value: bestCl(actor) || 1 },
  ], { okLabel: "Next" });
  if (!v) return null;
  if (!v.name.trim() || v.price <= 0) { warn("Enter a name and a market price."); return null; }
  const plan = craftPlan({ kind: v.kind, price: v.price });
  const system = { description: `<p>Crafted by ${esc(actor.name)}.</p>`, price: v.price, quantity: 1, weight: 0, identified: true, equipmentType: v.kind, category: v.kind, slot: slotForName(v.name, v.kind), equipped: false, casterLevel: v.cl, prerequisites: plan.feats.join(", ") };
  if (v.kind === "staff") system.charges = { value: 50, max: 50 };
  return { name: v.name.trim(), plan, deliver: give(actor, { name: v.name.trim(), type: "equipment", img: GEAR_ICONS[v.kind], system }) };
}

/** Open the crafting dialog for `actor`, or ask for a crafter. */
export async function openCrafting(actor = null) {
  if (!actor) {
    const list = [...game.actors].filter((a) => a.type === "character" || (a.type === "npc" && crafterFeats(a).size));
    const sel = selectedActor();
    if (sel && !list.includes(sel)) list.unshift(sel);
    if (!list.length) return warn("No crafter available. Select a token first.");
    const v = await promptFields("Craft item", [{ name: "a", label: "Crafter", type: "select", value: sel?.uuid || list[0].uuid, options: list.map((a) => ({ value: a.uuid, label: a.name })) }], { okLabel: "Next" });
    if (!v) return;
    actor = list.find((a) => a.uuid === v.a);
    if (!actor) return;
  }
  const feats = crafterFeats(actor);
  const modes = MODES.filter(([m]) => game.user.isGM || !modeFeat(m) || feats.has(modeFeat(m).toLowerCase()));
  const v = await promptFields(`Craft item — ${actor.name}`, [{ name: "m", label: "What to make", type: "select", options: modes.map(([value, label]) => ({ value, label })) }], {
    intro: `Item creation feats: ${feats.size ? esc([...feats].map(cap).join(", ")) : "none"}. Gold: ${fmt(Math.floor(walletToCp(actor.system?.currency) / 100))} gp.`, okLabel: "Next",
  });
  if (!v) return;
  const job = v.m === "enchant" ? await enchantJob(actor) : v.m === "catalog" ? await catalogJob(actor) : v.m === "custom" ? await customJob(actor) : await spellJob(actor, v.m);
  if (job) await settle(actor, job);
}
