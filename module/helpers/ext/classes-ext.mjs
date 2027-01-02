/** Actor preparation hooks for classes. See ../rules-extensions.mjs. */

import { armorState, classFeatures, classProfile, FAVORED_ENEMY_SKILLS, favoredEnemyCondition } from "../classes-rules.mjs";
import { canonicalFeatureKey } from "../classes-feature-text.mjs";
import { companionAdvancement, familiarBenefit } from "../companion-rules.mjs";
import { analyzeFeats, turningProfile } from "../table-combat.mjs";
import { bonusesForClassItem, bonusesFromItem, compactBonuses } from "../item-bonuses.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel, getSizeReachFt } from "../size-rules.mjs";
import { isHelpless, isUnarmedWeapon } from "../combat-traits.mjs";
import { readCombatFeats } from "../combat-feats.mjs";
import { registerDamageFilter } from "../rules-shared.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const cache = new WeakMap();

const row = (key, value, source, extra = {}) => ({ key, formula: String(value), bonusType: "", source, ...extra });
const formOf = (system) => (system?.rules?.classes?.wildShape?.name ? system.rules.classes.wildShape : null);
const companionOf = (system) => {
  const c = system?.rules?.classes?.companion;
  return c?.base ? c : null;
};
const advOf = (c) => (c ? companionAdvancement(c.kind, n(c.master?.level) - n(c.adjust)) : null);
const eligible = (actor) => actor?.type === "character" || actor?.type === "npc";
const hasItem = (items, rx, types = ["feat"]) => items.some((i) => types.includes(i?.type) && rx.test(String(i.name || "").trim()));

function profileOf(actor, system) {
  let c = cache.get(actor);
  if (!c) {
    c = { profile: classProfile(actor, system), features: null };
    cache.set(actor, c);
  }
  return c;
}
function featuresOf(actor, system, fresh = false) {
  const c = profileOf(actor, system);
  if (!c.features || fresh) c.features = classFeatures(actor, system, c.profile);
  return c.features;
}

/** Bonuses the item bonus parser already grants for one feature. */
function alreadyGranted(f, system, cls, key) {
  const out = { skills: {} };
  const add = (b) => {
    for (const [k, v] of Object.entries(compactBonuses(b))) {
      if (k === "skills") for (const [s, x] of Object.entries(v)) out.skills[s] = (out.skills[s] || 0) + x;
      else if (typeof v === "number") out[k] = (out[k] || 0) + v;
    }
  };
  for (const c of f.profile.classes) if (c.key === cls) add(bonusesForClassItem(c.item, { items: f.profile.items, systemData: system }));
  for (const i of f.profile.named[key]?.items || []) add(bonusesFromItem(i));
  return out;
}

function rageChanges(r) {
  if (!r?.active) return [];
  const rows = [];
  if (!r.custom) {
    rows.push(row("str", r.ability, r.label), row("con", r.ability, r.label), row("will", r.will, r.label, { bonusType: "morale" }), row("ac", r.ac, r.label));
  }
  if (r.indomitable) rows.push(row("will", 4, "Indomitable Will", { condition: "vs:enchantment" }));
  return rows;
}

function classChanges(actor, system) {
  const f = featuresOf(actor, system);
  const p = f.profile;
  const rows = [...rageChanges(f.rage)];
  if (p.traits.trapSense) {
    rows.push(row("ref", p.traits.trapSense, "Trap Sense", { condition: "vs:trap" }));
    rows.push(row("dodge", p.traits.trapSense, "Trap Sense", { bonusType: "dodge", condition: "vs:trap" }));
  }
  if (f.natureSense && !p.baked && !p.custom("nature sense")) {
    const have = alreadyGranted(f, system, "druid", "nature sense").skills;
    for (const k of ["kna", "sur"]) if ((have[k] || 0) < 2) rows.push(row(`skill:${k}`, 2 - (have[k] || 0), "Nature Sense"));
  }
  if (f.resistLure) rows.push(row("saves", 4, "Resist Nature's Lure", { condition: "vs:fey" }));
  if (f.monk?.stillMind) rows.push(row("saves", 2, "Still Mind", { condition: "vs:enchantment" }));
  if (f.monk?.sr) rows.push(row("sr", f.monk.sr, "Diamond Soul"));

  const r = f.ranger;
  if (r && !p.custom("favored enemy")) {
    const focus = r.enemies.find((e) => e.key === r.focus);
    for (const e of r.enemies) {
      const extra = { bonusType: "favored enemy", condition: favoredEnemyCondition(e) };
      rows.push(row("damage", e.bonus, "Favored Enemy", extra));
      if (e === focus) for (const k of FAVORED_ENEMY_SKILLS) rows.push(row(`skill:${k}`, e.bonus, `Favored Enemy (${e.label})`));
    }
  }

  const fam = p.state.companions?.familiar;
  if (fam?.id && !on(fam.away)) {
    rows.push(...familiarBenefit(fam.key));
    if (!hasItem(p.items, /^alertness$/i)) rows.push(row("skill:lis", 2, "Alertness (familiar)"), row("skill:spt", 2, "Alertness (familiar)"));
  }

  const smite = f.paladin?.smite;
  if (smite?.armed && smite.left > 0) {
    if (smite.attack) rows.push(row("meleeAttack", smite.attack, "Smite Evil", { condition: "vs:evil" }));
    rows.push(row("meleeDamage", smite.damage, "Smite Evil", { condition: "vs:evil" }));
  }

  const c = companionOf(system);
  if (advOf(c)?.devotion) rows.push(row("will", 4, "Devotion", { bonusType: "morale", condition: "vs:enchantment" }));
  return rows;
}

