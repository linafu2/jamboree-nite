import { describe, expect, it } from "vitest";
import { GameRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { createUser } from "../../src/services/user.service.ts";
import { createGame, joinGame, startGame } from "../../src/services/game.service.ts";

describe("Jamboree lobby", () => {
  it("keeps four joined players in the lobby until the host starts", async () => {
    const users = await Promise.all(
      ["user0", "user1", "user2", "user3"].map(async (username) => {
        const user = await getUserByUsername(username);
        if (!user) throw new Error(`Missing test user ${username}`);
        return user;
      }),
    );
    const game = await createGame(users[0], "jamboree", new Date(), {
      rounds: 10,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 0,
    });

    for (const user of users.slice(1)) await joinGame(game.gameId, user);

    expect((await GameRepo.get(game.gameId)).state).toBeUndefined();
    await createUser("lobby-fifth", "password", new Date());
    const fifthPlayer = await getUserByUsername("lobby-fifth");
    if (!fifthPlayer) throw new Error("Missing fifth test user");
    await expect(joinGame(game.gameId, fifthPlayer)).rejects.toThrow("joining full");
    await expect(startGame(game.gameId, users[1])).rejects.toThrow("don't host");

    const updates = await startGame(game.gameId, users[0]);
    expect(updates.watchers).toMatchObject({
      type: "jamboree",
      view: { phase: "turn", round: 1, totalRounds: 10 },
    });

    const startedGame = await GameRepo.get(game.gameId);
    expect(startedGame.state).toMatchObject({
      phase: "turn",
      totalRounds: 10,
      playerIds: users.map(({ userId }) => userId),
    });
  });

  it("fills the remaining seats with server-controlled bots", async () => {
    const host = await getUserByUsername("user0");
    if (!host) throw new Error("Missing test host user0");
    const game = await createGame(host, "jamboree", new Date(), {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 3,
    });

    expect(game.players.map(({ username }) => username)).toEqual(["user0"]);
    await expect(joinGame(game.gameId, (await getUserByUsername("user1"))!)).rejects.toThrow(
      "joining full",
    );

    const updates = await startGame(game.gameId, host);
    expect(updates.watchers).toMatchObject({
      type: "jamboree",
      view: { players: [{ isBot: false }, { isBot: true }, { isBot: true }, { isBot: true }] },
    });
    const storedGame = await GameRepo.get(game.gameId);
    expect(storedGame.players).toHaveLength(1);
    expect(storedGame.state).toMatchObject({
      playerIds: [
        host.userId,
        expect.stringMatching(/^bot:/),
        expect.stringMatching(/^bot:/),
        expect.stringMatching(/^bot:/),
      ],
    });
  });
});
