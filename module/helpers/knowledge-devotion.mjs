/**
 * Knowledge Devotion (Complete Champion) helpers.
 * Pure rules stay free of Foundry globals so they can be unit-tested.
 */

import { CTSDND35 } from "./config.mjs";
import { skillRankBonus } from "./progression-rules.mjs";

export const KNOWLEDGE_DEVOTION_FLAG = "knowledgeDevotion";

export const KNOWLEDGE_SKILL_KEYS = Object.freeze([
  "kar", "kdu", "ken", "kps", "kge", "khi", "klo", "kna", "kno", "kpl", "kre",
]);

const TYPE_TO_KNOWLEDGE = Object.freeze({
  aberration: "kdu",
  animal: "kna",
  construct: "kar",
  dragon: "kar",
  elemental: "kpl",
  fey: "kna",
  giant: "kna",
  humanoid: "klo",
  "magical beast": "kar",
  "monstrous humanoid": "kna",
  ooze: "kdu",
  outsider: "kpl",
  plant: "kna",
  undead: "kre",
  vermin: "kna",
});

const CREATURE_TYPES_LONGEST_FIRST = Object.freeze(
  Object.keys(TYPE_TO_KNOWLEDGE).sort((a, b) => b.length - a.length),
);

export function isKnowledgeDevotionFeat(item) {
  return item?.type === "feat" && /^knowledge devotion$/i.test(String(item.name || "").trim());
}

export function actorHasKnowledgeDevotion(actor) {
  return [...(actor?.items || [])].some((item) => isKnowledgeDevotionFeat(item));
}

export function knowledgeDevotionFeat(actor) {
  return [...(actor?.items || [])].find((item) => isKnowledgeDevotionFeat(item)) || null;
}

export function knowledgeSkillChoices() {
  return KNOWLEDGE_SKILL_KEYS
    .filter((key) => CTSDND35.skills[key])
    .map((key) => ({ key, label: CTSDND35.skills[key].label }));
}

export function normalizeKnowledgeSkillKey(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (KNOWLEDGE_SKILL_KEYS.includes(raw)) return raw;
  for (const key of KNOWLEDGE_SKILL_KEYS) {
    const label = String(CTSDND35.skills[key]?.label || "").toLowerCase();
    if (label === raw || label.replace(/^knowledge \(|\)$/g, "") === raw) return key;
  }
  return "";
}

export function knowledgeDevotionClassSkillKey(actor) {
  const feat = knowledgeDevotionFeat(actor);
  return normalizeKnowledgeSkillKey(feat?.system?.selection || feat?.selection || "");
}

/** Insight bonus from the Knowledge check result. 15 or lower still grants +1. */
export function knowledgeDevotionBonusFromCheck(total) {
  const n = Math.floor(Number(total) || 0);
  if (n >= 36) return 5;
  if (n >= 31) return 4;
  if (n >= 26) return 3;
  if (n >= 16) return 2;
  return 1;
}

export function creatureKnowledgeProfile(actorOrSystem = {}) {
  const system = actorOrSystem.system || actorOrSystem;
  let typeRaw = String(
    system.details?.creatureType || system.traits?.type || system.type || ""
  ).trim();
  if (!typeRaw && actorOrSystem.type === "character") typeRaw = "Humanoid";
  const subtypeRaw = String(
    system.details?.creatureSubtype || system.traits?.subtype || system.details?.humanoidSubtype || ""
  ).trim();
  const blob = `${typeRaw} ${subtypeRaw}`.toLowerCase();
  if (/\bhalf-?dragon\b/.test(blob) || /\bdragon\b/.test(blob)) {
    return { typeKey: "dragon", typeLabel: "Dragon", skillKey: "kar" };
  }
  const typeKey = normalizeCreatureType(typeRaw);
  return {
    typeKey,
    typeLabel: typeKey ? typeKey.replace(/\b\w/g, (ch) => ch.toUpperCase()) : "",
    skillKey: TYPE_TO_KNOWLEDGE[typeKey] || "",
  };
}

export function normalizeCreatureType(value) {
  const raw = String(value || "").toLowerCase().replace(/[_-]+/g, " ").trim();
  if (!raw) return "";
  if (TYPE_TO_KNOWLEDGE[raw]) return raw;
  for (const typeKey of CREATURE_TYPES_LONGEST_FIRST) {
    if (raw.includes(typeKey)) return typeKey;
  }
  return raw;
}

