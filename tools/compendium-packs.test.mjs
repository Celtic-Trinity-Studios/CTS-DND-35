import test from "node:test";
import assert from "node:assert/strict";
import {
  classMatchesBookFilter,
  classSourceBook,
  formatSourceLabel,
  getSystemItemPacks,
  getSystemCompendiumPacks,
  isManagedSystemPack,
  isSidebarHiddenPack,
  getCompendiumItemIndex,
  getCompendiumItemChoiceDocs,
  getCompendiumItemDocuments,
  getAllCompendiumItemDocuments,
  getAllCompendiumItemChoiceDocs,
  getCompendiumSearchIndex,
  appendWorldSearchEntries,
  collapseWeaponEquipmentDuplicates,
  filterCompendiumSearchEntries,
  hasRulesText,
  preferDescribedDuplicate,
  preferFeatDuplicate,
  featEditionRank,
  listClassSourceBooks,
  normalizeClassBookFilter,
  UNKNOWN_CLASS_SOURCE_BOOK,
  WIZARD_CLASS_INDEX_FIELDS,
  WIZARD_FEAT_INDEX_FIELDS,
  WIZARD_FEATURE_INDEX_FIELDS,
  WIZARD_RACE_INDEX_FIELDS,
  WIZARD_SPELL_INDEX_FIELDS,
  WIZARD_TEMPLATE_INDEX_FIELDS,
} from "../module/helpers/compendium-packs.mjs";

