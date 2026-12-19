import assert from "node:assert/strict";
import { CTSDND35 } from "../module/helpers/config.mjs";
import {
  classHasDomainSpellSlots,
  collectDomainSpellRows,
  extractDomainClassSkills,
  getActorDomains,
  getBonusDomainsForClass,
  getDomainAllowanceForClass,
  isDomainItem,
  sumDomainAllowance,
  parseDomainFromDescription,
  resolveDomainData,
} from "../module/helpers/domains.mjs";

// Detection
assert.equal(isDomainItem({ type: "feature", system: { featureType: "domain" } }), true);
assert.equal(isDomainItem({ type: "feature", system: { featureType: "class" } }), false);
assert.equal(isDomainItem({ type: "spell", system: { featureType: "domain" } }), false);

// Allowances
assert.equal(getDomainAllowanceForClass({ name: "Cleric" }), 2);
assert.equal(getDomainAllowanceForClass({ name: "Cloistered Cleric" }), 3);
assert.equal(getDomainAllowanceForClass({ name: "Fighter" }), 0);
assert.equal(getDomainAllowanceForClass({ name: "Custom", system: { spellcasting: { domainSlots: 1 } } }), 1);
assert.deepEqual(getBonusDomainsForClass({ name: "Cloistered Cleric" }), ["Knowledge"]);
assert.deepEqual(getBonusDomainsForClass({ name: "Cleric" }), []);
assert.equal(classHasDomainSpellSlots({ name: "Cleric" }), true);
assert.equal(classHasDomainSpellSlots({ name: "Wizard" }), false);
assert.deepEqual(sumDomainAllowance([{ name: "Cleric", level: 1 }]), { total: 2, bonusDomains: [] });
assert.deepEqual(sumDomainAllowance([{ name: "Cleric", level: 1, domainSlots: 0 }]), { total: 2, bonusDomains: [] });
assert.deepEqual(sumDomainAllowance([{ name: "Cloistered Cleric", level: 1, domainSlots: 3 }]), { total: 3, bonusDomains: ["Knowledge"] });
assert.deepEqual(sumDomainAllowance([{ name: "Domain Wizard", level: 1, domainSlots: 1 }]), { total: 1, bonusDomains: [] });
assert.deepEqual(sumDomainAllowance([{ name: "Cleric", level: 0 }, { name: "Fighter", level: 5 }]), { total: 0, bonusDomains: [] });
assert.deepEqual(
  sumDomainAllowance([{ name: "Cleric", level: 5 }, { name: "Wizard", level: 3 }]),
  { total: 2, bonusDomains: [] }
);

// Parsing SRD HTML
const srdHtml = `
  <p><b>Granted Power:</b> Add Knowledge (nature) to your list of cleric class skills.</p>
  <p><b>Animal Domain Spells</b></p>
  <p>1. <i>Calm Animals</i>: Calms (2d4 + level) HD of animals.</p>
  <p>2. <i>Hold Animal</i>: Paralyzes one animal for 1 round/level.</p>
`;
const parsedSrd = parseDomainFromDescription(srdHtml);
assert.match(parsedSrd.grantedPower, /Knowledge \(nature\)/i);
assert.equal(parsedSrd.domainSpells["1"], "Calm Animals");
assert.equal(parsedSrd.domainSpells["2"], "Hold Animal");

// Parsing Hero Lab text
const hlText = [
  "Bestial Domain",
  "{b}Deities:{/b} Karaan.",
  "{b}Granted Power:{/b} Character gains the scent extraordinary ability.",
  "{b}Bestial Domain Spells{/b}",
  "{b}1{/b} – {i}Magic Fang.{/i} One natural weapon gets +1.",
  "{b}2{/b} – {i}Bull's Strength.{/i} Subject gains +4 Str.",
].join("\n");
const parsedHl = parseDomainFromDescription(hlText);
assert.match(parsedHl.grantedPower, /scent/i);
assert.equal(parsedHl.domainSpells["1"], "Magic Fang");
assert.equal(parsedHl.domainSpells["2"], "Bull's Strength");

// Bonus class skills
assert.ok(extractDomainClassSkills("Add Bluff, Disguise, and Hide to your list of cleric class skills.", CTSDND35.skills).includes("blf"));
assert.ok(extractDomainClassSkills("Add Bluff, Disguise, and Hide to your list of cleric class skills.", CTSDND35.skills).includes("dis"));
assert.ok(extractDomainClassSkills("Add Bluff, Disguise, and Hide to your list of cleric class skills.", CTSDND35.skills).includes("hid"));
assert.ok(extractDomainClassSkills("Add all Knowledge skills to your list of cleric class skills.", CTSDND35.skills).includes("kar"));
assert.ok(extractDomainClassSkills("Add all Knowledge skills to your list of cleric class skills.", CTSDND35.skills).includes("kre"));
assert.ok(extractDomainClassSkills("Add Survival to your list of cleric class skills.", CTSDND35.skills).includes("sur"));

// Resolve & collect
const domItem = {
  _id: "d1",
  name: "Trickery",
  type: "feature",
  system: {
    featureType: "domain",
    grantedPower: "Add Bluff, Disguise, and Hide to your list of cleric class skills.",
    domainSpells: { "1": "Disguise Self", "2": "Invisibility" },
  },
};
const resolved = resolveDomainData(domItem, CTSDND35.skills);
assert.equal(resolved.bonusClassSkills.length, 3);
assert.equal(getActorDomains([domItem, { type: "feat", name: "Power Attack" }]).length, 1);
const rows = collectDomainSpellRows([domItem]);
assert.equal(rows.length, 2);
assert.equal(rows[0].name, "Disguise Self");
assert.equal(rows[0].level, 1);

console.log("domains.test.mjs passed!");
