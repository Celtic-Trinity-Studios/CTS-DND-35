import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderHouseRulesWikiMarkdown } from "../module/helpers/house-rules-wiki.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, "..", "docs", "HOUSE-RULES.md");
const markdown = renderHouseRulesWikiMarkdown();

if (process.argv.includes("--check")) {
  const existing = fs.existsSync(outPath) ? fs.readFileSync(outPath, "utf8") : "";
  if (existing !== markdown) {
    console.error("docs/HOUSE-RULES.md is out of date. Run: node tools/generate-house-rules-wiki.mjs");
    process.exit(1);
  }
  console.log("docs/HOUSE-RULES.md is up to date.");
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, markdown, "utf8");
  console.log(`Wrote ${outPath} (${markdown.length} bytes).`);
}
