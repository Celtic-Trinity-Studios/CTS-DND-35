import assert from "node:assert/strict";
import {
  getQuestGiverSettings,
  isActorQuestGiver,
  normalizeQuestList,
  questWithStatus,
  shouldOpenQuestOnTokenClick,
} from "../module/utils/quest-giver.mjs";

const quests = normalizeQuestList({
  1: { title: "Second", rewardGp: "12", status: "accepted", acceptedBy: "Vic" },
  0: { id: "rats", title: "Cellar Rats", summary: "Clear the cellar.", rewardGp: 15 },
});

assert.equal(quests.length, 2);
assert.equal(quests[0].id, "rats");
assert.equal(quests[0].status, "available");
assert.equal(quests[1].rewardGp, 12);
assert.equal(quests[1].acceptedBy, "Vic");

const giver = {
  type: "npc",
  isOwner: false,
  system: { questGiver: { enabled: true, quests }, merchant: { enabled: false } },
};
assert.equal(isActorQuestGiver(giver), true);
assert.equal(isActorQuestGiver({ type: "character", system: giver.system }), false);
assert.equal(getQuestGiverSettings({ system: {} }).enabled, false);

assert.equal(shouldOpenQuestOnTokenClick({ actor: giver }, { isGM: false }), true);
assert.equal(shouldOpenQuestOnTokenClick({ actor: giver }, { isGM: true }), false);
assert.equal(
  shouldOpenQuestOnTokenClick(
    { actor: { ...giver, system: { ...giver.system, merchant: { enabled: true } } } },
    { isGM: false },
  ),
  false,
);

const done = questWithStatus(quests[0], "completed", "Billy");
assert.equal(done.status, "completed");
assert.equal(done.acceptedBy, "Billy");
assert.equal(questWithStatus(done, "available").acceptedBy, "");

console.log("quest-giver tests passed");
