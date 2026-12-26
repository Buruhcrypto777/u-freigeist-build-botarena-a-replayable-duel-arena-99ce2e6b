// BotArena entry program (Node 22, standard library only).
//
// The app itself is the game/ folder beside this file: plain static files
// (index.html plus ES modules under src/) that desktop Chrome opens from a
// static server with no build step and no network request. This program
// hands the entry in: it copies game/ and screenshots/ to /output and
// writes /output/dossier.json with buildDossier from the vendored
// make.fun library, unchanged.
//
// Local check, outside the grader:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with: node serve.ts   (then open the printed address)

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The dossier caps the gate applies; only text_max_bytes shapes the bytes
// buildDossier writes, the rest let it refuse an entry the gate would.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}
const dossier = buildDossier(out, caps);
writeFileSync(join(out, "dossier.json"), dossier);
console.log(`BotArena dossier written to ${join(out, "dossier.json")} (${dossier.length} bytes)`);