function makePack({ collection, type = "Item", packageType = "system", packageName = "cts-dnd-35", system = "cts-dnd-35", visible = true, label = "", docs = [] }) {
  let getDocumentsCalls = 0;
  let getDocumentCalls = 0;
  return {
    collection,
    documentName: type,
    visible,
    metadata: { type, packageType, packageName, system, label },
    get getDocumentsCalls() {
      return getDocumentsCalls;
    },
    get getDocumentCalls() {
      return getDocumentCalls;
    },
    async getIndex({ fields = [] } = {}) {
      return docs.map((d) => {
        const entry = {
          _id: d._id,
          name: d.name,
          type: d.type,
          uuid: d.uuid,
          img: d.img,
        };
        if (!fields.length) {
          entry.system = d.system;
          return entry;
        }
        entry.system = {};
        for (const field of fields) {
          if (!String(field).startsWith("system.")) continue;
          const parts = String(field).slice(7).split(".");
          let src = d.system;
          let dest = entry.system;
          for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            if (src == null || typeof src !== "object") break;
            if (i === parts.length - 1) {
              dest[part] = src[part];
            } else {
              dest[part] ??= {};
              dest = dest[part];
              src = src[part];
            }
          }
        }
        return entry;
      });
    },
    async getDocument(id) {
      getDocumentCalls++;
      return docs.find((d) => d._id === id) || null;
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

test("world import packs stay searchable and world items fill gaps the packs do not cover", async () => {
  const importClasses = makePack({
    collection: "world.cts-35e-item-class",
    packageType: "world",
    packageName: "world",
    system: "cts-dnd-35",
    label: "3.5e Classes",
    docs: [{ _id: "imp1", name: "Imported Class", type: "class", system: { source: "Test Book", classType: "prestige" } }],
  });
  const index = await getCompendiumSearchIndex([importClasses]);
  assert.equal(index.length, 1);
  assert.equal(index[0].name, "Imported Class");
  assert.equal(index[0].packLabel, "3.5e Classes");

  const merged = appendWorldSearchEntries(index, [
    { name: "Imported Class", type: "class", uuid: "Item.worlddup" },
    { name: "World Only Class", type: "class", uuid: "Item.worldonly", system: { source: "Homebrew" } },
  ], "Item");
  assert.equal(merged.some((entry) => entry.name === "World Only Class" && entry.packLabel === "World"), true);
  assert.equal(merged.filter((entry) => entry.name === "Imported Class").length, 1);

  const blankImport = await getCompendiumSearchIndex([makePack({
    collection: "world.cts-35e-item-class",
    packageType: "world",
    packageName: "world",
    system: "cts-dnd-35",
    docs: [{ _id: "blank-monk", name: "Monk", type: "class", uuid: "blank-monk", system: { description: "" } }],
  })]);
  const restored = appendWorldSearchEntries(blankImport, [
    { name: "Monk", type: "class", uuid: "Item.srd-monk", system: { description: "<p>SRD monk.</p>" } },
  ], "Item");
  assert.equal(restored.find((entry) => entry.name === "Monk").uuid, "Item.srd-monk");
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
  assert.equal(features.getDocumentCalls, 0);
  assert.ok(modClasses.getDocumentCalls >= 1);
  assert.deepEqual(
    docs.map((d) => d.uuid),
    ["u-fighter-mod", "u-wujen"]
  );
});

test("getAllCompendiumItemDocuments keeps every race copy so a later pack can fill gaps", async () => {
  const worldRaces = makePack({
    collection: "world.world-races",
    packageType: "world",
    packageName: "test-world",
    docs: [{
      _id: "r1",
      name: "Goliath",
      type: "race",
      uuid: "u-goliath-world",
      system: { description: "<h3>Racial Traits</h3><ul><li>Powerful Build: larger.</li></ul>", abilities: { str: 0 } },
    }],
  });
  const heroLabRaces = makePack({
    collection: "cts-dnd-35-local-hl.hl-races",
    packageType: "module",
    packageName: "cts-dnd-35-local-hl",
    docs: [{
      _id: "r2",
      name: "Goliath",
      type: "race",
      uuid: "u-goliath-hl",
      system: { description: "<p>+4 Str, -2 Dex, +2 Con</p>", abilities: { str: 4, dex: -2, con: 2 } },
    }],
  });

  const collapsed = await getCompendiumItemDocuments([worldRaces, heroLabRaces], { itemType: "race" });
  const all = await getAllCompendiumItemDocuments([worldRaces, heroLabRaces], { itemType: "race" });
  assert.equal(collapsed.length, 1);
  assert.deepEqual(all.map((doc) => doc.uuid).sort(), ["u-goliath-hl", "u-goliath-world"]);

  const worldLoads = worldRaces.getDocumentsCalls;
  const heroLabLoads = heroLabRaces.getDocumentsCalls;
  const indexed = await getAllCompendiumItemChoiceDocs([worldRaces, heroLabRaces], {
    itemType: "race",
    fields: ["system.description", "system.abilities"],
  });
  assert.equal(worldRaces.getDocumentsCalls, worldLoads);
  assert.equal(heroLabRaces.getDocumentsCalls, heroLabLoads);
  assert.deepEqual(indexed.map((doc) => doc.uuid).sort(), ["u-goliath-hl", "u-goliath-world"]);
  assert.equal(indexed.find((doc) => doc.uuid === "u-goliath-hl").system.abilities.str, 4);
});

test("getCompendiumItemChoiceDocs returns index stubs without getDocuments", async () => {
  const classes = makePack({
    collection: "cts-dnd-35.srd-classes",
    docs: [{
      _id: "c1",
      name: "Fighter",
      type: "class",
      uuid: "u-fighter",
      system: {
        source: "SRD",
        classType: "base",
        requirements: { req_base_attack_bonus: "+1" },
        spellcasting: { type: "none", domainSlots: 0 },
      },
    }],
  });

  const docs = await getCompendiumItemChoiceDocs([classes], {
    itemType: "class",
    preferredIds: ["cts-dnd-35.srd-classes"],
    fields: WIZARD_CLASS_INDEX_FIELDS,
  });

  assert.equal(classes.getDocumentsCalls, 0);
  assert.equal(classes.getDocumentCalls, 0);
  assert.equal(docs.length, 1);
  assert.equal(docs[0].uuid, "u-fighter");
  assert.equal(docs[0].system.classType, "base");
  assert.equal(docs[0].system.requirements.req_base_attack_bonus, "+1");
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

test("class book filters list unique sources and match a selected book", () => {
  const classes = [
    { name: "Barbarian", source: "SRD 3.5 Classes" },
    { name: "Bane of Infidels", source: "Masters of the Wild: A Guidebook to Barbarians, Druids, and Rangers" },
    { name: "Archivist", source: "Heroes of Horror" },
    { name: "Ardent", source: "Complete Psionic" },
    { name: "Homebrew Knight", source: "" },
    { name: "Homebrew Scout", rawSource: "3.5 - Complete Adventurer" },
  ];
  assert.equal(classSourceBook(classes[4]), UNKNOWN_CLASS_SOURCE_BOOK);
  assert.equal(classSourceBook(classes[5]), "Complete Adventurer");
  assert.deepEqual(listClassSourceBooks(classes), [
    "Complete Adventurer",
    "Complete Psionic",
    "Heroes of Horror",
    "Masters of the Wild: A Guidebook to Barbarians, Druids, and Rangers",
    "SRD 3.5 Classes",
    UNKNOWN_CLASS_SOURCE_BOOK,
  ]);
  assert.equal(normalizeClassBookFilter("all", listClassSourceBooks(classes)), "all");
  assert.equal(normalizeClassBookFilter("heroes of horror", listClassSourceBooks(classes)), "Heroes of Horror");
  assert.equal(normalizeClassBookFilter("Missing Book", listClassSourceBooks(classes)), "all");
  assert.equal(classMatchesBookFilter(classes[2], "all"), true);
  assert.equal(classMatchesBookFilter(classes[2], "Heroes of Horror"), true);
  assert.equal(classMatchesBookFilter(classes[2], "Complete Psionic"), false);
  assert.equal(
    classes.filter((cls) => classMatchesBookFilter(cls, "Complete Psionic")).map((cls) => cls.name).join(","),
    "Ardent",
  );
});

test("getSystemCompendiumPacks includes Actor packs and isManagedSystemPack excludes world/foreign packs", () => {
  const srdMonsters = makePack({ collection: "cts-dnd-35.srd-monsters", type: "Actor" });
  const modMonsters = makePack({ collection: "cts-dnd-35-local-hl.hl-monsters", type: "Actor", packageType: "module", packageName: "cts-dnd-35-local-hl" });
  const worldPack = makePack({ collection: "world.custom", type: "Item", packageType: "world", packageName: "world", system: "" });
  const foreignPack = makePack({ collection: "other.macros", type: "Macro", packageType: "module", packageName: "other", system: "" });
  const otherSystem = makePack({ collection: "dnd5e.monsters", type: "Actor", packageType: "module", packageName: "dnd5e", system: "dnd5e" });

  const ordered = getSystemCompendiumPacks([srdMonsters, foreignPack, otherSystem, worldPack, modMonsters]);
  assert.deepEqual(
    ordered.map((p) => p.collection),
    ["world.custom", "cts-dnd-35-local-hl.hl-monsters", "cts-dnd-35.srd-monsters"]
  );

  assert.equal(isManagedSystemPack(srdMonsters), true);
  assert.equal(isManagedSystemPack(modMonsters), true);
  assert.equal(isManagedSystemPack(worldPack), false);
  assert.equal(isManagedSystemPack(foreignPack), false);
  assert.equal(isManagedSystemPack(otherSystem), false);

  const importedWorld = makePack({
    collection: "world.cts-35e-actor-npc",
    type: "Actor",
    packageType: "world",
    packageName: "world",
    system: "cts-dnd-35",
  });
  importedWorld.metadata.name = "cts-35e-actor-npc";
  const customWorld = makePack({
    collection: "world.custom",
    type: "Item",
    packageType: "world",
    packageName: "world",
    system: "",
  });
  assert.equal(isSidebarHiddenPack(srdMonsters), true);
  assert.equal(isSidebarHiddenPack(modMonsters), true);
  assert.equal(isSidebarHiddenPack(importedWorld), true);
  assert.equal(isSidebarHiddenPack(customWorld), false);
  assert.equal(isSidebarHiddenPack(foreignPack), false);
});

test("getCompendiumSearchIndex merges Item and Actor packs with module overriding SRD", async () => {
  const srdSpells = makePack({
    collection: "cts-dnd-35.srd-spells",
    label: "3.5e SRD Spells",
    docs: [
      { _id: "s1", name: "Fireball", type: "spell", system: { spellLevel: 3 } },
      { _id: "s2", name: "Magic Missile", type: "spell", system: { spellLevel: 1 } },
    ],
  });
  const modSpells = makePack({
    collection: "cts-dnd-35-local-hl.hl-spells",
    packageType: "module",
    packageName: "cts-dnd-35-local-hl",
    label: "HL 3.5e Spells",
    docs: [
      { _id: "m1", name: "Fireball", type: "spell", system: { source: "3.5 - Spell Compendium Spells", spellLevel: 3 } },
      { _id: "m2", name: "Orb of Fire", type: "spell", system: { source: "3.5 - Complete Arcane", spellLevel: 4 } },
    ],
  });
  const srdMonsters = makePack({
    collection: "cts-dnd-35.srd-monsters",
    type: "Actor",
    label: "3.5e SRD Bestiary",
    docs: [
      { _id: "a1", name: "Fire Elemental", type: "npc", system: { details: { cr: 1 } } },
    ],
  });
  const hiddenPack = makePack({
    collection: "cts-dnd-35-local-hl.secret",
    packageType: "module",
    packageName: "cts-dnd-35-local-hl",
    visible: false,
    docs: [{ _id: "h1", name: "Secret Spell", type: "spell" }],
  });

  const index = await getCompendiumSearchIndex([srdSpells, srdMonsters, hiddenPack, modSpells]);
  const byName = new Map(index.map((e) => [e.name, e]));

  assert.equal(index.length, 4);
  assert.equal(byName.get("Fireball").uuid, "Compendium.cts-dnd-35-local-hl.hl-spells.Item.m1");
  assert.equal(byName.get("Fireball").source, "Spell Compendium");
  assert.equal(byName.get("Magic Missile").source, "SRD 3.5");
  assert.equal(byName.get("Fire Elemental").category, "monster");
  assert.equal(byName.get("Fire Elemental").cr, "1");
  assert.equal(byName.has("Secret Spell"), false);
});

test("filterCompendiumSearchEntries ranks exact > startsWith > word > substring > tokens and filters by category", () => {
  const entries = [
    { name: "Backfire", nameLower: "backfire", category: "spell" },
    { name: "Orb of Fire", nameLower: "orb of fire", category: "spell" },
    { name: "Fireball", nameLower: "fireball", category: "spell" },
    { name: "Fire", nameLower: "fire", category: "spell" },
    { name: "Produce Flame of the Fire", nameLower: "produce flame of the fire", category: "spell" },
    { name: "Fire Elemental", nameLower: "fire elemental", category: "monster" },
  ];

  const fireSpells = filterCompendiumSearchEntries(entries, { query: "fire", category: "spell" });
  assert.deepEqual(
    fireSpells.items.map((e) => e.name),
    ["Fire", "Fireball", "Orb of Fire", "Produce Flame of the Fire", "Backfire"]
  );
  assert.equal(fireSpells.total, 5);
  assert.equal(fireSpells.truncated, false);

  const limited = filterCompendiumSearchEntries(entries, { query: "fire", category: "all", limit: 2 });
  assert.equal(limited.items.length, 2);
  assert.equal(limited.total, 6);
  assert.equal(limited.truncated, true);

  const tokenMatch = filterCompendiumSearchEntries(entries, { query: "orb fire", category: "all" });
  assert.deepEqual(tokenMatch.items.map((e) => e.name), ["Orb of Fire"]);
});

test("filterCompendiumSearchEntries filters gear by item subtype via gearType or direct category", () => {
  const entries = [
    { name: "Longsword", nameLower: "longsword", category: "gear", type: "weapon" },
    { name: "Chain Shirt", nameLower: "chain shirt", category: "gear", type: "armor" },
    { name: "Backpack", nameLower: "backpack", category: "gear", type: "equipment" },
    { name: "Potion of Cure Light Wounds", nameLower: "potion of cure light wounds", category: "gear", type: "consumable" },
    { name: "Fireball", nameLower: "fireball", category: "spell", type: "spell" },
    { name: "Tumble", nameLower: "tumble", category: "skill", type: "skill" },
  ];

  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "gear", gearType: "all" }).items.map((e) => e.name),
    ["Longsword", "Chain Shirt", "Backpack", "Potion of Cure Light Wounds"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "gear", gearType: "weapon" }).items.map((e) => e.name),
    ["Longsword"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "gear", gearType: "armor" }).items.map((e) => e.name),
    ["Chain Shirt"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "gear", gearType: "equipment" }).items.map((e) => e.name),
    ["Backpack"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "gear", gearType: "consumable" }).items.map((e) => e.name),
    ["Potion of Cure Light Wounds"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "armor" }).items.map((e) => e.name),
    ["Chain Shirt"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "spell", gearType: "weapon" }).items.map((e) => e.name),
    ["Fireball"]
  );
  assert.deepEqual(
    filterCompendiumSearchEntries(entries, { category: "skill" }).items.map((e) => e.name),
    ["Tumble"]
  );
});

