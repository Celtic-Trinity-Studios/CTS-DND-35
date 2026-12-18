import assert from "node:assert/strict";
import {
  MONSTER_KNOWLEDGE_MODES,
  SYSTEM_ID,
  computeUpdatedKnownMonsters,
  getDisplayNameForUser,
  getMonsterKey,
  getMonsterKnowledgeMode,
  isBasicMonster,
  isMonsterKnown,
  isSubjectToMonsterKnowledge,
  normalizeMonsterKey,
  parseExtraBasicMonstersSetting,
  stripMonsterSizeSuffix,
} from "../module/helpers/monster-knowledge.mjs";
import { computeTokenCreationDefaultsPatch } from "../module/hooks/token-combat.mjs";

const gm = { id: "gm1", isGM: true };
const makePlayer = (id, known = []) => ({
  id,
  isGM: false,
  flags: { [SYSTEM_ID]: { knownMonsters: known } },
  getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  },
});

const makeNpc = (name, { type = "Magical Beast", cr = "4", disposition = -1, mode = null, hasPlayerOwner = false, ownership = {} } = {}) => ({
  id: `actor-${name.toLowerCase().replace(/\s+/g, "-")}`,
  name,
  type: "npc",
  hasPlayerOwner,
  ownership,
  prototypeToken: { name, disposition },
  system: { traits: { type }, details: { cr } },
  flags: mode ? { [SYSTEM_ID]: { monsterKnowledgeMode: mode } } : {},
  getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  },
});

// --- normalizeMonsterKey & stripMonsterSizeSuffix ---
{
  assert.equal(normalizeMonsterKey("  Owlbear  "), "owlbear");
  assert.equal(normalizeMonsterKey("Goblin #2"), "goblin");
  assert.equal(normalizeMonsterKey("Goblin (3)"), "goblin");
  assert.equal(normalizeMonsterKey("Dire Rat 2"), "dire rat");
  assert.equal(normalizeMonsterKey("Monstrous Spider, Small #1"), "monstrous spider, small");
  assert.equal(normalizeMonsterKey(""), "");

  assert.equal(stripMonsterSizeSuffix("monstrous spider, small"), "monstrous spider");
  assert.equal(stripMonsterSizeSuffix("viper, tiny"), "viper");
  assert.equal(stripMonsterSizeSuffix("giant ant, worker"), "giant ant");
  assert.equal(stripMonsterSizeSuffix("owlbear"), "owlbear");
}

// --- getMonsterKey ---
{
  assert.equal(getMonsterKey("Beholder (2)"), "beholder");
  const base = makeNpc("Owlbear");
  const numberedToken = { name: "Owlbear #3", baseActor: base, actor: { ...base, name: "Owlbear #3" } };
  assert.equal(getMonsterKey(numberedToken.actor, { token: numberedToken }), "owlbear");
  assert.equal(getMonsterKey({ name: "Gelatinous Cube 1" }), "gelatinous cube");
}

// --- isBasicMonster ---
{
  // Curated staples
  assert.equal(isBasicMonster(makeNpc("Goblin", { type: "Humanoid", cr: "1/3" })), true);
  assert.equal(isBasicMonster(makeNpc("Kobold", { type: "Humanoid", cr: "1/4" })), true);
  assert.equal(isBasicMonster(makeNpc("Orc", { type: "Humanoid", cr: "1/2" })), true);
  assert.equal(isBasicMonster(makeNpc("Skeleton", { type: "Undead", cr: "1/3" })), true);
  assert.equal(isBasicMonster(makeNpc("Zombie", { type: "Undead", cr: "1/2" })), true);
  assert.equal(isBasicMonster(makeNpc("Human Warrior Skeleton", { type: "Undead", cr: "1/3" })), true);
  assert.equal(isBasicMonster(makeNpc("Wolf", { type: "Animal", cr: "1" })), true);
  assert.equal(isBasicMonster(makeNpc("Dire Rat", { type: "Animal", cr: "1/3" })), true);
  assert.equal(isBasicMonster(makeNpc("Monstrous Spider, Small", { type: "Vermin", cr: "1/2" })), true);
  assert.equal(isBasicMonster(makeNpc("Giant Ant, Worker", { type: "Vermin", cr: "1" })), true);

  // Low-CR generic animal/vermin/humanoid by type & CR
  assert.equal(isBasicMonster(makeNpc("Cave Squirrel", { type: "Animal", cr: "1/8" })), true);
  assert.equal(isBasicMonster(makeNpc("Dust Mite", { type: "Vermin", cr: "1/4" })), true);
  assert.equal(isBasicMonster(makeNpc("Mirefolk", { type: "Humanoid", cr: "1/2" })), true);

  // Non-basic monsters
  assert.equal(isBasicMonster(makeNpc("Owlbear", { type: "Magical Beast", cr: "4" })), false);
  assert.equal(isBasicMonster(makeNpc("Beholder", { type: "Aberration", cr: "13" })), false);
  assert.equal(isBasicMonster(makeNpc("Red Dragon, Wyrmling", { type: "Dragon", cr: "4" })), false);
  assert.equal(isBasicMonster(makeNpc("Ghoul", { type: "Undead", cr: "1" })), false);
  assert.equal(isBasicMonster(makeNpc("Cloud Giant Skeleton", { type: "Undead", cr: "7" })), false);
  assert.equal(isBasicMonster(makeNpc("Troll", { type: "Giant", cr: "5" })), false);
  assert.equal(isBasicMonster(makeNpc("Bugbear", { type: "Humanoid", cr: "2" })), false);
  assert.equal(isBasicMonster(makeNpc("Tyrannosaurus", { type: "Animal", cr: "8" })), false);

  // Extra basic monsters list
  const extras = parseExtraBasicMonstersSetting("Owlbear, Gelatinous Cube\nMimic");
  assert.equal(isBasicMonster(makeNpc("Owlbear"), { extraBasicNames: extras }), true);
  assert.equal(isBasicMonster(makeNpc("Gelatinous Cube"), { extraBasicNames: extras }), true);
  assert.equal(isBasicMonster(makeNpc("Beholder"), { extraBasicNames: extras }), false);
}