function bestLocalKnowledgeValue(actor, field) {
  const skills = actor?.system?.skills || {};
  let best = Number(skills?.klo?.[field]) || 0;
  for (const [key, skill] of Object.entries(skills)) {
    if (key === "klo" || !(key.startsWith("klo--") || skill?.parent === "klo")) continue;
    best = Math.max(best, Number(skill?.[field]) || 0);
  }
  return best;
}

export function knowledgeRanks(actor, skillKey) {
  const ranks = skillKey === "klo"
    ? bestLocalKnowledgeValue(actor, "ranks")
    : actor?.system?.skills?.[skillKey]?.ranks;
  return skillRankBonus(ranks);
}

export function knowledgeCheckBonus(actor, skillKey) {
  if (skillKey === "klo") return Math.floor(bestLocalKnowledgeValue(actor, "total"));
  return Math.floor(Number(actor?.system?.skills?.[skillKey]?.total) || 0);
}

export function currentKnowledgeDevotionScope() {
  const combatId = globalThis.game?.combat?.id;
  if (combatId) return `combat:${combatId}`;
  const sceneId = globalThis.canvas?.scene?.id || globalThis.game?.scenes?.current?.id || "none";
  return `scene:${sceneId}`;
}

export function readKnowledgeDevotionState(actor, scope = currentKnowledgeDevotionScope()) {
  const stored = actor?.getFlag?.("cts-dnd-35", KNOWLEDGE_DEVOTION_FLAG)
    || actor?.flags?.["cts-dnd-35"]?.[KNOWLEDGE_DEVOTION_FLAG]
    || {};
  if (stored.scope !== scope) return { scope, byType: {} };
  return { scope, byType: { ...(stored.byType || {}) } };
}

/**
 * Resolve the Knowledge Devotion bonus against a target.
 * Rolls the Knowledge check once per creature type for the current combat or scene.
 */
export async function resolveKnowledgeDevotion(attacker, target, { rolls = null } = {}) {
  if (!attacker || !target || !actorHasKnowledgeDevotion(attacker)) {
    return { bonus: 0, note: "", rolled: false };
  }
  const profile = creatureKnowledgeProfile(target);
  if (!profile.typeKey || !profile.skillKey) {
    return {
      bonus: 0,
      note: "Knowledge Devotion needs the target's creature type.",
      rolled: false,
    };
  }

  const scope = currentKnowledgeDevotionScope();
  const state = readKnowledgeDevotionState(attacker, scope);
  const prior = state.byType[profile.typeKey];
  if (prior) {
    const bonus = Math.max(0, Math.floor(Number(prior.bonus) || 0));
    return {
      bonus,
      note: bonus
        ? `Knowledge Devotion: +${bonus} insight vs ${profile.typeLabel}`
        : `Knowledge Devotion: no bonus vs ${profile.typeLabel}`,
      rolled: false,
      check: prior,
    };
  }

  const ranks = knowledgeRanks(attacker, profile.skillKey);
  const skillLabel = CTSDND35.skills[profile.skillKey]?.label || profile.skillKey;
  if (ranks < 1) {
    const entry = { skillKey: profile.skillKey, ranks, checkTotal: null, bonus: 0, reason: "untrained" };
    state.byType[profile.typeKey] = entry;
    await writeKnowledgeDevotionState(attacker, state);
    return {
      bonus: 0,
      note: `Knowledge Devotion: no ranks in ${skillLabel}, so no check vs ${profile.typeLabel}.`,
      rolled: false,
      check: entry,
    };
  }

  const skillBonus = knowledgeCheckBonus(attacker, profile.skillKey);
  const RollCls = globalThis.foundry?.dice?.Roll ?? globalThis.Roll;
  let checkTotal = skillBonus;
  let roll = null;
  if (RollCls) {
    const sign = skillBonus >= 0 ? "+" : "-";
    roll = new RollCls(`1d20 ${sign} ${Math.abs(skillBonus)}`);
    await roll.evaluate();
    checkTotal = roll.total;
    if (Array.isArray(rolls)) rolls.push(roll);
  }
  const bonus = knowledgeDevotionBonusFromCheck(checkTotal);
  const entry = { skillKey: profile.skillKey, ranks, checkTotal, bonus };
  state.byType[profile.typeKey] = entry;
  await writeKnowledgeDevotionState(attacker, state);

  const note = `Knowledge Devotion: ${skillLabel} ${checkTotal} vs ${profile.typeLabel} → +${bonus} insight on attacks and damage`;
  await postKnowledgeDevotionChat(attacker, note, roll);
  return { bonus, note, rolled: true, check: entry };
}