test("blank imported copies do not replace described SRD classes, feats, or search hits", async () => {
  const srdClasses = makePack({
    collection: "cts-dnd-35.srd-classes",
    docs: [
      { _id: "srd-monk", name: "Monk", type: "class", uuid: "srd-monk", system: { description: "<p>The monk description.</p>" } },
      { _id: "srd-fighter", name: "Fighter", type: "class", uuid: "srd-fighter", system: { description: "<p>The fighter description.</p>" } },
    ],
  });
  const importedClasses = makePack({
    collection: "world.cts-35e-item-class",
    packageType: "world",
    packageName: "world",
    system: "cts-dnd-35",
    docs: [
      { _id: "imp-monk", name: "Monk", type: "class", uuid: "imp-monk", system: { source: "Forgotten Realms Campaign Setting", description: "" } },
      { _id: "imp-fighter", name: "Fighter", type: "class", uuid: "imp-fighter", system: { source: "Forgotten Realms Campaign Setting", description: "<p></p>" } },
      { _id: "imp-harper", name: "Harper Scout", type: "class", uuid: "imp-harper", system: { source: "Forgotten Realms Campaign Setting", description: "" } },
    ],
  });

  const docs = await getCompendiumItemDocuments([importedClasses, srdClasses], {
    itemType: "class",
    preferredIds: ["cts-dnd-35.srd-classes"],
  });
  const byName = new Map(docs.map((doc) => [doc.name, doc]));
  assert.equal(byName.get("Monk").uuid, "srd-monk");
  assert.equal(byName.get("Fighter").uuid, "srd-fighter");
  assert.equal(byName.get("Harper Scout").uuid, "imp-harper");

  const index = await getCompendiumSearchIndex([importedClasses, srdClasses]);
  const search = new Map(index.map((entry) => [entry.name, entry]));
  assert.equal(search.get("Monk").uuid, "srd-monk");
  assert.equal(search.get("Fighter").uuid, "srd-fighter");
  assert.equal(search.get("Harper Scout").uuid, "imp-harper");

  const describedImport = makePack({
    collection: "world.homebrew-classes",
    packageType: "world",
    packageName: "world",
    docs: [{ _id: "home-monk", name: "Monk", type: "class", uuid: "home-monk", system: { description: "<p>Homebrew monk.</p>" } }],
  });
  const overridden = await getCompendiumItemDocuments([describedImport, srdClasses], { itemType: "class" });
  assert.equal(overridden.find((doc) => doc.name === "Monk").uuid, "home-monk");

  assert.equal(hasRulesText({ system: { description: "<p></p>" } }), false);
  assert.equal(preferDescribedDuplicate(
    { uuid: "blank", system: { description: "" } },
    { uuid: "srd", system: { description: "Monk text" } },
  ).uuid, "srd");
  assert.equal(preferDescribedDuplicate(
    { uuid: "pack", system: { description: "" } },
    { uuid: "world", system: { description: "" } },
    { incomingWinsTies: true },
  ).uuid, "world");
});

