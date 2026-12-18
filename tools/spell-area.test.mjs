import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  computeCoveredSquares,
  computeSquarePerimeterEdges,
  extractSpellHeaderFields,
  formatRemainingDuration,
  getAreaTargetFilter,
  parseSpellArea,
  parseSpellDuration,
  resolveSpellPersistence,
  schoolColorHex,
  squareCentroid,
} from "../module/helpers/spell-area.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRD_SPELLS_PATH = path.resolve(__dirname, "../srd-source/foundry_spells.json");

test("extractSpellHeaderFields reads both SRD HTML table rows and plain lines", () => {
  const html = `
    <div><table>
      <tr><td><b>Range:</b></td><td>Close (25 ft. + 5 ft./2 levels)</td></tr>
      <tr><td><b>Target or Area:</b></td><td>One object or a 10-ft. square</td></tr>
      <tr><td><b>Duration:</b></td><td>1 round/level (D)</td></tr>
    </table></div>
  `;
  const fields = extractSpellHeaderFields(html);
  assert.equal(fields.range, "Close (25 ft. + 5 ft./2 levels)");
  assert.equal(fields["target or area"], "One object or a 10-ft. square");
  assert.equal(fields.duration, "1 round/level (D)");

  const plain = "<p><strong>Area:</strong> 20-ft.-radius spread</p><p><strong>Duration:</strong> 10 min./level</p>";
  const pf = extractSpellHeaderFields(plain);
  assert.equal(pf.area, "20-ft.-radius spread");
  assert.equal(pf.duration, "10 min./level");
});

test("parseSpellDuration classifies instantaneous vs persistent durations accurately", () => {
  assert.equal(parseSpellDuration("Instantaneous", 5).isPersistent, false);
  assert.equal(parseSpellDuration("Instantaneous; see text", 5).isPersistent, false);
  assert.equal(parseSpellDuration("See text", 5).isPersistent, false);
  assert.equal(parseSpellDuration("", 5).isPersistent, false);

  const r1 = parseSpellDuration("1 round/level (D)", 5);
  assert.equal(r1.isPersistent, true);
  assert.equal(r1.rounds, 5);
  assert.equal(r1.dismissible, true);

  const r1Ext = parseSpellDuration("1 round/level (D)", 5, { extended: true });
  assert.equal(r1Ext.rounds, 10);

  const m1 = parseSpellDuration("10 min./level (D)", 3);
  assert.equal(m1.isPersistent, true);
  assert.equal(m1.rounds, 300);

  const perm = parseSpellDuration("Permanent (D)", 5);
  assert.equal(perm.isPersistent, true);
  assert.equal(perm.permanent, true);
  assert.equal(perm.rounds, null);

  const conc = parseSpellDuration("Concentration, up to 1 min./level (D)", 5);
  assert.equal(conc.isPersistent, true);
  assert.equal(conc.concentration, true);
  assert.equal(conc.rounds, null);

  const dice = parseSpellDuration("2d4 rounds (D)", 5);
  assert.equal(dice.isPersistent, true);
  assert.equal(dice.rounds, null);

  const fullRd = parseSpellDuration("1 full round", 7);
  assert.equal(fullRd.isPersistent, true);
  assert.equal(fullRd.rounds, 1);

  const day = parseSpellDuration("One day/level", 4);
  assert.equal(day.isPersistent, true);
  assert.equal(day.rounds, 57600);
});

