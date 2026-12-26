// BotArena bot interface.
//
// A bot is a plain JavaScript object made by defineBot(). On every delivery
// order the engine hands the bot one frozen "visible state" object and the
// bot answers with a whole-number bid, or with PASS to sit the order out.
// The state only carries what the rules let a bot see: the order itself,
// its own remaining capacity, its own score so far, which seat it sits in
// for this playing, and how many orders are still to come in this playing.
// It never carries the rival's bid, capacity or score, so a bid really is
// sealed. Bots must be deterministic: the same state must always produce
// the same answer, or a replay from the seed would drift.

export const PASS = null;

export const COST_PER_UNIT = 3;
export const START_CAPACITY = 24;
export const ORDERS_PER_DUEL = 30;

/**
 * defineBot({ id, name, version, tagline, color, bid }) -> bot
 * bid(visibleState) returns an integer bid, or PASS (null).
 * visibleState: {
 *   seed, playing (1|2), orderIndex (0..29), ordersLeft (including this one),
 *   order: { size (1..5), ceiling (8..28) }, cost (3 * size),
 *   capacityLeft, ownScore, seat (0|1), botId
 * }
 */
export function defineBot(spec) {
  if (!spec || typeof spec.bid !== "function") {
    throw new Error("defineBot needs a bid(visibleState) function");
  }
  if (!spec.id || !spec.name) throw new Error("defineBot needs an id and a name");
  return Object.freeze({
    id: String(spec.id),
    name: String(spec.name),
    version: String(spec.version ?? "v1"),
    tagline: String(spec.tagline ?? ""),
    color: String(spec.color ?? "#f5b942"),
    bid: spec.bid,
  });
}

export function visibleStateForBot({ seed, playing, orderIndex, order, capacityLeft, ownScore, seat, botId }) {
  return Object.freeze({
    seed,
    playing,
    orderIndex,
    ordersLeft: ORDERS_PER_DUEL - orderIndex,
    order: Object.freeze({ size: order.size, ceiling: order.ceiling }),
    cost: COST_PER_UNIT * order.size,
    capacityLeft,
    ownScore,
    seat,
    botId,
  });
}

// The one place that decides whether a bid counts. A bid is valid only when
// it is a whole number strictly above cost, not above the ceiling, and the
// bot still holds enough capacity for the order. Anything else is treated
// exactly like a pass, but the log keeps the reason so a replay can say why.
export function judgeBid(bid, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (bid === PASS || bid === undefined) return { valid: false, reason: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "not a whole number" };
  if (capacityLeft < order.size) return { valid: false, reason: "not enough capacity left" };
  if (bid <= cost) return { valid: false, reason: `bid ${bid} is not above cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: "valid" };
}

export function clampBid(wanted, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (capacityLeft < order.size) return PASS;
  if (order.ceiling <= cost) return PASS;
  return Math.max(cost + 1, Math.min(order.ceiling, Math.round(wanted)));
}

// A tiny deterministic hash of a text key, for bots that want seeded
// pseudo-randomness without Math.random (which would break replays).
export function seededUnitInterval(key) {
  let h = 2166136261 >>> 0;
  const text = String(key);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export const BOT_INTERFACE_EXAMPLE = [
  "import { defineBot, PASS } from './bot-interface.js';",
  "",
  "export const myBot = defineBot({",
  "  id: 'my-bot', name: 'MyBot', version: 'v1',",
  "  tagline: 'Bids cost + 2 when the ceiling allows it',",
  "  bid(state) {",
  "    // state.order.size 1..5, state.order.ceiling 8..28,",
  "    // state.cost = 3 * size, state.capacityLeft, state.ordersLeft",
  "    if (state.capacityLeft < state.order.size) return PASS;",
  "    const wanted = state.cost + 2;",
  "    return wanted <= state.order.ceiling ? wanted : PASS;",
  "  },",
  "});",
].join("\n");