test("described imported variant classes keep the imported parent link", async () => {
  const srdClasses = makePack({
    collection: "cts-dnd-35.srd-classes",
    docs: [
      { _id: "srd-cleric", name: "Cleric", type: "class", uuid: "srd-cleric", system: { classType: "base", description: "<p>Cleric.</p>" } },
    ],
  });
  const importedClasses = makePack({
    collection: "world.cts-35e-item-class",
    packageType: "world",
    packageName: "world",
    docs: [
      { _id: "imp-cloistered", name: "Cloistered Cleric", type: "class", uuid: "imp-cloistered", system: { classType: "base, variant", isVariant: true, variantOf: "Cleric", description: "<p>Imported cloistered cleric.</p>" } },
    ],
  });

  const docs = await getCompendiumItemDocuments([importedClasses, srdClasses], {
    itemType: "class",
    preferredIds: ["cts-dnd-35.srd-classes"],
  });
  const cloistered = docs.find((doc) => doc.name === "Cloistered Cleric");
  assert.equal(cloistered.uuid, "imp-cloistered");
  assert.equal(cloistered.system.variantOf, "Cleric");
  assert.equal(cloistered.system.isVariant, true);

  const index = await getCompendiumSearchIndex([importedClasses, srdClasses]);
  const searchHit = index.find((entry) => entry.name === "Cloistered Cleric");
  assert.equal(searchHit.variantOf, "Cleric");
  assert.equal(searchHit.isVariant, true);
});