test("computeCoveredSquares returns accurate 3.5e SRD grid squares", () => {
  // 5-ft diameter (Flaming Sphere) -> single square
  const single = computeCoveredSquares({ gx: 4, gy: 5 }, { shape: "circle", radiusFt: 2.5 });
  assert.deepEqual(single, [{ gx: 4, gy: 5 }]);

  // 5-ft radius -> 3x3 = 9 squares in 5-10-5
  const r5 = computeCoveredSquares({ gx: 0, gy: 0 }, { shape: "circle", radiusFt: 5 });
  assert.equal(r5.length, 9);

  // 10-ft radius -> 5x5 minus 4 corners = 21 squares in 5-10-5
  const r10 = computeCoveredSquares({ gx: 0, gy: 0 }, { shape: "circle", radiusFt: 10 });
  assert.equal(r10.length, 21);

  // 10-ft square (Grease) -> 2x2 = 4 squares
  const sq10 = computeCoveredSquares({ gx: 2, gy: 3 }, { shape: "rect", widthFt: 10, heightFt: 10 });
  assert.equal(sq10.length, 4);
  assert.deepEqual(sq10, [
    { gx: 2, gy: 3 },
    { gx: 3, gy: 3 },
    { gx: 2, gy: 4 },
    { gx: 3, gy: 4 },
  ]);

  // 15-ft cone pointing east (0 deg) excludes origin square
  const cone = computeCoveredSquares({ gx: 0, gy: 0 }, { shape: "cone", lengthFt: 15, angleDeg: 90 }, { angleDeg: 0 });
  assert.ok(cone.length >= 6);
  assert.ok(!cone.some((s) => s.gx === 0 && s.gy === 0));
  assert.ok(cone.every((s) => s.gx > 0));

  // 20-ft wall pointing east (not fromCaster) includes origin square
  const wall = computeCoveredSquares({ gx: 1, gy: 1 }, { shape: "line", lengthFt: 20, widthFt: 5, fromCaster: false }, { angleDeg: 0 });
  assert.ok(wall.some((s) => s.gx === 1 && s.gy === 1));
  assert.ok(wall.some((s) => s.gx === 5 && s.gy === 1));
  assert.equal(wall.length, 5);

  // 20-ft line from caster skips origin square
  const line = computeCoveredSquares({ gx: 1, gy: 1 }, { shape: "line", lengthFt: 20, widthFt: 5, fromCaster: true }, { angleDeg: 0 });
  assert.ok(!line.some((s) => s.gx === 1 && s.gy === 1));
  assert.equal(line.length, 4);
});

test("computeSquarePerimeterEdges and squareCentroid work on multi-square blocks", () => {
  const block = [
    { gx: 0, gy: 0 },
    { gx: 1, gy: 0 },
    { gx: 0, gy: 1 },
    { gx: 1, gy: 1 },
  ];
  const edges = computeSquarePerimeterEdges(block);
  assert.equal(edges.length, 8);
  const c = squareCentroid(block);
  assert.deepEqual(c, { x: 1, y: 1 });
});

test("schoolColorHex and formatRemainingDuration return sensible defaults", () => {
  assert.equal(schoolColorHex("Evocation"), 0xf77f00);
  assert.equal(schoolColorHex("Conjuration (Creation)"), 0x2ec4b6);
  assert.equal(schoolColorHex("unknown"), 0x3a86ff);
  assert.equal(formatRemainingDuration(1), "1 rd");
  assert.equal(formatRemainingDuration(5), "5 rds");
  assert.equal(formatRemainingDuration(30), "3 min");
  assert.equal(formatRemainingDuration(600), "1 hr");
  assert.equal(formatRemainingDuration(null, "Permanent"), "Permanent");
});

