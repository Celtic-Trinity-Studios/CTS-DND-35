/**
 * Pure 3.5e SRD NPC Services helpers & catalog.
 *
 * Services are stored as standard `type: "equipment"` items with
 * `system.equipmentType = "service"` and optional `system.service` metadata,
 * so they work directly inside existing merchant NPC inventories, compendiums,
 * and drag-and-drop workflows.
 *
 * Zero Foundry globals so everything can be unit-tested directly with Node.
 */

export const SERVICE_EFFECT_TYPES = Object.freeze({
  none: "None (record / chat only)",
  heal: "Heal HP (roll formula)",
  healFull: "Heal to Full HP & Clear Conditions",
  removeCondition: "Remove Specific Conditions",
  restoration: "Restoration (Negative Levels / Ability / Fatigue)",
  raiseDead: "Raise Dead (revive at min HP, −1 level)",
  resurrection: "Resurrection (revive at full HP, −1 level)",
  trueResurrection: "True Resurrection (revive at full HP, no loss)",
  identify: "Identify Item",
});

/**
 * Return true if an item is configured as an NPC service.
 * @param {object} item
 * @returns {boolean}
 */
export function isServiceItem(item) {
  if (!item || item.type !== "equipment") return false;
  return String(item.system?.equipmentType || "").trim().toLowerCase() === "service";
}

/**
 * Return true if a service item has unlimited availability (does not decrement merchant stock).
 * Services default to unlimited unless explicitly set to `false`.
 * @param {object} item
 * @returns {boolean}
 */
export function isUnlimitedService(item) {
  if (!isServiceItem(item)) return false;
  const raw = item.system?.service?.unlimited;
  if (raw === false || raw === "false") return false;
  return true;
}

/**
 * Standard 3.5e SRD temple & NPC services.
 * Spellcasting prices follow SRD: Caster Level × Spell Level × 10 gp
 * (plus costly material components, and XP cost × 5 gp).
 */
