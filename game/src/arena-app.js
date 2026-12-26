// BotArena screens: Arena (live duel), Replay, Leaderboard, Version
// comparison and the Developer page. Every number on every screen comes
// from the duel engine in duel-engine.js - nothing is hard-coded. The
// ?shot=... query parameters only pick a starting screen, seed and step
// so screenshots are reproducible; the app itself needs no parameters.

import { BOT_INTERFACE_EXAMPLE } from "./bot-interface.js";
import { SEAT_PRIORITY_TEXT, explainOrder, runDuel } from "./duel-engine.js";
import { downloadDuelLogJson, exportDuelLogJson, importDuelLogJson, summariseDuelLog } from "./duel-log.js";
import { compareBotVersions, runRoundRobinLeaderboard } from "./league-and-compare.js";
import { botById, botDisplayName, builtInBots } from "./reference-bots.js";

const app = document.getElementById("app");
const tabsEl = document.getElementById("tabs");
const params = new URLSearchParams(location.search);

const SCREENS = [
  ["arena", "Arena"],
  ["replay", "Replay"],
  ["leaderboard", "Leaderboard"],
  ["compare", "Compare versions"],
  ["developer", "Developer"],
];

const state = {
  screen: params.get("shot") || "arena",
  arena: { aId: "taktik-v2", bId: "marge", seed: params.get("seed") || "4217", log: null, step: 0, timer: null },
  replay: { aId: "taktik-v2", bId: "marge", seed: params.get("seed") || "4217", log: null, step: 0, imported: false },
  leagueSeed: "7",
  compare: { xId: "taktik-v1", yId: "taktik-v2", opponentIds: ["sprint", "marge", "zufall-fix"] },
  devStatus: "",
  devError: false,
};
if (!SCREENS.some(([id]) => id === state.screen)) state.screen = "arena";

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function botOptions(selectedId) {
  return builtInBots.map((bot) =>
    `<option value="${bot.id}"${bot.id === selectedId ? " selected" : ""}>${esc(botDisplayName(bot))}</option>`).join("");
}

function seedBanner(log) {
  return `<div class="seed-banner" title="Same seed and same two bots always produce this exact log">
    <small>SEED</small><span class="seed">${esc(log.seed)}</span>
    <small>DUEL LOG</small><span class="hash">#${esc(log.hash)}</span>
  </div>`;
}

// Where a duel stands after `step` revealed entries (0..60): cumulative
// score per bot, plus the seat picture of the most recent entry.
function duelStateAt(log, step) {
  const totals = { [log.bots[0].id]: 0, [log.bots[1].id]: 0 };
  for (let i = 0; i < step; i++) {
    const e = log.entries[i];
    if (e.winnerBotId) totals[e.winnerBotId] += e.profit;
  }
  const entry = step > 0 ? log.entries[step - 1] : null;
  const next = step < log.entries.length ? log.entries[step] : null;
  return { totals, entry, next };
}

function capacityBar(left) {
  let cells = "";
  for (let i = 0; i < 24; i++) cells += `<i class="${i < left ? "full" : ""}"></i>`;
  return `<div class="capbar">${cells}</div><div class="cap-text">Capacity left: <b>${left} / 24</b> units</div>`;
}

function botCard(log, seat, view) {
  const { entry, totals } = view;
  const seatBotId = entry ? entry.seatBotIds[seat] : (seat === 0 ? log.bots[0].id : log.bots[1].id);
  const bot = botById(seatBotId);
  const bidInfo = entry ? entry.bids[seat] : null;
  const capacity = entry ? entry.capacityAfter[seat] : 24;
  const isWinner = entry && entry.winnerSeat === seat;
  const bidText = !bidInfo
    ? "Bid: <b>sealed</b>"
    : bidInfo.bid === null
      ? "Bid: <b>PASS</b>"
      : `Bid: <b>${bidInfo.bid}</b>${bidInfo.valid ? "" : ` <span style="color:var(--rose)">invalid</span>`}`;
  return `<section class="bot-card${isWinner ? " winner" : ""}" style="border-top-color:${bot.color}">
    <div class="seat">SEAT ${seat + 1}${seat === 0 ? " · LEFT · WINS TIES" : " · RIGHT"}</div>
    <div class="bot-name" style="color:${bot.color}">${esc(botDisplayName(bot))}</div>
    <div class="bot-tag">${esc(bot.tagline)}</div>
    <div class="score-row"><span class="score">${totals[bot.id]}</span>
      <span class="score-label">TOTAL SCORE<br>SO FAR</span>
      ${isWinner ? `<span class="score-label" style="color:var(--teal)">WON THIS<br>ORDER +${entry.profit}</span>` : ""}
    </div>
    <div class="bid">${bidText}</div>
    ${capacityBar(capacity)}
  </section>`;
}

