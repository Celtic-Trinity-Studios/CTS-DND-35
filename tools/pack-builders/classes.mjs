import { castingAbility, classCastingProfile } from "../../module/helpers/progression-casting.mjs";

/** Adjust a packed classes document. Return a replacement, or null to drop it. */
export function transform(doc, row, ctx) {
  const sc = doc?.system?.spellcasting;
  if (!sc) return doc;
  const p = classCastingProfile(doc);
  if (p.ownCaster && p.ability && !castingAbility(sc.ability)) sc.ability = p.ability;
  if (p.preparation && !sc.preparation && p.preparationSource !== "default") sc.preparation = p.preparation;
  if (p.tracks.length && !sc.advancement) sc.advancement = p.tracks.map((t) => ({ kind: t.kind, mode: t.mode, levels: [...t.levels] }));
  return doc;
}
