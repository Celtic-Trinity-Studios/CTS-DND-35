import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ATTACK_HOTKEY,
  CAST_HOTKEY,
  CHARACTER_SHEET_FALLBACK_HOTKEY,
  characterSheetBindingsForCastHotkey,
  hasPlainHotkey,
  panBindingsWithoutArrow,
  tokenMoveBindingsWithoutWasd,
} from "../module/helpers/canvas-hotkeys.mjs";

test("default canvas hotkeys pair Attack with Cast", () => {
  assert.equal(ATTACK_HOTKEY, "KeyA");
  assert.equal(CAST_HOTKEY, "KeyC");
  assert.equal(CHARACTER_SHEET_FALLBACK_HOTKEY, "KeyS");

  const entry = fs.readFileSync(path.resolve("module/cts-dnd-35.mjs"), "utf8");
  assert.match(entry, /editable:\s*\[\s*\{\s*key:\s*ATTACK_HOTKEY\s*\}\s*\]/);
  assert.match(entry, /editable:\s*\[\s*\{\s*key:\s*CAST_HOTKEY\s*\}\s*\]/);
  assert.equal(entry.includes('editable: [{ key: "KeyS" }]'), false);
  assert.match(entry, /migrateCanvasMovementHotkeys/);
});

test("character sheet moves from C to S when Cast also uses C", () => {
  const next = characterSheetBindingsForCastHotkey([{ key: "KeyC" }], [{ key: "KeyC" }]);
  assert.deepEqual(next, [{ key: "KeyS" }]);
  assert.equal(hasPlainHotkey(next, "KeyC"), false);
});

test("character sheet stays put when Cast is not on C", () => {
  assert.equal(characterSheetBindingsForCastHotkey([{ key: "KeyC" }], [{ key: "KeyS" }]), null);
});

test("character sheet stays put when it is already off C", () => {
  assert.equal(characterSheetBindingsForCastHotkey([{ key: "KeyS" }], [{ key: "KeyC" }]), null);
});

test("existing sheet S binding is kept when C is removed", () => {
  const next = characterSheetBindingsForCastHotkey(
    [{ key: "KeyC" }, { key: "KeyS" }],
    [{ key: "KeyC" }],
  );
  assert.deepEqual(next, [{ key: "KeyS" }]);
});

test("modified C bindings are left alone", () => {
  assert.equal(
    characterSheetBindingsForCastHotkey([{ key: "KeyC", modifiers: ["Shift"] }], [{ key: "KeyC" }]),
    null,
  );
  assert.equal(
    characterSheetBindingsForCastHotkey([{ key: "KeyC" }], [{ key: "KeyC", modifiers: ["Control"] }]),
    null,
  );
});

test("default WASD token movement moves onto the matching arrow", () => {
  assert.deepEqual(
    tokenMoveBindingsWithoutWasd([{ key: "KeyA" }], { wasd: "KeyA", arrow: "ArrowLeft" }),
    [{ key: "ArrowLeft" }],
  );
  assert.deepEqual(
    tokenMoveBindingsWithoutWasd([{ key: "KeyS" }], { wasd: "KeyS", arrow: "ArrowDown" }),
    [{ key: "ArrowDown" }],
  );
});

test("custom token movement keeps its key and still drops WASD", () => {
  assert.deepEqual(
    tokenMoveBindingsWithoutWasd(
      [{ key: "KeyA" }, { key: "KeyJ" }],
      { wasd: "KeyA", arrow: "ArrowLeft" },
    ),
    [{ key: "KeyJ" }],
  );
  assert.equal(
    tokenMoveBindingsWithoutWasd([{ key: "KeyJ" }], { wasd: "KeyA", arrow: "ArrowLeft" }),
    null,
  );
});

test("already remapped arrow movement is left alone", () => {
  assert.equal(
    tokenMoveBindingsWithoutWasd([{ key: "ArrowLeft" }], { wasd: "KeyA", arrow: "ArrowLeft" }),
    null,
  );
});

test("modified WASD movement bindings are left alone", () => {
  assert.equal(
    tokenMoveBindingsWithoutWasd(
      [{ key: "KeyA", modifiers: ["Shift"] }],
      { wasd: "KeyA", arrow: "ArrowLeft" },
    ),
    null,
  );
});

test("arrow pan keys are removed while numpad pan stays", () => {
  assert.deepEqual(
    panBindingsWithoutArrow([{ key: "ArrowLeft" }, { key: "Numpad4" }], "ArrowLeft"),
    [{ key: "Numpad4" }],
  );
  assert.equal(panBindingsWithoutArrow([{ key: "Numpad4" }], "ArrowLeft"), null);
});