function orderCard(log, view) {
  const { entry, next } = view;
  const shown = entry ?? next;
  if (!shown) {
    return `<section class="order-card"><div class="order-kicker">DUEL FINISHED</div>
      <div class="order-size">${esc(log.resultText)}</div>
      <div class="verdict">${SEAT_PRIORITY_TEXT}</div></section>`;
  }
  const units = Array.from({ length: shown.size }, () => "<i></i>").join("");
  const verdict = entry
    ? (entry.winnerSeat === null ? "Nobody wins this order" : `${esc(entry.bids[entry.winnerSeat].botName)} wins it, +${entry.profit}`)
    : "Bids are sealed…";
  return `<section class="order-card">
    <div class="order-kicker">PLAYING ${shown.playing} OF 2 · ORDER ${shown.orderIndex + 1} OF 30${shown.playing === 2 ? " · SEATS SWAPPED" : ""}</div>
    <div class="order-size">${shown.size} unit${shown.size > 1 ? "s" : ""}</div>
    <div class="units">${units}</div>
    <div class="order-nums">
      <span>CEILING<b>${shown.ceiling}</b></span>
      <span>COST (3×${shown.size})<b>${shown.cost}</b></span>
      <span>HEADROOM<b>${shown.ceiling - shown.cost}</b></span>
    </div>
    <div class="verdict">${verdict}</div>
  </section>`;
}

function progressStrip(log, step, screen) {
  const cells = log.entries.map((e, i) => {
    const cls = e.winnerSeat === null ? "nobody" : e.winnerSeat === 0 ? "left" : "right";
    const now = i === step - 1 ? " now" : "";
    const future = i >= step ? " future" : "";
    return `<i class="${cls}${now}${future}" data-strip="${screen}" data-step="${i + 1}" title="Playing ${e.playing}, order ${e.orderIndex + 1}"></i>`;
  }).join("");
  return `<div class="strip" aria-label="All 60 orders: amber seat 1, teal seat 2, grey nobody">${cells}</div>`;
}

