import assert from "node:assert/strict";
import { CTSDND35 } from "../module/helpers/config.mjs";
import {
  actorHasKnowledgeDevotion,
  creatureKnowledgeProfile,
  knowledgeDevotionBonusFromCheck,
  knowledgeDevotionClassSkillKey,
  knowledgeRanks,
  normalizeKnowledgeSkillKey,
  peekKnowledgeDevotionBonus,
  readKnowledgeDevotionState,
} from "../module/helpers/knowledge-devotion.mjs";
import { evaluateFeatPrerequisites } from "../module/helpers/progression-rules.mjs";
import { OGL_SUPPLEMENT_FEATS } from "../module/helpers/supplement-feats.mjs";

assert.equal(knowledgeDevotionBonusFromCheck(8), 1);
assert.equal(knowledgeDevotionBonusFromCheck(15), 1);
assert.equal(knowledgeDevotionBonusFromCheck(16), 2);
assert.equal(knowledgeDevotionBonusFromCheck(25), 2);
assert.equal(knowledgeDevotionBonusFromCheck(26), 3);
assert.equal(knowledgeDevotionBonusFromCheck(30), 3);
assert.equal(knowledgeDevotionBonusFromCheck(31), 4);
assert.equal(knowledgeDevotionBonusFromCheck(35), 4);
assert.equal(knowledgeDevotionBonusFromCheck(36), 5);

assert.equal(creatureKnowledgeProfile({ system: { traits: { type: "Undead" } } }).skillKey, "kre");
assert.equal(creatureKnowledgeProfile({ system: { traits: { type: "Aberration" } } }).skillKey, "kdu");
assert.equal(creatureKnowledgeProfile({ system: { traits: { type: "Construct" } } }).skillKey, "kar");
assert.equal(creatureKnowledgeProfile({ system: { traits: { type: "Outsider" } } }).skillKey, "kpl");
assert.equal(creatureKnowledgeProfile({ system: { details: { creatureType: "Humanoid" } } }).skillKey, "klo");
assert.equal(creatureKnowledgeProfile({ system: { traits: { type: "Monstrous Humanoid" } } }).typeKey, "monstrous humanoid");
assert.equal(creatureKnowledgeProfile({ system: { traits: { type: "Monstrous Humanoid" } } }).skillKey, "kna");
assert.equal(creatureKnowledgeProfile({ type: "character", system: { details: {} } }).skillKey, "klo");

const halfDragon = creatureKnowledgeProfile({
  system: { details: { creatureType: "Humanoid", creatureSubtype: "Half-Dragon" } },
});
assert.equal(halfDragon.typeKey, "dragon");
assert.equal(halfDragon.skillKey, "kar");

assert.equal(normalizeKnowledgeSkillKey("kar"), "kar");
assert.equal(normalizeKnowledgeSkillKey("Knowledge (Arcana)"), "kar");
assert.equal(normalizeKnowledgeSkillKey("arcana"), "kar");

const devotionActor = {
  items: [{ type: "feat", name: "Knowledge Devotion", system: { selection: "Knowledge (Religion)" } }],
  system: { skills: { kre: { ranks: 5, total: 9 }, kar: { ranks: 0.5, total: 2 } } },
  flags: {},
  getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  },
};
assert.equal(actorHasKnowledgeDevotion(devotionActor), true);
assert.equal(knowledgeDevotionClassSkillKey(devotionActor), "kre");
assert.equal(knowledgeRanks(devotionActor, "kar"), 0);
assert.equal(knowledgeRanks(devotionActor, "kre"), 5);
assert.equal(knowledgeRanks({
  system: { skills: { klo: { ranks: 1 }, "klo--thesk": { ranks: 5, parent: "klo", specialty: "Thesk" } } },
}, "klo"), 5);

const stored = {
  ...devotionActor,
  flags: {
    "cts-dnd-35": {
      knowledgeDevotion: {
        scope: "scene:none",
        byType: { undead: { bonus: 3 } },
      },
    },
  },
};
assert.equal(readKnowledgeDevotionState(stored).byType.undead.bonus, 3);
assert.equal(peekKnowledgeDevotionBonus(stored, { system: { traits: { type: "Undead" } } }), 3);
assert.equal(peekKnowledgeDevotionBonus(stored, { system: { traits: { type: "Dragon" } } }), 0);

const feat = OGL_SUPPLEMENT_FEATS.find((entry) => entry.name === "Knowledge Devotion");
assert.ok(feat, "Knowledge Devotion should be a system supplement feat");
assert.equal(feat.prerequisites, "Knowledge (any) 5 ranks");

const qualified = evaluateFeatPrerequisites({
  prereqText: feat.prerequisites,
  abilities: {},
  bab: 2,
  totalLevel: 3,
  featName: "Knowledge Devotion",
  featType: feat.featType,
  skillCatalog: CTSDND35.skills,
  actor: { system: { skills: { kna: { ranks: 5 } } } },
});
assert.equal(qualified.ok, true, qualified.reasons.join("; "));

const short = evaluateFeatPrerequisites({
  prereqText: feat.prerequisites,
  abilities: {},
  bab: 2,
  totalLevel: 3,
  featName: "Knowledge Devotion",
  featType: feat.featType,
  skillCatalog: CTSDND35.skills,
  actor: { system: { skills: { kna: { ranks: 4 } } } },
});
assert.equal(short.ok, false);

console.log("knowledge-devotion tests passed");
