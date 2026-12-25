/**
 * Familiars, animal companions, and summoned creatures.
 */

export const SRD_FAMILIARS = Object.freeze([
  { key: "bat", name: "Bat", benefit: "+3 Listen" },
  { key: "cat", name: "Cat", benefit: "+3 Move Silently" },
  { key: "hawk", name: "Hawk", benefit: "+3 Spot in bright light" },
  { key: "lizard", name: "Lizard", benefit: "+3 Climb" },
  { key: "owl", name: "Owl", benefit: "+3 Spot in shadows" },
  { key: "rat", name: "Rat", benefit: "+2 Fortitude" },
  { key: "raven", name: "Raven", benefit: "Speaks one language" },
  { key: "snake", name: "Tiny viper", benefit: "+3 Bluff" },
  { key: "toad", name: "Toad", benefit: "+3 hit points" },
  { key: "weasel", name: "Weasel", benefit: "+2 Reflex" },
]);

export function familiarHp(masterHp) {
  return Math.max(1, Math.floor(Math.max(1, Number(masterHp) || 1) / 2));
}

export function companionHd(druidLevel) {
  const lvl = Math.max(1, Math.floor(Number(druidLevel) || 1));
  return Math.min(16, 2 + Math.floor((lvl - 1) / 3) * 2);
}

export function summonDurationRounds(casterLevel) {
  return Math.max(1, Math.floor(Number(casterLevel) || 1));
}

export function companionActorData({ name, masterUuid, kind = "familiar", hp = 2 } = {}) {
  return {
    name: name || "Companion",
    type: "npc",
    system: {
      attributes: { hp: { value: hp, max: hp } },
      details: { creatureType: "animal", companionKind: kind, masterUuid: masterUuid || "" },
    },
    flags: {
      "cts-dnd-35": { companion: { kind, masterUuid: masterUuid || "" } },
    },
  };
}