function historyTable(log, step) {
  const rows = log.entries.slice(Math.max(0, step - 7), step).map((e) => {
    const [l, r] = e.bids;
    const fmt = (b) => (b.bid === null ? "pass" : b.valid ? String(b.bid) : `${b.bid} ✗`);
    return `<tr><td>P${e.playing} · #${e.orderIndex + 1}</td><td class="num">${e.size}u</td>
      <td class="num">≤${e.ceiling}</td><td>${esc(l.botName)}: <b>${fmt(l)}</b></td>
      <td>${esc(r.botName)}: <b>${fmt(r)}</b></td>
      <td>${e.winnerSeat === null ? "nobody" : `<b>${esc(e.bids[e.winnerSeat].botName)} +${e.profit}</b>`}</td>
      <td class="num">cap ${e.capacityAfter[0]} / ${e.capacityAfter[1]}</td></tr>`;
  }).join("");
  if (!rows) return "";
  return `<table style="margin-top:12px"><thead><tr><th>ORDER</th><th class="num">SIZE</th><th class="num">CEILING</th>
    <th>SEAT 1 BID</th><th>SEAT 2 BID</th><th>WINNER</th><th class="num">CAPACITY L/R</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

function duelView(log, step, screen) {
  const view = duelStateAt(log, step);
  const explain = view.entry
    ? `<b>Why:</b> ${esc(explainOrder(view.entry))}`
    : `Press play or step forward. ${SEAT_PRIORITY_TEXT}.`;
  const finished = step >= log.entries.length
    ? ` <b>Final: ${esc(log.resultText)}.</b> Open it in Replay from seed ${esc(log.seed)} any time.`
    : "";
  return `${seedBanner(log)}
    <div class="versus">${botCard(log, 0, view)}${orderCard(log, view)}${botCard(log, 1, view)}</div>
    <div class="explain">${explain}${finished}</div>
    ${progressStrip(log, step, screen)}
    ${historyTable(log, step)}`;
}

function stopArenaTimer() {
  if (state.arena.timer) { clearInterval(state.arena.timer); state.arena.timer = null; }
}

function renderArena() {
  const a = state.arena;
  if (!a.log) a.log = runDuel(botById(a.aId), botById(a.bId), a.seed);
  app.innerHTML = `
    <div class="controls">
      <label class="field">BOT A (SEAT 1 FIRST)<select id="arena-a">${botOptions(a.aId)}</select></label>
      <label class="field">BOT B<select id="arena-b">${botOptions(a.bId)}</select></label>
      <label class="field">SEED<input type="text" id="arena-seed" value="${esc(a.seed)}" size="9"></label>
      <button class="btn primary" id="arena-new">New duel</button>
      <button class="btn" id="arena-back" ${a.step === 0 ? "disabled" : ""}>◀ Step back</button>
      <button class="btn primary" id="arena-play">${a.timer ? "❚❚ Pause" : "▶ Play"}</button>
      <button class="btn" id="arena-fwd" ${a.step >= 60 ? "disabled" : ""}>Step forward ▶</button>
      <span style="font-weight:800;color:var(--muted)">Order ${Math.min(a.step, 60)} / 60 revealed</span>
    </div>
    ${duelView(a.log, a.step, "arena")}`;
  const restart = () => {
    stopArenaTimer();
    a.aId = document.getElementById("arena-a").value;
    a.bId = document.getElementById("arena-b").value;
    a.seed = document.getElementById("arena-seed").value.trim() || "1";
    a.log = runDuel(botById(a.aId), botById(a.bId), a.seed);
    a.step = 0;
    render();
  };
  document.getElementById("arena-new").onclick = restart;
  document.getElementById("arena-a").onchange = restart;
  document.getElementById("arena-b").onchange = restart;
  document.getElementById("arena-back").onclick = () => { stopArenaTimer(); a.step = Math.max(0, a.step - 1); render(); };
  document.getElementById("arena-fwd").onclick = () => { stopArenaTimer(); a.step = Math.min(60, a.step + 1); render(); };
  document.getElementById("arena-play").onclick = () => {
    if (a.timer) { stopArenaTimer(); render(); return; }
    if (a.step >= 60) a.step = 0;
    a.timer = setInterval(() => {
      a.step = Math.min(60, a.step + 1);
      if (a.step >= 60) stopArenaTimer();
      render();
    }, 750);
    render();
  };
}

function renderReplay() {
  const r = state.replay;
  if (!r.log) r.log = runDuel(botById(r.aId), botById(r.bId), r.seed);
  app.innerHTML = `
    <h1 class="screen">Replay a finished duel</h1>
    <p class="sub">Pick the two bots and the seed and the duel is rebuilt order by order, bit for bit -
      or import a duel-log JSON on the Developer page and replay that. ${SEAT_PRIORITY_TEXT}.</p>
    <div class="controls">
      <label class="field">BOT A<select id="replay-a">${botOptions(r.aId)}</select></label>
      <label class="field">BOT B<select id="replay-b">${botOptions(r.bId)}</select></label>
      <label class="field">SEED<input type="text" id="replay-seed" value="${esc(r.seed)}" size="9"></label>
      <button class="btn primary" id="replay-load">Open replay</button>
      <button class="btn" id="replay-back" ${r.step === 0 ? "disabled" : ""}>◀ Prev order</button>
      <button class="btn" id="replay-fwd" ${r.step >= 60 ? "disabled" : ""}>Next order ▶</button>
      <span style="font-weight:800;color:var(--muted)">${r.imported ? "Imported log · " : ""}Step ${r.step} / 60</span>
    </div>
    <input type="range" id="replay-slider" min="0" max="60" step="1" value="${r.step}" aria-label="Replay step">
    ${duelView(r.log, r.step, "replay")}`;
  const load = () => {
    r.aId = document.getElementById("replay-a").value;
    r.bId = document.getElementById("replay-b").value;
    r.seed = document.getElementById("replay-seed").value.trim() || "1";
    r.log = runDuel(botById(r.aId), botById(r.bId), r.seed);
    r.imported = false;
    r.step = 0;
    render();
  };
  document.getElementById("replay-load").onclick = load;
  document.getElementById("replay-a").onchange = load;
  document.getElementById("replay-b").onchange = load;
  document.getElementById("replay-back").onclick = () => { r.step = Math.max(0, r.step - 1); render(); };
  document.getElementById("replay-fwd").onclick = () => { r.step = Math.min(60, r.step + 1); render(); };
  document.getElementById("replay-slider").oninput = (ev) => { r.step = Number(ev.target.value); render(); };
}

function renderLeaderboard() {
  const league = runRoundRobinLeaderboard(builtInBots, state.leagueSeed);
  const rows = league.rows.map((row, i) => `<tr>
    <td style="font-size:22px;font-weight:900">${i + 1}</td>
    <td><span class="dot" style="background:${row.bot.color}"></span><b style="font-size:20px">${esc(botDisplayName(row.bot))}</b>
      <div style="color:var(--muted);font-size:13.5px">${esc(row.bot.tagline)}</div></td>
    <td class="num">${row.played}</td><td class="num">${row.wins}</td><td class="num">${row.draws}</td>
    <td class="num">${row.losses}</td><td class="num" style="font-size:24px;font-weight:900;color:var(--amber)">${row.leaguePoints}</td>
    <td class="num">${row.averageScore.toFixed(1)}</td><td class="num">${row.ordersWon}</td></tr>`).join("");
  app.innerHTML = `
    <h1 class="screen">Leaderboard - round robin</h1>
    <p class="sub">Every pair of built-in bots meets twice (each bot named first once, league seeds
      ${esc(state.leagueSeed)}-…), and every duel plays its 30 orders twice with seats swapped.
      League points: 3 for a win, 1 for a draw. Change the league seed and the whole table is re-run live.</p>
    <div class="controls">
      <label class="field">LEAGUE SEED<input type="text" id="league-seed" value="${esc(state.leagueSeed)}" size="9"></label>
      <button class="btn primary" id="league-run">Re-run league</button>
      <span style="font-weight:800;color:var(--muted)">${league.matches.length} duels · ${league.matches.length * 60} orders</span>
    </div>
    <table><thead><tr><th>#</th><th>BOT</th><th class="num">PLAYED</th><th class="num">W</th><th class="num">D</th>
      <th class="num">L</th><th class="num">LEAGUE PTS</th><th class="num">AVG SCORE</th><th class="num">ORDERS WON</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="dev-strip"><b>Developer:</b> a bot is one function - <code>defineBot({ id, name, bid(state) })</code>
      returns a bid or <code>PASS</code>. Full duel logs export and import as JSON
      (<code>exportDuelLogJson</code> / <code>importDuelLogJson</code>) on the Developer tab.</div>`;
  document.getElementById("league-run").onclick = () => {
    state.leagueSeed = document.getElementById("league-seed").value.trim() || "7";
    render();
  };
}

function renderCompare() {
  const c = state.compare;
  const versionX = botById(c.xId);
  const versionY = botById(c.yId);
  const opponents = c.opponentIds.map(botById);
  const result = compareBotVersions(versionX, versionY, opponents);
  const nameX = botDisplayName(versionX);
  const nameY = botDisplayName(versionY);
  const rows = result.perOpponent.map((p) => `<tr>
    <td><span class="dot" style="background:${p.opponent.color}"></span><b>${esc(botDisplayName(p.opponent))}</b></td>
    <td class="num">${p.scoreX}</td><td class="num">${p.scoreY}</td>
    <td class="num" style="font-weight:900;color:${p.diff >= 0 ? "var(--teal)" : "var(--rose)"}">${p.diff >= 0 ? "+" : ""}${p.diff}</td>
    <td class="num">${p.againstX} → ${p.againstY}</td></tr>`).join("");
  const fmtBid = (bid) => (bid === null ? "pass" : String(bid));
  const changed = result.changedOrders.slice(0, 12).map((o) => `<tr>
    <td>${esc(o.opponentName)} · seed ${esc(o.seed)}</td><td>P${o.playing} #${o.orderIndex + 1}</td>
    <td class="num">${o.size}u ≤${o.ceiling}</td>
    <td class="num">${fmtBid(o.bidX)} (${o.winnerX}${o.profitX ? ` +${o.profitX}` : ""})</td>
    <td class="num">${fmtBid(o.bidY)} (${o.winnerY}${o.profitY ? ` +${o.profitY}` : ""})</td></tr>`).join("");
  app.innerHTML = `
    <h1 class="screen">Version comparison</h1>
    <p class="sub">${esc(nameX)} and ${esc(nameY)} each face the same three opponents on the same seeds
      (${result.seeds.join(", ")}), ${result.duelsEach} duels each - so the only difference is the version.</p>
    <div class="controls">
      <label class="field">VERSION X<select id="cmp-x">${botOptions(c.xId)}</select></label>
      <label class="field">VERSION Y<select id="cmp-y">${botOptions(c.yId)}</select></label>
      ${c.opponentIds.map((id, i) => `<label class="field">OPPONENT ${i + 1}<select id="cmp-opp-${i}">${botOptions(id)}</select></label>`).join("")}
    </div>
    <div class="panel" style="display:flex;gap:34px;align-items:center;flex-wrap:wrap;margin-top:0">
      <div><div class="score-label">${esc(nameX.toUpperCase())} TOTAL</div><div class="score">${result.totalX}</div>
        <div style="color:var(--muted);font-weight:700">${result.winsX} duel wins</div></div>
      <div><div class="score-label">${esc(nameY.toUpperCase())} TOTAL</div><div class="score">${result.totalY}</div>
        <div style="color:var(--muted);font-weight:700">${result.winsY} duel wins</div></div>
      <div><div class="score-label">DIFFERENCE (Y − X)</div>
        <div class="big-diff" style="color:${result.diff >= 0 ? "var(--teal)" : "var(--rose)"}">${result.diff >= 0 ? "+" : ""}${result.diff}</div>
        <div style="color:var(--muted);font-weight:700">${result.changedOrders.length} orders changed</div></div>
    </div>
    <table style="margin-top:14px"><thead><tr><th>OPPONENT (SEEDS ${result.seeds.join(", ")})</th>
      <th class="num">${esc(nameX.toUpperCase())}</th><th class="num">${esc(nameY.toUpperCase())}</th>
      <th class="num">DIFF</th><th class="num">OPPONENT SCORED</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="panel"><h2>Orders where the result changed (first 12 of ${result.changedOrders.length})</h2>
      <table><thead><tr><th>DUEL</th><th>ORDER</th><th class="num">SIZE / CEILING</th>
      <th class="num">${esc(nameX.toUpperCase())} BID (WINNER)</th><th class="num">${esc(nameY.toUpperCase())} BID (WINNER)</th></tr></thead>
      <tbody>${changed}</tbody></table></div>`;
  document.getElementById("cmp-x").onchange = (ev) => { c.xId = ev.target.value; render(); };
  document.getElementById("cmp-y").onchange = (ev) => { c.yId = ev.target.value; render(); };
  c.opponentIds.forEach((_, i) => {
    document.getElementById(`cmp-opp-${i}`).onchange = (ev) => { c.opponentIds[i] = ev.target.value; render(); };
  });
}

function renderDeveloper() {
  const log = state.arena.log ?? runDuel(botById(state.arena.aId), botById(state.arena.bId), state.arena.seed);
  state.arena.log = log;
  app.innerHTML = `
    <h1 class="screen">Developer page</h1>
    <p class="sub">Write a bot as one deterministic function, drop it into
      <b>game/src/reference-bots.js</b>, and it appears in every screen. The engine hands your bot only
      what the rules let it see - order size, ceiling, its own capacity and score, seat and orders
      left - never the rival's bid.</p>
    <div class="grid2">
      <div class="panel" style="margin-top:0"><h2>Bot interface - defineBot()</h2>
        <pre>${esc(BOT_INTERFACE_EXAMPLE)}</pre>
        <p class="sub" style="margin:0">Return a whole-number bid above cost (3 × size), at or under the
          ceiling, or PASS. Invalid bids count as passes and the log records why.</p></div>
      <div class="panel" style="margin-top:0"><h2>Duel log JSON - export / import</h2>
        <p class="sub">Current arena duel: <b>${esc(summariseDuelLog(log))}</b></p>
        <div class="controls">
          <button class="btn primary" id="dev-download">Download duel log JSON</button>
          <button class="btn" id="dev-copy">Copy JSON</button>
        </div>
        <textarea id="dev-json" aria-label="Duel log JSON">${esc(exportDuelLogJson(log))}</textarea>
        <div class="controls" style="margin-top:10px">
          <button class="btn primary" id="dev-import">Import JSON above → Replay</button>
          <label class="field">OR UPLOAD A LOG FILE<input type="file" id="dev-file" accept=".json,application/json"></label>
        </div>
        <div class="status${state.devError ? " err" : ""}">${esc(state.devStatus)}</div>
      </div>
    </div>`;
  document.getElementById("dev-download").onclick = () => downloadDuelLogJson(log);
  document.getElementById("dev-copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(exportDuelLogJson(log));
      state.devStatus = "Duel log JSON copied.";
      state.devError = false;
    } catch {
      state.devStatus = "Copy blocked by the browser - select the JSON text and copy it manually.";
      state.devError = true;
    }
    render();
  };
  const doImport = (text) => {
    try {
      const imported = importDuelLogJson(text);
      state.replay.log = imported;
      state.replay.seed = imported.seed;
      state.replay.aId = imported.bots[0].id;
      state.replay.bId = imported.bots[1].id;
      state.replay.step = 0;
      state.replay.imported = true;
      state.devStatus = `Imported: ${summariseDuelLog(imported)}`;
      state.devError = false;
      state.screen = "replay";
    } catch (err) {
      state.devStatus = err.message;
      state.devError = true;
    }
    render();
  };
  document.getElementById("dev-import").onclick = () => doImport(document.getElementById("dev-json").value);
  document.getElementById("dev-file").onchange = async (ev) => {
    const file = ev.target.files[0];
    if (file) doImport(await file.text());
  };
}

function render() {
  tabsEl.innerHTML = SCREENS.map(([id, label]) =>
    `<button data-screen="${id}" class="${state.screen === id ? "active" : ""}">${label}</button>`).join("");
  tabsEl.querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => { stopArenaTimer(); state.screen = btn.dataset.screen; render(); };
  });
  if (state.screen === "arena") renderArena();
  else if (state.screen === "replay") renderReplay();
  else if (state.screen === "leaderboard") renderLeaderboard();
  else if (state.screen === "compare") renderCompare();
  else renderDeveloper();
  app.querySelectorAll("[data-strip]").forEach((cell) => {
    cell.onclick = () => {
      stopArenaTimer();
      state[cell.dataset.strip].step = Number(cell.dataset.step);
      render();
    };
  });
}

// Screenshot starting points (?shot=arena|replay|leaderboard|compare): the
// same screens a visitor gets, pre-stepped to a telling order.
if (params.get("shot") === "arena") state.arena.step = 38;
if (params.get("shot") === "replay") state.replay.step = 48; // equal bids, seat-1 priority after the swap
render();
