import assert from "node:assert/strict";
import {
  evaluateFeatPrerequisites,
  getSkillPointCost,
  getSkillRankCap,
  getSkillRankDrop,
  getSkillRankStep,
  hasAbleLearnerFeat,
  normalizeSkillRanks,
  skillRankBonus,
} from "../module/helpers/progression-rules.mjs";
import { OGL_SUPPLEMENT_FEATS } from "../module/helpers/supplement-feats.mjs";

assert.equal(skillRankBonus(0.5), 0);
assert.equal(skillRankBonus(1.5), 1);
assert.equal(skillRankBonus(2), 2);
assert.equal(normalizeSkillRanks(1.4), 1.5);
assert.equal(normalizeSkillRanks(-2), 0);

assert.equal(getSkillRankCap(1, false), 2);
assert.equal(getSkillRankCap(2, false), 2.5);
assert.equal(getSkillRankCap(2, true), 5);

assert.equal(getSkillRankStep(true, 0, 4), 1);
assert.equal(getSkillRankStep(false, 0, 2), 0.5);
assert.equal(getSkillRankStep(false, 2, 2.5), 0.5);
assert.equal(getSkillRankStep(false, 2.5, 2.5), 0);
assert.equal(getSkillRankStep(false, 0, 2.5, { ableLearner: true }), 1);
assert.equal(getSkillRankStep(false, 2, 2.5, { ableLearner: true }), 0.5);
assert.equal(getSkillRankStep(false, 0, 2.5, { crossClassCost1: true }), 1);
assert.equal(getSkillRankStep(false, 2, 2.5, { crossClassCost1: true }), 0);

assert.equal(getSkillRankDrop(false, 2.5), 0.5);
assert.equal(getSkillRankDrop(false, 2, { ableLearner: true }), 1);
assert.equal(getSkillRankDrop(false, 2.5, { ableLearner: true }), 0.5);
assert.equal(getSkillRankDrop(true, 3), 1);

assert.equal(getSkillPointCost(false, 2.5), 5);
assert.equal(getSkillPointCost(true, 2.5), 2.5);
assert.equal(getSkillPointCost(false, 0.5, { ableLearner: true }), 1);
assert.equal(getSkillPointCost(false, 2, { ableLearner: true }), 2);

assert.equal(hasAbleLearnerFeat(["Able Learner"]), true);
assert.equal(hasAbleLearnerFeat(["Alertness"]), false);
assert.equal(OGL_SUPPLEMENT_FEATS.some((feat) => feat.name === "Able Learner"), true);

const ableLearnerPrereq = OGL_SUPPLEMENT_FEATS.find((feat) => feat.name === "Able Learner").prerequisites;
assert.equal(evaluateFeatPrerequisites({
  prereqText: ableLearnerPrereq,
  abilities: {},
  bab: 0,
  totalLevel: 1,
  featName: "Able Learner",
  actor: { system: { details: { race: "Human" } } },
}).ok, true);
assert.equal(evaluateFeatPrerequisites({
  prereqText: ableLearnerPrereq,
  abilities: {},
  bab: 1,
  totalLevel: 2,
  featName: "Able Learner",
  actor: { system: { details: { race: "Human" } } },
}).ok, false);

console.log("skill-ranks tests passed");
