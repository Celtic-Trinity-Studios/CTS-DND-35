/**
 * Register imported races, skills, deities, and soulmelds into the live catalogs.
 * Shipped lists stay SRD-only; extra names appear after import.
 */

import { CTSDND35 } from "./config.mjs";
import { registerCompendiumRaces } from "./compendium-races.mjs";
import { registerImportedSkills } from "./imported-skills.mjs";
import { registerImportedDeities } from "./deities.mjs";
import { registerImportedSoulmelds } from "./special-classes.mjs";

export async function registerImportedContent() {
  CTSDND35.importedSkills ??= {};
  CTSDND35.importedDeities ??= [];
  CTSDND35.importedSoulmelds ??= { incarnate: [], soulborn: [], totemist: [] };
  const races = await registerCompendiumRaces();
  const skills = await registerImportedSkills();
  const deities = await registerImportedDeities();
  const soulmelds = await registerImportedSoulmelds();
  return { races, skills, deities, soulmelds };
}
