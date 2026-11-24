import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import { app } from "../src/app.ts";
import { GameRepo } from "../src/repository.ts";
import { randomUUID } from "crypto";

let response: Response;

const auth3 = { username: "user3", password: "pwd3333" };
const authBad = { username: "user3", password: "user3" };

describe("POST /api/game/create", () => {
  it("should return 400 on ill-formed payload or invalid game key", async () => {
    response = await supertest(app).post(`/api/game/create`).send({
      auth: auth3,
      payload: 9,
    });
    expect(response.status).toBe(400);

    response = await supertest(app)
      .post(`/api/game/create`)
      .send({ auth: auth3, payload: "gameThatDoesNotExist" });
    expect(response.status).toBe(400);
  });

  it("should return 403 with bad auth", async () => {
    response = await supertest(app)
      .post(`/api/game/create`)
      .send({ auth: authBad, payload: "nim" });
    expect(response.status).toBe(403);
  });

  it("should succeed when asked to create a game of nim", async () => {
    response = await supertest(app).post(`/api/game/create`).send({
      auth: auth3,
      payload: "nim",
    });
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({
      gameId: expect.anything(),
      chat: expect.anything(),
      type: "nim",
      status: "waiting",
      createdBy: {
        username: "user3",
        display: "Frau Drei",
        createdAt: expect.anything(),
      },
      createdAt: expect.anything(),
      minPlayers: 2,
      maxPlayers: 2,
      players: [
        {
          username: "user3",
          display: "Frau Drei",
          createdAt: expect.anything(),
        },
      ],
    });
  });

  it("should create a Jamboree lobby with its selected rounds", async () => {
    response = await supertest(app)
      .post(`/api/game/create`)
      .send({
        auth: auth3,
        payload: {
          type: "jamboree",
          lobby: {
            rounds: 15,
            boardLayoutId: "classic",
            characterIds: [null, null, null, null],
          },
        },
      });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      type: "jamboree",
      status: "waiting",
      minPlayers: 4,
      maxPlayers: 4,
      boardGameLobby: {
        rounds: 15,
        boardLayoutId: "classic",
        characterIds: [null, null, null, null],
      },
      players: [{ username: "user3" }],
    });
  });

  it("rejects character selections supplied during game creation", async () => {
    response = await supertest(app)
      .post("/api/game/create")
      .send({
        auth: auth3,
        payload: {
          type: "jamboree",
          lobby: {
            rounds: 5,
            boardLayoutId: "classic",
            characterIds: ["mario", "bowser", null, null],
          },
        },
      });
    expect(response.status).toBe(400);
  });

  it("creates a dummy Jamboree lobby but rejects preselected characters", async () => {
    const lobby = {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 3,
    };
    response = await supertest(app)
      .post("/api/game/create")
      .send({ auth: auth3, payload: { type: "jamboreeDummy", lobby } });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      type: "jamboreeDummy",
      boardGameLobby: lobby,
    });

    response = await supertest(app)
      .post("/api/game/create")
      .send({
        auth: auth3,
        payload: {
          type: "jamboreeDummy",
          lobby: { ...lobby, characterIds: ["mario", null, null, null] },
        },
      });
    expect(response.status).toBe(400);
  });
});

describe("GET /api/game/:id", () => {
  it("should 404 given a nonexistent id", async () => {
    response = await supertest(app).get(`/api/game/${randomUUID().toString()}`);
    expect(response.status).toBe(404);
  });

  it("should succeed if a created game is requested", async () => {
    response = await supertest(app).post(`/api/game/create`).send({
      auth: auth3,
      payload: "nim",
    });
    expect(response.status).toBe(200);
    const gameInfo = response.body;

    response = await supertest(app).get(`/api/game/${gameInfo.gameId}`);
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual(gameInfo);
  });
});

describe("GET /api/game/list", () => {
  it("should return created games in reverse chronological order", async () => {
    response = await supertest(app).get(`/api/game/list`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject([
      {
        type: "nim",
        status: "waiting",
        players: [{ username: "user1" }],
      },
      {
        type: "guess",
        status: "active",
        players: [
          { username: "user1" },
          { username: "user0" },
          { username: "user3" },
          { username: "user2" },
        ],
      },
      {
        type: "nim",
        status: "done",
        createdAt: new Date("2025-04-21").toISOString(),
        players: [{ username: "user2" }, { username: "user3" }],
      },
    ]);
  });

  it("leaves out games played as part of a tournament", async () => {
    const created = await supertest(app)
      .post("/api/game/create")
      .send({ auth: { username: "user0", password: "pwd0000" }, payload: "nim" });
    const { gameId } = created.body as { gameId: string };
    const record = await GameRepo.get(gameId);
    await GameRepo.set(gameId, { ...record, tournamentId: "some-tournament" });

    response = await supertest(app).get(`/api/game/list`);
    expect(response.status).toBe(200);
    const ids = (response.body as { gameId: string }[]).map((game) => game.gameId);
    expect(ids).not.toContain(gameId);
    // The game itself can still be opened
    expect((await supertest(app).get(`/api/game/${gameId}`)).status).toBe(200);
  });
});