// --- isSubjectToMonsterKnowledge & modes ---
{
  const pc = { id: "pc1", name: "Tordek", type: "character" };
  assert.equal(isSubjectToMonsterKnowledge(pc), false);

  const companion = makeNpc("Dire Wolf", { hasPlayerOwner: true });
  assert.equal(isSubjectToMonsterKnowledge(companion), false);

  const merchant = makeNpc("Blacksmith", { disposition: 1 });
  assert.equal(isSubjectToMonsterKnowledge(merchant), false);

  const disguised = makeNpc("Mysterious Stranger", { disposition: 1, mode: MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN });
  assert.equal(isSubjectToMonsterKnowledge(disguised), true);

  const revealedBoss = makeNpc("Lich King", { disposition: -1, mode: MONSTER_KNOWLEDGE_MODES.KNOWN });
  assert.equal(isSubjectToMonsterKnowledge(revealedBoss), false);

  const hostile = makeNpc("Owlbear", { disposition: -1 });
  assert.equal(isSubjectToMonsterKnowledge(hostile), true);

  // Token-level override takes precedence over actor-level override
  const tokenOverride = { flags: { [SYSTEM_ID]: { monsterKnowledgeMode: MONSTER_KNOWLEDGE_MODES.KNOWN } } };
  assert.equal(getMonsterKnowledgeMode(disguised, tokenOverride), MONSTER_KNOWLEDGE_MODES.KNOWN);
}

// --- Per-player isMonsterKnown & getDisplayNameForUser ---
{
  const alice = makePlayer("p1", ["owlbear"]);
  const bob = makePlayer("p2", []);
  const owlbear = makeNpc("Owlbear");
  const owlbearToken = { name: "Owlbear #2", disposition: -1, baseActor: owlbear };
  const goblin = makeNpc("Goblin", { type: "Humanoid", cr: "1/3" });
  const disguisedGoblin = makeNpc("Goblin", {
    type: "Humanoid",
    cr: "1/3",
    mode: MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN,
  });

  // GM always sees real name
  assert.equal(isMonsterKnown(owlbear, gm, { token: owlbearToken }), true);
  assert.equal(getDisplayNameForUser(owlbear, gm, { token: owlbearToken }), "Owlbear #2");

  // Alice learned Owlbear; Bob did not
  assert.equal(isMonsterKnown(owlbear, alice, { token: owlbearToken }), true);
  assert.equal(getDisplayNameForUser(owlbear, alice, { token: owlbearToken }), "Owlbear #2");
  assert.equal(isMonsterKnown(owlbear, bob, { token: owlbearToken }), false);
  assert.equal(getDisplayNameForUser(owlbear, bob, { token: owlbearToken }), "Unknown");

  // Basic monster is known by both
  assert.equal(getDisplayNameForUser(goblin, alice), "Goblin");
  assert.equal(getDisplayNameForUser(goblin, bob), "Goblin");

  // Basic monster with requireLearn is hidden until learned
  assert.equal(getDisplayNameForUser(disguisedGoblin, bob), "Unknown");
  const goblinScholar = makePlayer("p3", ["goblin"]);
  assert.equal(getDisplayNameForUser(disguisedGoblin, goblinScholar), "Goblin");

  // Feature toggle disabled reveals all
  assert.equal(getDisplayNameForUser(owlbear, bob, { token: owlbearToken, enabled: false }), "Owlbear #2");

  // Owner always sees real name
  const owned = makeNpc("Manticore", { ownership: { p2: 3 } });
  assert.equal(getDisplayNameForUser(owned, bob), "Manticore");
}

// --- computeUpdatedKnownMonsters ---
{
  const r1 = computeUpdatedKnownMonsters([], "Owlbear #1", true);
  assert.equal(r1.changed, true);
  assert.deepEqual(r1.list, ["owlbear"]);

  const r2 = computeUpdatedKnownMonsters(r1.list, "owlbear", true);
  assert.equal(r2.changed, false);

  const r3 = computeUpdatedKnownMonsters(r1.list, "Beholder", true);
  assert.equal(r3.changed, true);
  assert.deepEqual(r3.list, ["beholder", "owlbear"]);

  const r4 = computeUpdatedKnownMonsters(r3.list, "Owlbear", false);
  assert.equal(r4.changed, true);
  assert.deepEqual(r4.list, ["beholder"]);

  const r5 = computeUpdatedKnownMonsters(r4.list, "Missing", false);
  assert.equal(r5.changed, false);
}

// --- computeTokenCreationDefaultsPatch includes displayName: 50 ---
{
  const npc = makeNpc("Goblin", { type: "Humanoid", cr: "1/3" });
  const patch = computeTokenCreationDefaultsPatch({ displayBars: 0, displayName: 0 }, npc);
  assert.equal(patch.displayBars, 50);
  assert.equal(patch.displayName, 50);

  // Preserves explicit non-NONE displayName (e.g. HOVER = 30)
  const patchHover = computeTokenCreationDefaultsPatch({ displayBars: 50, displayName: 30, bar1: { attribute: "attributes.hp" } }, npc);
  assert.equal(patchHover.displayName, undefined);
}

console.log("monster-knowledge tests passed");