async function writeKnowledgeDevotionState(actor, state) {
  if (!actor?.setFlag) return;
  if (!actor.isOwner && !globalThis.game?.user?.isGM) return;
  try {
    await actor.setFlag("cts-dnd-35", KNOWLEDGE_DEVOTION_FLAG, state);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to store Knowledge Devotion check", err);
  }
}

/** Stored insight bonus for the current combat, or 0 if the check has not been made yet. */
export function peekKnowledgeDevotionBonus(attacker, target) {
  if (!attacker || !target || !actorHasKnowledgeDevotion(attacker)) return 0;
  const profile = creatureKnowledgeProfile(target);
  if (!profile.typeKey) return 0;
  const state = readKnowledgeDevotionState(attacker);
  return Math.max(0, Math.floor(Number(state.byType[profile.typeKey]?.bonus) || 0));
}

async function postKnowledgeDevotionChat(actor, note, roll) {
  const ChatMessageDoc = globalThis.foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  if (!ChatMessageDoc?.create) return;
  const speaker = ChatMessageDoc.getSpeaker?.({ actor }) ?? {};
  await ChatMessageDoc.create({
    speaker,
    content: `<p>${note}</p>`,
    rolls: roll ? [roll] : [],
  });
}

export async function clearKnowledgeDevotionChecks(actor) {
  if (!actor?.unsetFlag) return;
  if (!actor.getFlag?.("cts-dnd-35", KNOWLEDGE_DEVOTION_FLAG)) return;
  await actor.unsetFlag("cts-dnd-35", KNOWLEDGE_DEVOTION_FLAG);
}

export async function promptKnowledgeDevotionClassSkill(current = "") {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  const choices = knowledgeSkillChoices();
  const selected = normalizeKnowledgeSkillKey(current) || "kar";
  const options = choices
    .map((row) => `<option value="${row.key}" ${row.key === selected ? "selected" : ""}>${row.label}</option>`)
    .join("");
  const content = `<p>Knowledge Devotion makes one Knowledge skill a class skill.</p><label>Knowledge skill <select name="skill">${options}</select></label>`;
  if (DialogV2?.prompt) {
    return DialogV2.prompt({
      window: { title: "Knowledge Devotion" },
      content,
      ok: {
        label: "Choose",
        callback: (_event, button) => normalizeKnowledgeSkillKey(button.form?.elements?.skill?.value),
      },
    });
  }
  const DialogCls = globalThis.Dialog;
  if (!DialogCls) return selected;
  return new Promise((resolve) => {
    new DialogCls({
      title: "Knowledge Devotion",
      content,
      buttons: {
        ok: {
          label: "Choose",
          callback: (html) => resolve(normalizeKnowledgeSkillKey(html.find("[name=skill]").val())),
        },
      },
      default: "ok",
      close: () => resolve(""),
    }).render(true);
  });
}

export function registerKnowledgeDevotionHooks() {
  const HooksRef = globalThis.Hooks;
  if (!HooksRef?.on) return;
  HooksRef.on("createItem", async (item, _options, userId) => {
    if (globalThis.game?.user?.id !== userId) return;
    if (!isKnowledgeDevotionFeat(item) || !item.isEmbedded) return;
    if (normalizeKnowledgeSkillKey(item.system?.selection)) return;
    const choice = await promptKnowledgeDevotionClassSkill();
    if (choice) await item.update({ "system.selection": choice });
  });
  HooksRef.on("deleteCombat", async (combat) => {
    for (const combatant of combat?.combatants || []) {
      if (combatant?.actor) await clearKnowledgeDevotionChecks(combatant.actor);
    }
  });
}
