import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  artificerInfusionEntries,
  artificerInfusionUseSummary,
} from "../module/helpers/artificer-infusions.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const entries = artificerInfusionEntries({
  maxLevel: 1,
  customSpells: [
    { name: "Identify", level: 1, uuid: "Item.identify" },
    { name: "Bear's Endurance", level: 2, uuid: "Item.bear" },
    { name: "Identify", level: 1 },
  ],
  spells: [
    { name: "Light", uuid: "Item.light", classLevels: "Artificer 1" },
    { name: "Fireball", uuid: "Item.fireball", classLevels: "Wizard 3" },
    { name: "Magic Weapon", uuid: "Item.magic-weapon" },
  ],
  levelForSpell: (spell) => {
    if (spell.name === "Light") return 1;
    if (spell.name === "Magic Weapon") return 1;
    if (spell.name === "Fireball") return null;
    return null;
  },
});

assert.deepEqual(
  entries.map((entry) => entry.name),
  ["Identify", "Light", "Magic Weapon"]
);
assert.equal(entries.find((entry) => entry.name === "Identify").uuid, "Item.identify");
assert.equal(artificerInfusionEntries({ maxLevel: 0, customSpells: [{ name: "Light", level: 1 }] }).length, 0);

assert.deepEqual(artificerInfusionUseSummary(1, 10), [{ level: 1, base: 2, bonus: 0, total: 2 }]);
assert.deepEqual(artificerInfusionUseSummary(1, 12), [{ level: 1, base: 2, bonus: 1, total: 3 }]);
assert.equal(artificerInfusionUseSummary(5, 14).find((row) => row.level === 2).total, 4);

const wizard = fs.readFileSync(path.join(rootDir, "templates/apps/character-wizard.hbs"), "utf8");
const levelUp = fs.readFileSync(path.join(rootDir, "templates/apps/level-up-wizard.hbs"), "utf8");
const wizardJs = fs.readFileSync(path.join(rootDir, "module/apps/character-wizard.mjs"), "utf8");
assert.match(wizard, /Artificers know every infusion/);
assert.match(wizard, /infusionOnly/);
assert.match(wizard, /Prepared caster mode: spell picks are optional references/);
assert.match(levelUp, /Newly available infusions are added automatically/);
assert.match(wizardJs, /context\.infusionOnly/);
assert.match(wizardJs, /grantArtificerInfusions/);
const grantJs = fs.readFileSync(path.join(rootDir, "module/helpers/artificer-infusions.mjs"), "utf8");
assert.match(grantJs, /dedupeArtificerInfusions/);
assert.match(grantJs, /infusionGrants/);

console.log("artificer infusion tests passed");