function setAttacks(d, list) {
  d.attackBonuses = list;
  d.attackLabel = list.map((b) => (b >= 0 ? `+${b}` : `${b}`)).join("/");
}

function applyFormAbilities(system, form) {
  const flags = system.attributes.conditionFlags || {};
  for (const k of ["str", "dex", "con"]) {
    const a = system.abilities?.[k];
    if (!a) continue;
    const pen = n(a.damage) + n(a.drain) + n(a.burn) + (k === "str" ? n(flags.strPen) : k === "dex" ? n(flags.dexPen) : 0);
    a.effective = Math.max(1, n(form[k]) + n(a.buffBonus) - pen);
    a.mod = Math.floor((a.effective - 10) / 2);
  }
  const t = system.traits;
  const steps = n(t.sizeSteps);
  t.baseSize = form.size;
  t.effectiveSize = steps ? getSizeKey(getSizeIndex(form.size) + steps) : form.size;
  t.effectiveSizeLabel = getSizeLabel(t.effectiveSize);
  for (const [k, v] of Object.entries(form.senses || {})) {
    if (typeof v === "boolean") t.senses[k] = Boolean(t.senses[k]) || v;
    else t.senses[k] = Math.max(n(t.senses[k]), n(v));
  }
}

function grantFeats(at, names) {
  if (!names.length) return;
  const extra = analyzeFeats(names.map((name) => ({ name, type: "feat", system: {} })));
  const feats = (at.featProfile ??= {});
  for (const [k, v] of Object.entries(extra)) {
    if (v === true) feats[k] = true;
    else if (Array.isArray(v) && v.length) feats[k] = [...(feats[k] || []), ...v];
  }
}

registerDamageFilter((actor, hit) => {
  if (actor?.system?.attributes?.traits?.ethereal && !/force/i.test(String(hit.damageType || ""))) hit.amount = 0;
});

