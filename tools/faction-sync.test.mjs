import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  findWorldMasterFaction,
  getFactionSourceUuids,
  resolveEffectiveFaction,
} from "../module/utils/faction-groups.mjs";
import {
  adjustedGearPrice,
  computeGearPricePercentTotal,
} from "../module/utils/trade-modifiers.mjs";
import {
  actorHasFaction,
  addActorToFaction,
  collectAllWorldAndTokenActors,
  embeddedFactionMatchesMaster,
  propagateFactionSnapshotToAllActors,
  redrawOpenFactionSheets,
  removeActorFromFaction,
} from "../module/utils/faction-propagation.mjs";

function makeItem({
  id = "i1",
  uuid = `Item.${id}`,
  name = "Party",
  type = "faction",
  img = "icons/svg/star.svg",
  gearPct = 0,
  description = "",
  sourceId = undefined,
  duplicateSource = undefined,
  compendiumSource = undefined,
  parent = null,
} = {}) {
  const flags = { core: {} };
  if (sourceId !== undefined) flags.core.sourceId = sourceId;
  if (duplicateSource !== undefined) flags.core.duplicateSource = duplicateSource;
  const item = {
    id,
    _id: id,
    uuid,
    name,
    type,
    img,
    parent,
    flags,
    _stats: compendiumSource !== undefined ? { compendiumSource } : {},
    system: { gearPct, description },
    updates: [],
    getFlag(scope, key) {
      return this.flags?.[scope]?.[key];
    },
    async update(patch) {
      this.updates.push(patch);
      if ("name" in patch) this.name = patch.name;
      if ("img" in patch) this.img = patch.img;
      if ("system" in patch) this.system = { ...this.system, ...patch.system };
      return this;
    },
  };
  return item;
}

function makeActor({ id = "a1", uuid = `Actor.${id}`, name = "Hero", items = [], groups = "" } = {}) {
  const actor = {
    id,
    uuid,
    name,
    isOwner: true,
    items: [],
    system: { details: { groups, race: "" } },
    embeddedUpdates: [],
    actorUpdates: [],
    async updateEmbeddedDocuments(docName, batch) {
      this.embeddedUpdates.push({ docName, batch });
      for (const patch of batch) {
        const it = this.items.find((x) => x.id === patch._id);
        if (!it) continue;
        if ("name" in patch) it.name = patch.name;
        if ("img" in patch) it.img = patch.img;
        if ("system" in patch) it.system = { ...it.system, ...patch.system };
      }
    },
    async update(patch) {
      this.actorUpdates.push(patch);
      if ("system.details.groups" in patch) {
        this.system.details.groups = patch["system.details.groups"];
      }
    },
  };
  for (const it of items) {
    it.parent = actor;
    actor.items.push(it);
  }
  return actor;
}

// --- findWorldMasterFaction & resolveEffectiveFaction ---
{
  const worldParty = makeItem({ id: "wParty", uuid: "Item.wParty", name: "Party", gearPct: -10 });
  const worldGuild = makeItem({ id: "wGuild", uuid: "Item.wGuild", name: "Merchants Guild", gearPct: -5 });
  const worldItems = [worldParty, worldGuild];

  // Stale embedded copy with sourceId resolves live gearPct (-10)
  const embedBySrc = makeItem({ id: "e1", uuid: "Actor.a1.Item.e1", name: "Party", gearPct: 0, sourceId: "Item.wParty" });
  assert.equal(findWorldMasterFaction(embedBySrc, worldItems), worldParty);
  assert.equal(resolveEffectiveFaction(embedBySrc, worldItems).gearPct, -10);

  // Even after world faction is renamed, sourceId keeps the link alive
  worldParty.name = "Heroes of the Realm";
  const resolvedRenamed = resolveEffectiveFaction(embedBySrc, worldItems);
  assert.equal(resolvedRenamed.name, "Heroes of the Realm");
  assert.equal(resolvedRenamed.gearPct, -10);
  worldParty.name = "Party";

  // duplicateSource and compendiumSource also match
  const embedDup = makeItem({ id: "e2", name: "Old", duplicateSource: "Item.wGuild" });
  assert.equal(findWorldMasterFaction(embedDup, worldItems), worldGuild);
  const embedComp = makeItem({ id: "e3", name: "Old", compendiumSource: "Item.wGuild" });
  assert.equal(findWorldMasterFaction(embedComp, worldItems), worldGuild);

  // Case-insensitive name fallback when no sourceId is set
  const embedByName = makeItem({ id: "e4", name: "  party  ", gearPct: 0 });
  assert.equal(findWorldMasterFaction(embedByName, worldItems), worldParty);

  // Plain toObject() snapshot (no getFlag method) works
  const plainSnapshot = {
    _id: "e5",
    type: "faction",
    name: "Party",
    img: "",
    flags: { core: { sourceId: "Item.wParty" } },
    system: { gearPct: 0 },
  };
  assert.deepEqual(getFactionSourceUuids(plainSnapshot), ["Item.wParty"]);
  assert.equal(resolveEffectiveFaction(plainSnapshot, worldItems).gearPct, -10);

  // Unmatched embedded faction falls back to its own gearPct
  const custom = makeItem({ id: "e6", name: "Lone Wolf", gearPct: 15 });
  assert.equal(findWorldMasterFaction(custom, worldItems), null);
  assert.equal(resolveEffectiveFaction(custom, worldItems).gearPct, 15);
}

