/**
 * Extra OGL feats that are commonly used at 3.5e tables but are not in the
 * core SRD feat list packed from raw_feats.json.
 *
 * Open Game Content notice:
 * Races of Destiny, Copyright 2004, Wizards of the Coast, Inc.;
 * Authors Jesse Decker, David Noonan, Chris Thomasson, James Jacobs, Robin D. Laws.
 * Complete Champion, Copyright 2007, Wizards of the Coast, Inc.;
 * Races of Eberron, Copyright 2005, Wizards of the Coast, Inc.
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
  {
    name: "Master Linguist",
    featType: "general",
    prerequisites: "Ability to speak four or more languages.",
    source: "Races of Eberron (OGL)",
    description:
      "<p>You have a broad knowledge of language.</p>" +
      "<p><strong>Prerequisite:</strong> Ability to speak four or more languages.</p>" +
      "<p><strong>Benefit:</strong> Each time you gain a level, including the level at which you select this feat, you learn a new language (as if you had spent 1 skill point on the Speak Language skill).</p>",
  },
  {
    name: "Knowledge Devotion",
    featType: "domain",
    prerequisites: "Knowledge (any) 5 ranks",
    source: "Complete Champion (OGL)",
    description:
      "<p>You can use your knowledge to exploit your foes' weaknesses and overcome their strengths.</p>" +
      "<p><strong>Prerequisite:</strong> Knowledge (any) 5 ranks.</p>" +
      "<p><strong>Benefit:</strong> Upon selecting this feat, you immediately add one Knowledge skill of your choice to your list of class skills. Thereafter, you treat that skill as a class skill, regardless of which class you are advancing in. Set the feat's Choice to that Knowledge skill.</p>" +
      "<p>Whenever you fight a creature, you can make a Knowledge check based on its type, as described on page 78 of the Player's Handbook, provided that you have at least one rank in the appropriate Knowledge skill. You then receive an insight bonus on attack rolls and damage rolls against that creature type for the remainder of the combat.</p>" +
      "<p>The amount of the bonus depends on your Knowledge check result: 15 or lower, +1; 16–25, +2; 26–30, +3; 31–35, +4; 36 or higher, +5.</p>" +
      "<p>You can make only one Knowledge check per creature type per combat. If you fight creatures of multiple types during the same combat, you can make one Knowledge check per type. A half-dragon uses the dragon check already made this combat, or a Knowledge (arcana) check if none has been made yet.</p>" +
      "<p>This benefit is an extraordinary ability.</p>",
  },
]);