export default {
  beforePrepare(actor, system) {
    if (!eligible(actor)) return;
    const profile = classProfile(actor, system);
    cache.set(actor, { profile, features: null });
    const t = system.attributes.traits;
    const pt = profile.traits;
    if (pt.uncannyDodge) Object.assign(t, { uncannyDodge: true, improvedUncannyDodge: pt.improvedUncannyDodge, uncannyDodgeLevel: pt.uncannyDodgeLevel });
    const c = companionOf(system);
    if (c && n(c.hd)) system.attributes.hitDice = n(c.hd);
  },

  afterAbilities(actor, system) {
    if (!eligible(actor)) return;
    const form = formOf(system);
    if (form) applyFormAbilities(system, form);
    featuresOf(actor, system, true);
  },

  changes(actor, system) {
    return eligible(actor) ? classChanges(actor, system) : [];
  },

  beforeCombatStats(actor, system) {
    if (!eligible(actor)) return;
    const at = system.attributes;
    const f = featuresOf(actor, system, true);
    const t = at.traits;
    const pt = f.profile.traits;
    const form = formOf(system);
    const armor = form ? armorState([], system) : f.armor;
    const mobile = !isHelpless(system);
    if (pt.evasion && mobile && armor.light && !armor.encumbered) t.evasion = true;
    if (pt.improvedEvasion && mobile) t.evasion = t.improvedEvasion = true;
    if (pt.trapSense) t.trapSense = pt.trapSense;
    if (f.woodlandStride) t.woodlandStride = true;
    if (f.monk?.slowFall) t.slowFall = f.monk.slowFall;
    if (f.profile.levels.rogue) t.trapfinding = true;
    if (f.monk?.empty?.active) {
      t.ethereal = true;
      (at.conditionFlags ??= {}).cannotAttack = true;
    }
    Object.assign(at.immunities, f.immunities || {});

    if (f.rage?.active && !f.rage.custom) {
      const con = system.abilities.con;
      const gain = n(con.mod) - Math.floor((n(con.effective) - f.rage.ability - 10) / 2);
      if (gain > 0) at.hp.adjustments.rage = gain * Math.max(1, n(at.hitDice));
    }
    if (f.ranger?.styleActive) grantFeats(at, f.ranger.styleFeats);

    if (form) {
      const own = n(at.ac.naturalArmor) + n(at.itemBonuses?.naturalArmor);
      at.ac.bonuses.naturalArmor = n(at.ac.bonuses.naturalArmor) + n(form.naturalArmor) - own;
      if (form.elemental) {
        for (const k of ["poison", "sleep", "paralysis", "stun", "critical", "sneak"]) at.immunities[k] = true;
        for (const r of form.dr || []) at.dr.push({ ...r, source: form.name, derived: true });
        for (const kind of ["immune", "vulnerable"]) for (const [e, v] of Object.entries(form.energy?.[kind] || {})) if (v && at.energy?.[kind]) at.energy[kind][e] = true;
        for (const [e, v] of Object.entries(form.energy?.resist || {})) if (n(v) && at.energy?.resist) at.energy.resist[e] = Math.max(n(at.energy.resist[e]), n(v));
        grantFeats(at, form.feats || []);
      }
    }

    const c = companionOf(system);
    const adv = advOf(c);
    if (adv) {
      if (adv.evasion && mobile && armor.light) t.evasion = true;
      if (adv.improvedEvasion && mobile) t.evasion = t.improvedEvasion = true;
    }
    if (c?.kind === "familiar") {
      for (const [k, ranks] of Object.entries(c.master?.skills || {})) {
        const s = system.skills?.[k];
        if (!s) continue;
        // Bestiary entries keep their ranks inside the misc modifier.
        const own = Math.max(n(s.ranks), n(s.misc), 0);
        if (ranks > own) s.effectBonus = n(s.effectBonus) + ranks - own;
      }
    }
  },

  afterCombatStats(actor, system) {
    if (!eligible(actor)) return;
    const at = system.attributes;
    const f = featuresOf(actor, system);
    const form = formOf(system);
    const halves = Math.max(0, n(at.speed.land.conditionHalves));
    const halve = (v) => (v > 0 ? Math.max(5, Math.floor(v / 2 ** halves)) : 0);
    const rough = on(system.traits?.difficultTerrain) && !f.woodlandStride;
    if (form) {
      const land = n(form.speed?.land);
      const buff = n(at.speed.land.effectBonus) - n(at.itemBonuses?.landSpeed);
      if (!at.speed.land.fromMount) at.speed.land.total = land || buff > 0 ? halve(Math.max(5, (rough ? Math.floor(land / 2) : land) + buff)) : 0;
      for (const k of ["fly", "swim", "climb", "burrow"]) {
        if (k === "fly" && at.speed.land.fromMount) continue;
        at.speed[k].total = Math.max(0, n(form.speed?.[k]) + n(at.speed[k].effectBonus));
      }
      system.traits.reachFt = form.reach == null ? getSizeReachFt(system.traits.effectiveSize) : n(form.reach);
    } else if (f.woodlandStride && on(system.traits?.difficultTerrain) && !at.speed.land.fromMount && n(at.speed.land.base) > 0) {
      const base = Math.max(5, n(at.speed.land.base) - n(at.speed.land.armorPenaltyFt));
      const eff = n(at.speed.land.effectBonus);
      const slowed = Math.max(5, Math.floor(base / 2));
      if (f.armor.encumbered) at.speed.land.total = Math.min(halve(base + eff), (n(at.speed.land.total) - eff) * 2 + eff);
      else if (n(at.speed.land.total) === halve(slowed + eff)) at.speed.land.total = halve(base + eff);
    }
    const c = companionOf(system);
    if (c && !f.profile.total) {
      const delta = n(c.bab) + n(at.bab.effectBonus) - n(at.bab.total);
      at.bab.total += delta;
      at.grapple.total += delta;
    }
    if (f.ranger?.styleActive && f.ranger.styleFeats.includes("Improved Precise Shot") && at.combatFeats) {
      at.combatFeats.improvedPreciseShot = at.combatFeats.preciseShot = true;
    }
    if (form?.elemental && form.feats?.length && at.combatFeats) {
      Object.assign(at.combatFeats, readCombatFeats({ items: form.feats.map((name) => ({ name, type: "feat", system: {} })) }));
    }
    const smite = f.paladin?.smite;
    if (smite?.armed && smite.left > 0) (at.featNotes ??= []).push(`Smite Evil armed: +${smite.attack} attack, +${smite.damage} damage`);
  },

  afterSkills(actor, system) {
    if (!eligible(actor)) return;
    for (const k of featuresOf(actor, system).rogue?.mastery || []) {
      const s = system.skills?.[k];
      if (s && !s.noCheck) s.take10 = 10 + n(s.total);
    }
  },

  afterSpellcasting(actor, system) {
    if (!eligible(actor)) return;
    const f = featuresOf(actor, system);
    const at = system.attributes;
    if (!f.turning || !at.turning) return;
    const { cleric = 0, paladin = 0 } = f.profile.levels;
    const level = at.turning.level || f.turning.namedLevel || cleric + (paladin >= 4 ? paladin - 3 : 0);
    if (!level) return;
    if (!at.turning.level) {
      Object.assign(at.turning, turningProfile({ clericLevel: level, chaMod: n(system.abilities.cha?.mod), extraTurning: at.featProfile?.extraTurning || 0, expended: at.turning.expended }));
    }
    at.turning.level += f.turning.bonusLevel;
  },

  attackContext(actor, system, ctx) {
    if (!eligible(actor)) return;
    const f = featuresOf(actor, system);
    const form = formOf(system);
    if (form) {
      ctx.twf = null;
      ctx.powerfulBuild = false;
    }
    if (f.monk?.empty?.active) ctx.cannotAttack = true;
  },

  itemAttackContext(actor, system, ctx) {
    if (!eligible(actor)) return;
    const c = companionOf(system);
    if (c && advOf(c)?.multiattack && !c.base.multiattack && c.base.attacks >= 3 && on(ctx.item?.system?.secondary)) {
      ctx.meleeAttackPenalty = n(ctx.meleeAttackPenalty) - 3;
    }
  },

  afterWeapon(actor, system, item) {
    if (!eligible(actor)) return;
    const s = item?.system;
    const d = s?.derived;
    if (!d?.attackBonuses) return;
    const f = featuresOf(actor, system);
    const unarmed = isUnarmedWeapon(s, item.name);
    const ki = f.monk?.ki || [];
    if (unarmed && ki.length) {
      d.bypass = [...new Set([...(d.bypass || []), ...ki])];
      d.magic = true;
      d.notes.push(`Ki strike (${ki.join(", ")})`);
    }
    const ws = item.flags?.["cts-dnd-35"]?.wildShape;
    if (ws) {
      if (n(ws.count) > 1 && d.attackBonuses.length === 1) setAttacks(d, Array(Math.min(8, n(ws.count))).fill(d.attackBonuses[0]));
      if (ws.extra?.formula) d.extraDamage = [...(d.extraDamage || []), { ...ws.extra, label: formOf(system)?.name || "" }];
      if (ws.rider) d.notes.push(`Plus ${ws.rider}`);
    }
    const c = companionOf(system);
    if (c && advOf(c)?.multiattack && c.base.attacks < 3 && c.base.primary && d.attackBonuses.length === 1
      && String(item.name).toLowerCase().startsWith(c.base.primary.toLowerCase().slice(0, 3))) {
      setAttacks(d, [d.attackBonuses[0], d.attackBonuses[0] - 5]);
      d.notes.push("Second attack from companion advancement");
    }
  },

  afterPrepare(actor, system) {
    if (!eligible(actor)) return;
    const at = system.attributes;
    // Another area may parse the same conditional bonus from class text.
    const rows = at.situational || [];
    if (rows.length > 1) {
      const mine = new Set(["Trap Sense", "Still Mind", "Resist Nature's Lure", "Indomitable Will", "Devotion"]);
      const seen = new Set();
      at.situational = rows.filter((r) => {
        const key = canonicalFeatureKey(r.source);
        const twin = [...mine].find((m) => m.toLowerCase() === key);
        if (!twin) return true;
        const id = `${key}|${r.key}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    }
    const f = featuresOf(actor, system);
    at.classRules = {
      rage: Boolean(f.rage?.active),
      wildShape: formOf(system)?.name || "",
      kiStrike: f.monk?.ki || [],
      styleFeats: f.ranger?.styleActive ? f.ranger.styleFeats : [],
    };
  },
};
