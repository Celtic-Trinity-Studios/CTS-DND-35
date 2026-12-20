import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function walkHbs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHbs(full, out);
    else if (entry.name.endsWith(".hbs")) out.push(full);
  }
  return out;
}

test("every Handlebars partial used by a template is preloaded", () => {
  const templatesRoot = path.resolve("templates");
  const preloadSrc = fs.readFileSync(path.resolve("module/helpers/templates.mjs"), "utf8");
  const used = new Set();
  for (const file of walkHbs(templatesRoot)) {
    const src = fs.readFileSync(file, "utf8");
    for (const match of src.matchAll(/\{\{>\s*"([^"]+)"/g)) {
      used.add(match[1]);
    }
  }
  assert.ok(used.size > 0, "expected templates to include at least one partial");
  for (const partial of used) {
    assert.equal(
      preloadSrc.includes(`"${partial}"`),
      true,
      `Partial ${partial} is used in a template but missing from preloadHandlebarsTemplates`
    );
  }
});
