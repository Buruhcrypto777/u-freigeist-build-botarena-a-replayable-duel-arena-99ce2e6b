# BotArena — replayable sealed-bid duels for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg?utm_source=github&utm_medium=readme&utm_campaign=bounty)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Buruhcrypto777/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Buruhcrypto777/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

New to make.fun? Join through my referral link: https://make.fun/r/1dmvtzwc

Two bot strategies bid, blind, on delivery orders. You watch the duel order
by order, replay a loss move by move from its seed, run the whole league,
and measure whether version 2 of your bot really is better than version 1 —
on identical orders, against identical opponents.

## How to open it

No build step, no dependencies, no network requests. Serve the `game/`
folder with any static file server and open it in desktop Chrome (ES
modules do not load from a `file://` page):

```sh
node serve.ts            # serves game/ on http://127.0.0.1:8080
# or: python3 -m http.server --directory game 8080
```

Then open the printed address. Everything — engine, bots, screens — runs
locally from these files. There is no sign-in, no tracking, no real money.

## The duel rules

- A duel is exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most a **price ceiling of 8–28 points**.
- Each bot starts with **24 capacity units** in each playing.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then each submits one hidden integer bid or passes.
- A bid is valid only **above cost (3 points per unit)**, **not above the
  ceiling**, and only if the bot has enough capacity left. The **lowest
  valid bid wins**; on equal bids the fixed seat priority decides —
  **seat 1 (left) wins ties**, in both playings. An order with no valid bid
  goes to nobody.
- The winner spends the capacity and earns **its bid minus its cost**.
- The same 30 orders are then **played again with seats swapped** and
  capacity reset to 24. Higher total score wins the duel; equal totals draw.

Determinism: the order sequence is drawn from the seed with a small seeded
PRNG, and every built-in bot is a pure function of its visible state. Same
seed + same two bots always produce the identical duel log, and the arena
and replay screens show the seed next to a short hash of that log so two
people can confirm they are looking at the same duel.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play, pause, step forward and
   back through all 60 order results (30 orders × 2 playings) with both
   bids, the winner, capacity left and running score visible.
2. **Replay** — reopen any finished duel from its bots and seed (or from an
   imported log), scrub or step through every order, and read why each
   order was won or lost.
3. **Leaderboard** — round robin of all built-in bots: every pair meets
   twice, each duel swaps seats. Wins/draws/losses, league points
   (3 win, 1 draw), average score and orders won.
4. **Compare versions** — version X vs version Y against the same three
   opponents on the same seeds, with the total difference and the list of
   orders where the result changed. Ships with Taktik v1 vs Taktik v2.
5. **Developer** — the bot interface, plus JSON export (download/copy) and
   import (paste or upload) of a full duel log; an imported log opens
   straight in Replay after its hash is verified.

## Built-in bots

| Bot | Idea |
| --- | --- |
| **Sprint** | Bids cost + 1 on everything it can carry — wins volume, earns crumbs, runs dry early. |
| **Marge** | Only bids when the margin is fat, then asks for most of the headroom. |
| **Taktik v1** | Adapts margin to capacity left and orders remaining. |
| **Taktik v2** | Retuned: pickier about profit per unit, richer margin, late end-of-playing shave. |
| **Zufall-fix** | Seeded pseudo-random bids — wild, but perfectly replayable. |

## Bot interface

A bot is a JavaScript object made by `defineBot()` in
`game/src/bot-interface.js`. On each order the engine calls `bid(state)`
with a frozen visible-state object and expects an integer bid or `PASS`:

```js
import { defineBot, PASS } from "./bot-interface.js";

export const myBot = defineBot({
  id: "my-bot", name: "MyBot", version: "v1",
  tagline: "Bids cost + 2 when the ceiling allows it",
  bid(state) {
    // state.order.size 1..5, state.order.ceiling 8..28,
    // state.cost = 3 * size, state.capacityLeft, state.ordersLeft,
    // state.ownScore, state.seat, state.playing, state.seed
    if (state.capacityLeft < state.order.size) return PASS;
    const wanted = state.cost + 2;
    return wanted <= state.order.ceiling ? wanted : PASS;
  },
});
```

The state never contains the rival's bid, capacity or score — bids are
sealed. Bots must be deterministic (no `Math.random`, no clock), or a
replay from the seed would not reproduce the duel. For seeded randomness,
use `seededUnitInterval(key)` from the same module, as Zufall-fix does.

## How to add a bot

1. Write your bot with `defineBot()` in `game/src/reference-bots.js`
   (or a new module under `game/src/` that imports it).
2. Add it to the `builtInBots` list in `reference-bots.js`.
3. Reload the page — it appears in the Arena, Replay, Leaderboard and
   Compare screens automatically. No build step.

To compare two versions of your own bot, give them distinct ids
(e.g. `my-bot-v1`, `my-bot-v2`) and pick them as version X and Y on the
Compare screen.

## Duel log JSON

`exportDuelLogJson(log)` / `importDuelLogJson(text)` in
`game/src/duel-log.js` serialise a full duel: seed, both bots, the 30
orders, all 60 order entries with bids, validity reasons, winners,
capacity and scores, plus totals and the log hash. Import validates the
shape and recomputes the hash before the log can be replayed.

## Layout

```
game/index.html                  the page (styles inline, system fonts)
game/src/bot-interface.js        defineBot(), visible state, bid validity
game/src/duel-engine.js          seeded orders, runDuel(), log hash, explainOrder()
game/src/reference-bots.js       Sprint, Marge, Taktik v1/v2, Zufall-fix
game/src/duel-log.js             exportDuelLogJson() / importDuelLogJson()
game/src/league-and-compare.js   round-robin leaderboard, version comparison
game/src/arena-app.js            the five screens
main.ts                          writes game/, screenshots/, dossier.json to /output
serve.ts                         local static server for game/
screenshots/                     real captures of the running app
```

## License

MIT — see `LICENSE`. Original work; no third-party libraries.
