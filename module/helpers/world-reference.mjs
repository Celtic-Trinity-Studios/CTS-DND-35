/**
 * Rules reference journal. Original summaries of SRD 3.5 rules.
 */

import { SRD_DISEASES, SRD_POISONS } from "./world-afflictions.mjs";

export const REFERENCE_NAME = "3.5e Rules Reference";
export const REFERENCE_VERSION = 1;

const list = (rows) => `<ul>${rows.map(([k, v]) => `<li><strong>${k}:</strong> ${v}</li>`).join("")}</ul>`;
const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const h = (t) => `<h2>${t}</h2>`;
const p = (t) => `<p>${t}</p>`;
const dash = (s) => (s === "0" ? "—" : s);

const PAGES = [
  ["Combat Actions", [
    p("A round lasts 6 seconds. On your turn take one standard action and one move action, two move actions, or one full-round action. You also get one swift or immediate action per round and a reasonable number of free actions."),
    h("Starting a fight"),
    list([
      ["Initiative", "d20 + Dex modifier. Act from highest to lowest. Ties go to the higher modifier, then a reroll."],
      ["Surprise", "Creatures aware of the enemy get one standard or move action before the first full round."],
      ["Flat-footed", "Until your first turn you lose your Dex bonus to AC and cannot make attacks of opportunity."],
    ]),
    h("Actions"),
    table(["Type", "Examples"], [
      ["Standard", "Attack, cast most spells, total defense (+4 dodge AC), aid another, feint, ready, drink a potion, use a skill"],
      ["Move", "Move your speed, draw a weapon, stand up, pick up an item, open a door, load a light crossbow, mount"],
      ["Full-round", "Full attack, charge, run, withdraw, coup de grace, load a heavy crossbow, cast a 1-round spell"],
      ["Free", "Speak briefly, drop an item, drop prone, stop concentrating"],
      ["Swift / immediate", "Quickened spells (swift, on your turn). Feather fall (immediate, any time; uses your next swift action)"],
    ]),
    list([
      ["5-foot step", "Free, once per round, only if you move no other distance. Does not provoke. Not allowed in difficult terrain."],
      ["Charge", "Move at least 10 ft and up to double speed in a straight line, then make one attack at +2. Take −2 AC until your next turn."],
      ["Run", "Four times your speed in a straight line (three in heavy armor). You lose your Dex bonus to AC."],
      ["Withdraw", "Move up to double speed. Leaving your starting square does not provoke."],
      ["Fight defensively", "−4 on attacks for +2 dodge AC. With 5 ranks in Tumble the bonus is +3."],
      ["Ready and delay", "Ready an action for a trigger and act just before it. Delay moves you later in the order."],
      ["Aid another", "Hit AC 10 to give an ally +2 on their next attack or +2 AC against one foe."],
    ]),
    h("Attacks of opportunity"),
    p("Leaving a threatened square, making a ranged attack, casting, drinking a potion, standing up, or picking up an item provokes one free melee attack. Each creature gets one per round unless it has Combat Reflexes."),
    h("Attack rolls"),
    list([
      ["Natural 20 and 1", "A natural 20 always hits and a natural 1 always misses."],
      ["Critical hits", "Roll in the threat range, then roll again to confirm. A confirmed crit multiplies damage dice and flat bonuses. Extra dice such as sneak attack are not multiplied."],
      ["Flanking", "+2 on melee attacks when an ally threatens the foe from the opposite side."],
      ["Range", "−2 per range increment beyond the first. Shooting into melee is −4."],
      ["Two weapons", "−6 main and −10 off hand. A light off-hand weapon cuts each penalty by 2, and Two-Weapon Fighting cuts 2 more from the main hand and 6 from the off hand."],
    ]),
  ]],

  ["Combat Maneuvers", [
    p("Size modifier for maneuvers: +4 per size above Medium, −4 per size below. Most maneuvers provoke unless you have the matching Improved feat."),
    list([
      ["Bull rush", "Move into the foe's space, then opposed Strength checks with size modifiers. Win to push 5 ft, plus 5 ft per 5 points of margin if you follow."],
      ["Disarm", "Opposed attack rolls. Two-handed weapons +4, light weapons −4. If you fail, the foe may try to disarm you."],
      ["Feint", "Bluff against Sense Motive + base attack bonus. Win and the foe loses its Dex bonus against your next melee attack."],
      ["Grapple", "Melee touch attack, then opposed grapple checks (BAB + Str + size). While grappling you lose your Dex bonus against others. Later checks can damage, pin, move, or escape."],
      ["Overrun", "The foe may step aside. If it blocks, make a Strength check against its Strength or Dexterity. Win to knock it prone and pass through."],
      ["Sunder", "Opposed attack rolls. Win to deal damage to the held weapon or shield, reduced by its hardness."],
      ["Trip", "Melee touch attack, then Strength against the foe's Strength or Dexterity, with size modifiers. Four or more legs give +4 to resist. A failed check lets the foe try to trip you."],
      ["Demoralize", "Intimidate against d20 + HD + Wis modifier. Win to shake the foe for 1 round, +1 round per 5 points of margin."],
      ["Coup de grace", "Full-round action against a helpless foe. Automatic critical hit, then Fortitude DC 10 + damage or die."],
    ]),
  ]],

  ["Cover, Concealment, and Modifiers", [
    h("Cover"),
    table(["Cover", "Effect"], [
      ["Cover", "+4 AC, +2 on Reflex saves. Foes cannot make attacks of opportunity against you."],
      ["Soft cover (creatures)", "+4 AC against ranged attacks only."],
      ["Improved cover", "+8 AC, +4 on Reflex saves, +10 Hide, improved evasion."],
      ["Total cover", "Cannot be attacked directly."],
    ]),
    h("Concealment"),
    table(["Concealment", "Effect"], [
      ["Concealment (fog, dim light, foliage)", "20% miss chance."],
      ["Total concealment (darkness, invisible foe)", "50% miss chance. Guess the square. No attacks of opportunity."],
    ]),
    p("Concealment lets you attempt Hide checks. Several sources do not add together."),
    h("Common modifiers"),
    table(["Situation", "Melee", "Ranged"], [
      ["Attacker on higher ground", "+1", "+0"],
      ["Attacker invisible", "+2", "+2"],
      ["Attacker prone", "−4", "—"],
      ["Defender prone", "+4", "−4"],
      ["Defender stunned, cowering, or off balance", "+2", "+2"],
      ["Defender kneeling or sitting", "+2", "−2"],
      ["Defender helpless", "+4", "+0"],
    ]),
  ]],

  ["Conditions", [
    list([
      ["Ability damaged", "Temporary loss. Heals 1 point per ability each night. Str 0 leaves you helpless, Dex 0 paralyzed, Con 0 dead, and a mental score of 0 unconscious."],
      ["Ability drained", "Permanent loss. Only magic restores it."],
      ["Blinded", "−2 AC, lose Dex bonus to AC, half speed, 50% miss chance, −4 on Search and most Str and Dex skills."],
      ["Confused", "Roll d% each round: 01–10 attack the caster, 11–20 act normally, 21–50 babble, 51–70 flee, 71–100 attack the nearest creature."],
      ["Cowering", "No actions, −2 AC, lose Dex bonus to AC."],
      ["Dazed", "No actions, but no AC penalty."],
      ["Dazzled", "−1 on attacks, Search, and Spot."],
      ["Deafened", "−4 initiative, fail Listen checks, 20% chance to lose spells with verbal components."],
      ["Entangled", "Half speed, cannot run or charge, −2 attacks, −4 Dex. Casting needs Concentration DC 15 + spell level."],
      ["Exhausted", "Half speed, −6 Str and Dex. An hour of rest reduces it to fatigued."],
      ["Fascinated", "Stands and watches. −4 on Spot and Listen. A threat allows a new save and an obvious threat ends it."],
      ["Fatigued", "Cannot run or charge, −2 Str and Dex. More fatigue causes exhaustion. Eight hours of rest ends it."],
      ["Flat-footed", "Lose Dex bonus to AC. No attacks of opportunity."],
      ["Frightened", "Flees. −2 on attacks, saves, skill checks, and ability checks."],
      ["Grappling", "Does not threaten, loses Dex bonus to AC except against the grappler, cannot move freely."],
      ["Helpless", "Treated as Dex 0 (−5 AC). Melee attacks gain +4. Vulnerable to coup de grace."],
      ["Incorporeal", "Harmed only by magic and other incorporeal beings. 50% chance to ignore corporeal damage except force and ghost touch."],
      ["Invisible", "+2 on attacks and the target loses its Dex bonus. Has total concealment."],
      ["Nauseated", "Only a single move action each turn."],
      ["Panicked", "Drops held items and flees. −2 on saves, skill checks, and ability checks. Cowers if cornered."],
      ["Paralyzed", "Helpless with Str and Dex treated as 0. Only mental actions."],
      ["Petrified", "Turned to stone and unconscious."],
      ["Pinned", "Held immobile in a grapple. −4 AC against others."],
      ["Prone", "−4 on melee attacks. Melee attacks against you +4, ranged −4. Standing is a move action that provokes."],
      ["Shaken", "−2 on attacks, saves, skill checks, and ability checks."],
      ["Sickened", "−2 on attacks, weapon damage, saves, skill checks, and ability checks."],
      ["Staggered", "Only a single move or standard action each turn."],
      ["Stunned", "Drops held items, no actions, −2 AC, lose Dex bonus to AC."],
      ["Turned", "Flees for 10 rounds, or cowers if it cannot."],
      ["Unconscious", "Knocked out and helpless."],
    ]),
    p("Fear stacks: a shaken creature that is shaken again becomes frightened, and a frightened one becomes panicked."),
  ]],

  ["Injury, Dying, and Healing", [
    table(["Hit points", "State"], [
      ["1 or more", "Healthy."],
      ["0", "Disabled. One move or standard action per turn. A strenuous action costs 1 HP."],
      ["−1 to −9", "Dying and unconscious. Each round there is a 10% chance to stabilize; otherwise lose 1 HP."],
      ["−10 or less", "Dead."],
    ]),
    list([
      ["First aid", "A DC 15 Heal check (standard action) stabilizes a dying creature. Any healing also does."],
      ["Stable", "No further loss. Each hour there is a 10% chance to wake up disabled. Without care, a failure costs 1 HP."],
      ["Massive damage", "50 or more damage from one attack requires a DC 15 Fortitude save to survive."],
      ["Nonlethal damage", "Tracked separately. Equal to current HP means staggered; more means unconscious. Heals 1 per hour per level."],
      ["Temporary hit points", "Lost first and cannot be healed."],
      ["Negative levels", "Each gives −1 on attacks, saves, skill and ability checks, −5 HP, −1 effective level, and the loss of one top-level spell. After 24 hours a Fortitude save removes each or makes it permanent. Negative levels equal to your HD kill you."],
      ["Fast healing", "Regain the listed HP at the start of each turn."],
      ["Regeneration", "Damage is nonlethal except from the listed bypass types, and heals each round."],
    ]),
  ]],

  ["Rest and Recovery", [
    list([
      ["Night's rest (8 hours)", "Heal 1 HP per character level and 1 point of damage to each ability. Ends fatigue."],
      ["Full bed rest (24 hours)", "Heal 2 HP per level and 2 points of damage to each ability."],
      ["Long-term care", "A DC 15 Heal check doubles natural healing for up to six patients."],
      ["Nonlethal damage", "1 point per hour per level. Magical healing removes an equal amount."],
      ["Spells", "Arcane casters need 8 hours of rest, then 1 hour to prepare or 15 minutes to focus. Divine casters prepare at a fixed time of day. Slots used in the last 8 hours count against the new day."],
      ["Daily abilities", "Usually return after 8 hours of rest or at the start of a new day."],
    ]),
  ]],

  ["Skills", [
    p("Roll d20 + ranks + ability modifier + other modifiers. Meet or beat the DC to succeed. Natural 20s and 1s have no special effect."),
    table(["Difficulty", "DC"], [["Very easy", 0], ["Easy", 5], ["Average", 10], ["Tough", 15], ["Challenging", 20], ["Formidable", 25], ["Heroic", 30], ["Nearly impossible", 40]]),
    list([
      ["Ranks", "Maximum ranks are level + 3 for class skills and half that for cross-class skills, which cost 2 points per rank."],
      ["Take 10", "When not threatened or distracted, treat the roll as 10."],
      ["Take 20", "When failure has no penalty and you have time, spend 20 times as long and treat the roll as 20."],
      ["Opposed checks", "Highest result wins. Ties go to the higher modifier, then a reroll."],
      ["Aid another", "A helper who makes DC 10 gives +2."],
      ["Trained only", "Some skills need at least 1 rank, such as Disable Device, Open Lock, Spellcraft, Tumble, and Use Magic Device. Untrained Knowledge checks cannot exceed 10."],
      ["Synergy", "5 ranks in a related skill often give +2."],
      ["Armor check penalty", "Applies to Balance, Climb, Escape Artist, Hide, Jump, Move Silently, Sleight of Hand, and Tumble. Doubled for Swim."],
      ["Tools", "Masterwork tools give +2. Improvised tools give −2."],
    ]),
    h("Common checks"),
    table(["Task", "DC"], [
      ["Climb a knotted rope / rough wall / brick wall", "5 / 15 / 25"],
      ["Swim calm / rough / stormy water", "10 / 15 / 20"],
      ["Jump (running long jump)", "1 per foot"],
      ["Tumble past a foe / through a foe's space", "15 / 25"],
      ["Open a simple / average / good / amazing lock", "20 / 25 / 30 / 40"],
      ["Find a secret door", "Search 20"],
      ["Identify a spell being cast", "Spellcraft 15 + spell level"],
      ["Get a hunch", "Sense Motive 20"],
      ["Spot or Listen at a distance", "−1 per 10 ft"],
    ]),
    h("Diplomacy"),
    table(["Starting attitude", "Unfriendly", "Indifferent", "Friendly", "Helpful"], [
      ["Hostile", 20, 25, 35, 50], ["Unfriendly", 5, 15, 25, 40], ["Indifferent", "—", 1, 15, 30], ["Friendly", "—", "—", 1, 20],
    ]),
  ]],

  ["Magic Basics", [
    list([
      ["Save DC", "10 + spell level + casting ability modifier."],
      ["Caster level", "Sets range, duration, and often damage."],
      ["Range", "Close 25 ft + 5 ft per 2 levels. Medium 100 ft + 10 ft per level. Long 400 ft + 40 ft per level."],
      ["Components", "Verbal (V), somatic (S), material (M), focus (F), divine focus (DF), and XP."],
      ["Spell resistance", "Roll d20 + caster level and meet or beat the target's SR."],
      ["Dispel", "d20 + caster level (max +10, or +20 for greater dispel) against DC 11 + the effect's caster level."],
      ["Counterspell", "Ready an action, identify the spell, and cast the same spell or dispel magic."],
      ["Touch spells", "Need a touch attack, which ignores armor, shield, and natural armor. A missed charge can be held."],
      ["Arcane spell failure", "Armor and shields give a chance that spells with somatic components fail."],
      ["Bonus types", "Bonuses of the same type do not stack, except dodge and most circumstance bonuses."],
      ["Line of effect", "A solid barrier blocks most spells."],
    ]),
    h("Concentration"),
    table(["Distraction", "DC"], [
      ["Casting defensively", "15 + spell level"],
      ["Damaged while casting", "10 + damage + spell level"],
      ["Continuous damage", "10 + half the last damage + spell level"],
      ["Grappling or pinned", "20 + spell level"],
      ["Vigorous / violent motion", "10 / 15 + spell level"],
      ["Entangled", "15"],
    ]),
    h("Schools"),
    p("Abjuration protects, Conjuration creates or summons, Divination reveals, Enchantment sways minds, Evocation shapes energy, Illusion deceives, Necromancy manipulates life and death, and Transmutation alters."),
    h("Magic items"),
    list([
      ["Potions and scrolls", "Single use. Potions hold spells up to 3rd level. Scrolls require the spell on your class list or Use Magic Device."],
      ["Wands and staffs", "Hold up to 50 charges."],
      ["Crafting", "Costs half the market price in materials, 1/25 in XP, and 1 day per 1,000 gp."],
    ]),
  ]],

  ["Creature Types", [
    table(["Type", "HD", "BAB", "Good saves", "Notable traits"], [
      ["Aberration", "d8", "3/4", "Will", "Darkvision 60 ft."],
      ["Animal", "d8", "3/4", "Fort, Ref", "Int 1 or 2, low-light vision."],
      ["Construct", "d10", "3/4", "None", "No Con. Bonus HP by size. Immune to mind effects, poison, sleep, paralysis, stunning, disease, death, crits, nonlethal, ability damage, and energy drain. Destroyed at 0 HP."],
      ["Dragon", "d12", "1", "All", "Darkvision and low-light vision. Immune to sleep and paralysis."],
      ["Elemental", "d8", "3/4", "Varies", "Immune to poison, sleep, paralysis, stunning, crits, and flanking."],
      ["Fey", "d6", "1/2", "Ref, Will", "Low-light vision."],
      ["Giant", "d8", "3/4", "Fort", "Low-light vision."],
      ["Humanoid", "d8", "3/4", "One", "Usually advances by class."],
      ["Magical beast", "d10", "1", "Fort, Ref", "Darkvision and low-light vision."],
      ["Monstrous humanoid", "d8", "1", "Ref, Will", "Darkvision 60 ft."],
      ["Ooze", "d10", "3/4", "None", "Mindless, blind with blindsight. Immune to mind effects, poison, sleep, paralysis, polymorph, stunning, crits, and flanking."],
      ["Outsider", "d8", "1", "All", "Darkvision 60 ft. Hard to raise from the dead."],
      ["Plant", "d8", "3/4", "Fort", "Immune to mind effects, poison, sleep, paralysis, polymorph, stunning, and crits."],
      ["Undead", "d12", "1/2", "Will", "No Con. Immune to mind effects, poison, sleep, paralysis, stunning, disease, death, crits, nonlethal, drain, and physical ability damage. Healed by negative energy. Destroyed at 0 HP."],
      ["Vermin", "d8", "3/4", "Fort", "Mindless. Darkvision 60 ft."],
    ]),
    h("Subtypes"),
    list([
      ["Fire / Cold", "Immune to that energy and takes 50% more from the opposite."],
      ["Swarm", "Immune to crits, flanking, and trip. Damages anything in its space. Area effects deal 50% more."],
      ["Incorporeal", "See Conditions."],
    ]),
    h("Damage reduction"),
    p("DR 10/magic subtracts 10 from each weapon hit unless the weapon is magic. Energy damage and spells ignore DR."),
  ]],

  ["Hazards and the Environment", [
    list([
      ["Falling", "1d6 per 10 ft, up to 20d6. A deliberate jump turns the first die nonlethal, and a DC 15 Jump or Tumble check avoids another 10 ft. Deep water negates the first 20 ft."],
      ["Falling objects", "1d6 per 200 lb, +1d6 per 10 ft beyond the first, up to 20d6."],
      ["Suffocation and drowning", "Hold breath for 2 rounds per point of Con, then make a Con check each round (DC 10, +1 each time). Failure means unconscious at 0 HP, −1 HP next round, and death the round after."],
      ["Starvation and thirst", "After 3 days without food (daily) or 1 day + Con hours without water (hourly), make a Con check DC 10 + 1 per check or take 1d6 nonlethal and become fatigued."],
      ["Cold and heat", "Fortitude DC 15 + 1 per check each hour, or every 10 minutes when severe. Failure deals nonlethal damage and fatigue."],
      ["Catching fire", "Reflex DC 15 or take 1d6 fire each round until a save succeeds."],
      ["Acid and lava", "Contact 1d6 acid or 2d6 fire. Immersion 10d6 acid or 20d6 fire per round."],
      ["Smoke", "Fortitude DC 15 + 1 per check each round or spend the round choking."],
    ]),
    h("Objects"),
    table(["Material", "Hardness", "HP per inch"], [["Wood", 5, 10], ["Stone", 8, 15], ["Iron or steel", 10, 30], ["Mithral", 15, 30], ["Adamantine", 20, 40]]),
    p("Subtract hardness from each hit. Fire and electricity deal half damage to objects and cold deals a quarter."),
  ]],

  ["Poison and Disease", [
    p("<strong>Poison:</strong> Fortitude save on exposure against the initial effect, and again 1 minute later against the secondary effect."),
    table(["Poison", "Delivery", "DC", "Initial", "Secondary", "Price"], SRD_POISONS.map((r) => [r.name, r.delivery, r.dc, dash(r.initial), dash(r.secondary), `${r.price} gp`])),
    p("<strong>Disease:</strong> Fortitude save on exposure. After incubation the victim takes damage, then saves each day. Two successes in a row cure it. A healer's Heal check can replace the victim's save."),
    table(["Disease", "Infection", "DC", "Incubation (days)", "Damage"], SRD_DISEASES.map((r) => [r.name, r.delivery, r.dc, r.incubation, r.initial])),
    list([
      ["Blinding sickness", "Each time 2 or more Str is lost, save again or go blind."],
      ["Demon fever and slimy doom", "Each time damage is taken, save again or 1 point becomes drain."],
      ["Devil chills", "Needs three successes in a row."],
      ["Mummy rot", "Only magic cures it."],
    ]),
  ]],
];

export const REFERENCE_PAGES = PAGES.map(([name, body]) => ({ name, content: `<h1>${name}</h1>${body.join("\n")}` }));

export function referenceJournalData() {
  return {
    name: REFERENCE_NAME,
    ownership: { default: 2 },
    flags: { "cts-dnd-35": { rulesReference: REFERENCE_VERSION } },
    pages: REFERENCE_PAGES.map((pg, i) => ({ name: pg.name, type: "text", sort: (i + 1) * 1000, title: { show: false, level: 1 }, text: { content: pg.content, format: 1 } })),
  };
}
