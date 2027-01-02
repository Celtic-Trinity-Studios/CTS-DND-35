/**
 * Sheet panels for core class features. `buildPanels` returns plain
 * descriptions so the layout can be checked without a browser.
 */

import * as A from "./classes-actions.mjs";
import { addSheetPanel, esc } from "./rules-actions.mjs";
import { classFeatures, ROGUE_SPECIALS, songTargets } from "../helpers/classes-rules.mjs";
import { companionAdvancement, COMPANION_LABELS, SRD_FAMILIARS } from "../helpers/companion-rules.mjs";
import { usesSpent } from "../helpers/rules-shared.mjs";
import { getSizeLabel } from "../helpers/size-rules.mjs";
import { getActorDomains } from "../helpers/domains.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const sg = (v) => (v >= 0 ? `+${v}` : `${v}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const count = (p) => `${p.left}/${p.max}`;

function panel(key, title, classId) {
  const rows = [];
  return {
    key, title, classId, rows,
    add(label, text, buttons = []) { rows.push({ label, text, buttons: buttons.filter(Boolean) }); },
  };
}
const btn = (label, onClick, o = {}) => ({ label, onClick, ...o });
const use = (label, pool, onClick, o = {}) => btn(`${label} (${count(pool)})`, onClick, { disabled: pool.left <= 0, ...o });

function traitRows(p, actor, f, { evasion = false, dodge = false, trap = false } = {}) {
  const t = f.profile.traits;
  const live = actor.system.attributes?.traits || {};
  if (evasion && t.evasion) p.add(t.improvedEvasion ? "Improved evasion" : "Evasion", live.evasion ? "Active." : "Inactive: requires light or no armor, a light load, and freedom to act.");
  if (dodge && t.uncannyDodge) p.add(t.improvedUncannyDodge ? "Improved uncanny dodge" : "Uncanny dodge", t.improvedUncannyDodge ? `Cannot be flanked except by a rogue of level ${t.uncannyDodgeLevel + 4} or higher.` : "Keeps Dexterity bonus to AC when flat-footed.");
  if (trap && t.trapSense) p.add(`Trap sense +${t.trapSense}`, "Reflex saves and dodge AC against traps.", [btn("Roll trap save", () => A.trapSave(actor))]);
}

function companionRow(p, actor, f, kind) {
  const level = A.companionLevel(f, kind);
  const comp = A.linkedCompanion(actor, kind);
  const label = COMPANION_LABELS[kind];
  if (!comp) {
    if (level) p.add(label, `Effective level ${level}.`, [btn("Choose", () => A.createCompanion(actor, kind))]);
    return;
  }
  const c = comp.system.rules?.classes?.companion || {};
  const adv = companionAdvancement(kind, n(c.master?.level) - n(c.adjust));
  const stale = A.companionStale(actor, kind);
  const link = f.profile.state.companions[kind];
  const bits = [`<strong>${esc(comp.name)}</strong>`, `${n(comp.system.attributes?.hp?.value)}/${n(comp.system.attributes?.hp?.max)} HP`];
  if (adv) bits.push(`level ${adv.level}`);
  if (kind === "familiar") bits.push(SRD_FAMILIARS.find((x) => x.key === link.key)?.benefit || "", link.away ? "away" : "Alertness");
  if (stale) bits.push("<em>Needs updating</em>");
  const mount = f.paladin?.mountPool;
  p.add(label, bits.filter(Boolean).join(" · "), [
    btn("Open", () => comp.sheet?.render(true)),
    kind === "mount" ? use("Call mount", mount || { left: 0, max: 0 }, () => A.placeCompanion(actor, kind)) : btn("Place token", () => A.placeCompanion(actor, kind)),
    btn("Update", () => A.updateCompanion(actor, kind), { active: stale, title: "Recalculate for the master's current level" }),
    kind === "familiar" && btn(link.away ? "Bring near" : "Send away", () => A.setFamiliarAway(actor, !link.away), { title: "The master's benefits apply only while the familiar is near" }),
    kind === "familiar" && adv?.scry && use("Scry", { left: usesSpent(actor, "scryFamiliar") ? 0 : 1, max: 1 }, () => A.scryFamiliar(actor)),
    btn("Release", () => A.releaseCompanion(actor, kind)),
  ]);
}

