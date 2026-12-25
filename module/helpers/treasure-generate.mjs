/**
 * Core 3.5e SRD treasure parcels by encounter level.
 * Uses the published percent chances and average values.
 */

const TREASURE = [
  null,
  { coins: [14, 300, 1000], goods: [90, 50, 6, 100], items: [71, 1, 6, 100] },
  { coins: [13, 600, 1000], goods: [81, 50, 8, 100], items: [85, 1, 4, 1000] },
  { coins: [11, 800, 1000], goods: [77, 50, 4, 100], items: [79, 1, 6, 1000] },
  { coins: [11, 1200, 1000], goods: [70, 50, 6, 100], items: [62, 1, 4, 1000] },
  { coins: [9, 1600, 1000], goods: [60, 50, 8, 100], items: [67, 1, 6, 1000] },
  { coins: [8, 2000, 1000], goods: [56, 50, 10, 100], items: [72, 1, 8, 1000] },
  { coins: [7, 2400, 1000], goods: [51, 50, 6, 100], items: [72, 1, 4, 2000] },
  { coins: [6, 2800, 1000], goods: [48, 50, 8, 100], items: [72, 1, 6, 2000] },
  { coins: [5, 3600, 1000], goods: [43, 50, 10, 100], items: [72, 1, 8, 2000] },
  { coins: [4, 4900, 1000], goods: [40, 50, 12, 100], items: [72, 1, 10, 2000] },
  { coins: [3, 7500, 1000], goods: [31, 50, 6, 100], items: [80, 1, 6, 3000] },
  { coins: [3, 10000, 1000], goods: [27, 50, 8, 100], items: [80, 1, 8, 3000] },
  { coins: [2, 15000, 1000], goods: [27, 50, 10, 100], items: [80, 1, 10, 3000] },
  { coins: [2, 20000, 1000], goods: [27, 50, 12, 100], items: [80, 1, 6, 4000] },
  { coins: [2, 30000, 1000], goods: [27, 50, 6, 100], items: [80, 1, 8, 4000] },
  { coins: [2, 40000, 1000], goods: [27, 50, 8, 100], items: [80, 1, 10, 4000] },
  { coins: [2, 60000, 1000], goods: [27, 50, 10, 100], items: [80, 1, 6, 5000] },
  { coins: [2, 80000, 1000], goods: [27, 50, 12, 100], items: [80, 1, 8, 5000] },
  { coins: [2, 110000, 1000], goods: [27, 50, 6, 100], items: [80, 1, 10, 5000] },
  { coins: [2, 150000, 1000], goods: [27, 50, 8, 100], items: [80, 1, 6, 6000] },
];

function clampEl(el) {
  const n = Math.floor(Number(el) || 1);
  if (n < 1) return 1;
  if (n > 20) return 20;
  return n;
}

function rollDice(count, faces, rng) {
  let total = 0;
  for (let i = 0; i < count; i += 1) total += 1 + Math.floor(rng() * faces);
  return total;
}

export function treasureRow(el) {
  return TREASURE[clampEl(el)];
}

export function generateTreasure(el, rng = Math.random) {
  const row = treasureRow(el);
  const coinsGp = rollDice(row.coins[0], row.coins[1], rng) * (row.coins[2] / 1000);
  const goods = rng() * 100 < row.goods[0]
    ? rollDice(row.goods[2], 6, rng) * row.goods[3]
    : 0;
  const items = rng() * 100 < row.items[0]
    ? Math.max(1, rollDice(1, row.items[2], rng))
    : 0;
  return {
    el: clampEl(el),
    coinsGp: Math.round(coinsGp),
    goodsGp: Math.round(Number(goods) || 0),
    itemCount: items,
    itemValueHint: row.items[3],
    summary: `EL ${clampEl(el)}: ${Math.round(coinsGp)} gp coins, ${Math.round(Number(goods) || 0)} gp goods, ${items} item${items === 1 ? "" : "s"}.`,
  };
}

export function averageTreasureGp(el) {
  const row = treasureRow(el);
  const coins = row.coins[0] * ((row.coins[1] + 1) / 2) * (row.coins[2] / 1000);
  const goods = (row.goods[0] / 100) * row.goods[2] * 3.5 * row.goods[3];
  return Math.round(coins + goods);
}
