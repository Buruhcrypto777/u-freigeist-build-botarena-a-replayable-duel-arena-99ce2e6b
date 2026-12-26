// The built-in reference bots. Five of them ship with the arena, and every
// one is deterministic: no Math.random, no clock, no memory between orders
// beyond what the visible state carries. Taktik ships in two versions so
// the comparison screen has a real before/after pair to measure.

import { PASS, clampBid, defineBot, seededUnitInterval } from "./bot-interface.js";

// Sprint wants volume. It bids the smallest legal profit (cost + 1) on
// every order it can still carry, so it wins almost any order it contests
// and burns its 24 capacity early. Thin margin, many parcels.
export const sprintBot = defineBot({
  id: "sprint",
  name: "Sprint",
  version: "v1",
  tagline: "Bids cost + 1 on everything - wins volume, earns crumbs",
  color: "#ffb020",
  bid(state) {
    return clampBid(state.cost + 1, state.order, state.capacityLeft);
  },
});

// Marge wants margin. It only bids when the ceiling leaves at least 6
// points over cost, and then asks for most of that headroom. Sprint beats
// it head-to-head, but once Sprint's van is full Marge collects the rich
// orders nobody else is left to contest.
export const margeBot = defineBot({
  id: "marge",
  name: "Marge",
  version: "v1",
  tagline: "Only bids when the margin is fat, then asks for most of it",
  color: "#2dd4bf",
  bid(state) {
    const headroom = state.order.ceiling - state.cost;
    if (headroom < 6) return PASS;
    return clampBid(state.cost + Math.ceil(headroom * 0.72), state.order, state.capacityLeft);
  },
});

// Taktik prices each order against what is left: capacity still in hand
// versus orders still to come. Early, with plenty of orders ahead, it is
// picky and keeps a healthy margin. Late, or when capacity would otherwise
// go to waste, it shades its bid down toward cost + 1 to convert the
// remaining units into points before the playing ends.
function taktikBid(state, params) {
  const { size, ceiling } = state.order;
  const headroom = ceiling - state.cost;
  if (headroom < 1 || state.capacityLeft < size) return PASS;
  const density = headroom / size; // profit on offer per capacity unit
  const pressure = state.capacityLeft / Math.max(1, state.ordersLeft); // units per remaining order
  const late = state.ordersLeft <= params.lateOrders;
  if (!late && density < params.minDensity && pressure < params.hoardBelow) return PASS;
  let marginShare = params.baseShare;
  if (pressure > 1.1) marginShare -= 0.22; // capacity would rot: bid keener
  if (late) marginShare -= params.lateShave;
  if (density >= 3.2) marginShare += 0.12; // rich order: dare to ask more
  const margin = Math.max(1, Math.round(headroom * Math.max(0.08, marginShare)));
  return clampBid(state.cost + margin, state.order, state.capacityLeft);
}

export const taktikV1Bot = defineBot({
  id: "taktik-v1",
  name: "Taktik",
  version: "v1",
  tagline: "Adapts margin to capacity left and orders remaining",
  color: "#7dd3fc",
  bid(state) {
    return taktikBid(state, { minDensity: 1.15, hoardBelow: 0.85, baseShare: 0.46, lateOrders: 6, lateShave: 0.2 });
  },
});

// Taktik v2 is the same idea retuned after watching v1 spend its 24 units
// on thin early orders: capacity, not orders, is the scarce resource, so
// v2 raises the profit-per-unit floor before it will bid at all, asks for
// a larger share of the headroom when it does bid, and only shaves hard
// in the last few orders so no capacity is stranded. The comparison
// screen runs both versions against the same opponents on the same seeds
// to prove whether the retune actually earns more.
export const taktikV2Bot = defineBot({
  id: "taktik-v2",
  name: "Taktik",
  version: "v2",
  tagline: "Retuned Taktik: pickier orders, richer margin, late shave",
  color: "#c4b5fd",
  bid(state) {
    return taktikBid(state, { minDensity: 2.0, hoardBelow: 0.95, baseShare: 0.62, lateOrders: 7, lateShave: 0.3 });
  },
});

// Zufall-fix looks random but is not: its "coin flips" are a hash of the
// seed, playing, order and seat, so the same duel always replays the same
// way. It passes about one order in six and otherwise bids anywhere in the
// legal range. A control group with a dice cup.
export const zufallFixBot = defineBot({
  id: "zufall-fix",
  name: "Zufall-fix",
  version: "v1",
  tagline: "Seeded pseudo-random bids - wild, but perfectly replayable",
  color: "#fb7185",
  bid(state) {
    const headroom = state.order.ceiling - state.cost;
    if (headroom < 1 || state.capacityLeft < state.order.size) return PASS;
    const key = `${state.seed}|${state.botId}|${state.playing}|${state.orderIndex}|${state.seat}`;
    const roll = seededUnitInterval(key);
    if (roll < 0.16) return PASS;
    const span = seededUnitInterval(`${key}|span`);
    return clampBid(state.cost + 1 + Math.floor(span * headroom), state.order, state.capacityLeft);
  },
});

export const builtInBots = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot];

export function botById(id) {
  return builtInBots.find((b) => b.id === id) ?? builtInBots[0];
}

export function botDisplayName(bot) {
  return bot.version ? `${bot.name} ${bot.version}` : bot.name;
}