function turningRow(p, actor, f) {
  const t = actor.system.attributes?.turning || {};
  if (!t.level) return;
  const pool = { left: n(t.remaining), max: n(t.pool) };
  const rebuke = f.turning?.rebuke;
  const sun = getActorDomains([...actor.items]).some((d) => /\bsun\b/i.test(d.name || ""));
  p.add(rebuke ? "Rebuke undead" : "Turn undead", `Turning level ${t.level}, check ${sg(n(f.turning?.checkBonus))}. Target undead to resolve against them.`, [
    use(rebuke ? "Rebuke" : "Turn", pool, () => A.turnUndead(actor)),
    sun && !rebuke && use("Greater turning", { left: pool.left && !usesSpent(actor, "greaterTurning") ? 1 : 0, max: 1 }, () => A.turnUndead(actor, { greater: true })),
    !f.profile.levels.paladin && btn(rebuke ? "Switch to turning" : "Switch to rebuking", () => A.setTurnMode(actor, rebuke ? "turn" : "rebuke")),
  ]);
}

function natureRows(p, actor, f) {
  if (f.wildEmpathy != null) p.add("Wild empathy", `Check ${sg(f.wildEmpathy)}.`, [btn("Roll", () => A.wildEmpathy(actor))]);
  companionRow(p, actor, f, "animal");
  const passive = [f.natureSense && "Nature sense (+2 Knowledge (nature), Survival)", f.woodlandStride && "Woodland stride (ignores difficult terrain)", f.profile.feat("druid", "venom immunity", 9) && "Venom immunity"].filter(Boolean);
  if (passive.length) p.add("Traits", passive.join(", ") + ".");
  if (f.resistLure) p.add("Resist nature's lure", "+4 on saves against the spell-like abilities of fey.", [btn("Roll save", () => A.lureSave(actor))]);
}

