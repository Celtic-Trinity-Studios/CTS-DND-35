import assert from "node:assert/strict";
import test from "node:test";
import { additionalGeneralFeats, isGeneralFeatLevel } from "../module/helpers/house-rules.mjs";
import { getCompendiumItemDocuments } from "../module/helpers/compendium-packs.mjs";
import { featChoiceOptions } from "../module/helpers/feat-choices.mjs";

class Application {
  options = {};
  getData() { return {}; }
  render() {}
}
const prompts = [];
const warnings = [];
globalThis.foundry = {
  appv1: { api: { Application } },
  applications: { api: { DialogV2: { prompt: async ({ content }) => {
    prompts.push(content);
    return "Rapier";
  } } } },
  utils: { deepClone: structuredClone },
};
globalThis.ui = { notifications: { warn: (text) => warnings.push(text) } };
const settings = { houseRules: {} };
globalThis.game = {
  settings: {
    settings: new Set(["cts-dnd-35.houseRules"]),
    get: (_, key) => settings[key] ?? false,
  },
  user: { isGM: false }, items: [], actors: [], modules: [], packs: [],
};
const { CharacterWizard } = await import("../module/apps/character-wizard.mjs");
const { LevelUpWizard } = await import("../module/apps/level-up-wizard.mjs");
const { CompendiumSearchApp } = await import("../module/apps/compendium-search-app.mjs");

function actor() {
  return {
    name: "Test", type: "character", items: [],
    system: { details: { level: { value: 0 }, race: "Human" }, abilities: { dex: { value: 19 } } },
  };
}

function pack(index) {
  return {
    collection: "world.example", documentName: "Item", metadata: { packageType: "world" },
    index, getIndex: async () => index,
  };
}

test("a stalled pack does not block wizard startup or the first searchable results", async () => {
  const slow = pack([{ _id: "light", name: "Light", type: "spell" }]);
  const request = Promise.withResolvers();
  let calls = 0;
  slow.getIndex = () => { calls++; return request.promise; };
  game.packs = [slow];
  const wizard = new CharacterWizard(actor());
  const app = CompendiumSearchApp._instance = new CompendiumSearchApp({ query: "Light" });
  const list = { scrollTop: 24 };
  const status = {};
  app.rendered = true;
  app._rootEl = { querySelector: (selector) => selector === ".cts-cs-results" ? list : status };
  try {
    assert.equal((await wizard.getData()).isStep5, true);
    wizard.state.step = 1;
    assert.equal((await wizard.getData()).isStep1, true);
    assert.equal(calls, 0);
    const pending = app._ensureIndexLoaded();
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.match(list.innerHTML, />Light</);
    assert.match(status.textContent, /Updating index/);
    assert.equal(list.scrollTop, 24);
    game.packs = [pack([{ _id: "other", name: "Dancing Lights", type: "spell" }])];
    CompendiumSearchApp.invalidateCache({ refresh: false });
    await app._ensureIndexLoaded();
    request.resolve(slow.index);
    await pending;
    app._updateResults();
    assert.match(list.innerHTML, />Dancing Lights</);
    assert.doesNotMatch(list.innerHTML, />Light</);
    assert.doesNotMatch(status.textContent, /Updating index/);
  } finally {
    request.resolve(slow.index);
    CompendiumSearchApp._instance = null;
    CompendiumSearchApp.invalidateCache();
  }
});

test("large catalogs load in ordered batches without individual requests", async () => {
  const entries = Array.from({ length: 1055 }, (_, i) => ({ _id: String(i), type: "feature", name: `Feature ${i}` }));
  const catalog = pack(entries);
  let batches = 0, singles = 0;
  catalog.getDocuments = async ({ _id__in }) => {
    batches++;
    return _id__in.map((id) => entries[Number(id)]).reverse();
  };
  catalog.getDocument = async (id) => { singles++; return entries[Number(id)]; };
  const docs = await getCompendiumItemDocuments([catalog], { itemType: "feature" });
  assert.deepEqual(docs, entries);
  assert.equal(batches, 11);
  assert.equal(singles, 0);
});