test("resolveSpellPersistence accurately classifies iconic SRD spells", () => {
  if (!fs.existsSync(SRD_SPELLS_PATH)) return;
  const spells = JSON.parse(fs.readFileSync(SRD_SPELLS_PATH, "utf8"));
  const byName = (name) => spells.find((s) => s.name.toLowerCase() === name.toLowerCase());

  // Instantaneous spells must NOT be persistent
  for (const name of ["Fireball", "Burning Hands", "Lightning Bolt", "Magic Missile"]) {
    const sp = byName(name);
    assert.ok(sp, `Missing SRD spell: ${name}`);
    const res = resolveSpellPersistence(sp, 5);
    assert.equal(res.isPersistentArea, false, `${name} should not be persistent`);
  }

  // Non-spatial persistent spells must NOT produce an area
  for (const name of ["Ray of Enfeeblement", "Summon Monster I", "Acid Arrow", "Spiritual Weapon", "Control Weather"]) {
    const sp = byName(name);
    assert.ok(sp, `Missing SRD spell: ${name}`);
    const res = resolveSpellPersistence(sp, 5);
    assert.equal(res.isPersistentArea, false, `${name} should not draw a grid area`);
  }

  // Persistent area spells MUST produce the right shape
  const expected = [
    ["Grease", "rect", { widthFt: 10, heightFt: 10 }],
    ["Web", "circle", { radiusFt: 20 }],
    ["Fog Cloud", "circle", { radiusFt: 20 }],
    ["Entangle", "circle", { radiusFt: 40 }],
    ["Silence", "circle", { radiusFt: 20 }],
    ["Cloudkill", "circle", { radiusFt: 20 }],
    ["Stinking Cloud", "circle", { radiusFt: 20 }],
    ["Acid Fog", "circle", { radiusFt: 20 }],
    ["Black Tentacles", "circle", { radiusFt: 20 }],
    ["Glitterdust", "circle", { radiusFt: 10 }],
    ["Sleet Storm", "circle", { radiusFt: 40 }],
    ["Flaming Sphere", "circle", { radiusFt: 2.5 }],
    ["Antimagic Field", "circle", { radiusFt: 10, centeredOnCaster: true }],
    ["Obscuring Mist", "circle", { radiusFt: 20, centeredOnCaster: true }],
    ["Detect Magic", "cone", { lengthFt: 60, fromCaster: true }],
    ["Gust of Wind", "line", { lengthFt: 60, fromCaster: true }],
    ["Wall of Fire", "line", { lengthFt: 100, fromCaster: false }],
    ["Wind Wall", "paint", { paintable: true, maxSquares: 10 }],
    ["Spike Growth", "paint", { paintable: true, maxSquares: 80 }],
    ["Zone of Truth", "circle", { radiusFt: 20 }],
  ];

  for (const [name, shape, props] of expected) {
    const sp = byName(name);
    assert.ok(sp, `Missing SRD spell: ${name}`);
    const res = resolveSpellPersistence(sp, 5);
    assert.equal(res.isPersistentArea, true, `${name} should be a persistent area spell`);
    assert.equal(res.area.shape, shape, `${name} expected shape ${shape}, got ${res.area.shape}`);
    for (const [k, v] of Object.entries(props)) {
      assert.equal(res.area[k], v, `${name}.${k} expected ${v}, got ${res.area[k]}`);
    }
  }
});