export function buildPanels(actor) {
  if (actor?.type !== "character" && actor?.type !== "npc") return [];
  const f = classFeatures(actor);
  const { ids, levels, group, state, traits } = f.profile;
  const out = [];
  const make = (key, title = cap(key), id = ids[key]) => { const p = panel(key, `${title} abilities`, id); out.push(p); return p; };
  const shown = { evasion: false, dodge: false, trap: false };
  const traitsFor = (p, want) => { for (const k of Object.keys(want)) shown[k] ||= want[k]; traitRows(p, actor, f, want); };

  if (group.barbarian) {
    const p = make("barbarian");
    const r = f.rage;
    if (r) p.add(r.label, `+${r.ability} Str and Con, +${r.will} Will, -2 AC.${r.indomitable ? " +4 Will vs enchantment." : ""} ${r.tireless ? "No fatigue afterward." : "Fatigued afterward."}`, [
      r.active ? btn("End rage", () => A.endRage(actor), { active: true }) : use("Rage", r.pool, () => A.startRage(actor)),
      state.rageFatigue && btn("End fatigue", () => A.clearRageFatigue(actor)),
    ]);
    traitsFor(p, { dodge: true, trap: true });
  }

  if (f.bard) {
    const b = f.bard;
    const p = make("bard");
    if (b.knowledge != null) p.add("Bardic knowledge", `Check ${sg(b.knowledge)}.`, [btn("Roll", () => A.bardicKnowledge(actor))]);
    if (b.songs.length) {
      const desc = { courage: `+${b.courage}`, competence: "+4 to one skill", suggestion: `Will DC ${b.dc}`, massSuggestion: `Will DC ${b.dc}`, fascinate: `${songTargets("fascinate", b.level)} target(s)`, greatness: `${songTargets("greatness", b.level)} target(s)`, heroics: `${songTargets("heroics", b.level)} target(s)` };
      p.add("Bardic music", `${count(b.pool)} uses left. Perform ${sg(b.perform.total)} (${b.perform.ranks} ranks).${b.active ? ` Performing <strong>${esc(b.active.name)}</strong>.` : " Target allies or foes, or leave untargeted for nearby allies."}`, [
        b.active && btn("Stop performing", () => A.endSong(actor), { active: true }),
        ...b.songs.map((s) => {
          const free = /uggestion/.test(s.key);
          const short = b.perform.ranks > 0 && b.perform.ranks < s.ranks;
          return btn(`${s.name}${desc[s.key] ? ` (${desc[s.key]})` : ""}`, () => A.performSong(actor, s.key), { disabled: short || (!free && b.pool.left <= 0), title: `Requires ${s.ranks} ranks in Perform` });
        }),
      ]);
    }
  }

  const turnHome = levels.cleric ? "cleric" : levels.paladin >= 4 ? "paladin" : "cleric";
  if (turnHome === "cleric" && actor.system.attributes?.turning?.level) turningRow(make("cleric", levels.cleric ? "Cleric" : "Turning"), actor, f);

  const natureHome = levels.druid || (!levels.ranger && group.druid) ? "druid" : "ranger";
  if (group.druid) {
    const p = make("druid");
    if (natureHome === "druid") natureRows(p, actor, f);
    const w = f.wildShape;
    if (w) {
      const form = w.form;
      p.add("Wild shape", form
        ? `<strong>${esc(form.name)}</strong>: ${getSizeLabel(form.size)}, Str ${form.str}, Dex ${form.dex}, Con ${form.con}, natural armor +${form.naturalArmor}.${form.abilities?.length ? ` ${esc(form.abilities.join(", "))}.` : ""}`
        : `${w.sizes.map(getSizeLabel).join(", ")} ${w.types.join(" or ")}, up to ${w.maxHd} HD, ${w.hours} hours.`, [
        form && btn("Revert", () => A.revertForm(actor), { active: true }),
        use(form ? "Change form" : "Wild shape", w.pool, () => A.wildShape(actor)),
        w.elementalUses && use("Elemental", w.elementalPool, () => A.wildShape(actor, { elemental: true })),
      ]);
    }
  }

  if (f.monk) {
    const m = f.monk;
    const p = make("monk");
    traitsFor(p, { evasion: true });
    const passive = [m.ki.length && `Ki strike (${m.ki.join(", ")})`, m.stillMind && "Still mind (+2 vs enchantment)", f.profile.feat("monk", "purity of body", 5) && "Immune to disease", f.profile.feat("monk", "diamond body", 11) && "Immune to poison", m.sr && `Spell resistance ${m.sr}`].filter(Boolean);
    if (passive.length) p.add("Traits", passive.join(", ") + ".");
    if (m.slowFall) p.add("Slow fall", `Negates ${m.slowFall === Infinity ? "any distance" : `${m.slowFall} ft.`} near a wall.`, [btn("Fall", () => A.slowFall(actor))]);
    if (m.wholeness) p.add("Wholeness of body", "Heal yourself from a daily pool.", [use("Heal", m.wholeness, () => A.wholeness(actor))]);
    if (m.step) p.add("Abundant step", `Dimension door, caster level ${m.step.cl}.`, [use("Step", m.step, () => A.abundantStep(actor))]);
    if (m.palm) p.add("Quivering palm", m.palm.target ? `Set in <strong>${esc(m.palm.target.name)}</strong>.` : `Once per week. Fortitude DC ${m.palm.dc}.`, m.palm.target
      ? [btn("Trigger", () => A.triggerPalm(actor), { active: true }), btn("Dismiss", () => A.dismissPalm(actor))]
      : [use("Strike", m.palm, () => A.quiveringPalm(actor)), m.palm.spent > 0 && btn("Reset week", () => actor.update({ "system.rules.classes.weekly.quiveringPalm": 0 }))]);
    if (m.empty) p.add("Empty body", "Become ethereal.", [m.empty.active ? btn("Return", () => A.emptyBody(actor), { active: true }) : use("Rounds", m.empty, () => A.emptyBody(actor))]);
  }

  if (f.paladin) {
    const d = f.paladin;
    const p = make("paladin");
    if (d.smite) p.add("Smite evil", `+${d.smite.attack} attack, +${d.smite.damage} damage.`, [
      use("Smite", d.smite, () => A.smiteEvil(actor), { title: "Attack the targeted creature now" }),
      d.smite.left > 0 && btn(d.smite.armed ? "Armed for next attack" : "Arm next attack", () => A.armSmite(actor, !d.smite.armed), { active: d.smite.armed, title: "Apply smite to your next melee attack from the Combat window. Use it for a single attack." }),
    ]);
    if (d.layOnHands) p.add("Lay on hands", d.layOnHands.max ? "Heals the target, or yourself when nothing is targeted." : "Requires a Charisma bonus.", d.layOnHands.max ? [use("Heal", d.layOnHands, () => A.layOnHands(actor)), btn("Harm undead", () => A.layOnHands(actor, true), { disabled: !d.layOnHands.left })] : []);
    const passive = [d.aura && "Immune to fear", f.profile.feat("paladin", "divine health", 3) && "Immune to disease"].filter(Boolean);
    if (passive.length || d.detectEvil) p.add("Auras", passive.length ? passive.join(", ") + "." : "", [
      d.detectEvil && btn("Detect evil", () => A.detectEvil(actor)),
      d.aura && btn("Refresh aura of courage", () => A.syncAura(actor, { manual: true }), { title: "+4 morale vs fear for allies within 10 ft." }),
    ]);
    if (turnHome === "paladin") turningRow(p, actor, f);
    if (d.removeDisease) p.add("Remove disease", "Uses per week.", [use("Cure", d.removeDisease, () => A.removeDisease(actor)), d.removeDisease.spent > 0 && btn("Reset week", () => actor.update({ "system.rules.classes.weekly.removeDisease": 0 }))]);
    companionRow(p, actor, f, "mount");
  }

  if (f.ranger) {
    const r = f.ranger;
    const p = make("ranger");
    if (r.slots) p.add("Favored enemies", r.enemies.length ? `${r.enemies.map((e) => `${esc(e.label)} +${e.bonus}`).join(", ")}.${r.spent < r.budget ? ` ${r.budget - r.spent} points unspent.` : ""} Damage applies automatically. Toggle an enemy to add its skill bonus.` : `${r.slots} to choose.`, [
      btn("Choose", () => A.chooseFavoredEnemies(actor)),
      ...r.enemies.map((e) => btn(`Skills vs ${e.label}`, () => A.focusFavoredEnemy(actor, r.focus === e.key ? "" : e.key), { active: r.focus === e.key })),
    ]);
    if (r.styleLevel) {
      const c = actor.system.attributes?.combat || {};
      const toggle = (k, label) => { const v = c[k] === true || c[k] === "true"; return btn(label, () => actor.update({ [`system.attributes.combat.${k}`]: v ? "false" : "true" }), { active: v }); };
      p.add("Combat style", r.style ? `${r.styleFeats.join(", ")}.${r.styleActive ? "" : " Inactive in medium or heavy armor."}` : "Not chosen.", [
        btn(r.style ? "Change" : "Choose", () => A.chooseCombatStyle(actor)),
        r.styleActive && r.styleFeats.includes("Rapid Shot") && toggle("rapidShot", "Rapid Shot"),
        r.styleActive && r.styleFeats.includes("Manyshot") && toggle("manyshot", "Manyshot"),
      ]);
    }
    if (natureHome === "ranger") natureRows(p, actor, f);
    traitsFor(p, { evasion: (levels.ranger || 0) >= 9 });
  }

  if (f.rogue) {
    const r = f.rogue;
    const p = make("rogue");
    traitsFor(p, { evasion: true, dodge: true, trap: true });
    const names = ROGUE_SPECIALS.filter((s) => r.has[s.key]).map((s) => s.name);
    if (r.slots || names.length) p.add("Special abilities", `${names.join(", ") || "None chosen"}.${r.chosen.length < r.slots ? ` ${r.slots - r.chosen.length} to choose.` : ""}`, [
      r.slots && btn("Choose", () => A.chooseRogueSpecials(actor)),
      r.has.defensiveRoll && use("Defensive roll", r.defensiveRoll, () => A.defensiveRoll(actor)),
      r.has.opportunist && btn("Opportunist", () => A.opportunist(actor)),
      r.has.slipperyMind && btn("Slippery mind", () => A.slipperyMind(actor)),
    ]);
    if (r.has.skillMastery) p.add("Skill mastery", r.mastery.length ? `Take 10 any time: ${r.mastery.map(A.skillLabel).join(", ")}.` : `Choose ${r.masteryCount} skills.`, [btn("Choose skills", () => A.chooseMastery(actor))]);
  }

  if (f.familiarLevel || A.linkedCompanion(actor, "familiar")) {
    const key = (levels.sorcerer || 0) > (levels.wizard || 0) ? "sorcerer" : "wizard";
    companionRow(make(key, group[key] ? cap(key) : "Familiar"), actor, f, "familiar");
  }

  const rest = { evasion: !shown.evasion && traits.evasion, dodge: !shown.dodge && traits.uncannyDodge, trap: !shown.trap && traits.trapSense > 0 };
  if (rest.evasion || rest.dodge || rest.trap) traitRows(make("traits", "Defensive", ""), actor, f, rest);

  const c = state.companion;
  if (c?.base) {
    const adv = companionAdvancement(c.kind, n(c.master?.level) - n(c.adjust));
    const master = globalThis.game?.actors?.get(c.master?.id);
    const p = panel("companion", COMPANION_LABELS[c.kind] || "Companion", "");
    out.push(p);
    if (adv) {
      const bits = [`${esc(c.base.species)} of ${esc(c.master.name)}`, `effective level ${adv.level}`];
      if (adv.hd) bits.push(`+${adv.hd} HD`);
      if (adv.naturalArmor) bits.push(`+${adv.naturalArmor} natural armor`);
      if (adv.str) bits.push(adv.dex ? `+${adv.str} Str/Dex` : `+${adv.str} Str`);
      if (adv.sr) bits.push(`SR ${adv.sr}`);
      p.add("Advancement", bits.join(" · "), [master && btn("Open master", () => master.sheet?.render(true)), master && btn("Update", () => A.updateCompanion(master, c.kind), { active: A.companionStale(master, c.kind) })]);
      p.add("Abilities", adv.abilities.join(", ") + ".", [btn("Share spells", () => A.shareSpells(actor)), adv.command && use("Command", { left: Math.max(0, adv.command - usesSpent(actor, "mountCommand")), max: adv.command }, () => A.mountCommand(actor))]);
      if (adv.tricks) p.add("Bonus tricks", `${(c.tricks || []).length}/${adv.tricks}${c.tricks?.length ? `: ${esc(c.tricks.join(", "))}` : ""}.`, [btn("Choose", () => A.chooseTricks(actor))]);
    }
  }

  if (f.leadership) {
    const l = A.leadershipFor(actor);
    const p = panel("leadership", "Leadership", "");
    out.push(p);
    const score = l.cohortScore === l.followerScore ? `${l.cohortScore}` : `${l.cohortScore} for a cohort, ${l.followerScore} for followers`;
    const bands = l.followers.map((x, i) => (x ? `${x} × level ${i + 1}` : "")).filter(Boolean).join(", ");
    p.add("Leadership score", `<strong>${score}</strong>. Cohort: ${l.cohortLevel ? `up to level ${l.cohortLevel}` : "none"}. Followers: ${bands || "none"}.`, [btn("Modifiers", () => A.editLeadership(actor))]);
  }
  return out.filter((p) => p.rows.length);
}

