# CTS 3.5e SRD — implementation testing checklist

Use this to regression-test **what the system already implements** after updates or before a release.

**Record when testing:** Foundry build, **CTS-DND-35** version (`system.json`), active **modules** (ideally none first), browser, and any **console errors**.

**Companion:** Deep passes on character math (abilities, Con→HP, negative levels, speed, temp HP, identity) live in [`CHARACTER-FUNDAMENTALS-TEST-CHECKLIST.md`](./CHARACTER-FUNDAMENTALS-TEST-CHECKLIST.md). Run that doc when anything touches `actor.mjs`, actor hooks, or character templates.

---

## A. Install & boot

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Create or open a **world** using **CTS-DND-35** only (no modules). | World loads; no red errors in console on load. |
| ☐ | Open **Manage Modules** and confirm system version matches the build you intend to test. | Version matches release under test. |

---

## B. System settings (Configure Settings → CTS 3.5e SRD)

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Toggle **Gestalt** (world). | Setting persists; Character Wizard behavior matches on/off if you use the wizard. |
| ☐ | **Character sheet visual theme** (client). | Sheet redraws; layout switches between classic / angled. |
| ☐ | **Enforce 5-foot squares** (world). | New/edited scenes keep grid 5 ft (spot-check one scene). |
| ☐ | **3.5e SRD diagonals** (world). | Core diagonal rule updates when enabled (GM client). |
| ☐ | **Encumbrance automation**: **Merge** / **Weight + armor only** / **Manual only**. | Changing mode changes Combat strip encumbrance summary and speed/ACP behavior per mode (see section F). |

---

## C. Actor sheets — character vs NPC

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Create **Character** and **NPC** actors; open sheets. | Tabs render (Main, Combat, Resistances, Skills, Features, Inventory, Mount, Status, Details); no blank sheet. |
| ☐ | **Character:** header **Level** matches sum of **Class** item levels. | Totals stay in sync when you add or level classes. |
| ☐ | **NPC:** Inventory shows merchant block when applicable; Bio/identity where duplicated. | Matches your sheet layout; saves without errors. |
| ☐ | As a **player**, click an owned character portrait and upload an image. | Sheet portrait and token image both update. A GM must be online if the player cannot upload files. |

---

## D. Rolls & chat

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Click **ability** roll from sheet (where wired). | Chat shows roll; uses effective ability modifiers when damage/drain/polymorph apply. |
| ☐ | Click **saving throw** (Fort/Ref/Will) from Combat tab. | Roll uses prepared **total** (base + ability + misc + effect bonus − negative levels). |
| ☐ | Click **skill** roll from Skills tab. | Roll uses prepared **total** (includes armor/load penalty on restricted skills; includes **Fx** column). |
| ☐ | Click the book icon beside a skill, or right-click the skill name. | The skill rules entry opens. Left-click still rolls. |
| ☐ | Open **Compendium Search**, choose **Skills**, and search for Tumble or Knowledge (Arcana). | The skill entry opens and describes what the skill does. |
| ☐ | **Initiative** roll from Combat strip. | Uses Dex + init bonus + init effect bonus − NL. |

---

## E. Modifier pipeline — Active Effects

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Add an **Active Effect** on a character: **Add** to `system.attributes.ac.bonuses.deflection` value `2`. | **AC** / **Touch** increase by 2; **Flat-footed** increases by 2 (dodge excluded from flat-footed). |
| ☐ | Add **Add** `system.attributes.savingThrows.fort.effectBonus` = `1`. | Fort **total** increases by 1; roll matches. |
| ☐ | Add **Add** `system.skills.blf.effectBonus` = `3`. | Skills tab **Fx** for Bluff shows +3; **total** includes it; roll matches. |
| ☐ | Add **Add** `system.attributes.bab.effectBonus` = `1`. | BAB display includes +1; grapple updates if Str unchanged. |
| ☐ | Add **Add** `system.attributes.init.effectBonus` = `2`. | Initiative total increases by 2. |
| ☐ | Add **Add** `system.attributes.speed.land.effectBonus` = `10`. | Land **total** increases by 10 after other modifiers (minimum 5 ft). |
| ☐ | Disable or delete the effect. | All values revert; no stale totals after sheet close/reopen. |

**Reference:** `game.ctsdnd35.activeEffectAttributeKeys` in the console lists documented keys.

---

## F. Armor, weight, encumbrance, ASF