test("wizard and search indexes skip unrelated packs before loading heavy fields", async () => {
  const requested = [];
  const featurePack = makePack({
    collection: "world.cts-35e-item-feature",
    packageType: "world",
    packageName: "world",
    docs: [{ _id: "feat-1", name: "Rage", type: "feature", system: { description: "<p>Rage.</p>" } }],
  });
  const classPack = makePack({
    collection: "world.cts-35e-item-class",
    packageType: "world",
    packageName: "world",
    docs: [{ _id: "class-1", name: "Barbarian", type: "class", system: { description: "<p>Barbarian.</p>", classType: "base" } }],
  });
  for (const pack of [featurePack, classPack]) {
    const original = pack.getIndex.bind(pack);
    pack.getIndex = async (options = {}) => {
      requested.push({ collection: pack.collection, fields: [...(options.fields || [])] });
      return original(options);
    };
  }

  const classes = await getCompendiumItemChoiceDocs([featurePack, classPack], {
    itemType: "class",
    fields: WIZARD_CLASS_INDEX_FIELDS,
  });
  assert.equal(classes.length, 1);
  assert.equal(classes[0].name, "Barbarian");
  assert.equal(
    requested.some((row) => row.collection === featurePack.collection && row.fields.includes("system.description")),
    false
  );
});

