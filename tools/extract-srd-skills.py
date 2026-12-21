"""Extract 3.5e SRD skill rules text from srd-source/dnd35.db."""

import json
import re
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "srd-source" / "dnd35.db"
OUT = ROOT / "module" / "helpers" / "srd-skill-texts.mjs"


def clean_html(raw: str) -> str:
    s = str(raw or "").replace("\r", "")
    s = re.sub(r"</?div[^>]*>", "", s)
    s = re.sub(r"<p>\s*<h3>.*?</h3>\s*</p>", "", s, count=1, flags=re.I | re.S)
    s = re.sub(r"<h3>.*?</h3>", "", s, count=1, flags=re.I | re.S)
    s = re.sub(r"<p\s*/>", "", s)
    s = re.sub(r"<br\s*/?>", "<br>", s, flags=re.I)
    s = re.sub(r"[ \t]+\n", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def main() -> None:
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    rows = con.execute(
        "SELECT name, key_ability, trained, armor_check, psionic, full_text, reference FROM skill ORDER BY id"
    ).fetchall()
    payload = {}
    for row in rows:
        name = str(row["name"] or "").strip()
        psionic = str(row["psionic"] or "").strip().lower() == "yes"
        key = f"{name} (Psionic)" if name == "Concentration" and psionic else name
        payload[key] = {
            "name": name,
            "ability": str(row["key_ability"] or "").strip(),
            "trainedOnly": str(row["trained"] or "").strip().lower() == "yes",
            "armorCheck": str(row["armor_check"] or "").strip().lower() == "yes",
            "psionic": psionic,
            "source": "SRD 3.5",
            "description": clean_html(row["full_text"] or ""),
        }

    body = (
        "/**\n"
        " * 3.5e SRD skill rules text extracted from srd-source/dnd35.db.\n"
        " * Open Game Content. Regenerate with: python tools/extract-srd-skills.py\n"
        " */\n\n"
        "export const SRD_SKILL_TEXTS = "
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + ";\n"
    )
    OUT.write_text(body, encoding="utf-8")
    print(f"Wrote {len(payload)} skill texts to {OUT}")


if __name__ == "__main__":
    main()
