# Using CTS 3.5e SRD features in your world

## GM Tools, chat cards, and table extras

Open **Settings → GM Tools** for statblock import, treasure, encounters, crafting quotes, the formula creator, familiars, and SRD extras (journals, schools, buffs, materials, enhancements, a sample trap, and a sample object).

Attack and spell chat cards include **Apply damage**, **save**, and **spell resistance** buttons. Target a token first.

Gear sheets now store identification, charges, containers, and formula Changes. The Inventory tab lists backpacks, sacks, pouches, and magic bags as containers so gear can be packed, unpacked, and sorted. Trap and object actors use the NPC sheet with extra hardness or trap DCs. The party window starts in the bottom left above the player list and shows a damage estimate and AC for actors listed on their Factions tab. Party faction membership changes prices and reactions and does not by itself put anyone in that window. Hovering a token shows the same damage estimate. There is no member limit. The list scrolls when the window is shorter than the party. Drag the title bar to move it, drag the corner to resize it, and use the Settings **Party** button to show or hide it.

Combat XP goes only to actors listed in the party window. End an encounter and choose **End & Award XP**, or click **Award XP** in the combat tracker. Add extra experience in the **Bonus / Story XP** field. It joins the enemy XP total and follows the chosen distribution. Every party member starts selected, and you can uncheck anyone who should sit out that award.

## Inside Foundry (fastest)

While playing, open the **in-game help window**:

1. Open the **sidebar (gear) → Settings** tab. Under **Help and Documentation**, click **CTS 3.5e SRD — Help** (same area as Support & Issues / Documentation / Community Wiki).
2. Or press **ESC → Configure Settings** and use **CTS 3.5e SRD system help** in the dialog footer.

From a script macro or the console: `game.ctsdnd35.openHelp()`.

---

This guide is for **GMs and players** setting up and playing with world-facing mechanics that ship in the system (character images, calendar, merchant shops, coin, and trade modifiers). It assumes your game is already using the **CTS 3.5e SRD** system.

---

## Character and token image

Players can upload their own character picture. The same image is used on the sheet portrait and on the token.

1. Open the character sheet and click the portrait in the top-right corner.
2. Choose **Upload image** and pick a PNG, JPEG, WebP, or GIF from your computer.
3. The Character Wizard can also set the image on the first step, next to the character name.

If a player cannot upload files with Foundry's default permissions, the active GM completes the upload for a character that player owns. A GM needs to be online for that.

---

## Calendar and time of day

The system keeps a world calendar. Timed buffs, infusions, and persistent spell areas expire from that clock.

1. Click the calendar at the top of the screen, or run `game.ctsdnd35.openCalendar()`. The clock shows hours, minutes, and seconds.
2. The default **Movement** mode keeps time paused until someone moves a token. Time then advances from the distance moved and that creature's speed: 30 feet at speed 30 is 6 seconds.
3. The GM can switch to **As time passes** for a real-time clock, or **Paused** to freeze time.
4. Combat advances **6 seconds** each round.
5. A GM rest can advance the calendar by the rest duration.
6. Mark a scene **Above ground** if day, dusk, and night should change its light. Underground scenes keep the light you picked.

Picking a light by hand holds that scene until **Follow the calendar light** is turned back on. Magical darkness is never replaced by the clock.

---

## Token lights

A token can light the map from an equipped light source.

1. Put a torch, lantern, candle, lamp, sunrod, or another light item on the inventory.
2. Check **Equipped** on that item.
3. Select the token and click the **light** button on the token HUD.

The token uses the equipped light with the longest shadowy radius. Item sheets can set custom bright and shadowy distances.

## Mounts and vehicles

A character or NPC can link a mount, ride it, and roll Ride tasks from the Combat tab. While mounted, land speed comes from the mount. SRD horses, ponies, donkeys, mules, riding dogs, saddles, saddlebags, feed, and barding can be added from **Settings → GM Tools → Mounts & vehicles**.

Carts, wagons, carriages, sleds, and SRD ships are vehicle actors. The vehicle sheet tracks hit points, hardness, cargo, crew, passengers, draft animals, and travel speed. Cargo goes on the vehicle Inventory tab.

Void hulls and unusual mounts are import content. Use **Import Data** with `docs/import-void-travel.json` and `docs/import-exotic-mounts.json`. A void hull moves only while a spellcaster attends the helm.

> **Note:** Detailed mechanics audits live in other docs (for example `MECHANICS-GAP-ANALYSIS.md`). This file focuses on **what to click** and **what to configure** at the table.

---

## NPC quest givers

An NPC can post quests with the same kind of window as a merchant shop.

### GM: make an NPC a quest giver

1. Open the NPC sheet and click the **Quests** tab.
2. Enable **This NPC gives quests**.
3. Add each quest with a title, the job, and the reward.
4. If **Complete and pay** should hand over gold, give the NPC enough coin.

### Opening quests

Players can use the quest button on the NPC sheet or the scroll icon on the token HUD. Double-clicking a quest giver who is not also a merchant opens the quest window. Accepting a quest needs a selected player character, or an assigned character. The GM marks the quest complete. Completing it pays the listed gold reward from the NPC to that character.

