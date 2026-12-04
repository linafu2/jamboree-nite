// Run this script to launch the server.
/* eslint no-console: "off" */

import { KeyvMongo } from "@keyv/mongo";
import express from "express";
import { Keyv } from "keyv";
import * as path from "node:path";
import "dotenv/config";
import { app, httpServer } from "./app.ts";
import { resetEverythingToDefaults } from "./initRepository.ts";
import { recordUnrecordedGames } from "./services/game.service.ts";
import { awardAllMissingXp } from "./services/xpSync.service.ts";
import { fillDueLineups } from "./services/tournamentLineup.service.ts";
import { catchUpTournaments } from "./services/tournamentRound.service.ts";
import { startDueTournamentGamesAndNotify } from "./controllers/game.controller.ts";
import { createRepo, setDbInitializer } from "./keyv.ts";

// If a MONGO_STR environment variable is given (or set in `server/.env`),
// then use MongoDB to create the repository.
const MONGO_STR = process.env.MONGO_STR || null;
const MONGO_DB_NAME = process.env.MONGO_DB_NAME || "GameNite";
if (MONGO_STR) {
  setDbInitializer(<T>(name: string) => {
    const mongoConnection = new KeyvMongo(MONGO_STR, { collection: name, db: MONGO_DB_NAME });
    return new Keyv<T>(mongoConnection);
  });
}

// We only want to initialize the database once, so we check whether
// we've set the INIT_KEY before. If the INIT_KEY is set, then don't
// initialize the database anew.
const INIT_KEY = "is_initialized";
const InitRepo = createRepo<{ exists: true; time: string }>("init");
const initialized = await InitRepo.find(INIT_KEY);
if (!initialized) {
  await resetEverythingToDefaults();
  await InitRepo.set(INIT_KEY, { exists: true, time: new Date().toISOString() });
}

// A game that finished just as the server stopped may not have reached anyone's activity
// history yet, so add it now. Games that are already recorded are not touched.
const CAUGHT_UP = await recordUnrecordedGames();
if (CAUGHT_UP > 0)
  console.log(`Recorded ${CAUGHT_UP} finished game(s) that were missing activities`);

// Players who were already playing before XP was added, and any game or achievement whose XP
// was not awarded, get their XP now. Anything already awarded is not paid again.
const XP_CAUGHT_UP = await awardAllMissingXp();
if (XP_CAUGHT_UP > 0) console.log(`Awarded ${XP_CAUGHT_UP} missing XP award(s)`);

// Tournaments lock their lineup shortly before they start, filling open spots from the
// waitlist and then with AI bots. Check once a minute, and now in case any locked while
// the server was down. (Loading a tournament also fills it if it is due.)
const LINEUP_CHECK_MS = 60 * 1000;
const checkLineups = () =>
  fillDueLineups(new Date()).catch((error: unknown) => {
    console.log(`ERR! couldn't fill tournament lineups: ${String(error)}`);
  });
await checkLineups();
setInterval(() => void checkLineups(), LINEUP_CHECK_MS);

// A tournament's board games start themselves if no player has started them after a few
// minutes, and running tournaments catch up on anything a failure left undone: a round
// without its board games, or a finished game whose result wasn't recorded. Check once a
// minute too.
const checkTournamentGames = async () => {
  const now = new Date();
  try {
    await catchUpTournaments(now);
    await startDueTournamentGamesAndNotify(now);
  } catch (error) {
    console.log(`ERR! couldn't check tournament games: ${String(error)}`);
  }
};
await checkTournamentGames();
setInterval(() => void checkTournamentGames(), LINEUP_CHECK_MS);

// This if-then-else check for MODE=production helps avoid a common source of
// pain:
//
// 1. You build the website (`npm run build`) and test it in production mode
// 2. You want to update the frontend, so you start the Vite development
//    server and edit code
// 3. You don't realize you have the *Express* server open in your browser,
//    serving stale files created during the build command in step #1.
//    You can't get any frontend changes to show up in the browser, no
//    matter what you do.
if (process.env.MODE === "production") {
  // In production mode, we want to serve the frontend code from Express
  app.use(express.static(path.join(import.meta.dirname, "../../client/dist")));
  app.get(/(.*)/, (req, res) =>
    res.sendFile(path.join(import.meta.dirname, "../../client/dist/index.html")),
  );
} else {
  app.get("/", (req, res) => {
    res.send(
      "You are connecting directly to the API server in development mode! " +
        "You probably want to look elsewhere for the Vite frontend.",
    );
    res.end();
  });
}

// Actually start the server
const PORT = parseInt(process.env.PORT || "8000");
httpServer.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
