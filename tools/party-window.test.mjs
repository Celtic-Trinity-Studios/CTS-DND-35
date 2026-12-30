import test from "node:test";
import assert from "node:assert/strict";

import {
  actorIsPartyWindowMember,
  buildPartyMemberView,
  collectPartyWindowActors,
  clampPartyWindowLayout,
  readPartyWindowFlag,
  readPartyWindowLayout,
  writePartyWindowFlag,
  writePartyWindowLayout,
} from "../module/helpers/party-window.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("player-owned characters and Party-folder actors belong in the party window", () => {
  assert.equal(actorIsPartyWindowMember({ type: "character", hasPlayerOwner: true, name: "A" }), true);
  assert.equal(actorIsPartyWindowMember({ type: "character", hasPlayerOwner: false, name: "B" }), false);
  assert.equal(
    actorIsPartyWindowMember({ type: "npc", folder: { name: "Party" }, name: "Wolf" }),
    true,
  );
  assert.equal(
    actorIsPartyWindowMember({ type: "npc", folder: { name: "Bestiary" }, name: "Orc" }),
    false,
  );
  assert.equal(
    actorIsPartyWindowMember({ type: "vehicle", folder: { name: "Party" }, name: "Cart" }),
    false,
  );
  assert.equal(actorIsPartyWindowMember({ type: "character", hasPlayerOwner: true, isToken: true }), false);
});

test("collectPartyWindowActors sorts members by name", () => {
  const members = collectPartyWindowActors([
    { id: "2", type: "character", hasPlayerOwner: true, name: "Zed" },
    { id: "1", type: "npc", folderName: "party", name: "Ash" },
    { id: "3", type: "npc", folderName: "Bestiary", name: "Orc" },
  ]);
  assert.deepEqual(members.map((actor) => actor.name), ["Ash", "Zed"]);
});

test("buildPartyMemberView reports HP, AC, and low-health state", () => {
  const view = buildPartyMemberView(
    {
      id: "hero",
      name: "Hero",
      img: "hero.webp",
      system: { attributes: { hp: { value: 4, max: 20, temp: 2 }, ac: { normal: 18 } } },
    },
    { tokenId: "tok", conditions: [{ id: "prone", label: "Prone", img: "prone.svg" }] },
  );
  assert.equal(view.hpLabel, "4/20 +2");
  assert.equal(view.hpPct, 20);
  assert.equal(view.hpLow, true);
  assert.equal(view.healthClass, "critical");
  assert.equal(view.ac, 18);
  assert.equal(view.hasToken, true);
  assert.equal(view.hasConditions, true);
});

test("party window flags persist as 1 or 0", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  writePartyWindowFlag(storage, "hidden", true);
  assert.equal(readPartyWindowFlag(storage, "hidden"), true);
  writePartyWindowFlag(storage, "hidden", false);
  assert.equal(readPartyWindowFlag(storage, "hidden"), false);
});

test("party window layout persists and stays inside the viewport", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  assert.equal(readPartyWindowLayout(storage), null);
  writePartyWindowLayout(storage, { left: 40, top: 50, width: 260, height: 180 });
  assert.deepEqual(readPartyWindowLayout(storage), { left: 40, top: 50, width: 260, height: 180 });
  writePartyWindowLayout(storage, null);
  assert.equal(readPartyWindowLayout(storage), null);

  const clamped = clampPartyWindowLayout(
    { left: -20, top: 900, width: 40, height: 20 },
    { width: 800, height: 600 },
  );
  assert.equal(clamped.width, 180);
  assert.equal(clamped.height, 96);
  assert.equal(clamped.left, 8);
  assert.equal(clamped.top, 496);
});

test("party window template and styles support drag and resize", () => {
  const hbs = fs.readFileSync(path.join(rootDir, "templates/apps/party-hud.hbs"), "utf8");
  const css = fs.readFileSync(path.join(rootDir, "css/cts-dnd-35.css"), "utf8");
  const hud = fs.readFileSync(path.join(rootDir, "module/apps/party-hud.mjs"), "utf8");
  assert.match(hbs, /data-pw-drag/);
  assert.match(hbs, /data-pw-resize/);
  assert.match(css, /\.cts-pw-resize/);
  assert.match(hud, /_onPointerDown/);
  assert.match(hud, /clampPartyWindowLayout/);
});
