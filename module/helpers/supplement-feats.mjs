/**
 * Extra OGL feats that are commonly used at 3.5e tables but are not in the
 * core SRD feat list packed from raw_feats.json.
 *
 * Open Game Content notice:
 * Races of Destiny, Copyright 2004, Wizards of the Coast, Inc.;
 * Authors Jesse Decker, David Noonan, Chris Thomasson, James Jacobs, Robin D. Laws.
 */

export const OGL_SUPPLEMENT_FEATS = Object.freeze([
  {
    name: "Able Learner",
    featType: "racial",
    prerequisites: "Human or doppelganger. This feat may only be taken at 1st level.",
    source: "Races of Destiny (OGL)",
    description:
      "<p>You have a great aptitude for learning.</p>" +
      "<p><strong>Prerequisite:</strong> Human or doppelganger.</p>" +
      "<p><strong>Benefit:</strong> All skill ranks cost 1 skill point for you to purchase, even if the skill is cross-class for you. The maximum number of ranks you can purchase in a cross-class skill remains the same. This feat does not affect the skill point cost to learn a language or to gain literacy (for a barbarian or other illiterate character).</p>" +
      "<p><strong>Normal:</strong> Cross-class skills cost 2 skill points per rank.</p>" +
      "<p><strong>Special:</strong> This feat may only be taken at 1st level.</p>",
  },
]);