export const SRD_NPC_SERVICES = Object.freeze([
  {
    key: "cure-light-wounds",
    name: "Service: Cure Light Wounds",
    img: "icons/magic/life/heart-cross-green.svg",
    price: 10,
    casterLevel: 1,
    effect: "heal",
    healFormula: "1d8+1",
    description: "<p>A 1st-level cleric casts <em>cure light wounds</em> (CL 1). Restores <strong>1d8+1</strong> hit points.</p><p><em>SRD pricing:</em> CL 1 × Spell Level 1 × 10 gp = 10 gp.</p>",
  },
  {
    key: "cure-moderate-wounds",
    name: "Service: Cure Moderate Wounds",
    img: "icons/magic/life/heart-cross-green.svg",
    price: 60,
    casterLevel: 3,
    effect: "heal",
    healFormula: "2d8+3",
    description: "<p>A 3rd-level cleric casts <em>cure moderate wounds</em> (CL 3). Restores <strong>2d8+3</strong> hit points.</p><p><em>SRD pricing:</em> CL 3 × Spell Level 2 × 10 gp = 60 gp.</p>",
  },
  {
    key: "cure-serious-wounds",
    name: "Service: Cure Serious Wounds",
    img: "icons/magic/life/heart-cross-green.svg",
    price: 150,
    casterLevel: 5,
    effect: "heal",
    healFormula: "3d8+5",
    description: "<p>A 5th-level cleric casts <em>cure serious wounds</em> (CL 5). Restores <strong>3d8+5</strong> hit points.</p><p><em>SRD pricing:</em> CL 5 × Spell Level 3 × 10 gp = 150 gp.</p>",
  },
  {
    key: "cure-critical-wounds",
    name: "Service: Cure Critical Wounds",
    img: "icons/magic/life/heart-cross-green.svg",
    price: 280,
    casterLevel: 7,
    effect: "heal",
    healFormula: "4d8+7",
    description: "<p>A 7th-level cleric casts <em>cure critical wounds</em> (CL 7). Restores <strong>4d8+7</strong> hit points.</p><p><em>SRD pricing:</em> CL 7 × Spell Level 4 × 10 gp = 280 gp.</p>",
  },
  {
    key: "heal",
    name: "Service: Heal",
    img: "icons/magic/life/cross-beam-green.svg",
    price: 660,
    casterLevel: 11,
    effect: "healFull",
    healFormula: "110",
    conditions: ["blinded", "confused", "dazed", "dazzled", "deafened", "exhausted", "fatigued", "nauseated", "sickened", "stunned"],
    description: "<p>An 11th-level cleric casts <em>heal</em> (CL 11). Restores up to 110 hit points (up to max HP), clears nonlethal damage, and ends ability damage, blinded, confused, dazed, dazzled, deafened, diseased, exhausted, fatigued, feeblemind, insanity, nauseated, sickened, stunned, and poisoned conditions.</p><p><em>SRD pricing:</em> CL 11 × Spell Level 6 × 10 gp = 660 gp.</p>",
  },
  {
    key: "lesser-restoration",
    name: "Service: Lesser Restoration",
    img: "icons/magic/life/heart-glowing-red.svg",
    price: 60,
    casterLevel: 3,
    effect: "restoration",
    clearNegativeLevels: 0,
    conditions: ["fatigued"],
    description: "<p>A 3rd-level cleric casts <em>lesser restoration</em> (CL 3). Dispels magical penalties on an ability score or cures 1d4 temporary ability damage, and removes fatigue (or reduces exhaustion to fatigue).</p><p><em>SRD pricing:</em> CL 3 × Spell Level 2 × 10 gp = 60 gp.</p>",
  },
  {
    key: "restoration",
    name: "Service: Restoration",
    img: "icons/magic/life/heart-glowing-red.svg",
    price: 380,
    casterLevel: 7,
    effect: "restoration",
    clearNegativeLevels: 1,
    conditions: ["fatigued", "exhausted"],
    description: "<p>A 7th-level cleric casts <em>restoration</em> (CL 7). Cures all temporary ability damage, restores all points permanently drained from a single ability score, dispels all negative levels (or restores 1 drained level within 1 day/level), and eliminates fatigue and exhaustion.</p><p><em>SRD pricing:</em> CL 7 × Spell Level 4 × 10 gp (280 gp) + 100 gp diamond dust = 380 gp.</p>",
  },
  {
    key: "greater-restoration",
    name: "Service: Greater Restoration",
    img: "icons/magic/life/heart-glowing-red.svg",
    price: 3410,
    casterLevel: 13,
    effect: "restoration",
    clearNegativeLevels: 99,
    conditions: ["fatigued", "exhausted"],
    description: "<p>A 13th-level cleric casts <em>greater restoration</em> (CL 13). Dispels all negative levels and restores drained levels, ability drain, ability damage, insanity, confusion, and fatigue/exhaustion.</p><p><em>SRD pricing:</em> CL 13 × Spell Level 7 × 10 gp (910 gp) + 500 XP × 5 gp (2,500 gp) = 3,410 gp.</p>",
  },
  {
    key: "remove-disease",
    name: "Service: Remove Disease",
    img: "icons/magic/life/heart-cross-blue.svg",
    price: 150,
    casterLevel: 5,
    effect: "removeCondition",
    conditions: ["sickened", "nauseated"],
    description: "<p>A 5th-level cleric casts <em>remove disease</em> (CL 5). Cures all diseases affecting the subject.</p><p><em>SRD pricing:</em> CL 5 × Spell Level 3 × 10 gp = 150 gp.</p>",
  },
  {
    key: "neutralize-poison",
    name: "Service: Neutralize Poison",
    img: "icons/magic/life/heart-cross-blue.svg",
    price: 280,
    casterLevel: 7,
    effect: "removeCondition",
    conditions: ["sickened", "nauseated"],
    description: "<p>A 7th-level cleric casts <em>neutralize poison</em> (CL 7). Detoxifies any sort of venom in the subject's body.</p><p><em>SRD pricing:</em> CL 7 × Spell Level 4 × 10 gp = 280 gp.</p>",
  },
  {
    key: "remove-curse",
    name: "Service: Remove Curse",
    img: "icons/magic/holy/barrier-shield-winged-blue.svg",
    price: 150,
    casterLevel: 5,
    effect: "removeCondition",
    conditions: [],
    description: "<p>A 5th-level cleric casts <em>remove curse</em> (CL 5). Instantaneously removes all curses on an object or person.</p><p><em>SRD pricing:</em> CL 5 × Spell Level 3 × 10 gp = 150 gp.</p>",
  },
  {
    key: "remove-blindness-deafness",
    name: "Service: Remove Blindness/Deafness",
    img: "icons/magic/life/heart-cross-blue.svg",
    price: 150,
    casterLevel: 5,
    effect: "removeCondition",
    conditions: ["blinded", "deafened"],
    description: "<p>A 5th-level cleric casts <em>remove blindness/deafness</em> (CL 5). Cures blindness or deafness (whether normal or magical).</p><p><em>SRD pricing:</em> CL 5 × Spell Level 3 × 10 gp = 150 gp.</p>",
  },
  {
    key: "remove-paralysis",
    name: "Service: Remove Paralysis",
    img: "icons/magic/life/heart-cross-blue.svg",
    price: 60,
    casterLevel: 3,
    effect: "removeCondition",
    conditions: ["paralyzed"],
    description: "<p>A 3rd-level cleric casts <em>remove paralysis</em> (CL 3). Frees a creature from paralysis, hold, or slow effects.</p><p><em>SRD pricing:</em> CL 3 × Spell Level 2 × 10 gp = 60 gp.</p>",
  },
  {
    key: "break-enchantment",
    name: "Service: Break Enchantment",
    img: "icons/magic/holy/barrier-shield-winged-blue.svg",
    price: 450,
    casterLevel: 9,
    effect: "removeCondition",
    conditions: ["charmed", "confused", "paralyzed", "petrified", "slowed"],
    description: "<p>A 9th-level cleric casts <em>break enchantment</em> (CL 9). Frees the victim from enchantments, transmutations, and curses.</p><p><em>SRD pricing:</em> CL 9 × Spell Level 5 × 10 gp = 450 gp.</p>",
  },
  {
    key: "stone-to-flesh",
    name: "Service: Stone to Flesh",
    img: "icons/magic/holy/barrier-shield-winged-blue.svg",
    price: 660,
    casterLevel: 11,
    effect: "removeCondition",
    conditions: ["petrified"],
    description: "<p>An 11th-level wizard or cleric casts <em>stone to flesh</em> (CL 11). Restores a petrified creature to its normal state.</p><p><em>SRD pricing:</em> CL 11 × Spell Level 6 × 10 gp = 660 gp.</p>",
  },
  {
    key: "regenerate",
    name: "Service: Regenerate",
    img: "icons/magic/life/cross-beam-green.svg",
    price: 910,
    casterLevel: 13,
    effect: "heal",
    healFormula: "4d8+13",
    description: "<p>A 13th-level cleric casts <em>regenerate</em> (CL 13). Severed body members grow back, and the subject is cured of <strong>4d8+13</strong> hit points of damage and all exhaustion/fatigue/nonlethal damage.</p><p><em>SRD pricing:</em> CL 13 × Spell Level 7 × 10 gp = 910 gp.</p>",
  },
  {
    key: "raise-dead",
    name: "Service: Raise Dead",
    img: "icons/magic/holy/angel-winged-humanoid-blue.svg",
    price: 5450,
    casterLevel: 9,
    effect: "raiseDead",
    description: "<p>A 9th-level cleric casts <em>raise dead</em> (CL 9). Restores life to a deceased creature (dead no more than 9 days). The subject returns with hit points equal to its Hit Dice (min 1) and loses 1 level (or 2 points of Constitution if 1st level).</p><p><em>SRD pricing:</em> CL 9 × Spell Level 5 × 10 gp (450 gp) + 5,000 gp diamond = 5,450 gp.</p>",
  },
  {
    key: "resurrection",
    name: "Service: Resurrection",
    img: "icons/magic/holy/angel-winged-humanoid-blue.svg",
    price: 10910,
    casterLevel: 13,
    effect: "resurrection",
    description: "<p>A 13th-level cleric casts <em>resurrection</em> (CL 13). Restores life and full hit points/vigor to a deceased creature (dead no more than 130 years). The subject loses 1 level (or 2 points of Constitution if 1st level).</p><p><em>SRD pricing:</em> CL 13 × Spell Level 7 × 10 gp (910 gp) + 10,000 gp diamond = 10,910 gp.</p>",
  },
  {
    key: "true-resurrection",
    name: "Service: True Resurrection",
    img: "icons/magic/holy/angel-winged-humanoid-blue.svg",
    price: 26530,
    casterLevel: 17,
    effect: "trueResurrection",
    description: "<p>A 17th-level cleric casts <em>true resurrection</em> (CL 17). Restores life and full hit points/vigor to a deceased creature (dead no more than 170 years) with <strong>no level or Constitution loss</strong>. No remains are required.</p><p><em>SRD pricing:</em> CL 17 × Spell Level 9 × 10 gp (1,530 gp) + 25,000 gp diamonds = 26,530 gp.</p>",
  },
  {
    key: "identify",
    name: "Service: Identify",
    img: "icons/magic/perception/eye-ringed-glow-angry-teal.svg",
    price: 110,
    casterLevel: 1,
    effect: "identify",
    description: "<p>A 1st-level wizard or bard casts <em>identify</em> (CL 1). Determines all magic properties of a single magic item, including activation method and remaining charges.</p><p><em>SRD pricing:</em> CL 1 × Spell Level 1 × 10 gp (10 gp) + 100 gp pearl = 110 gp.</p>",
  },
]);

