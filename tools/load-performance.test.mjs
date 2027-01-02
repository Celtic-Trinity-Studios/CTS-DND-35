import test from "node:test";
import assert from "node:assert/strict";
import { CTSDND35 } from "../module/helpers/config.mjs";
import { catalogSkillDefinition, characterSkillCatalog } from "../module/helpers/imported-skills.mjs";
import { getCompendiumItemDocuments } from "../module/helpers/compendium-packs.mjs";
import { buildSpecialClassState, deferImportedSoulmelds, findSoulmeld } from "../module/helpers/special-classes.mjs";

function makePack(docs) {
  const loaded = [];
  return {
    loaded,
    collection: "world.test-features",
    documentName: "Item",
    visible: true,
    metadata: { type: "Item", packageType: "world", packageName: "world" },
    async getIndex() {
      return docs.map(({ _id, name, type, system }) => ({ _id, name, type, system: { featureType: system.featureType } }));
    },
    async getDocuments({ _id__in }) {
      loaded.push(..._id__in);
      return docs.filter((d) => _id__in.includes(d._id));
    },
    async getDocument(id) {
      loaded.push(id);
      return docs.find((d) => d._id === id);
    },
  };
}

const feature = (id, name, featureType, description = "<p>Text.</p>") => ({
  _id: id, id, name, type: "feature", system: { featureType, description },
});

test("single skill lookup matches the full catalog", () => {
  CTSDND35.importedSkills = { iaf: { label: "Iaijutsu Focus", ability: "cha", untrained: false } };
  const skills = { clm: { ranks: 2 }, iaf: { ranks: 1 }, custom: { ranks: 3, label: "Custom" }, idle: { ranks: 0 }, "crf--alchemy": { ranks: 4 } };
  const catalog = characterSkillCatalog(skills);
  for (const key of [...Object.keys(catalog), ...Object.keys(skills)]) {
    assert.deepEqual(catalogSkillDefinition(key, skills), catalog[key], key);
  }
  CTSDND35.importedSkills = {};
});

test("filtered document loads only download matching entries", async () => {
  const pack = makePack([feature("a", "Rage", "class"), feature("b", "Pelor", "deity")]);
  const docs = await getCompendiumItemDocuments([pack], {
    itemType: "feature",
    fields: ["system.featureType"],
    filter: (entry) => entry.system.featureType === "deity",
  });
  assert.deepEqual(docs.map((d) => d.name), ["Pelor"]);
  assert.deepEqual(pack.loaded, ["b"]);
});

test("soulmelds load only once a meldshaper is prepared", async () => {
  const pack = makePack([feature("m", "Wind Cloak", "custom", "<p>This soulmeld helps.</p>")]);
  globalThis.game = { packs: [pack], items: [] };
  deferImportedSoulmelds();
  const actor = (name) => ({
    items: [{ type: "class", name, system: { level: 3 } }],
    prepared: 0,
    prepareData() { this.prepared += 1; },
  });
  buildSpecialClassState(actor("Fighter"), {});
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(pack.loaded.length, 0);
  const incarnate = actor("Incarnate");
  buildSpecialClassState(incarnate, {});
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(findSoulmeld("incarnate", "Wind Cloak"));
  assert.equal(incarnate.prepared, 1);
  delete globalThis.game;
});
