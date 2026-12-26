// League and version comparison, both driven by the real duel engine.
//
// runRoundRobinLeaderboard: every pair of built-in bots meets twice - once
// with each bot named first - on two fixed seeds derived from the league
// seed, and each duel already plays its 30 orders twice with seats swapped.
// League points are football scoring: 3 for a duel win, 1 for a draw.
//
// compareBotVersions: version X and version Y each face the same three
// opponents on the same seeds, so the only difference in the two columns is
// the version itself. Orders whose winner or profit changed between the
// two runs are listed one by one.

import { runDuel } from "./duel-engine.js";

export function runRoundRobinLeaderboard(bots, leagueSeed) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, ordersWon: 0,
  }]));
  const matches = [];
  let pairIndex = 0;
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      pairIndex += 1;
      for (const [first, second, seedSuffix] of [
        [bots[i], bots[j], "a"],
        [bots[j], bots[i], "b"],
      ]) {
        const seed = `${leagueSeed}-${pairIndex}${seedSuffix}`;
        const log = runDuel(first, second, seed);
        matches.push(log);
        for (const bot of [first, second]) {
          const row = table.get(bot.id);
          row.played += 1;
          row.totalScore += log.totals[bot.id];
          row.ordersWon += log.wonOrders[bot.id];
          if (log.winnerBotId === null) { row.draws += 1; row.leaguePoints += 1; }
          else if (log.winnerBotId === bot.id) { row.wins += 1; row.leaguePoints += 3; }
          else row.losses += 1;
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, averageScore: row.played ? row.totalScore / row.played : 0 }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore || x.bot.name.localeCompare(y.bot.name));
  return { leagueSeed: String(leagueSeed), rows, matches };
}

export const COMPARE_SEEDS = ["101", "202", "303"];

export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;

  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let againstX = 0;
    let againstY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      scoreX += logX.totals[versionX.id];
      scoreY += logY.totals[versionY.id];
      againstX += logX.totals[opponent.id];
      againstY += logY.totals[opponent.id];
      if (logX.winnerBotId === versionX.id) winsX += 1;
      if (logY.winnerBotId === versionY.id) winsY += 1;
      // Same seed means the same 30 orders in the same order, so entry k of
      // one log lines up exactly with entry k of the other.
      for (let k = 0; k < logX.entries.length; k++) {
        const ex = logX.entries[k];
        const ey = logY.entries[k];
        const winnerX = ex.winnerBotId === versionX.id ? "version" : ex.winnerBotId === null ? "nobody" : "opponent";
        const winnerY = ey.winnerBotId === versionY.id ? "version" : ey.winnerBotId === null ? "nobody" : "opponent";
        const bidX = ex.bids.find((b) => b.botId === versionX.id)?.bid ?? null;
        const bidY = ey.bids.find((b) => b.botId === versionY.id)?.bid ?? null;
        if (winnerX !== winnerY || ex.profit !== ey.profit || bidX !== bidY) {
          changedOrders.push({
            opponentName: opponent.name, seed,
            playing: ex.playing, orderIndex: ex.orderIndex,
            size: ex.size, ceiling: ex.ceiling,
            bidX, bidY, winnerX, winnerY,
            profitX: winnerX === "version" ? ex.profit : 0,
            profitY: winnerY === "version" ? ey.profit : 0,
          });
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, againstX, againstY, diff: scoreY - scoreX });
  }

  return {
    versionX, versionY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
    duelsEach: opponents.length * seeds.length,
  };
}
