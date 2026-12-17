import test from "node:test";
import assert from "node:assert/strict";
import {
  formatSourceLabel,
  getSystemItemPacks,
  getCompendiumItemIndex,
  getCompendiumItemDocuments,
} from "../module/helpers/compendium-packs.mjs";

function makePack({ collection, type = "Item", packageType = "system", packageName = "cts-dnd-35", system = "cts-dnd-35", visible = true, docs = [] }) {
  let getDocumentsCalls = 0;
  return {
    collection,
    documentName: type,
    visible,
    metadata: { type, packageType, packageName, system },
    get getDocumentsCalls() {
      return getDocumentsCalls;
    },
    async getIndex() {
      return docs.map((d) => ({ _id: d._id, name: d.name, type: d.type, uuid: d.uuid }));
    },
    async getDocuments(query = {}) {
      getDocumentsCalls++;
      return query?.type ? docs.filter((d) => d.type === query.type) : docs.slice();
    },
  };
}

test("getSystemItemPacks orders preferred -> system -> module -> world and filters foreign/hidden/Actor packs", () => {
  const srdSpells = makePack({ collection: "cts-dnd-35.srd-spells" });
  const srdPowers = makePack({ collection: "cts-dnd-35.srd-powers" });
  const modSpells = makePack({ collection: "cts-dnd-35-local-hl.hl-spells", packageType: "module", packageName: "cts-dnd-35-local-hl" });
  const worldSpells = makePack({ collection: "world.homebrew", packageType: "world", packageName: "world", system: "" });
  const hiddenMod = makePack({ collection: "cts-dnd-35-local-hl.secret", packageType: "module", packageName: "cts-dnd-35-local-hl", visible: false });
  const foreignMod = makePack({ collection: "dnd5e.spells", packageType: "module", packageName: "dnd5e", system: "dnd5e" });
  const actorPack = makePack({ collection: "cts-dnd-35.srd-monsters", type: "Actor" });

  const ordered = getSystemItemPacks(
    [worldSpells, foreignMod, modSpells, actorPack, srdPowers, hiddenMod, srdSpells],
    { preferredIds: ["cts-dnd-35.srd-spells"] }
  );

  assert.deepEqual(
    ordered.map((p) => p.collection),
    [
      "world.homebrew",
      "cts-dnd-35-local-hl.hl-spells",
      "cts-dnd-35.srd-spells",
      "cts-dnd-35.srd-powers",
    ]
  );
});

test("getCompendiumItemIndex deduplicates by normalized name preferring preferredIds and builds fallback UUIDs", async () => {
  const srd = makePack({
    collection: "cts-dnd-35.srd-spells",
    docs: [{ _id: "srd1", name: "Fireball", type: "spell" }],
  });
  const mod = makePack({
    collection: "cts-dnd-35-local-hl.hl-spells",
    packageType: "module",
    packageName: "cts-dnd-35-local-hl",
    docs: [
      { _id: "mod1", name: " fireball ", type: "spell" },
      { _id: "mod2", name: "Orb of Fire", type: "spell" },
      { _id: "mod3", name: "Not A Spell", type: "feat" },
    ],
  });

  const rows = await getCompendiumItemIndex([mod, srd], {
    itemType: "spell",
    preferredIds: ["cts-dnd-35.srd-spells"],
  });

  assert.equal(rows.length, 2);
  assert.equal(rows[0].entry._id, "mod1");
  assert.equal(rows[0].uuid, "Compendium.cts-dnd-35-local-hl.hl-spells.Item.mod1");
  assert.equal(rows[1].entry.name, "Orb of Fire");
  assert.equal(rows[1].uuid, "Compendium.cts-dnd-35-local-hl.hl-spells.Item.mod2");
});

test("getCompendiumItemDocuments skips hydrating packs with no matching itemType", async () => {
  const features = makePack({
    collection: "cts-dnd-35-local-hl.hl-features",
    packageType: "module",
    packageName: "cts-dnd-35-local-hl",
    docs: [{ _id: "f1", name: "Some Feature", type: "feature" }],
  });
  const srdClasses = makePack({
    collection: "cts-dnd-35.srd-classes",
    docs: [{ _id: "c1", name: "Fighter", type: "class", uuid: "u-fighter" }],
  });
  const modClasses = makePack({
    collection: "cts-dnd-35-local-hl.hl-classes",
    packageType: "module",
    packageName: "cts-dnd-35-local-hl",
    docs: [
      { _id: "c2", name: "Fighter", type: "class", uuid: "u-fighter-mod" },
      { _id: "c3", name: "Wu Jen", type: "class", uuid: "u-wujen" },
    ],
  });

  const docs = await getCompendiumItemDocuments([features, modClasses, srdClasses], {
    itemType: "class",
    preferredIds: ["cts-dnd-35.srd-classes"],
  });

  assert.equal(features.getDocumentsCalls, 0);
  assert.deepEqual(
    docs.map((d) => d.uuid),
    ["u-fighter-mod", "u-wujen"]
  );
});

test("formatSourceLabel cleans Hero Lab and SRD book labels", () => {
  assert.equal(formatSourceLabel("3.5 - Complete Arcane"), "Complete Arcane");
  assert.equal(formatSourceLabel("3.0 - Arms and Equipment Guide"), "Arms and Equipment Guide");
  assert.equal(formatSourceLabel("3.5 - Spell Compendium Spells"), "Spell Compendium");
  assert.equal(formatSourceLabel("FR - Races of Faerun"), "FR: Races of Faerun");
  assert.equal(formatSourceLabel("DL - Dragons of Krynn"), "DL: Dragons of Krynn");
  assert.equal(formatSourceLabel("", { uuid: "Compendium.cts-dnd-35.srd-classes.Item.abc" }), "SRD 3.5");
  assert.equal(formatSourceLabel(""), "");
});