test("paintable spells are detected only when player chooses coverage", () => {
  // Caltrops (Spell Compendium) — "Area: See text", no duration field -> defaults to 1 rd/level & 1 + floor(cl/2) sq
  const caltrops1 = resolveSpellPersistence({ name: "Caltrops", system: { description: "<p>Conjures caltrops.</p>" } }, 1);
  assert.equal(caltrops1.isPaintable, true);
  assert.equal(caltrops1.isPersistentArea, true);
  assert.equal(caltrops1.area.maxSquares, 1);
  assert.equal(caltrops1.duration.rounds, 1);

  const caltrops4 = resolveSpellPersistence(
    {
      name: "Caltrops",
      system: {
        duration: { value: "1 round/level" },
        description: "<table><tr><td><b>Area:</b></td><td>See text</td></tr></table><p>Covers one 5-ft. square, plus one additional 5-ft. square per two caster levels.</p>",
      },
    },
    4,
  );
  assert.equal(caltrops4.isPaintable, true);
  assert.equal(caltrops4.area.maxSquares, 3);
  assert.equal(caltrops4.duration.rounds, 4);

  // Fire Storm (instantaneous, shapeable) -> paintable, NOT persistent
  const fireStorm = resolveSpellPersistence(
    { name: "Fire Storm", system: { area: "Two 10-ft. cubes per level (S)", duration: "Instantaneous" } },
    15,
  );
  assert.equal(fireStorm.isPaintable, true);
  assert.equal(fireStorm.isPersistentArea, false);
  assert.equal(fireStorm.area.maxSquares, 120);

  // Reverse Gravity (persistent, shapeable) -> 10-ft cube = 4 squares per 2 levels
  const revGrav = resolveSpellPersistence(
    { name: "Reverse Gravity", system: { area: "Up to one 10-ft. cube per two levels (S)", duration: "1 round/level (D)" } },
    10,
  );
  assert.equal(revGrav.isPaintable, true);
  assert.equal(revGrav.area.maxSquares, 20);

  // Wall of Stone (1 5-ft square/level (S)) -> 1 sq/CL
  const wallStone = resolveSpellPersistence(
    { name: "Wall of Stone", system: { effect: "Stone wall whose area is up to one 5-ft. square/level (S)", duration: "Instantaneous" } },
    9,
  );
  assert.equal(wallStone.isPaintable, true);
  assert.equal(wallStone.area.maxSquares, 9);

  // Silent Image (four 10-ft cubes + one 10-ft cube/level (S)) -> (4 + 3) * 4 = 28 sq at CL 3
  const silentImg = resolveSpellPersistence(
    { name: "Silent Image", system: { effect: "Visual figment that cannot extend beyond four 10-ft. cubes + one 10-ft. cube/level (S)", duration: "Concentration" } },
    3,
  );
  assert.equal(silentImg.isPaintable, true);
  assert.equal(silentImg.area.maxSquares, 28);

  // Guards and Wards (200 sq. ft./level (S)) -> 8 sq/CL
  const gw = resolveSpellPersistence(
    { name: "Guards and Wards", system: { area: "Up to 200 sq. ft./level (S)", duration: "2 hours/level (D)" } },
    11,
  );
  assert.equal(gw.isPaintable, true);
  assert.equal(gw.area.maxSquares, 88);

  // Fixed-shape & non-area spells MUST NOT be paintable
  assert.equal(resolveSpellPersistence({ name: "Fireball", system: { area: "20-ft.-radius spread" } }, 5).isPaintable, false);
  assert.equal(resolveSpellPersistence({ name: "Grease", system: { area: "One object or a 10-ft. square", duration: "1 round/level" } }, 5).isPaintable, false);
  assert.equal(resolveSpellPersistence({ name: "Web", system: { area: "20-ft.-radius spread", duration: "10 min./level" } }, 5).isPaintable, false);
  assert.equal(resolveSpellPersistence({ name: "Burning Hands", system: { area: "15-ft. cone" } }, 5).isPaintable, false);
  assert.equal(resolveSpellPersistence({ name: "Earthquake", system: { area: "80-ft.-radius spread (S)", duration: "1 round" } }, 15).isPaintable, false);
  assert.equal(resolveSpellPersistence({ name: "Enlarge Person", system: { target: "One humanoid creature", duration: "1 min./level" } }, 5).isPaintable, false);
});

test("instantaneous area spells produce full area geometry for targeting", () => {
  const fb = resolveSpellPersistence(
    { name: "Fireball", system: { area: "20-ft.-radius spread", duration: "Instantaneous", range: "Long (400 ft. + 40 ft./level)" } },
    5,
  );
  assert.equal(fb.isPersistentArea, false);
  assert.equal(fb.area?.shape, "circle");
  assert.equal(fb.area?.radiusFt, 20);
  const fbSquares = computeCoveredSquares({ gx: 10, gy: 10 }, fb.area);
  const hasSq = (gx, gy) => fbSquares.some((s) => s.gx === gx && s.gy === gy);
  assert.equal(hasSq(10, 10), true); // center
  assert.equal(hasSq(14, 10), true); // 20 ft east
  assert.equal(hasSq(12, 12), true); // 15 ft SE (5-10-5)
  assert.equal(hasSq(15, 10), false); // 25 ft east (outside)

  const lb = resolveSpellPersistence(
    { name: "Lightning Bolt", system: { area: "120-ft. line", duration: "Instantaneous", range: "120 ft." } },
    5,
    { rangeFt: 120 },
  );
  assert.equal(lb.isPersistentArea, false);
  assert.equal(lb.area?.shape, "line");
  assert.equal(lb.area?.lengthFt, 120);
  assert.equal(lb.area?.fromCaster, true);

  const bh = resolveSpellPersistence(
    { name: "Burning Hands", system: { area: "Cone-shaped burst", duration: "Instantaneous", range: "15 ft." } },
    5,
    { rangeFt: 15 },
  );
  assert.equal(bh.isPersistentArea, false);
  assert.equal(bh.area?.shape, "cone");
  assert.equal(bh.area?.lengthFt, 15);
  assert.equal(bh.area?.fromCaster, true);
});

