// The BotArena duel engine: sealed-bid delivery orders, exactly as briefed.
//
// One duel is a fixed sequence of 30 orders drawn from the seed. The whole
// sequence is played twice: in playing 1 bot A sits in seat 1 (left) and
// bot B in seat 2 (right); in playing 2 the seats swap and both bots start
// again with 24 capacity units. On equal valid bids the fixed seat priority
// decides: seat 1 (the left seat) wins the tie, in both playings. That is
// why the swap matters - each bot holds the tie-break for one playing.
// Scores from both playings add up; the higher total wins, equal is a draw.

import { COST_PER_UNIT, ORDERS_PER_DUEL, START_CAPACITY, judgeBid, visibleStateForBot } from "./bot-interface.js";

export const SEAT_PRIORITY_TEXT = "Tie-break: seat 1 (left) wins equal bids, in both playings";

function seedToUint32(seed) {
  const text = String(seed);
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

// mulberry32: small, fast, and identical in every browser and in Node.
export function makeSeededRandom(seed) {
  let a = seedToUint32(seed);
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel: size 1..5 units, ceiling 8..28 points. A big
// order with a low ceiling can sit at or under cost, in which case no bid
// can be valid and the order goes to nobody - that is part of the game.
export function generateOrders(seed) {
  const random = makeSeededRandom(`botarena-orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      size: 1 + Math.floor(random() * 5),
      ceiling: 8 + Math.floor(random() * 21),
    });
  }
  return orders;
}

// Resolve one order from the two sealed bids. seats[0] is seat 1 (left,
// holds tie priority), seats[1] is seat 2 (right).
export function resolveOrder(order, seats) {
  const judged = seats.map((s) => ({ ...s, verdict: judgeBid(s.bid, order, s.capacityLeft) }));
  const valid = judged.filter((s) => s.verdict.valid);
  let winnerSeat = null;
  let outcome;
  if (valid.length === 0) {
    outcome = "no valid bid - order goes to nobody";
  } else if (valid.length === 1) {
    winnerSeat = valid[0].seat;
    outcome = `only ${valid[0].botName} bid validly`;
  } else if (judged[0].bid === judged[1].bid) {
    winnerSeat = 0;
    outcome = `equal bids ${judged[0].bid} - seat 1 priority gives it to ${judged[0].botName}`;
  } else {
    const lower = judged[0].bid < judged[1].bid ? judged[0] : judged[1];
    winnerSeat = lower.seat;
    outcome = `lowest valid bid wins: ${lower.bid} beats ${judged[1 - lower.seat].bid}`;
  }
  return { judged, winnerSeat, outcome };
}

// Play a full duel and return its complete log. The log is plain JSON data:
// seed, both bots, the 30 orders, all 60 order results (30 per playing),
// totals and the winner. Same seed + same two bots = byte-identical log.
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const entries = [];
  const totals = { [botA.id]: 0, [botB.id]: 0 };
  const wonOrders = { [botA.id]: 0, [botB.id]: 0 };

  for (let playing = 1; playing <= 2; playing++) {
    // Playing 1: A left, B right. Playing 2: seats swapped, capacity reset.
    const seatBots = playing === 1 ? [botA, botB] : [botB, botA];
    const capacity = [START_CAPACITY, START_CAPACITY];
    const playingScore = [0, 0];

    for (let orderIndex = 0; orderIndex < ORDERS_PER_DUEL; orderIndex++) {
      const order = orders[orderIndex];
      const cost = COST_PER_UNIT * order.size;
      const seats = seatBots.map((bot, seat) => ({
        seat,
        botId: bot.id,
        botName: bot.name,
        capacityLeft: capacity[seat],
        bid: bot.bid(visibleStateForBot({
          seed, playing, orderIndex, order,
          capacityLeft: capacity[seat], ownScore: playingScore[seat],
          seat, botId: bot.id,
        })),
      }));
      const { judged, winnerSeat, outcome } = resolveOrder(order, seats);
      let profit = 0;
      if (winnerSeat !== null) {
        profit = judged[winnerSeat].bid - cost;
        capacity[winnerSeat] -= order.size;
        playingScore[winnerSeat] += profit;
        totals[judged[winnerSeat].botId] += profit;
        wonOrders[judged[winnerSeat].botId] += 1;
      }
      entries.push({
        playing,
        orderIndex,
        size: order.size,
        ceiling: order.ceiling,
        cost,
        bids: judged.map((s) => ({
          seat: s.seat, botId: s.botId, botName: s.botName,
          bid: s.bid ?? null, valid: s.verdict.valid, reason: s.verdict.reason,
        })),
        winnerSeat,
        winnerBotId: winnerSeat === null ? null : judged[winnerSeat].botId,
        profit,
        outcome,
        capacityAfter: [...capacity],
        playingScoreAfter: [...playingScore],
        seatBotIds: seatBots.map((b) => b.id),
      });
    }
  }

  const scoreA = totals[botA.id];
  const scoreB = totals[botB.id];
  const log = {
    kind: "botarena-duel-log",
    version: 1,
    seed: String(seed),
    bots: [
      { id: botA.id, name: botA.name, version: botA.version },
      { id: botB.id, name: botB.name, version: botB.version },
    ],
    rules: {
      orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT, seatPriority: "seat 1 (left) wins equal bids",
    },
    orders,
    entries,
    totals: { [botA.id]: scoreA, [botB.id]: scoreB },
    wonOrders,
    winnerBotId: scoreA === scoreB ? null : scoreA > scoreB ? botA.id : botB.id,
    resultText: scoreA === scoreB
      ? `Draw ${scoreA} - ${scoreB}`
      : `${scoreA > scoreB ? botA.name : botB.name} wins ${Math.max(scoreA, scoreB)} - ${Math.min(scoreA, scoreB)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of the whole log (FNV-1a over its canonical JSON,
// without the hash field itself). Shown beside the seed so two people can
// check they are looking at the very same duel.
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 2166136261 >>> 0;
  let h2 = 4246732697 >>> 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 10);
}

// One plain sentence for the replay screen: why this order ended as it did.
export function explainOrder(entry) {
  const [left, right] = entry.bids;
  const fmt = (b) => (b.bid === null ? `${b.botName} passed` : `${b.botName} bid ${b.bid}${b.valid ? "" : ` (invalid: ${b.reason})`}`);
  const head = `Order ${entry.orderIndex + 1}: ${entry.size} units, ceiling ${entry.ceiling}, cost ${entry.cost}. ${fmt(left)}; ${fmt(right)}.`;
  if (entry.winnerSeat === null) return `${head} ${entry.outcome}. Nobody spends capacity.`;
  const winner = entry.bids[entry.winnerSeat];
  return `${head} ${entry.outcome}. ${winner.botName} spends ${entry.size} capacity and earns ${winner.bid} - ${entry.cost} = +${entry.profit}.`;
}