/**
 * Build a Foundry Item data object for an `SRD_NPC_SERVICES` preset.
 * @param {object} preset
 * @returns {object}
 */
export function buildServiceItemData(preset) {
  return {
    name: preset.name,
    type: "equipment",
    img: preset.img || "icons/svg/aura.svg",
    system: {
      description: preset.description || "",
      source: preset.source || "SRD 3.5",
      equipmentType: "service",
      equipped: false,
      slot: "",
      quantity: 1,
      weight: 0,
      price: Number(preset.price) || 0,
      identified: true,
      service: {
        unlimited: preset.unlimited !== false,
        effect: preset.effect || "none",
        casterLevel: Number(preset.casterLevel) || 1,
        healFormula: preset.healFormula || "",
        conditions: Array.isArray(preset.conditions) ? [...preset.conditions] : [],
        clearNegativeLevels: Number(preset.clearNegativeLevels) || 0,
      },
    },
  };
}

/**
 * Compute actor update fields and a human-readable summary when an NPC renders a service to a buyer.
 * @param {object} serviceItem
 * @param {object} targetActor
 * @param {{ rolledHeal?: number|null, quantity?: number }} [options]
 * @returns {{ updates: Record<string, any>, summary: string, effect: string }}
 */
export function computeServiceActorUpdate(serviceItem, targetActor, { rolledHeal = null, quantity = 1 } = {}) {
  const svc = serviceItem?.system?.service || {};
  const effect = String(svc.effect || "none").trim();
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const updates = {};
  const notes = [];

  const hp = targetActor?.system?.attributes?.hp || {};
  const curHp = Number(hp.value) || 0;
  const maxHp = Math.max(1, Number(hp.max) || 0);
  const nonlethal = Math.max(0, Number(hp.nonlethal) || 0);
  const conds = targetActor?.system?.details?.status?.conditions || {};

  const clearCond = (key) => {
    if (conds[key]) {
      updates[`system.details.status.conditions.${key}`] = false;
      return true;
    }
    return false;
  };

  if (effect === "heal") {
    const amount = Math.max(0, Math.floor(Number(rolledHeal) || 0)) * (rolledHeal !== null ? 1 : qty);
    if (amount > 0) {
      const nextHp = Math.min(maxHp, curHp + amount);
      const gained = Math.max(0, nextHp - curHp);
      updates["system.attributes.hp.value"] = nextHp;
      if (nonlethal > 0) {
        updates["system.attributes.hp.nonlethal"] = Math.max(0, nonlethal - amount);
      }
      notes.push(`Restored <strong>${gained} HP</strong> (${curHp} → ${nextHp}${amount > gained ? `, rolled ${amount}` : ""}).`);
    } else {
      notes.push("Healing service performed.");
    }
  } else if (effect === "healFull") {
    const cap = Math.max(0, Math.floor(Number(svc.healFormula) || maxHp)) * qty;
    const nextHp = Math.min(maxHp, curHp + cap);
    const gained = Math.max(0, nextHp - curHp);
    updates["system.attributes.hp.value"] = nextHp;
    if (nonlethal > 0) updates["system.attributes.hp.nonlethal"] = 0;
    notes.push(`Restored <strong>${gained} HP</strong> (${curHp} → ${nextHp}).`);
    const list = Array.isArray(svc.conditions) && svc.conditions.length
      ? svc.conditions
      : ["blinded", "confused", "dazed", "dazzled", "deafened", "exhausted", "fatigued", "nauseated", "sickened", "stunned"];
    const cleared = list.filter(clearCond);
    if (cleared.length) notes.push(`Cleared: ${cleared.join(", ")}.`);
  } else if (effect === "removeCondition") {
    const list = Array.isArray(svc.conditions)
      ? svc.conditions
      : String(svc.conditions || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const cleared = list.filter(clearCond);
    if (cleared.length) notes.push(`Cleared: ${cleared.join(", ")}.`);
    else notes.push("Service completed (no matching tracked conditions were active).");
  } else if (effect === "restoration") {
    const list = Array.isArray(svc.conditions) ? svc.conditions : ["fatigued"];
    const cleared = list.filter(clearCond);
    if (cleared.length) notes.push(`Cleared: ${cleared.join(", ")}.`);
    const nlToClear = Math.max(0, Math.floor(Number(svc.clearNegativeLevels) || 0)) * qty;
    const curNl = Math.max(0, Math.floor(Number(targetActor?.system?.attributes?.negativeLevels ?? targetActor?.system?.details?.negativeLevels) || 0));
    if (nlToClear > 0 && curNl > 0) {
      const nextNl = Math.max(0, curNl - nlToClear);
      updates["system.attributes.negativeLevels"] = nextNl;
      notes.push(`Removed ${curNl - nextNl} negative level(s).`);
    }
    if (!notes.length) notes.push("Restoration completed (check any ability score damage/drain on the sheet).");
  } else if (effect === "raiseDead" || effect === "resurrection" || effect === "trueResurrection") {
    for (const k of ["dead", "dying", "unconscious", "disabled"]) {
      updates[`system.details.status.conditions.${k}`] = false;
    }
    updates["system.attributes.hp.nonlethal"] = 0;
    const charLevel = Math.max(1, Math.floor(Number(targetActor?.system?.details?.level?.value) || 1));
    if (effect === "raiseDead") {
      const revivedHp = Math.min(maxHp, Math.max(1, charLevel));
      updates["system.attributes.hp.value"] = revivedHp;
      notes.push(`Returned to life with <strong>${revivedHp} HP</strong>. <em>Reminder: loses 1 level (or 2 Con if 1st level).</em>`);
    } else if (effect === "resurrection") {
      updates["system.attributes.hp.value"] = maxHp;
      notes.push(`Returned to life at full <strong>${maxHp} HP</strong>. <em>Reminder: loses 1 level (or 2 Con if 1st level).</em>`);
    } else {
      updates["system.attributes.hp.value"] = maxHp;
      notes.push(`Returned to life at full <strong>${maxHp} HP</strong> with <strong>no level or Constitution loss</strong>.`);
    }
  } else if (effect === "identify") {
    notes.push("Magic item properties identified (GM may mark the chosen item as Identified).");
  } else {
    notes.push(`${serviceItem?.name || "Service"} rendered.`);
  }

  return {
    updates,
    summary: notes.join(" "),
    effect,
  };
}
