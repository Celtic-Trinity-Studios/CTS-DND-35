import assert from "node:assert/strict";
import {
  DEITY_CATALOG,
  DEITY_CUSTOM_VALUE,
  buildDeityPicker,
  findDeity,
  primaryDeityAlignment,
  primaryDeitySetting,
  registerImportedDeityDocuments,
} from "../module/helpers/deities.mjs";

assert.equal(DEITY_CUSTOM_VALUE, "__custom__");
assert.equal(DEITY_CATALOG.length, 23);
assert.equal(DEITY_CATALOG.every((deity) => deity.settings.includes("core")), true);

const pelor = findDeity("pelor");
assert.ok(pelor, "Pelor should be in the catalog");
assert.deepEqual(pelor.alignments, ["ng"]);
assert.ok(pelor.settings.includes("core"));
assert.equal(primaryDeitySetting(pelor), "core");
assert.equal(primaryDeityAlignment(pelor), "ng");

assert.equal(findDeity("Mystra"), null);
assert.equal(findDeity("Arawai"), null);
assert.equal(findDeity("Habbakuk"), null);

registerImportedDeityDocuments([
  { name: "Mystra", type: "feature", system: { featureType: "deity", alignment: "Neutral Good", settings: ["forgotten-realms"] } },
  { name: "Arawai", type: "feature", system: { featureType: "deity", alignment: "Neutral Good", settings: ["eberron"] } },
]);
assert.ok(findDeity("Mystra").settings.includes("forgotten-realms"));
assert.ok(findDeity("Arawai").settings.includes("eberron"));

const bySetting = buildDeityPicker({ setting: "eberron", sort: "setting" });
assert.ok(bySetting.groups.every((group) => group.options.every((option) => findDeity(option.value).settings.includes("eberron"))));
assert.ok(bySetting.matchCount < DEITY_CATALOG.length + 2);
assert.ok(bySetting.groups.some((group) => group.label === "Eberron"));

const byAlignment = buildDeityPicker({ alignment: "lg", sort: "alignment" });
assert.ok(byAlignment.groups.every((group) => group.label === "Lawful Good" || group.options.some((option) => option.value === byAlignment.selectedName)));
assert.ok(byAlignment.groups[0].label === "Lawful Good");
assert.ok(findDeity(byAlignment.groups[0].options[0].value).alignments.includes("lg"));

const named = buildDeityPicker({ current: "Pelor", sort: "name" });
assert.equal(named.selectedName, "Pelor");
assert.equal(named.groups.length, 1);
assert.equal(named.groups[0].label, "");
assert.equal(named.detail.includes("NG"), true);

const custom = buildDeityPicker({ current: "The Traveler of the West" });
assert.equal(custom.customMode, true);
assert.equal(custom.customValue, "The Traveler of the West");
assert.equal(custom.showCustom, true);

const kept = buildDeityPicker({ current: "Pelor", setting: "eberron", sort: "name" });
assert.equal(kept.selectedName, "Pelor");
assert.ok(kept.groups[0].options.some((option) => option.value === "Pelor" && option.selected));

console.log("deities tests passed");