// --- computeGearPricePercentTotal & adjustedGearPrice (live lookup) ---
{
  const worldParty = makeItem({ id: "wParty", uuid: "Item.wParty", name: "Party", gearPct: 0 });
  const prevGame = globalThis.game;
  globalThis.game = { items: [worldParty], user: { isGM: true } };
  try {
    const tokenBuyer = makeActor({
      id: "tok1",
      uuid: "Scene.s1.Token.t1.Actor.tok1",
      name: "Kyril Stormbrow",
      items: [makeItem({ id: "e1", uuid: "Scene.s1.Token.t1.Actor.tok1.Item.e1", name: "Party", gearPct: 0, sourceId: "Item.wParty" })],
    });
    const seller = makeActor({ id: "m1", name: "Shopkeep" });

    assert.equal(computeGearPricePercentTotal(tokenBuyer, seller), 0);
    assert.equal(adjustedGearPrice(100, tokenBuyer, seller), 100);

    // Quest reward updates ONLY the world faction item; buyer's embedded copy is still 0%
    worldParty.system.gearPct = -10;
    assert.equal(computeGearPricePercentTotal(tokenBuyer, seller), -10);
    assert.equal(adjustedGearPrice(100, tokenBuyer, seller), 90);
  } finally {
    globalThis.game = prevGame;
  }
}

// --- collectAllWorldAndTokenActors ---
{
  const worldActor = makeActor({ id: "a1", uuid: "Actor.a1" });
  const unlinkedActor = makeActor({ id: "t1", uuid: "Scene.s1.Token.t1.Actor.a2" });
  const offSceneUnlinked = makeActor({ id: "t2", uuid: "Scene.s2.Token.t2.Actor.a3" });
  const scenes = [
    {
      tokens: [
        { actorLink: true, actor: worldActor },
        { actorLink: false, actor: unlinkedActor },
      ],
    },
    {
      tokens: [{ actorLink: false, actor: offSceneUnlinked }],
    },
  ];
  const canvasTokens = [
    { document: { actorLink: false }, actor: unlinkedActor },
    { document: { actorLink: true }, actor: worldActor },
  ];
  const collected = collectAllWorldAndTokenActors({ actors: [worldActor], scenes, canvasTokens });
  assert.deepEqual(
    collected.map((a) => a.uuid),
    ["Actor.a1", "Scene.s1.Token.t1.Actor.a2", "Scene.s2.Token.t2.Actor.a3"]
  );
}

// --- embeddedFactionMatchesMaster ---
{
  const worldParty = makeItem({ id: "wParty", uuid: "Item.wParty", name: "Heroes" });
  const embedLinked = makeItem({ id: "e1", uuid: "Actor.a1.Item.e1", name: "Party", sourceId: "Item.wParty" });
  const embedPeer = makeItem({ id: "e2", uuid: "Actor.a2.Item.e2", name: "OldName", sourceId: "Item.wParty" });
  const embedNameOnly = makeItem({ id: "e3", uuid: "Actor.a3.Item.e3", name: "Party" });

  assert.equal(embeddedFactionMatchesMaster(worldParty, worldParty), false);
  assert.equal(embeddedFactionMatchesMaster(embedLinked, worldParty, "Heroes", "Party"), true);
  assert.equal(embeddedFactionMatchesMaster(embedPeer, embedLinked), true);
  assert.equal(embeddedFactionMatchesMaster(embedNameOnly, worldParty, "Heroes", "Party"), true);
  assert.equal(embeddedFactionMatchesMaster(embedNameOnly, worldParty, "Heroes", "Other"), false);
}

