/* eslint no-console: "off" */

import express, { Router } from "express";
import { Server } from "socket.io";
import { z } from "zod";
import * as http from "node:http";
import * as chat from "./controllers/chat.controller.ts";
import * as game from "./controllers/game.controller.ts";
import * as profile from "./controllers/profile.controller.ts";
import * as user from "./controllers/user.controller.ts";
import * as leaderboard from "./controllers/leaderboard.controller.ts";
import * as thread from "./controllers/thread.controller.ts";
import * as friend from "./controllers/friend.controller.ts";
import * as tournament from "./controllers/tournament.controller.ts";
import * as group from "./controllers/group.controller.ts";
import * as notification from "./controllers/notification.controller.ts";
import { type GameServer } from "./types.ts";
import { setSocketServer } from "./realtime.ts";
import * as presence from "./controllers/presence.controller.ts";
import { removeSocket } from "./services/presence.service.ts";

export const app = express();
export const httpServer = http.createServer(app);
const io: GameServer = new Server(httpServer);
setSocketServer(io);

app.use(express.json());

app.use(
  "/api",
  Router()
    .use(
      "/game",
      express
        .Router() //
        .post("/create", game.postCreate)
        .get("/list", game.getList)
        .get("/:id", game.getById),
    )
    .use(
      "/profile",
      express
        .Router() //
        .get("/:username", profile.getByUsername)
        .post("/:username", profile.postByUsername)
        .get("/:username/trend", profile.getTrend)
        .get("/:username/compare", profile.getComparison)
        .get("/:username/activities", profile.getActivities)
        .get("/:username/history", profile.getHistory)
        .get("/:username/activities/:activityId", profile.getActivityMetrics),
    )
    .use(
      "/thread",
      express
        .Router() //
        .post("/create", thread.postCreate)
        .get("/list", thread.getList)
        .get("/:id", thread.getById)
        .post("/:id/comment", thread.postByIdComment),
    )
    .use(
      "/leaderboard",
      express
        .Router() //
        .get("/", leaderboard.getGlobal),
    )
    .use(
      "/tournament",
      express
        .Router() //
        .post("/create", tournament.postCreate)
        .post("/invite/create", tournament.postInviteCreate)
        .post("/invite/check", tournament.postInviteCheck)
        .post("/invite/join", tournament.postInviteJoin)
        .get("/invite/:inviteId/tournament", tournament.getInviteTournament)
        .get("/list", tournament.getList)
        .get("/:id", tournament.getById)
        .get("/:id/games", tournament.getGames)
        .get("/:id/leaderboard", tournament.getLeaderboard)
        .get("/:id/schedule", tournament.getSchedule)
        .get("/:id/ceremony", tournament.getCeremony)
        .get("/:id/leaderboard/full", leaderboard.getTournament)
        .post("/:id/edit", tournament.postByIdEdit)
        .post("/:id/chat", tournament.postChat)
        .post("/:id/chat/mute", tournament.postChatMute)
        .post("/:id/ban", tournament.postBan)
        .post("/:id/delete", tournament.postByIdDelete)
        .post("/:id/join", tournament.postByIdJoin)
        .post("/:id/request", tournament.postByIdRequest)
        .post("/:id/waitlist", tournament.postByIdWaitlist)
        .post("/:id/leave", tournament.postByIdLeave)
        .post("/:id/invited", tournament.postByIdInvited)
        .post("/:id/participant", tournament.postByIdParticipant)
        .post("/:id/leave-request", tournament.postLeaveRequest)
        .post("/:id/leave-request/cancel", tournament.postLeaveRequestCancel)
        .post("/:id/leave-request/interest", tournament.postLeaveRequestInterest)
        .post("/:id/leave-request/elect", tournament.postLeaveRequestElect)
        .post("/:id/leave-request/bot", tournament.postLeaveRequestBot)
        .post("/:id/schedule/start", tournament.postScheduleStart)
        .post("/:id/schedule/result", tournament.postScheduleResult)
        .post("/:id/schedule/abandon", tournament.postScheduleAbandon)
        .post("/:id/schedule/complete-round", tournament.postScheduleCompleteRound),
    )
    .use(
      "/user",
      Router() // Any concrete routes here should be disallowed as usernames
        .post("/list", user.postList)
        .post("/login", user.postLogin)
        .post("/signup", user.postSignup)
        .post("/:username", user.postByUsername)
        .get("/:username", user.getByUsername)
        .get("/:username/tournament-badges", user.getTournamentBadges),
    )
    .use(
      "/friend",
      express
        .Router() //
        .post("/info", friend.postInfo)
        .post("/request", friend.postRequest)
        .post("/accept", friend.postAccept)
        .post("/decline", friend.postDecline)
        .post("/revoke", friend.postRevoke)
        .post("/remove", friend.postRemove)
        .post("/chat", friend.postChat)
        .post("/chats", friend.postChats)
        .post("/presence", presence.postFriendPresence)
        .post("/chats/presence", presence.postChatPresence),
    )
    .use(
      "/group",
      express
        .Router() //
        .post("/create", group.postGroup)
        .post("/add", group.postGroupAdd)
        .post("/remove", group.postGroupRemove)
        .post("/leave", group.postGroupLeave),
    )
    .use(
      "/notification",
      express
        .Router() //
        .post("/list", notification.postList)
        .post("/delete", notification.postDelete)
        .post("/clear", notification.postClear),
    ),
);

io.on("connection", (socket) => {
  const socketId = socket.id;
  console.log(`CONN [${socketId}] connected`);

  socket.on("disconnect", () => {
    console.log(`CONN [${socketId}] disconnected`);
    removeSocket(socketId);
  });

  socket.on("chatJoin", chat.socketJoin(socket, io));
  socket.on("chatLeave", chat.socketLeave(socket, io));
  socket.on("chatSendMessage", chat.socketSendMessage(socket, io));
  socket.on("userSubscribe", chat.socketUserSubscribe(socket, io));
  socket.on("chatRead", chat.socketChatRead(socket, io));
  socket.on("chatReact", chat.socketReact(socket, io));

  socket.on("gameJoinAsPlayer", game.socketJoinAsPlayer(socket, io));
  socket.on("gameSelectCharacter", game.socketSelectCharacter(socket, io));
  socket.on("gameMakeMove", game.socketMakeMove(socket, io));
  socket.on("gameStart", game.socketStart(socket, io));
  socket.on("gameWatch", game.socketWatch(socket, io));

  socket.on("tournamentWatch", tournament.socketWatch(socket, io));
  socket.on("tournamentUnwatch", tournament.socketUnwatch(socket, io));

  socket.on("presenceActive", presence.socketActive(socket, io));
  socket.on("presenceLeave", presence.socketLeave(socket, io));

  socket.onAny((name, payload) => {
    const zPayload = z.object({ auth: z.object({ username: z.string() }), payload: z.any() });
    const checked = zPayload.safeParse(payload);

    if (checked.error) {
      console.log(`RECV error: ${checked.error.message}`);
    } else {
      console.log(
        `RECV [${socketId}] got ${name}${checked.data.auth.username} ${JSON.stringify(checked.data.payload)}`,
      );
    }
  });
  socket.onAnyOutgoing((name) => {
    console.log(`SEND [${socketId}] gets ${name}`);
  });
});