test("compendium search does not hydrate every duplicate after a large import", async () => {
  const srdDocs = [];
  const importedDocs = [];
  for (let i = 0; i < 120; i++) {
    srdDocs.push({
      _id: `srd-${i}`,
      name: `Spell ${i}`,
      type: "spell",
      uuid: `srd-${i}`,
      system: { description: `<p>SRD spell ${i}.</p>` },
    });
    importedDocs.push({
      _id: `imp-${i}`,
      name: `Spell ${i}`,
      type: "spell",
      uuid: `imp-${i}`,
      system: { description: `<p>Imported spell ${i}.</p>` },
    });
  }
  const srdSpells = makePack({ collection: "cts-dnd-35.srd-spells", docs: srdDocs });
  const importedSpells = makePack({
    collection: "world.cts-35e-item-spell",
    packageType: "world",
    packageName: "world",
    docs: importedDocs,
  });

  const index = await getCompendiumSearchIndex([importedSpells, srdSpells]);
  assert.equal(index.length, 120);
  assert.equal(importedSpells.getDocumentsCalls, 0);
  assert.equal(srdSpells.getDocumentsCalls, 0);
  assert.equal(index.find((entry) => entry.name === "Spell 0").uuid, "imp-0");
});

test("compendium search keeps the weapon copy when the same gear also exists as equipment", async () => {
  const weapons = makePack({
    collection: "world.cts-35e-item-weapon",
    packageType: "world",
    packageName: "world",
    label: "3.5e Weapons",
    docs: [
      { _id: "bow-w", name: "Longbow", type: "weapon", uuid: "bow-w", system: { description: "<p>Longbow.</p>", damageFormula: "1d8", source: "Player's Handbook v.3.5" } },
    ],
  });
  const equipment = makePack({
    collection: "world.cts-35e-item-equipment",
    packageType: "world",
    packageName: "world",
    label: "3.5e Equipment",
    docs: [
      { _id: "bow-e", name: "Longbow", type: "equipment", uuid: "bow-e", system: { description: "<p>Longbow.</p>", source: "Player's Handbook v.3.5" } },
      { _id: "rope", name: "Rope", type: "equipment", uuid: "rope", system: { description: "<p>Rope.</p>" } },
    ],
  });

  const index = await getCompendiumSearchIndex([weapons, equipment]);
  const longbows = index.filter((entry) => entry.name === "Longbow");
  assert.equal(longbows.length, 1);
  assert.equal(longbows[0].type, "weapon");
  assert.equal(longbows[0].uuid, "bow-w");
  assert.equal(index.some((entry) => entry.name === "Rope"), true);

  const collapsed = collapseWeaponEquipmentDuplicates([
    { documentName: "Item", name: "Rapier", nameLower: "rapier", type: "equipment" },
    { documentName: "Item", name: "Rapier", nameLower: "rapier", type: "weapon" },
    { documentName: "Item", name: "Rapier of Puncturing", nameLower: "rapier of puncturing", type: "equipment" },
  ]);
  assert.deepEqual(collapsed.map((entry) => `${entry.name}:${entry.type}`), [
    "Rapier:weapon",
    "Rapier of Puncturing:equipment",
  ]);
});