// --- propagateFactionSnapshotToAllActors ---
{
  const worldParty = makeItem({ id: "wParty", uuid: "Item.wParty", name: "Party", gearPct: -10 });
  const worldActor = makeActor({
    id: "a1",
    uuid: "Actor.a1",
    items: [makeItem({ id: "e1", uuid: "Actor.a1.Item.e1", name: "Party", gearPct: 0, sourceId: "Item.wParty" })],
  });
  const tokenActor = makeActor({
    id: "tok1",
    uuid: "Scene.s1.Token.t1.Actor.a2",
    items: [makeItem({ id: "e2", uuid: "Scene.s1.Token.t1.Actor.a2.Item.e2", name: "Party", gearPct: 0, sourceId: "Item.wParty" })],
  });
  const alreadySyncedActor = makeActor({
    id: "a3",
    uuid: "Actor.a3",
    items: [makeItem({ id: "e3", uuid: "Actor.a3.Item.e3", name: "Party", gearPct: -10, sourceId: "Item.wParty" })],
  });

  const prevGame = globalThis.game;
  globalThis.game = {
    user: { isGM: true },
    items: [worldParty],
    actors: [worldActor, alreadySyncedActor],
    scenes: [{ tokens: [{ actorLink: false, actor: tokenActor }] }],
  };
  try {
    const res = await propagateFactionSnapshotToAllActors(
      worldParty,
      { name: "Party", img: worldParty.img, system: { gearPct: -10, description: "" } },
      { skipMasterUpdate: true }
    );
    assert.equal(res.embeddedUpdated, 2);
    assert.equal(res.actorsTotal, 3);
    assert.equal(worldParty.updates.length, 0);
    assert.equal(worldActor.items[0].system.gearPct, -10);
    assert.equal(tokenActor.items[0].system.gearPct, -10);
    assert.equal(alreadySyncedActor.embeddedUpdates.length, 0);
    assert.equal(worldActor.system.details.groups, "Party");
    assert.equal(tokenActor.system.details.groups, "Party");

    // Editing an embedded copy updates the canonical world faction AND other actors (including rename)
    tokenActor.items[0].name = "Vanguard";
    tokenActor.items[0].system.gearPct = -20;
    const res2 = await propagateFactionSnapshotToAllActors(
      tokenActor.items[0],
      { name: "Vanguard", img: worldParty.img, system: { gearPct: -20, description: "" } },
      { skipMasterUpdate: true, previousName: "Party" }
    );
    assert.equal(worldParty.name, "Vanguard");
    assert.equal(worldParty.system.gearPct, -20);
    assert.equal(worldActor.items[0].name, "Vanguard");
    assert.equal(worldActor.items[0].system.gearPct, -20);
    assert.equal(alreadySyncedActor.items[0].name, "Vanguard");
    assert.equal(alreadySyncedActor.items[0].system.gearPct, -20);
    assert.equal(res2.embeddedUpdated, 2);
  } finally {
    globalThis.game = prevGame;
  }
}

// --- redrawOpenFactionSheets ---
{
  const renders = [];
  class CTSDND35ActorSheet {
    constructor(label, rendered = true) {
      this.label = label;
      this.rendered = rendered;
    }
    async render(force) {
      renders.push({ label: this.label, force });
    }
  }
  class MerchantApp {
    constructor(label, rendered = true) {
      this.label = label;
      this.rendered = rendered;
    }
    async render(force) {
      renders.push({ label: this.label, force });
    }
  }
  class UnrelatedApp {
    constructor() {
      this.rendered = true;
    }
    async render() {
      renders.push({ label: "unrelated" });
    }
  }

  const prevUi = globalThis.ui;
  class CTSDND35ItemSheet {
    constructor(label, itemType, rendered = true) {
      this.label = label;
      this.item = { type: itemType };
      this.rendered = rendered;
    }
    async render(force) {
      renders.push({ label: this.label, force });
    }
  }
  globalThis.ui = {
    windows: {
      1: new CTSDND35ActorSheet("world-actor", true),
      2: new CTSDND35ActorSheet("token-actor", true),
      3: new CTSDND35ActorSheet("closed-actor", false),
      4: new MerchantApp("shop", true),
      5: new CTSDND35ItemSheet("faction-sheet", "faction", true),
      6: new CTSDND35ItemSheet("weapon-sheet", "weapon", true),
      7: new UnrelatedApp(),
    },
  };
  try {
    const count = await redrawOpenFactionSheets();
    assert.equal(count, 2);
    assert.deepEqual(renders, [
      { label: "world-actor", force: false },
      { label: "token-actor", force: false },
      { label: "shop", force: false },
      { label: "faction-sheet", force: false },
    ]);
  } finally {
    globalThis.ui = prevUi;
  }
}