test("creation matches level-up progression without granting level one twice", () => {
  for (const progression of ["every3", "every2", "odd"]) {
    let expected = 0;
    for (let level = 0; level <= 30; level++) {
      if (level > 1 && isGeneralFeatLevel(level, progression)) expected++;
      assert.equal(additionalGeneralFeats(level, progression), expected);
    }
  }
});

test("Fighter can select the Two-Weapon chain and choose a weapon for Improved Critical", async () => {
  const featType = "Fighter Bonus Feat, General";
  const index = [
    ["Fighter", ""],
    ["Two-Weapon Fighting", "Dex 15"],
    ["Improved Two-Weapon Fighting", "Dex 17, Two-Weapon Fighting, base attack bonus +6"],
    ["Greater Two-Weapon Fighting", "Dex 19, Improved Two-Weapon Fighting, Two-Weapon Fighting, base attack bonus +11"],
    ["Improved Critical", "Base attack bonus +8, Proficient with weapon"],
  ].map(([name, prerequisites], i) => ({
    name, type: i ? "feat" : "class", uuid: `pack.${i}`, _id: String(i),
    system: i ? { featType, prerequisites } : { bab: "high", classType: "base" },
  }));
  game.packs = [pack(index)];
  globalThis.fromUuid = async (uuid) => {
    const doc = index.find((entry) => entry.uuid === uuid);
    return { ...doc, system: { ...doc.system, description: `Rules for ${doc.name}` } };
  };
  const wizard = new CharacterWizard(actor());
  await wizard.getData();
  wizard.state.step = 3;
  await wizard.getData();
  wizard.state.selectedClasses = [{ uuid: "pack.0", level: 1 }];
  wizard.state.step = 8;
  wizard.state.featTypeFilter = "General";
  assert.deepEqual((await wizard.getData()).featChoices.map((f) => f.name), ["Two-Weapon Fighting"]);
  await wizard._addFeat("pack.1");
  wizard.state.selectedClasses[0].level = 6;
  wizard.state.featSearch = "improved two weapon";
  assert.deepEqual((await wizard.getData()).featChoices.map((f) => f.uuid), ["pack.2"]);
  await wizard._addFeat("pack.2");
  wizard.state.featSearch = "";
  wizard.state.selectedClasses[0].level = 8;
  wizard.state.activeFeatUuid = "pack.4";
  const atEight = await wizard.getData();
  assert.equal(atEight.activeFeat.description, "Rules for Improved Critical");
  assert.equal(atEight.featChoices.some((f) => f.uuid === "pack.3"), false);
  wizard.state.selectedClasses[0].level = 11;
  const atEleven = await wizard.getData();
  assert.equal(atEleven.featSlots, 5);
  assert.ok(atEleven.featChoices.some((f) => f.uuid === "pack.3"));
  await wizard._addFeat("pack.3");
  await wizard.getData();
  await wizard._addFeat("pack.4");
  assert.deepEqual(wizard.state.selectedFeatUuids, ["pack.1", "pack.2", "pack.3", "pack.4"]);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /Choose a weapon/);
  assert.equal((await wizard.getData()).selectedFeats.at(-1).name, "Improved Critical (Rapier)");
  const options = featChoiceOptions({ feat: atEight.activeFeat, pending: wizard._pendingFeatChoiceItems() });
  assert.ok(!options.includes("Rapier") && options.includes("Longsword"));
  assert.deepEqual(warnings, []);
  const levelUp = new LevelUpWizard(actor());
  await levelUp._loadFeatChoices();
  assert.equal(await levelUp._choiceForFeat(levelUp.featChoices.find((f) => f.uuid === "pack.4")), "Rapier");
});
