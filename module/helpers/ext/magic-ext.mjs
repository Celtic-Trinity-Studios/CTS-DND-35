/** Actor preparation hooks for magic. See ../rules-extensions.mjs. */
import { registerDamageFilter, registerRestHook } from "../rules-shared.mjs";
import { activeMagicBuffs, imageConcealment } from "../magic-resolve.mjs";
import { addSpecialistSlots, ignoresLightArmor, lightArmorAsf, magicRestHook, specialization, wizardRow } from "../magic-casting.mjs";
import { normalizeSchool, spellMeta, saveAbilityFromText } from "../magic-meta.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel, getSizeReachFt } from "../size-rules.mjs";
import { normalizeItemStatuses } from "../item-status.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const eligible = (a) => a?.type === "character" || a?.type === "npc";
const cache = new WeakMap();
const buffsOf = (actor) => cache.get(actor) || [];
const PHYSICAL = /bludgeon|pierc|slash/i;

registerRestHook(magicRestHook);

/** Damage absorbed or softened by spell wards. Records what each ward used for the damageApplied listener. */
export const wardLog = new WeakMap();
registerDamageFilter((actor, hit) => {
  if (!actor || typeof actor !== "object") return;
  wardLog.delete(actor);
  const buffs = activeMagicBuffs(actor);
  if (!buffs.length || !(hit.amount > 0)) return;
  const type = String(hit.damageType || "").toLowerCase();
  const log = [];
  for (const b of buffs) {
    const w = b.fx.ward;
    if (w && n(w.amount) > 0 && type.includes(w.type) && hit.amount > 0) {
      const used = Math.min(n(w.amount), hit.amount);
      hit.amount -= used;
      log.push({ id: b.item.id, used, kind: "ward" });
    }
  }
  for (const b of buffs) {
    if (hit.amount > 0 && b.fx.halfEnergy?.some((e) => type.includes(e))) hit.amount = Math.floor(hit.amount / 2);
    if (n(b.fx.absorb) > 0 && !b.fx.rangedOnly && PHYSICAL.test(type)) {
      const row = (b.item.system?.changes || []).find((c) => c.key === "dr");
      const bypass = String(row?.note || "").toLowerCase();
      if (row && !(bypass && type.includes(bypass))) log.push({ id: b.item.id, used: n(row.formula), kind: "absorb" });
    }
    if (b.fx.shareDamage && b.casterUuid && b.casterUuid !== actor.uuid && hit.amount > 1 && !hit.nonlethal) {
      const share = Math.floor(hit.amount / 2);
      hit.amount -= share;
      log.push({ id: b.item.id, used: share, kind: "share", to: b.casterUuid });
    }
  }
  if (log.length) wardLog.set(actor, log);
});

function setAttacks(d, list) {
  d.attackBonuses = list;
  d.attackLabel = list.map((b) => (b >= 0 ? `+${b}` : `${b}`)).join("/");
}

function formOf(actor) {
  return buffsOf(actor).find((b) => b.fx.form)?.fx.form || null;
}

