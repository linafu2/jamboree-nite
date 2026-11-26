/* eslint no-console: "off" */

import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { useState } from "react";
import Login from "./pages/Login.tsx";
import type { AuthContext } from "./contexts/LoginContext.ts";
import Layout from "./components/Layout.tsx";
import Home from "./pages/Home.tsx";
import ThreadList from "./pages/ThreadList.tsx";
import Profile from "./pages/Profile.tsx";
import EditProfile from "./pages/EditProfile.tsx";
import Statistics from "./pages/Statistics.tsx";
import ActivityHistory from "./pages/ActivityHistory.tsx";
import Friends from "./pages/Friends.tsx";
import { io } from "socket.io-client";
import type { GameSocket } from "./util/types.ts";
import LoggedInRoute from "./components/LoggedInRoute.tsx";
import NewGame from "./pages/NewGame.tsx";
import Game from "./pages/Game.tsx";
import GameList from "./pages/GameList.tsx";
import TournamentList from "./pages/TournamentList.tsx";
import ThreadPage from "./pages/ThreadPage.tsx";
import { ErrorBoundary } from "react-error-boundary";
import fallback from "./fallback.tsx";
import NewThread from "./pages/NewThread.tsx";
import NewTournament from "./pages/NewTournament.tsx";
import TournamentLobby from "./pages/TournamentLobby.tsx";
import EditTournament from "./pages/EditTournament.tsx";
import LiveTournamentLobby from "./pages/LiveTournamentLobby.tsx";
import Leaderboard from "./pages/Leaderboard.tsx";
import TimeContextKeeper from "./components/UpdatingTimeContext.tsx";
import Chats from "./pages/Chats.tsx";
import ActivityDetail from "./pages/ActivityDetail.tsx";
import TournamentInvite from "./pages/TournamentInvite.tsx";
import AwardCeremony from "./pages/AwardCeremony.tsx";
import AchievementCollection from "./pages/AchievementCollection.tsx";

/** If `true`, all incoming socket messages will be logged */
const DEBUG_SOCKETS = false;

/**
 * Websocket connection for the app. It would be natural to define this in a
 * useEffect hook, but the React docts advise against this.
 * https://react.dev/learn/you-might-not-need-an-effect#initializing-the-application
 * */
let socket: GameSocket | null = null;
if (typeof window !== "undefined") {
  socket = io();
  if (DEBUG_SOCKETS) {
    socket.onAny((tag, payload) => {
      console.log(`from socket got ${tag}(${JSON.stringify(payload)})`);
    });
  }
}

function NoSuchRoute() {
  const { pathname } = useLocation();
  return `No page found for route '${pathname}'`;
}

export default function App() {
  const [auth, setAuth] = useState<AuthContext | null>(null);
  return (
    socket && (
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login setAuth={(auth) => setAuth(auth)} />} />
          <Route
            element={
              <LoggedInRoute auth={auth} socket={socket}>
                <TimeContextKeeper updateFrequency={20 * 1000}>
                  <ErrorBoundary fallbackRender={fallback}>
                    <Layout />
                  </ErrorBoundary>
                </TimeContextKeeper>
              </LoggedInRoute>
            }
          >
            <Route path="/" element={<Home />} />
            <Route path="/forum" element={<ThreadList />} />
            <Route path="/forum/post/new" element={<NewThread />} />
            <Route path="/forum/post/:threadId" element={<ThreadPage />} />
            <Route path="/games" element={<GameList />} />
            <Route path="/game/new" element={<NewGame />} />
            <Route path="/game/:gameId" element={<Game />} />
            <Route path="/tournaments" element={<TournamentList />} />
            <Route path="/tournament/new" element={<NewTournament />} />
            <Route path="/tournament/invite/:inviteId" element={<TournamentInvite />} />
            <Route path="/tournament/:tournamentId" element={<TournamentLobby />} />
            <Route path="/tournament/:tournamentId/edit" element={<EditTournament />} />
            <Route path="/tournament/:tournamentId/live" element={<LiveTournamentLobby />} />
            <Route path="/tournament/:tournamentId/leaderboard" element={<Leaderboard />} />
            <Route path="/tournament/:tournamentId/ceremony" element={<AwardCeremony />} />
            <Route path="/profile/:username" element={<Profile />} />
            <Route path="/profile/:username/edit" element={<EditProfile />} />
            <Route path="/profile/:username/statistics" element={<Statistics />} />
            <Route path="/profile/:username/history" element={<ActivityHistory />} />
            <Route path="/profile/:username/achievements" element={<AchievementCollection />} />
            <Route path="/profile/:username/activity/:activityId" element={<ActivityDetail />} />
            <Route path="/friends" element={<Friends />} />
            <Route path="/chats" element={<Chats />} />
            <Route path="/chats/:username" element={<Chats />} />
            <Route path="/chats" element={<Chats />} />
            <Route path="/chats/new-group" element={<Chats />} />
            <Route path="/chats/group/:chatId" element={<Chats />} />
            <Route path="/chats/:username" element={<Chats />} />
            <Route path="/*" element={<NoSuchRoute />} />
          </Route>
        </Routes>
      </BrowserRouter>
    )
  );
}
