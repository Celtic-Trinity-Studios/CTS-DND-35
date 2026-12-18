import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  findUnownedMerchantTokenAt,
  isActorMerchant,
  shouldOpenMerchantOnTokenDblClick,
} from "../module/utils/merchant-trade.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function makeMerchantActor(overrides = {}) {
  return {
    type: "npc",
    isOwner: false,
    system: {
      merchant: { enabled: true },
      details: { status: { conditions: { dead: false } } },
    },
    ...overrides,
  };
}

function makeToken(actor, overrides = {}) {
  return {
    visible: true,
    isOwner: Boolean(actor?.isOwner),
    bounds: { x: 100, y: 100, width: 50, height: 50 },
    actor,
    ...overrides,
  };
}

// isActorMerchant
assert.equal(isActorMerchant(null), false);
assert.equal(isActorMerchant({ type: "character", system: { merchant: { enabled: true } } }), false);
assert.equal(isActorMerchant({ type: "npc", system: { merchant: { enabled: false } } }), false);
assert.equal(isActorMerchant({ type: "npc", system: {} }), false);
assert.equal(isActorMerchant(makeMerchantActor()), true);
assert.equal(isActorMerchant(makeMerchantActor({ system: { merchant: { enabled: "true" } } })), true);

// shouldOpenMerchantOnTokenDblClick
{
  const merchant = makeToken(makeMerchantActor());
  assert.equal(shouldOpenMerchantOnTokenDblClick(merchant, {}, { isGM: false }), true);
  assert.equal(shouldOpenMerchantOnTokenDblClick(merchant, { shiftKey: true }, { isGM: false }), false);
  assert.equal(shouldOpenMerchantOnTokenDblClick(merchant, {}, { isGM: true }), false);

  const ownedMerchant = makeToken(makeMerchantActor({ isOwner: true }));
  assert.equal(shouldOpenMerchantOnTokenDblClick(ownedMerchant, {}, { isGM: false }), false);

  const hiddenMerchant = makeToken(makeMerchantActor(), { visible: false });
  assert.equal(shouldOpenMerchantOnTokenDblClick(hiddenMerchant, {}, { isGM: false }), false);

  const deadMerchant = makeToken(
    makeMerchantActor({
      system: {
        merchant: { enabled: true },
        details: { status: { conditions: { dead: true } } },
      },
    }),
  );
  assert.equal(shouldOpenMerchantOnTokenDblClick(deadMerchant, {}, { isGM: false }), false);
}

// findUnownedMerchantTokenAt
{
  const merchantTok = makeToken(makeMerchantActor());
  const nonMerchantTok = makeToken(makeMerchantActor({ system: { merchant: { enabled: false } } }));
  const deadMerchantTok = makeToken(
    makeMerchantActor({
      system: {
        merchant: { enabled: true },
        details: { status: { conditions: { dead: true } } },
      },
    }),
  );
  const ownedPcTok = makeToken({ type: "character", isOwner: true });

  assert.equal(findUnownedMerchantTokenAt([merchantTok], { x: 120, y: 120 }), merchantTok);
  assert.equal(findUnownedMerchantTokenAt([merchantTok], { x: 10, y: 10 }), null);
  assert.equal(findUnownedMerchantTokenAt([nonMerchantTok], { x: 120, y: 120 }), null);
  assert.equal(findUnownedMerchantTokenAt([deadMerchantTok], { x: 120, y: 120 }), null);
  assert.equal(
    findUnownedMerchantTokenAt([makeToken(makeMerchantActor(), { visible: false })], { x: 120, y: 120 }),
    null,
  );
  // Owned token on top blocks unowned merchant beneath it
  assert.equal(findUnownedMerchantTokenAt([merchantTok, ownedPcTok], { x: 120, y: 120 }), null);
  // Unowned merchant on top of owned token is returned
  assert.equal(findUnownedMerchantTokenAt([ownedPcTok, merchantTok], { x: 120, y: 120 }), merchantTok);
}

// Template structure checks
{
  const npcHbs = fs.readFileSync(path.join(rootDir, "templates/actor/actor-npc-sheet.hbs"), "utf8");
  const merchantHbs = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-merchant.hbs"), "utf8");
  const factionHbs = fs.readFileSync(path.join(rootDir, "templates/actor/parts/actor-faction-items-block.hbs"), "utf8");

  // Merchant tab sits at root nav next to character & trade
  assert.match(npcHbs, /class="cts-npc-root-tabs[\s\S]*data-tab="merchant"/);
  // actor-merchant.hbs is inside the merchant root pane, not the inventory tab
  assert.match(npcHbs, /cts-npc-root-pane--merchant[\s\S]*actor-merchant\.hbs/);
  assert.doesNotMatch(npcHbs, /data-tab="inventory"[\s\S]{0,200}actor-merchant\.hbs/);

  // Merchant tab coin inputs use data-sync-field so they don't duplicate inventory form names
  assert.match(merchantHbs, /data-sync-field="system\.currency\.gp"/);
  assert.doesNotMatch(merchantHbs, /name="system\.currency\./);

  // Merchant stock picker & inline qty/price controls exist
  assert.match(merchantHbs, /cts-merchant-add-item-select/);
  assert.match(merchantHbs, /cts-merchant-add-item-btn/);
  assert.match(merchantHbs, /cts-merchant-stock-qty/);
  assert.match(merchantHbs, /cts-merchant-stock-price/);

  // Factions block includes a one-click world faction picker
  assert.match(factionHbs, /cts-faction-add-select/);
  assert.match(factionHbs, /cts-faction-add-btn/);
}

console.log("merchant.test.mjs: all assertions passed");