export default {
  beforePrepare(actor, system) {
    if (!eligible(actor)) return;
    const at = system.attributes;
    if (at.magicMissChance && n(at.missChance) === at.magicMissChance) at.missChance = 0;
    at.magicMissChance = 0;
    cache.set(actor, activeMagicBuffs(actor));
  },

  afterAbilities(actor, system) {
    const form = formOf(actor);
    if (!form) return;
    const flags = system.attributes.conditionFlags || {};
    if (!form.keepAbilities) {
      for (const k of ["str", "dex", "con"]) {
        const a = system.abilities?.[k];
        if (!a) continue;
        const pen = n(a.damage) + n(a.drain) + n(a.burn) + (k === "str" ? n(flags.strPen) : k === "dex" ? n(flags.dexPen) : 0);
        a.effective = Math.max(1, n(form[k]) + n(a.buffBonus) - pen);
        a.mod = Math.floor((a.effective - 10) / 2);
      }
    }
    const t = system.traits;
    if (!t) return;
    const steps = n(t.sizeSteps);
    t.baseSize = form.size;
    t.effectiveSize = steps ? getSizeKey(getSizeIndex(form.size) + steps) : form.size;
    t.effectiveSizeLabel = getSizeLabel(t.effectiveSize);
    if (t.senses) for (const [k, v] of Object.entries(form.senses || {})) t.senses[k] = typeof v === "boolean" ? Boolean(t.senses[k]) || v : Math.max(n(t.senses[k]), n(v));
  },

  beforeCombatStats(actor, system) {
    const buffs = buffsOf(actor);
    if (!buffs.length) return;
    const at = system.attributes;
    for (const { fx } of buffs) {
      for (const t of fx.immune || []) at.immunities[t] = true;
      if (fx.traits) Object.assign(at.traits, fx.traits);
      if (fx.ignoreConcealment) at.traits.ignoreConcealment = true;
      if (fx.outlined) at.traits.outlined = true;
      if (fx.noAct) (at.conditionFlags ??= {}).cannotAttack = true;
      for (const e of fx.energyImmune || []) if (at.energy?.immune) at.energy.immune[e] = true;
      if (n(fx.images) > 0) at.combat.concealment = Math.max(n(at.combat.concealment), imageConcealment(n(fx.images)));
      if (fx.noArmor && at.ac?.bonuses) { at.ac.bonuses.armor = 0; at.ac.bonuses.shield = 0; }
      if (fx.asf) system.spellcasting.arcaneSpellFailureTotal = Math.min(100, n(system.spellcasting.arcaneSpellFailureTotal) + n(fx.asf));
    }
    const form = formOf(actor);
    if (form && at.ac?.bonuses) {
      const own = n(at.ac.naturalArmor) + n(at.itemBonuses?.naturalArmor);
      at.ac.bonuses.naturalArmor = n(at.ac.bonuses.naturalArmor) + n(form.naturalArmor) - own;
    }
  },

  afterCombatStats(actor, system) {
    const buffs = buffsOf(actor);
    if (!buffs.length) return;
    const at = system.attributes;
    const form = formOf(actor);
    if (form) {
      const halves = Math.max(0, n(at.speed.land.conditionHalves));
      const land = n(form.speed?.land);
      const buff = n(at.speed.land.effectBonus) - n(at.itemBonuses?.landSpeed);
      if (!at.speed.land.fromMount) at.speed.land.total = land ? Math.max(5, Math.floor((land + buff) / 2 ** halves)) : 0;
      for (const k of ["fly", "swim", "climb", "burrow"]) at.speed[k].total = Math.max(0, n(form.speed?.[k]) + n(at.speed[k].effectBonus));
      system.traits.reachFt = form.reach == null ? getSizeReachFt(system.traits.effectiveSize) : n(form.reach);
    }
    for (const { fx } of buffs) {
      if (fx.fullBab) {
        const delta = n(at.hitDice) - n(at.bab.total);
        if (delta > 0) { at.bab.total += delta; if (at.grapple) at.grapple.total = n(at.grapple.total) + delta; }
      }
      if (fx.halfSpeed && n(at.speed.land.total) > 0) at.speed.land.total = Math.max(5, Math.floor(n(at.speed.land.total) / 2));
      if (fx.speedCap != null) for (const k of ["land", "fly", "swim", "climb", "burrow"]) if (at.speed[k]) at.speed[k].total = Math.min(n(at.speed[k].total), n(fx.speedCap));
      if (n(fx.missChance) > n(at.missChance)) at.missChance = at.magicMissChance = n(fx.missChance);
    }
    if (at.traits.outlined) {
      const other = buffs.reduce((m, b) => Math.max(m, imageConcealment(n(b.fx.images)), b.key === "blink" ? 50 : 0), 0);
      at.combat.concealment = other;
    }
  },

  afterSpellcasting(actor, system) {
    if (!eligible(actor)) return;
    const summary = system.spellcasting?.summary || [];
    const sp = specialization(system);
    if (sp) {
      const row = wizardRow({ system });
      if (row) {
        addSpecialistSlots(row);
        const combined = summary.find((r) => r.key === "combined");
        if (combined) addSpecialistSlots(combined);
      }
    }
    const total = n(system.spellcasting?.arcaneSpellFailureTotal);
    if (total > 0) {
      const casters = summary.filter((r) => r.key !== "combined" && /arcane|invocation/i.test(`${r.type} ${r.preparation}`));
      if (casters.some(ignoresLightArmor)) {
        const light = Math.min(total, lightArmorAsf(actor));
        if (light > 0) {
          if (casters.every(ignoresLightArmor)) system.spellcasting.arcaneSpellFailureTotal = total - light;
          else system.spellcasting.lightArmorAsf = light;
        }
      }
    } else if (system.spellcasting?.lightArmorAsf) system.spellcasting.lightArmorAsf = 0;
  },

  attackContext(actor, system, ctx) {
    if (buffsOf(actor).some((b) => b.fx.noAct)) ctx.cannotAttack = true;
  },

  afterWeapon(actor, system, item) {
    const s = item?.system;
    const d = s?.derived;
    if (!d?.attackBonuses?.length || on(s.breathWeapon) || on(s.spellLike)) return;
    const natural = on(s.natural) || s.weaponType === "natural";
    if (buffsOf(actor).some((b) => b.fx.haste) && !d.gearSpeed && !on(s.offHand) && !natural) {
      setAttacks(d, [d.attackBonuses[0], ...d.attackBonuses]);
      d.gearSpeed = true;
      d.notes?.push("Haste: extra attack");
    }
    const form = item.flags?.["cts-dnd-35"]?.magicForm;
    if (form) {
      if (n(form.count) > 1 && d.attackBonuses.length === 1) setAttacks(d, Array(Math.min(8, n(form.count))).fill(d.attackBonuses[0]));
      if (form.extra?.formula) d.extraDamage = [...(d.extraDamage || []), { ...form.extra, label: item.name }];
    }
    if (!Array.isArray(s.statuses) || !s.statuses.length) return;
    for (const st of normalizeItemStatuses(s.statuses)) {
      if (st.source !== "spell") continue;
      const c = st.choice;
      const label = st.spellName || st.label;
      const extra = (row) => { d.extraDamage = [...(d.extraDamage || []), { label, ...row }]; };
      const align = (a) => { d.bypass = [...new Set([...(d.bypass || []), a])]; d.alignment ||= a; d.magic = true; };
      if (st.enhancement) { d.magic = true; d.bypass = [...new Set([...(d.bypass || []), "magic"])]; }
      if (c === "holy") { extra({ formula: "2d6", type: "", vs: "evil" }); align("good"); }
      else if (c === "flaming") extra({ formula: "1d6", type: "fire" });
      else if (c === "blessed") align("good");
      else if (c === "corrupted") align("evil");
      else if (["good", "evil", "lawful", "chaotic"].includes(c)) align(c);
      else if (c === "disruption") d.onHit = [...(d.onHit || []), { kind: "magic-slay", vs: "undead", save: "will", dc: 14, label }];
      else if (c === "shillelagh") {
        const swap = (f) => String(f || "").replace(/1d[46]/, "2d6").replace(/1d8/, "3d6");
        for (const k of ["baseDamageFormula", "damageFormulaNoSneak", "damageFormula", "damageFormulaSingle"]) if (d[k]) d[k] = swap(d[k]);
      }
      d.notes?.push(st.enhancement ? `${label} +${st.enhancement}` : label);
    }
  },

  afterSpell(actor, system, item) {
    const s = item?.system;
    const d = s?.derived;
    if (!d) return;
    const sp = specialization(system);
    if (sp && /^wizard\b/i.test(String(d.className || "")) && sp.prohibited.includes(normalizeSchool(s.school))) d.forbiddenSchool = true;
    if (!d.saveAbility && !d.sla) {
      const meta = spellMeta(item);
      if (meta.known && meta.save) {
        d.saveAbility = saveAbilityFromText(meta.save);
        if (d.saveAbility && /\bhalf\b/i.test(meta.save)) d.halfOnSave = true;
      }
    }
  },
};
