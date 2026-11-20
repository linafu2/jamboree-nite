// Gives a tournament example games, so its live lobby's tournament and
// leaderboard previews have data. See `tournamentGameSeed.service.ts`.
//
//   cd server
//   node ./src/seedTournamentGames.ts <tournament id or name> [ongoing|concluded]
//   node ./src/seedTournamentGames.ts <tournament id or name> --clear
//
// "ongoing" (the default) leaves each game partway through; "concluded"
// finishes them. Running it again adds more games; --clear deletes the
// tournament's games first, and with no mode only deletes them.
/* eslint no-console: "off" */

import { KeyvMongo } from "@keyv/mongo";
import { Keyv } from "keyv";
import "dotenv/config";
import { setDbInitializer } from "./keyv.ts";

const MONGO_STR = process.env.MONGO_STR || null;
const MONGO_DB_NAME = process.env.MONGO_DB_NAME || "GameNite";
if (!MONGO_STR) {
  console.error("Set MONGO_STR (in server/.env) to the database the server uses.");
  process.exit(1);
}
setDbInitializer(<T>(name: string) => {
  const mongoConnection = new KeyvMongo(MONGO_STR, { collection: name, db: MONGO_DB_NAME });
  return new Keyv<T>(mongoConnection);
});

// Loaded after the database is set up, so the repositories use it
const { TournamentRepo } = await import("./repository.ts");
const { clearTournamentGames, seedTournamentGames } =
  await import("./services/tournamentGameSeed.service.ts");

/**
 * Runs the command
 * @returns the exit code
 */
async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const clear = args.includes("--clear");
  const [target, modeArg] = args.filter((arg) => arg !== "--clear");
  if (!target || (modeArg && modeArg !== "ongoing" && modeArg !== "concluded")) {
    console.error(
      "Usage (from server/): node ./src/seedTournamentGames.ts <tournament id or name> [ongoing|concluded] [--clear]",
    );
    return 1;
  }

  // The tournament, by id or by exact name
  let tournamentId: string | null = (await TournamentRepo.find(target)) ? target : null;
  if (!tournamentId) {
    const ids = await TournamentRepo.getAllKeys();
    const tournaments = await TournamentRepo.getMany(ids);
    const matches = ids.filter((_, index) => tournaments[index].tournamentName === target);
    if (matches.length > 1) {
      console.error(`${matches.length} tournaments are named "${target}"; use its id instead:`);
      for (const id of matches) console.error(`  ${id}`);
      return 1;
    }
    tournamentId = matches[0] ?? null;
  }
  if (!tournamentId) {
    console.error(`No tournament has the id or name "${target}".`);
    return 1;
  }

  if (clear) {
    console.log(`Deleted ${await clearTournamentGames(tournamentId)} games.`);
  }
  if (modeArg || !clear) {
    const mode = modeArg === "concluded" ? "concluded" : "ongoing";
    const gameIds = await seedTournamentGames(tournamentId, mode);
    console.log(`Added ${gameIds.length} ${mode} games to tournament ${tournamentId}:`);
    for (const gameId of gameIds) console.log(`  ${gameId}`);
    console.log(`Its live lobby: /tournament/${tournamentId}/live`);
  }
  return 0;
}

process.exit(await main());