test("a 3.5 feat copy wins over a 3.0 reprint of the same name", async () => {
  const importedFeats = makePack({
    collection: "world.cts-35e-item-feat",
    packageType: "world",
    packageName: "world",
    docs: [
      {
        _id: "gtwf-30",
        name: "Greater Two-Weapon Fighting",
        type: "feat",
        uuid: "gtwf-30",
        system: {
          source: "Masters of the Wild: A Guidebook to Barbarians, Druids, and Rangers",
          featType: "General",
          description: "<p>3.0 Greater Two-Weapon Fighting.</p>",
          prerequisites: "Ambidexterity, base attack bonus +15, Two-Weapon Fighting",
        },
      },
      {
        _id: "gtwf-35",
        name: "Greater Two-Weapon Fighting",
        type: "feat",
        uuid: "gtwf-35",
        system: {
          source: "Player's Handbook v.3.5",
          featType: "Fighter Bonus Feat, General",
          description: "<p>3.5 Greater Two-Weapon Fighting.</p>",
          prerequisites: "DEX 19, Improved Two-Weapon Fighting, Two-Weapon Fighting, base attack bonus +11",
        },
      },
      {
        _id: "ic-35",
        name: "Improved Critical",
        type: "feat",
        uuid: "ic-35",
        system: {
          source: "Player's Handbook v.3.5",
          featType: "Fighter Bonus Feat, General",
          description: "<p>Improved Critical.</p>",
          prerequisites: "base attack bonus +8, Proficient with weapon",
        },
      },
    ],
  });
  const srdFeats = makePack({
    collection: "cts-dnd-35.srd-feats",
    docs: [{
      _id: "gtwf-srd",
      name: "Greater Two-Weapon Fighting",
      type: "feat",
      uuid: "Compendium.cts-dnd-35.srd-feats.Item.gtwf-srd",
      system: {
        source: "SRD 3.5 Feats",
        featType: "general",
        description: "<p>SRD Greater Two-Weapon Fighting.</p>",
        prerequisites: "Dex 19, Improved Two-Weapon Fighting, Two-Weapon Fighting, base attack bonus +11.",
      },
    }],
  });

  const rows = await getCompendiumItemIndex([importedFeats, srdFeats], {
    itemType: "feat",
    preferredIds: ["cts-dnd-35.srd-feats"],
    fields: ["system.source", "system.featType", "system.description", "system.prerequisites"],
  });
  const byName = new Map(rows.map((row) => [row.entry.name, row]));
  assert.equal(byName.get("Greater Two-Weapon Fighting").entry._id, "gtwf-35");
  assert.equal(byName.get("Improved Critical").entry._id, "ic-35");

  const docs = await getCompendiumItemDocuments([importedFeats, srdFeats], {
    itemType: "feat",
    preferredIds: ["cts-dnd-35.srd-feats"],
  });
  assert.equal(docs.find((doc) => doc.name === "Greater Two-Weapon Fighting")._id, "gtwf-35");

  assert.equal(featEditionRank({ system: { source: "Player's Handbook v.3.5" } }), 2);
  assert.equal(featEditionRank({ system: { source: "Masters of the Wild: A Guidebook to Barbarians, Druids, and Rangers" } }), 0);
  assert.equal(preferFeatDuplicate(
    { type: "feat", system: { source: "Epic Level Handbook", description: "<p>3.0</p>" } },
    { type: "feat", system: { source: "Player's Handbook v.3.5", description: "<p>3.5</p>" } },
  ).system.source, "Player's Handbook v.3.5");
});

