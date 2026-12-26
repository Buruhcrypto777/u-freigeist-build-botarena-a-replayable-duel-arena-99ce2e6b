// Duel log export and import: a finished duel as one JSON document.
//
// exportDuelLogJson(log) turns a duel log from the engine into the text a
// developer can save, paste into a bug report, or hand to a teammate.
// importDuelLogJson(text) reads that text back, checks it really is a
// BotArena duel log with 30 orders and 60 order entries, and recomputes
// the hash so a tampered or truncated log is caught before it is replayed.

import { hashDuelLog } from "./duel-engine.js";

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function duelLogFileName(log) {
  const [a, b] = log.bots;
  return `botarena-${a.id}-vs-${b.id}-seed-${log.seed}-${log.hash}.json`;
}

// Browser download of the exported JSON. Kept apart from the pure
// export/import pair above so those two stay testable under Node.
export function downloadDuelLogJson(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = duelLogFileName(log);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function fail(message) {
  throw new Error(`Not a BotArena duel log: ${message}`);
}

export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    fail("the text is not valid JSON");
  }
  if (!log || log.kind !== "botarena-duel-log") fail("missing kind \"botarena-duel-log\"");
  if (!Array.isArray(log.bots) || log.bots.length !== 2) fail("expected exactly two bots");
  if (!Array.isArray(log.orders) || log.orders.length !== 30) fail("expected exactly 30 orders");
  if (!Array.isArray(log.entries) || log.entries.length !== 60) fail("expected 60 entries (30 orders, played twice)");
  for (const order of log.orders) {
    if (!(order.size >= 1 && order.size <= 5)) fail(`order size ${order.size} is outside 1..5`);
    if (!(order.ceiling >= 8 && order.ceiling <= 28)) fail(`ceiling ${order.ceiling} is outside 8..28`);
  }
  for (const entry of log.entries) {
    if (!Array.isArray(entry.bids) || entry.bids.length !== 2) fail("an entry does not carry two bids");
    if (!Array.isArray(entry.capacityAfter) || entry.capacityAfter.length !== 2) fail("an entry lacks capacityAfter");
  }
  const recomputed = hashDuelLog(log);
  if (log.hash !== recomputed) {
    fail(`hash mismatch - file says ${log.hash}, contents hash to ${recomputed}`);
  }
  return log;
}

// A compact one-line summary of a log, for lists and status messages.
export function summariseDuelLog(log) {
  const [a, b] = log.bots;
  return `${a.name} ${log.totals[a.id]} - ${log.totals[b.id]} ${b.name} · seed ${log.seed} · log #${log.hash} · ${log.resultText}`;
}