export function renderPanels(actor, root) {
  for (const p of buildPanels(actor)) {
    const buttons = [];
    const html = p.rows.map((r) => `<div class="cts-class-row"><div class="cts-class-row-text"><strong>${esc(r.label)}</strong> <span>${r.text}</span></div>${r.buttons.length ? `<div class="cts-rules-buttons">${r.buttons.map((b) => `<button type="button" data-cts-class-btn="${buttons.push(b) - 1}"${b.active ? ' class="active"' : ""}${b.disabled ? " disabled" : ""}${b.title ? ` title="${esc(b.title)}"` : ""}>${esc(b.label)}</button>`).join("")}</div>` : ""}</div>`).join("");
    const tabs = p.classId ? [`class-${p.classId}`, "features", "main"] : ["features", "main"];
    const el = addSheetPanel(root, tabs, `classes-${p.key}`, p.title, [], html, { top: true });
    if (!el) continue;
    el.classList.add("cts-class-panel");
    el.lastElementChild?.remove();
    const host = el.parentElement;
    const grid = host.querySelector(".cts-class-tab-grid");
    if (grid) {
      const prev = [...host.querySelectorAll(".cts-class-panel")].filter((x) => x !== el);
      grid.before(...prev, el);
    }
    for (const node of el.querySelectorAll("[data-cts-class-btn]")) {
      const b = buttons[Number(node.dataset.ctsClassBtn)];
      node.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        node.disabled = true;
        try { await b.onClick(ev); } catch (err) {
          console.error(err);
          ui.notifications?.error(`${b.label}: ${err?.message || err}`);
        } finally { node.disabled = Boolean(b.disabled); }
      });
    }
  }
}
