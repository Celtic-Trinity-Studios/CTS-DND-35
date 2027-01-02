import assert from "node:assert/strict";
import {
  getNpcTalkHtml,
  isActorTalkable,
  shouldOpenTalkOnTokenClick,
} from "../module/utils/npc-talk.mjs";

const speaker = {
  type: "npc",
  isOwner: false,
  system: {
    details: { biography: "<p>She can confirm who stood which watch.</p>" },
    merchant: { enabled: false },
    questGiver: { enabled: false, quests: [] },
  },
};

assert.equal(getNpcTalkHtml(speaker).includes("watch"), true);
assert.equal(isActorTalkable(speaker), true);
assert.equal(isActorTalkable({ type: "character", system: speaker.system }), false);
assert.equal(shouldOpenTalkOnTokenClick({ actor: speaker, visible: true }, { isGM: false }), true);
assert.equal(shouldOpenTalkOnTokenClick({ actor: speaker, visible: true }, { isGM: true }), false);
assert.equal(
  shouldOpenTalkOnTokenClick(
    { actor: { ...speaker, system: { ...speaker.system, merchant: { enabled: true } } }, visible: true },
    { isGM: false },
  ),
  false,
);
assert.equal(
  shouldOpenTalkOnTokenClick(
    {
      actor: {
        ...speaker,
        system: {
          ...speaker.system,
          questGiver: { enabled: true, quests: [{ title: "Who Was Outside" }] },
        },
      },
      visible: true,
    },
    { isGM: false },
  ),
  false,
);

console.log("npc-talk tests passed");