// --- actorHasFaction, addActorToFaction, removeActorFromFaction ---
{
  let seq = 1;
  const worldParty = makeItem({ id: "wParty", uuid: "Item.wParty", name: "Party", gearPct: -10 });
  worldParty.toObject = () => ({
    _id: worldParty.id,
    name: worldParty.name,
    type: "faction",
    img: worldParty.img,
    flags: { core: {} },
    system: { ...worldParty.system },
  });

  const makeEditableActor = (id) => {
    const actor = makeActor({ id, uuid: `Actor.${id}` });
    actor.createEmbeddedDocuments = async (_docName, docs) => {
      for (const d of docs) {
        const created = makeItem({
          id: `emb${seq++}`,
          uuid: `${actor.uuid}.Item.emb${seq}`,
          name: d.name,
          type: d.type,
          img: d.img,
          gearPct: d.system?.gearPct ?? 0,
          sourceId: d.flags?.core?.sourceId,
          parent: actor,
        });
        actor.items.push(created);
      }
    };
    actor.deleteEmbeddedDocuments = async (_docName, ids) => {
      actor.items = actor.items.filter((i) => !ids.includes(i.id));
    };
    return actor;
  };

  const pc = makeEditableActor("pc1");
  const pc2 = makeEditableActor("pc2");
  const worldItems = [worldParty];

  assert.equal(actorHasFaction(pc, worldParty, { worldItems }), false);
  const addRes1 = await addActorToFaction(pc, worldParty, { worldItems });
  assert.equal(addRes1.added, true);
  assert.equal(pc.items.length, 1);
  assert.equal(pc.items[0].flags.core.sourceId, "Item.wParty");
  assert.equal(actorHasFaction(pc, worldParty, { worldItems }), true);

  // Duplicate add is a no-op
  const addResDup = await addActorToFaction(pc, worldParty, { worldItems });
  assert.equal(addResDup.added, false);
  assert.equal(pc.items.length, 1);

  // Adding from an embedded copy links to the canonical world faction UUID
  const addFromEmbed = await addActorToFaction(pc2, pc.items[0], { worldItems });
  assert.equal(addFromEmbed.added, true);
  assert.equal(pc2.items[0].flags.core.sourceId, "Item.wParty");

  // Removing removes the matching embedded item
  const remRes = await removeActorFromFaction(pc, worldParty, { worldItems });
  assert.equal(remRes.removed, 1);
  assert.equal(actorHasFaction(pc, worldParty, { worldItems }), false);
  assert.equal((await removeActorFromFaction(pc, worldParty, { worldItems })).removed, 0);

  // Faction membership has no party-size cap
  const crowd = Array.from({ length: 9 }, (_, index) => makeEditableActor(`crowd${index + 1}`));
  for (const actor of crowd) {
    const added = await addActorToFaction(actor, worldParty, { worldItems });
    assert.equal(added.added, true);
    assert.equal(actorHasFaction(actor, worldParty, { worldItems }), true);
  }
}

{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const itemSheet = fs.readFileSync(path.join(rootDir, "module/sheets/item-sheet.mjs"), "utf8");
  const actorSheet = fs.readFileSync(path.join(rootDir, "module/sheets/actor-sheet.mjs"), "utf8");
  assert.match(itemSheet, /cts-faction-member-select/);
  assert.match(itemSheet, /_onChangeInput/);
  assert.match(actorSheet, /cts-faction-add-select/);
}

console.log("faction-sync.test.mjs: all assertions passed");