Open it from a script with `game.ctsdnd35.openQuestBoard(npc)`.

## NPC merchant shop

The system includes a **built-in shop UI**: buy from an NPC’s inventory and (optionally) sell eligible gear back. You do **not** need the Item Piles module for this workflow.

### GM: turn an NPC into a merchant

1. Create or open an **NPC** actor (Actors sidebar).
2. Open the **Inventory** tab on the NPC sheet.
3. At the top of that tab, find the **Shop** section.
4. Enable **This NPC is a merchant**, then **save** the sheet (close it or submit so changes persist).

Optional settings (same section):

| Setting | Purpose |
|--------|---------|
| **Purchase only** | Players can buy from the NPC but **cannot** sell items back. |
| **Listed buy price ×** | Multiplier applied to each item’s **Price** before racial/faction trade rules (default `1`). |
| **Sell-back price ×** | Multiplier applied when the NPC **buys** junk from PCs (default `0.5`, i.e. half of the adjusted base sell value unless you change trade rules). |

### GM: stock the store

Everything for sale is normal inventory on that NPC:

1. Stay on the NPC’s **Inventory** tab (or drag from compendiums / Items sidebar onto the sheet).
2. Add items whose types are supported for trade: **weapon**, **armor**, **equipment**, **consumable**.
3. Set each item’s **Price** (gold-piece book value on the item).
4. Use **quantity** for stackables (arrows, potions, etc.). Single objects can stay at quantity `1`.

Spells, feats, classes, and similar types **do not** appear in the shop lists.

### GM: give the merchant enough coin (sell-back)

When a PC **sells** to the merchant, the NPC pays out of its **Currency** fields on the Inventory tab (CP / SP / GP / PP). If the merchant cannot cover the payout, the transaction fails with a warning. Seed the NPC with enough precious metal before sessions where buyback matters.

### Opening the shop (GM or players)

1. **Pick who is shopping:** The buyer must be a **player character** actor.
   - The sheet looks for a **selected token** on the canvas whose actor is a **character**. If none, it uses your **assigned character** (Foundry user configuration).
2. On the merchant NPC sheet (Inventory tab → Shop), click **Open shop**.

The window shows:

- The **buyer’s** current coins and an approximate total in gp for reference.
- **Buy from merchant:** listed unit prices use item price × merchant buy multiplier × your **Trade & factions** rules (see below).
- **Sell to merchant:** hidden entirely if **Purchase only** is checked.

**Players** normally open the shop while they control their PC token (or have an assigned character). If the GM owns the merchant NPC, trades still run: the system sends a short **socket request** to the GM client to apply inventory and currency updates.

### Macros and API (advanced)

From an **Execute** macro or the console:

```javascript
// merchant and buyer can be Actor instances or actor IDs
game.ctsdnd35.openMerchantShop(merchantActorOrId, buyerActorOrId);
```

Use this when you want a macro button or session flow that skips opening the NPC sheet.

---

## Trade and faction price modifiers

Characters and NPCs can carry **Faction** items on the **Factions** tab and use **Trade** tab rows (race-based modifiers). Those percentages stack with listed **gear** bonuses from faction affiliations and affect **merchant prices** the same way they affect adjusted gear prices elsewhere in the system.

To price by who is trading with whom, open a Faction item's **Trade** tab and turn on **Price by faction relations**. Set the **Same faction** percentage and add other factions with their own percentages. When a member sells, the customer's factions decide the price: negative is a discount and positive is a markup. A liked customer is also paid more when selling back to that merchant. **Fill in races** adds the usual attitudes for known races. An actor with no such faction uses the one named after its Race field.

Practical tips:

- Put **race** strings on both buyer and seller when you rely on “race vs race” rows (NPC sheet Race field, buyer Identity race).
- For merchants, the NPC sheet explains **race mods selling** (seller-side) vs the buyer’s **race trade mods**.

When in doubt, open the merchant window: unit prices shown already include those modifiers for the **currently selected buyer**.

---

## Currency model

- Actor wallets use **CP, SP, GP, PP** on the sheet (Inventory tab for PCs/NPCs).
- Shops convert internally using standard **10 cp = 1 sp**, **10 sp = 1 gp**, **10 gp = 1 pp** math when moving coin.

---

## Quick troubleshooting

| Issue | What to check |
|-------|----------------|
| **Open shop** does nothing / warns | Merchant checkbox saved? Buyer selected (token or assigned character)? |
| Sell fails (“merchant cannot pay”) | Add PP/GP/SP/CP to the **NPC merchant** actor. |
| Prices look wrong | Item **Price** field, merchant multipliers, Trade & factions tab, faction items on the buyer. |
| Player cannot trade | They must **own** their character actor (normal Foundry permissions). |

---

## Where to find this after install

After you install or update the system, this guide is on disk next to the rest of the package:

`Data/systems/CTS-DND-35/docs/WORLD-FEATURES.md`

You can open it in any text editor, or browse it on the project repository on GitHub.
