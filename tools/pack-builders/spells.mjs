import { srdSpell } from "../../module/helpers/magic-meta.mjs";

/** Adjust a packed spells document. Return a replacement, or null to drop it. */
export function transform(doc, row, ctx) {
  const s = doc?.system;
  const srd = s && srdSpell(doc.name);
  if (!srd) return doc;
  s.srdName = doc.name;
  const desc = String(s.description?.value ?? s.description ?? "");
  if (srd.save && !/saving throw/i.test(desc)) s.saveText = srd.save;
  if (srd.subschools.length) s.subschool = srd.subschools.join(", ");
  if (srd.descriptors.length) s.descriptors = srd.descriptors.join(", ");
  if (srd.gp > 1) s.materialCost = srd.gp;
  if (srd.xp > 0) s.xpCost = srd.xp;
  return doc;
}