test("getAreaTargetFilter distinguishes allies-only, enemies-only, and all", () => {
  assert.equal(getAreaTargetFilter("20-ft.-radius spread"), "all");
  assert.equal(getAreaTargetFilter("The caster and all allies within a 50-ft. burst, centered on the caster"), "allies");
  assert.equal(getAreaTargetFilter("All enemies within 50 ft."), "enemies");
  assert.equal(getAreaTargetFilter("All allies and foes within a 40-ft.-radius burst centered on you"), "all");
  assert.equal(getAreaTargetFilter(""), "all");
});

test("headerless / Hero Lab spells resolve area via known-spell and prose fallbacks", () => {
  // Exact Hero Lab Fireball shape: no system.area, no SRD table header, prose only
  const hlFireball = resolveSpellPersistence(
    {
      name: "Fireball",
      system: {
        school: "Evocation",
        spellLevel: 3,
        range: { value: "Long (400 ft. + 40 ft./level)", units: "" },
        target: { value: "", type: "" },
        duration: { value: "Instantaneous", units: "" },
        description: "<p>A fireball spell is an explosion of flame that detonates with a low roar and deals 1d6 points of fire damage per caster level (maximum 10d6) to every creature within the area (a 20 ft. radius spread). Unattended objects also take this damage.</p>",
      },
    },
    8,
  );
  assert.equal(hlFireball.area?.shape, "circle");
  assert.equal(hlFireball.area?.radiusFt, 20);
  assert.equal(hlFireball.isPersistentArea, false);

  // Headerless Burning Hands & Lightning Bolt even without range field
  const hlBh = resolveSpellPersistence({ name: "Burning Hands", system: { description: "<p>A cone of searing flame shoots from your fingertips.</p>" } }, 5);
  assert.equal(hlBh.area?.shape, "cone");
  assert.equal(hlBh.area?.lengthFt, 15);
  assert.equal(hlBh.area?.fromCaster, true);

  const hlLb = resolveSpellPersistence({ name: "Lightning Bolt", system: { description: "<p>You release a powerful stroke of electrical energy.</p>" } }, 5);
  assert.equal(hlLb.area?.shape, "line");
  assert.equal(hlLb.area?.lengthFt, 120);
  assert.equal(hlLb.area?.fromCaster, true);

  // Non-SRD / Spell Compendium prose-only spell (not in KNOWN_SPELL_AREAS)
  const scSphere = resolveSpellPersistence(
    {
      name: "Scintillating Sphere",
      system: {
        description: "<p>A 20 foot radius burst of electricity explodes outward, dealing 1d6/level electricity damage.</p>",
      },
    },
    8,
  );
  assert.equal(scSphere.area?.shape, "circle");
  assert.equal(scSphere.area?.radiusFt, 20);

  // Headerless single-target spell mentioning distance must NOT become an AoE
  const hlMm = resolveSpellPersistence(
    {
      name: "Magic Missile",
      system: {
        description: "<p>A missile of magical energy darts forth and strikes targets within 15 feet of each other.</p>",
      },
    },
    5,
  );
  assert.equal(hlMm.area, null);
});
