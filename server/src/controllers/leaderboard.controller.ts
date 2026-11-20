import {
  type GlobalLeaderboard,
  type TournamentFullLeaderboard,
  zLeaderboardQuery,
  zTournamentLeaderboardQuery,
} from "@gamenite/shared";
import {
  getGlobalLeaderboard,
  getTournamentFullLeaderboard,
} from "../services/leaderboard.service.ts";
import { type RestAPI } from "../types.ts";

/**
 * Handle GET requests to `/api/leaderboard`: one page of the global
 * leaderboard, every GameNite user ranked by total wins, with the viewer's
 * own row. Like profiles, anyone can see it.
 */
export const getGlobal: RestAPI<GlobalLeaderboard> = async (req, res) => {
  const query = zLeaderboardQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }
  res.send(await getGlobalLeaderboard(query.data));
};

/**
 * Handle GET requests to `/api/tournament/:id/leaderboard/full`: every
 * player in the tournament, ranked, with the viewer's own row. Like the
 * tournament itself, anyone can see it.
 */
export const getTournament: RestAPI<TournamentFullLeaderboard, { id: string }> = async (
  req,
  res,
) => {
  const query = zTournamentLeaderboardQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }
  const leaderboard = await getTournamentFullLeaderboard(req.params.id, query.data.viewer);
  if (!leaderboard) {
    res.status(404).send({ error: "Tournament not found" });
    return;
  }
  res.send(leaderboard);
};