**Prep:** Set **Encumbrance automation** to each mode below when noted.

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Add **armor** item; open item sheet — set **AC bonus**, **max Dex**, **check penalty** (magnitude), **ASF %**, **speed penalty** (or leave blank for medium/heavy defaults), **weight**, **equipped** ON. | Item saves; actor Combat shows ASF total and encumbrance line items update. |
| ☐ | Equip **shield** with its own ACP/ASF. | **Effective check penalty** uses worse of armor vs load rules; **ASF** sums shield + body armor (cap 100% display). |
| ☐ | **Max Dex to AC:** armor max Dex **+2**, Str/load would allow more — Dex mod **+4**. | AC uses **+2** from Dex; **effective max Dex** shows on Combat when capped. |
| ☐ | Add inventory **weight** on weapons/equipment/consumables (lb × qty). | **Carried** on Inventory matches manual sum. |
| ☐ | Add a **Backpack** and put rope or another item in it from the Inventory tab. | The backpack appears under Containers, the packed item leaves the loose list, and Take out returns it. Sort by name or weight reorders the lists. |
| ☐ | Push carried weight into **medium** then **heavy** load for actor **Str** (vs SRD table). | **Load band** updates; max Dex from load (+3 / +1) combines with armor cap (minimum cap wins). |
| ☐ | **Overload:** weight above heavy max. | Load **overload**; land speed forced toward **5 ft** rule path; no errors. |
| ☐ | **Skills:** pick **Balance** and **Swim** with ranks; apply medium/heavy load or armor ACP. | Totals drop by effective penalty; **Swim** penalty is **double** magnitude vs others in the armor/load set. |
| ☐ | **Merge** mode: set sheet **Encumbrance** selector to **Heavy** while weight is **light**. | **Speed tier** respects worse of manual vs weight vs armor (spot-check vs **Manual only** / **Weight only**). |
| ☐ | **Manual only:** heavy selector, light weight. | Speed treats manual tier for movement; load-based max Dex/check may stay light per implementation — confirm behavior matches tooltip/setting. |
| ☐ | **Difficult terrain** ON. | Land speed halves again after encumbrance (minimum 5). |

---

## G. Buff items (embedded modifiers)

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Create **Buff** item on actor; set **Active** = inactive; add modifiers (e.g. +1 Fort, +2 AC misc). | Totals unchanged while inactive. |
| ☐ | Set **Active** = active. | Saves/init/skills/AC/BAB/grapple/speed update per fields; **Fx** column reflects skill bumps from **All skills** or per-skill map if used. |
| ☐ | Toggle back inactive. | Values revert. |

---

## H. Inventory, items, compendiums

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Drag **SRD** items from compendiums onto character sheet (class, feat, spell, gear). | Items attach; correct item type sheet opens. |
| ☐ | **Weapon / equipment / consumable** weight & quantity on item sheets. | Values persist; contribute to carried weight. |
| ☐ | **Attack** items list on Combat tab; **item roll** from inventory if wired. | No throw when clicking roll; chat card or behavior matches current implementation. |

---

## I. Features, feats, progression UI

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Open **Character Wizard** (from sheet or macro if available). | Wizard opens; complete or cancel without console errors. |
| ☐ | Open **Level Up Wizard**. | Class selection, HP, feats/spells per your content; **Apply** updates actor without errors. |
| ☐ | Feat with prerequisites: take when invalid / valid. | Warning or acceptance matches `progression-rules` behavior. |

---

## J. Status, conditions, buff list UI

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | **Status** tab: condition checkboxes. | Persist after save; reload actor. |
| ☐ | Vitality + notes fields. | Persist. |
| ☐ | **Spells** sub-tab lists spell items. | Renders with or without spells. |

---

## K. Merchant, currency, trade

**Reference:** [`WORLD-FEATURES.md`](./WORLD-FEATURES.md)

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | NPC: enable **merchant**; stock weapons/armor/equipment/consumables with **Price** and **quantity**. | Shop lists stock. |
| ☐ | Give merchant enough **currency** for buyback. | Player/GSM buy and sell; coins move; inventory quantities update. |
| ☐ | **Purchase only** merchant. | Sell UI hidden. |
| ☐ | **Faction** items + **Trade & factions** race rows on buyer/seller. | Prices shift consistently with `trade-modifiers` (spot-check one transaction). |
| ☐ | Macro `game.ctsdnd35.openMerchantShop(merchant, buyer)` | Opens shop when IDs valid. |

---

## L. Help & API smoke

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | Settings → **CTS 3.5e SRD — Help** (or footer entry). | Help app opens. |
| ☐ | Console: `game.ctsdnd35.openHelp()` | Same. |
| ☐ | Console: `game.ctsdnd35.computeGearPricePercentTotal` / `adjustedGearPrice` | Callable without error on sample actors (signature per code). |

---

## M. Sidebar / world tooling (if enabled)

| ✓ | Step | Expected |
|---|------|----------|
| ☐ | **Actors** directory: group filter / type chips if using CTS sidebar options. | Filters narrow list; no console spam. |
| ☐ | **Faction** bulk refresh (GM). | Notification; sheets refresh per implementation. |

---

## N. Regression quick pass (≈5 minutes)

1. New character → set abilities → change **Con** → verify HP hook (see fundamentals doc §2).  
2. NL = 1 → saves/skills/init drop.  
3. Equip armor + add weight → encumbrance strip + land speed plausible.  
4. One **Active Effect** on AC → toggles off cleanly.  
5. One **merchant** trade buy and sell.  
6. **Character Wizard** + **Level Up Wizard** open once each.

---

## When something fails

Note: **exact steps**, **actor JSON export** (if possible), **screenshot** of Combat + Skills line, **console** stack trace, and whether **Active Modules** were off. Link findings to a GitHub issue or internal tracker.
