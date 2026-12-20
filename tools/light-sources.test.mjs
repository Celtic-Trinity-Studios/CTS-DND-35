import assert from "node:assert/strict";
import {
  actorHasCarriedLightOn,
  carriedLightSources,
  catalogLightSource,
  equippedLightSources,
  itemIsLightSource,
  parseLightFromDescription,
  resolveItemLightSource,
  strongestLightSource,
  tokenLightFromSource,
  tokenLightMatches,
} from "../module/helpers/light-sources.mjs";

assert.deepEqual(
  { bright: catalogLightSource("Torch").bright, dim: catalogLightSource("Torch").dim },
  { bright: 20, dim: 40 },
);
assert.equal(catalogLightSource("Lantern, hooded").bright, 30);
assert.equal(catalogLightSource("hooded lantern").dim, 60);
assert.equal(catalogLightSource("Lantern, bullseye").angle, 53);
assert.equal(catalogLightSource("Candle").bright, 0);
assert.equal(catalogLightSource("Candle").dim, 5);
assert.equal(catalogLightSource("Sunrod").bright, 30);
assert.equal(catalogLightSource("Everburning torch").dim, 40);
assert.equal(catalogLightSource("Lamp, common").bright, 15);
assert.equal(catalogLightSource("Gem of Brightness").bright, 30);
assert.equal(catalogLightSource("Flint and steel"), null);

assert.equal(
  parseLightFromDescription("A torch burns for 1 hour, clearly illuminating a 20-foot radius and providing shadowy illumination out to a 40- foot radius.").bright,
  20,
);
assert.equal(
  parseLightFromDescription("A candle dimly illuminates a 5-foot radius and burns for 1 hour.").dim,
  5,
);
assert.equal(
  parseLightFromDescription("A bullseye lantern provides clear illumination in a 60-foot cone and shadowy illumination in a 120-foot cone.").angle,
  53,
);
assert.equal(
  parseLightFromDescription("Lighting a torch with flint and steel is a full-round action."),
  null,
);
assert.equal(
  parseLightFromDescription("A brilliant energy weapon always gives off light as a torch (20-foot radius).").dim,
  40,
);

assert.equal(itemIsLightSource({ name: "Torch", type: "equipment", system: {} }), true);
assert.equal(
  itemIsLightSource({
    name: "Custom glowrod",
    type: "equipment",
    system: { lightSource: { enabled: true, bright: 10, dim: 20 } },
  }),
  true,
);
assert.equal(
  itemIsLightSource({
    name: "Torch",
    type: "equipment",
    system: { lightSource: { enabled: false } },
  }),
  false,
);

const torch = {
  _id: "torch1",
  name: "Torch",
  type: "equipment",
  system: { equipped: true },
};
const lantern = {
  _id: "lantern1",
  name: "Lantern, hooded",
  type: "equipment",
  system: { equipped: true },
};
const packed = {
  _id: "torch2",
  name: "Torch",
  type: "equipment",
  system: { equipped: false },
};
const actor = {
  items: [torch, lantern, packed],
  flags: { "cts-dnd-35": { carriedLightOn: true } },
};

assert.equal(equippedLightSources(actor).length, 2);
assert.equal(carriedLightSources(actor).length, 3);
assert.equal(strongestLightSource(equippedLightSources(actor)).name, "Lantern, hooded");
assert.equal(actorHasCarriedLightOn(actor), true);

const light = tokenLightFromSource(resolveItemLightSource(torch));
assert.equal(light.bright, 20);
assert.equal(light.dim, 40);
assert.equal(tokenLightMatches(light, light), true);
assert.equal(tokenLightMatches(light, { ...light, dim: 10 }), false);

console.log("light-sources tests passed");
