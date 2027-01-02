/**
 * Register imported races, skills, deities, and soulmelds into the live catalogs.
 * Shipped lists stay SRD-only; extra names appear after import.
 */

import { CTSDND35 } from "./config.mjs";
import { hydrateRacesUsedByActors, registerCompendiumRaces } from "./compendium-races.mjs";
import { registerImportedSkills } from "./imported-skills.mjs";
import { registerImportedDeities } from "./deities.mjs";
import { deferImportedSoulmelds } from "./special-classes.mjs";

export async function registerImportedContent() {
  CTSDND35.importedSkills ??= {};
  CTSDND35.importedDeities ??= [];
  CTSDND35.importedSoulmelds ??= { incarnate: [], soulborn: [], totemist: [] };
  const races = await registerCompendiumRaces();
  if (typeof game !== "undefined") await hydrateRacesUsedByActors(game.actors);
  const skills = await registerImportedSkills();
  const deities = await registerImportedDeities();
  // Loaded on demand when an actor with meldshaper levels is prepared.
  deferImportedSoulmelds();
  return { races, skills, deities };
}