test("wizard feat and spell lists skip writeup hydration after a large import", async () => {
  assert.equal(WIZARD_FEAT_INDEX_FIELDS.includes("system.description"), false);
  assert.equal(WIZARD_SPELL_INDEX_FIELDS.includes("system.description"), false);
  assert.equal(WIZARD_CLASS_INDEX_FIELDS.includes("system.description"), false);
  assert.equal(WIZARD_RACE_INDEX_FIELDS.includes("system.description"), false);
  assert.equal(WIZARD_FEATURE_INDEX_FIELDS.includes("system.description"), false);
  assert.equal(WIZARD_TEMPLATE_INDEX_FIELDS.includes("system.description"), false);

  const srdDocs = [];
  const importedDocs = [];
  for (let i = 0; i < 120; i++) {
    srdDocs.push({
      _id: `srd-feat-${i}`,
      name: `Feat ${i}`,
      type: "feat",
      uuid: `srd-feat-${i}`,
      system: { source: "SRD 3.5 Feats", featType: "general", description: `<p>SRD feat ${i}.</p>`, prerequisites: "None" },
    });
    importedDocs.push({
      _id: `imp-feat-${i}`,
      name: `Feat ${i}`,
      type: "feat",
      uuid: `imp-feat-${i}`,
      system: { source: "Player's Handbook v.3.5", featType: "Fighter Bonus Feat, General", description: `<p>Imported feat ${i}.</p>`, prerequisites: "None" },
    });
  }
  importedDocs.push({
    _id: "ic-35",
    name: "Improved Critical",
    type: "feat",
    uuid: "ic-35",
    system: {
      source: "Player's Handbook v.3.5",
      featType: "Fighter Bonus Feat, General",
      description: "<p>Improved Critical.</p>",
      prerequisites: "base attack bonus +8, Proficient with weapon",
    },
  });
  importedDocs.push({
    _id: "itwf-35",
    name: "Improved Two-Weapon Fighting",
    type: "feat",
    uuid: "itwf-35",
    system: {
      source: "Player's Handbook v.3.5",
      featType: "Fighter Bonus Feat, General",
      description: "<p>Improved Two-Weapon Fighting.</p>",
      prerequisites: "DEX 17, base attack bonus +6",
    },
  });

  const srdFeats = makePack({ collection: "cts-dnd-35.srd-feats", docs: srdDocs });
  const importedFeats = makePack({
    collection: "world.cts-35e-item-feat",
    packageType: "world",
    packageName: "world",
    docs: importedDocs,
  });

  const rows = await getCompendiumItemChoiceDocs([importedFeats, srdFeats], {
    itemType: "feat",
    preferredIds: ["cts-dnd-35.srd-feats"],
    fields: WIZARD_FEAT_INDEX_FIELDS,
  });
  assert.equal(importedFeats.getDocumentsCalls, 0);
  assert.equal(srdFeats.getDocumentsCalls, 0);
  assert.equal(rows.find((row) => row.name === "Improved Critical")?.uuid, "ic-35");
  assert.equal(rows.find((row) => row.name === "Improved Two-Weapon Fighting")?.uuid, "itwf-35");
  assert.equal(rows.find((row) => row.name === "Feat 0")?.system?.source, "Player's Handbook v.3.5");
});
