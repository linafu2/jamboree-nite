# Board game (Jamboree) × tournament rounds — integration analysis

Scope: how the Jamboree board game would be played by the players **within a
single tournament round**. How players are eliminated, how winners advance,
bracket structure and how the next round is created are out of scope.

Terminology used throughout:

- **Game round** — one cycle of the board game: every seat takes a turn, then
  a minigame (`BoardGameState.round`, `totalRounds`).
- **Tournament round** — one stage of a tournament
  (`TournamentRecord.roundCount`).
- **Seat** — one of the four player slots in a Jamboree game (a human or a
  bot).

Code references are to the `feature/notification` branch at commit `dda777c`.
Statements marked _(inferred)_ are conclusions I drew rather than something
the code states directly.

---

## 1. Summary

**How the game works today.** Jamboree is a **fixed four-seat** game. Empty
seats can be filled with server-run bots. A game is created by one user (who
becomes its "host"), filled one join at a time through a socket lobby, and
started manually by the host. Its state is a single JSON blob on the
`GameRecord` in the database. Every change goes through `updateGame` and is
broadcast over Socket.IO rooms keyed by game id.

**What the game doesn't have.** There is **no server-side clock**. The game
only moves forward when a client sends a move. Minigames end because a client
sends `minigameFinish`, and the next game round starts only after **every
human** clicks Continue. The end-of-game ceremony can only be advanced by the
host. There is also no handling for disconnects, idling or forfeits.

**What this means for tournaments.** Running many games at once is mostly
fine: state, socket rooms and the update queue are all per game. The obstacles
are in the lifecycle and the outcome:

1. The **lobby flow** (creator auto-seated, one-by-one joins, host-only start)
   has to be bypassed with a "create pre-seated and start" path.
2. **Completion depends on the host and on every human.** One absent player,
   or a host who closes the tab during the ceremony, means the game never
   reaches `done`. A tournament can't tolerate that, so it needs server-driven
   timeouts and an "autopilot" for absent seats.
3. **Jamboree produces no machine-readable result.** `jamboreeLogic` has no
   `results()` function. Final standings (stars first, then coins) are
   computed only in the React component `JamboreeFinale.tsx`, so the server
   needs its own standings function.

**Recommendations, in brief:**

- **Grouping:** `ceil(N / 4)` games per tournament round, humans spread as
  evenly as possible (group sizes differ by at most 1), remaining seats filled
  with bots.
- **Launching:** a new server function that creates each game already seated
  and starts it immediately.
- **Linking:** a `tournament` back-reference on `GameRecord`.
- **Results:** a server-computed standings object that is "locked" as soon as
  the finale begins.
- **Edge cases:** a server watchdog that auto-plays idle or absent seats and
  enforces minigame and results timeouts.

---

## 2. How the board game works

### 2.1 Structure

| Layer             | File                                                                                                                                                                     | Role                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared types      | `shared/src/games/boardGame.types.ts`                                                                                                                                    | Constants (`BOARD_GAME_PLAYER_COUNT = 4`, coins, star cost, minigame timings), `BoardGameState`, `BoardGameView`, `BoardGameLobbyConfig`, the `zBoardGameAction` move schema, `BoardGameFinale`                           |
| Shared types      | `shared/src/game.types.ts`                                                                                                                                               | `GameInfo`, `GamePlayInfo`, `GameKey` (`"nim" \| "guess" \| "jamboree"`), `zGameCreatePayload`                                                                                                                            |
| Shared types      | `shared/src/socket.types.ts`                                                                                                                                             | Socket events: `gameWatch`, `gameJoinAsPlayer`, `gameStart`, `gameMakeMove`, `gameWatched`, `gamePlayersUpdated`, `gameStateUpdated`                                                                                      |
| Game rules        | `server/src/games/jamboree.ts`                                                                                                                                           | `jamboreeLogic` (`start`, `update`, `isDone`, `viewAs`) plus helpers `startMiniGame`, `finishMiniGame`, `startFinale`, `nextTurn`, and the minigame simulators (`advanceLumber`, `advanceFishingBots`, `updateBotScores`) |
| Game framework    | `server/src/games/gameLogic.ts`, `server/src/games/gameServiceManager.ts`                                                                                                | The `GameLogic` interface every game implements; the `GameService` wrapper that builds per-seat views                                                                                                                     |
| Service           | `server/src/services/game.service.ts`                                                                                                                                    | `createGame`, `joinGame`, `startGame`, `updateGame` / `applyGameMove`, `runBotTurns` / `applyBotTurns`, `viewGame`, `recordFinishedGame`, `recordUnrecordedGames`, `serializeGameUpdate`                                  |
| Controller        | `server/src/controllers/game.controller.ts`                                                                                                                              | REST `postCreate`, `getById`, `getList`; sockets `socketWatch`, `socketJoinAsPlayer`, `socketStart`, `socketMakeMove`; `sendViewUpdates`, `userRoom`                                                                      |
| Model             | `server/src/models.ts` → `GameRecord`                                                                                                                                    | `type`, `state`, `boardGameLobby`, `done`, `chat`, `players`, `createdAt`, `startedAt`, `completedAt`, `createdBy`                                                                                                        |
| Client pages      | `client/src/pages/NewGame.tsx` + `hooks/useNewGameForm.ts`, `client/src/pages/Game.tsx`                                                                                  | Create form (game rounds, bot count); game page at `/game/:gameId` (`GamePanel` + `ChatPanel`)                                                                                                                            |
| Client components | `client/src/components/GamePanel.tsx`, `client/src/hooks/useSocketsForGame.ts`, `client/src/games/GameDispatch.tsx`                                                      | Lobby seats, Join and Start buttons, socket wiring, `makeMove`                                                                                                                                                            |
| Client game UI    | `client/src/games/JamboreeGame.tsx`, `JamboreeMiniGame.tsx`, `JamboreeMiniGameScene.tsx`, `JamboreeFinale.tsx`                                                           | Board, minigames, end ceremony                                                                                                                                                                                            |
| Tests             | `server/tests/games/jamboree.spec.ts`, `server/tests/game.socket.spec.ts`, `client/tests/e2e/jamboree.e2e.spec.ts`, `finale.e2e.spec.ts`, `minigame-visuals.e2e.spec.ts` |                                                                                                                                                                                                                           |

### 2.2 Lifecycle

1. **Create.** `POST /api/game/create` with
   `{ type: "jamboree", lobby: { rounds, boardLayoutId, characterIds, botCount } }`
   (`game.controller.ts` `postCreate`) calls `createGame`
   (`game.service.ts:75`). That function:
   - creates a fresh **public** chat (`createChat`),
   - stores a `GameRecord` with `players: [creator]` and `createdBy: creator`,
     and no `state`.

   The client always sends `characterIds: [null, null, null, null]`
   (`useNewGameForm.ts:60`) and then navigates to `/game/:gameId`.

2. **Join.** On the game page, `useSocketsForGame` emits `gameWatch`.
   `socketWatch` (`game.controller.ts:95`) adds the socket to room `gameId`,
   and also to `gameId-userId` if the user is a player. The **Join Game**
   button emits `gameJoinAsPlayer`, which runs `socketJoinAsPlayer` and then
   `joinGame` (`game.service.ts:116`).
   - `joinGame` refuses if the game has started, if the user is already in it,
     or if `seatCount(humans + 1) > 4`. Here `seatCount = humans + botCount`
     (`jamboree.ts:556`).
   - Jamboree sets `autoStartWhenFull: false`, so filling the last seat
     doesn't start it.
3. **Start.** The host clicks **Start Game** (`GamePanel.tsx:85-93`), which
   emits `gameStart` and runs `socketStart` and then `startGame`
   (`game.service.ts:149`). `startGame` requires:
   - seats exactly equal to 4,
   - the caller to be a player,
   - the caller to be `createdBy`, because of `hostOnlyStart: true`.

   It then calls `jamboreeLogic.start` (`jamboree.ts:560`). That builds four
   seats (humans first, then bots with ids `bot:<uuid>`), turn order
   `[0,1,2,3]`, 10 coins each, a random star space, and `phase: "turn"`.
   Finally `socketStart` runs `runBotTurns`.

4. **Game rounds and turns** (`jamboreeLogic.update`, `jamboree.ts:594`):
   - `phase: "turn"`: only `currentPlayerIndex` may `roll` (`:784`, `:786`).
     The roll moves the token and changes coins for blue or red spaces.
     Landing on the star space switches to `star-choice`, where the same
     player sends `buyStar` (`:840`).
   - `nextTurn` (`:539`) advances along `turnOrder`. After the last seat it
     calls `startMiniGame` (`:77`), which picks a random minigame (digging,
     fishing or lumber tumble) with a 5 s tutorial and 15 s of play
     (`BOARD_GAME_MINIGAME_*`).
   - During `minigame`, humans send `digClick`, `fishingCast` / `fishingReel`
     or `lumberMove`, and clients send `minigameTick` about every 200–250 ms
     (`JamboreeMiniGame.tsx:46-77`) so the server simulates bots and logs.
   - After play time ends, **any human client** sends `minigameFinish`
     (`:749`), which calls `finishMiniGame` (`:121`). The top score or scores
     win +10 coins, and the phase becomes `minigame-results`.
   - In `minigame-results`, each human sends `minigameContinue` (`:762`). Bots
     are pre-marked ready. Only when **all** seats are ready does the next
     game round start, or the finale if `round >= totalRounds`.
5. **End.** `startFinale` (`:160`) computes match stats from `activityLog`,
   picks two random bonus categories, and sets `phase: "finished"` with
   `finale.stage: "pre-bonus"`.
   - The host then clicks through `finaleAdvance` stages: pre-bonus, bonus-1,
     bonus-2, standings, podium (`:601`; `JamboreeFinale.tsx:154`). The +1
     bonus stars are applied **only while advancing** to `bonus-1` and
     `bonus-2`.
   - `applyGameMove` rejects `finaleAdvance` from anyone except `createdBy`
     (`game.service.ts:254-258`).
   - `isDone` is true only at `stage === "podium"` (`jamboree.ts:879`). Only
     then does `applyGameMove` set `done = true` and `completedAt`
     (`game.service.ts:263-266`).

### 2.3 Players

- **Count:** exactly four seats. `minPlayers = maxPlayers = 4`
  (`jamboree.ts:554-555`), counted as humans plus bots. 1–4 humans are
  allowed, with 0–3 bots (`zBoardGameBotCount`). The number four is hard-coded
  in several places:
  - `zBoardGamePlayerIndex` (`< 4`),
  - `characterIds.length(4)`,
  - `turnOrder: [0,1,2,3]`,
  - the lumber starting positions `[20, 40, 60, 80]`,
  - `GamePanel`'s `4 - botCount`.
- **Assignment:** first come, first served through `joinGame`. Seat index =
  position in `GameRecord.players`, and bots occupy the trailing seats.
- **Identity:** players are tracked by user id in `GameRecord.players`;
  `BoardGameState.playerIds` also holds bot ids. The seat for a move is
  `game.players.findIndex(userId)` (`game.service.ts:250`). Views remove
  `playerIds` (`viewAs`, `jamboree.ts:880`), so clients map seats to people
  through the `players` list. Characters default to
  `DEFAULT_CHARACTERS[index]` because the client never sets `characterIds`.
  (`selectCharacter` and `setRounds` exist in `zBoardGameAction` but are never
  handled by `update`.)

### 2.4 State

- **Model:** `BoardGameState` (`boardGame.types.ts:162`) holds `phase`,
  `round` / `totalRounds`, `turnOrder`, `currentPlayerIndex`, `playerIds`,
  per-seat `players` (`position`, `coins`, `stars`, `isBot`), `spaces`,
  `starSpaceIndex`, `lastRoll`, `miniGame` (timings, scores, per-minigame
  substate, `ready[]`, `completed[]`), `activityLog` and `finale`.
- **Storage:** the whole state is stored in `GameRecord.state` in `GameRepo`,
  a Keyv repo backed by MongoDB when `MONGO_STR` is set. Each move is a read,
  then `update`, then a write. Nothing is cached in memory except the per-game
  promise chain in `gameUpdateQueue` (`game.service.ts:27-43`), which
  serializes moves within one game.
- **Sync:** after each accepted move, `sendViewUpdates`
  (`game.controller.ts:111`) broadcasts a watcher view to room `gameId` and a
  player view to each `gameId-userId` room. Clients replace their whole view
  on `gameStateUpdated`. All seats currently get the same view, because
  `viewAs` ignores `playerIndex`.
- **Time:** minigame timing uses server `Date.now()` compared with
  `miniGame.startedAt`. However, the server only checks time when a move
  arrives. There are no server timers.

### 2.5 Outcomes

- **What exists at the end:** `state.players[i].stars` and `coins` (final once
  the ceremony reaches `standings`), `finale.basePlayers` (stars and coins
  before bonuses), `finale.stats` (`minigamesWon`, `spacesTraveled`,
  `blueLandings`, `redLandings`, `peakCoins`), `finale.bonuses` (category plus
  winning seat indexes), and the full `activityLog`. `GameRecord` has
  `startedAt` and `completedAt`.
- **Ranking:** done **only on the client**, in `JamboreeFinale.tsx:40-46`:
  sort by stars, then coins, then seat index. The text there says "Equal stars
  and coins share the victory."
- **No `results()`:** Nim and Guess implement `results` (`nim.ts:24`,
  `guess.ts:34`); `jamboreeLogic` doesn't. So `recordFinishedGame` skips
  Jamboree, and Jamboree games never reach activity history or stats.
  - There's also a mismatch to know about: `recordGameActivities` requires
    `results.length === game.players.length` (humans only), while Jamboree has
    four seats including bots.

### 2.6 Failure handling

Today there is effectively none:

- **Disconnect or refresh:** state is in the database, so reopening
  `/game/:gameId` and re-emitting `gameWatch` restores the view. But this app
  keeps login only in memory, so a page refresh logs the user out; they must
  log in and navigate back. Nothing reacts to a socket `disconnect` (`app.ts`
  only logs it).
- **Idle on your turn:** nothing happens. `roll` and `buyStar` must come from
  `currentPlayerIndex`, so the game waits forever.
- **Idle or absent during a minigame:** the minigame still ends if **another**
  human client sends `minigameFinish`. If no human client is connected, the
  minigame never finishes _(inferred: every finish path is a client move)_.
- **Absent at results:** `minigameContinue` needs every human, so one absent
  player blocks the game forever.
- **Host absent at the finale:** only `createdBy` can `finaleAdvance`, so the
  game stays `finished` but never becomes `done`.
- **Leaving:** there's no leave or forfeit move. A seat can't be handed to a
  bot after the game starts (`isBot` is set once, in `start`).

### 2.7 Coupling

These assumptions tie the game to its current entry point:

1. **Creator = player 1 = host.** `createGame` always seats the creator
   (`players: [user.userId]`). `startGame` and the finale gate both use
   `createdBy`. A tournament "launcher" that isn't playing doesn't fit this.
2. **Lobby-driven seating.** There's no API to create a game with a given list
   of players. `joinGame` adds one user at a time through a socket event, from
   the user's own client.
3. **Manual start.** Jamboree disables auto-start (`autoStartWhenFull: false`)
   and requires the host to click Start.
4. **Client-driven progress.** Minigame ticks and finish come from client
   intervals in `JamboreeMiniGame.tsx`; Continue and the finale stages come
   from buttons.
5. **One chat per game:** `createGame` always creates a new public chat, and
   `Game.tsx` always renders `ChatPanel`.
6. **One route and page:** `/game/:gameId` loads `GameInfo` over REST and
   renders the lobby UI (`GamePanel`) until `view` exists. The page has no
   tournament context.
7. **Public listing:** `getGames` / `GET /api/game/list` returns every game,
   so tournament games would appear in the public Games list. Anyone can watch
   any game (`socketWatch` has no access check). Joining is impossible once a
   game has started.

Nothing in the _rules_ (`jamboree.ts`) depends on the lobby, chat or route.
The coupling is all in `game.service.ts`, `game.controller.ts` and the client
page. That makes a parallel entry point feasible without touching game rules,
except for the finale and timeout changes below.

---

## 3. Relevant tournament code

- **Model:** `TournamentRecord` (`server/src/models.ts`). Relevant fields:
  - `host`, `coHost`
  - `participants: { userId, status }[]`, where status is `invited`,
    `accepted`, `banned` or `waitlist` (`zParticipantStatus`,
    `shared/src/tournament.types.ts`)
  - `roundRobin`, `bracket`, `roundCount` (1–10 tournament rounds)
  - **`gameRoundCount`** (5, 10 or 15: the Jamboree `totalRounds` for every
    game)
  - `capacity` (2–100), `date`

  Contestants are the participants with status `accepted`. Invites are
  separate (`TournamentInviteRecord`, `tournamentInvite.service.ts`).

- **Services:** `tournament.service.ts` has `createTournament`,
  `getTournamentById`, `getTournaments`, `updateTournament` (organizers,
  before start), `deleteTournament` and `isOrganizer`. Joining happens through
  invites (`joinWithTournamentInvite`: accepted if under capacity, otherwise
  waitlisted).
- **Waiting room and start:** `client/src/pages/TournamentLobby.tsx`
  (`/tournament/:tournamentId`) is a read-only details page: host, format,
  settings, participants by status. **There is no start action, no live
  waiting room, no tournament socket room and no tournament chat.** `date` is
  the only notion of when it begins, and nothing fires at that time.
- **Rounds, matches and sessions:** none exist. `zTournamentRounds` is defined
  in `shared/src/tournament.types.ts` but is not referenced anywhere else. No
  tournament field points to games, and no game field points to tournaments.

---

## 4. Integration analysis

### 4.1 Grouping

**Constraint:** every game has exactly 4 seats; humans 1–4, with bots filling
the rest. Supporting 3- or 5-seat games would mean changing the hard-coded
four listed in §2.3, so I treat four seats as fixed.

Let N be the number of players in the tournament round and g the number of
games.

| Option                                                    | How                                                                                                      | Pros                                                                       | Cons                                                                                           |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A. Pack 4s, bots fill the last game                       | g = ⌈N/4⌉; all games full except one with N mod 4 humans                                                 | Fewest bots overall                                                        | The last game can be 1 human + 3 bots, a very different experience from the others             |
| **B. Balance humans, bots fill the gaps** _(recommended)_ | g = ⌈N/4⌉; spread N humans so game sizes differ by at most 1 (e.g. N=6 → 3+3, N=9 → 3+3+3, N=10 → 4+3+3) | Every game feels similar; uses the existing `botCount` mechanism unchanged | More games contain a bot, and scores in bot games may not compare cleanly with all-human games |
| C. No bots: byes                                          | Groups of 4 only; the N mod 4 leftover players skip the tournament round                                 | All-human games                                                            | Leftover players don't play; needs a bye rule, which touches advancement (out of scope)        |
| D. Overlapping games                                      | Some players play twice to fill seats                                                                    | No bots                                                                    | Unfair; one person in two simultaneous games is impossible with real-time minigames            |

**Recommendation: B.** Implement it as a pure function, for example
`groupPlayers(userIds, seats = 4): string[][]`, that returns g groups. Shuffle
first, or seed from the tournament round for repeatability (a product
decision, §6). Each group becomes one game with `botCount = 4 - group.length`.

- Edge case N=1: one game with 3 bots.
- Edge case N=0: no games.
- Tournament capacity is 2–100, so at most 25 games per tournament round.
- `roundRobin: true` ("every player plays against each other") suggests a
  tournament round might contain **several** games per player. That decision
  belongs to round structure, which is out of scope. Grouping as defined here
  covers one set of simultaneous games.

### 4.2 Launching

What has to be bypassed: `createGame` (creator auto-seated), `joinGame` (one
socket join per user), and `startGame`'s checks that the caller is in the game
and is the host.

| Option                                                                                                  | Pros                                                                                                                                                                                                                                | Cons                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Drive the existing APIs (create as player 1, join the others, start)                                 | No new service code                                                                                                                                                                                                                 | `joinGame` / `startGame` take a `UserWithId` and assume that user is acting; faking joins from the server is awkward; the creator must be a player |
| **B. New `createStartedGame(playerIds, lobby, link, launchedAt)` in `game.service.ts`** _(recommended)_ | Calls `gameServices.jamboree.create(playerIds, lobby)` directly, writes a `GameRecord` that already has `state`, `startedAt` and the tournament link, then emits the initial views and runs `runBotTurns`; the rules stay untouched | New code path to test; must stay consistent with `startGame`'s invariants                                                                          |
| C. Pre-seated lobby with auto-start once everyone has connected                                         | Players see each other "arrive"                                                                                                                                                                                                     | Needs presence tracking; a no-show blocks the start (see §4.7)                                                                                     |

**Recommendation: B, with a short grace period.** Create every game for the
tournament round in one call, for example
`launchTournamentRound(tournamentId, tournamentRound, userIds)` in
`tournament.service.ts`. It should:

1. run `groupPlayers`,
2. call `createStartedGame` for each group, with
   `lobby = { rounds: tournament.gameRoundCount, boardLayoutId: "classic", characterIds: [null, null, null, null], botCount }`,
3. notify each player (§4.6).

`jamboreeLogic.start` already accepts `playerIds` and `botCount`, so no rule
changes are needed for launching.

If you want players to load in before seat 0 must roll, the first-turn timeout
in §4.7 gives them time _(product decision)_.

- **Who is `createdBy`?** `GameRecord.createdBy` is required and is used as
  the host. Recommendation: set it to the tournament host for record-keeping,
  and remove the host-only finale gate for tournament games (see §4.5). The
  tournament host isn't a seat and couldn't send moves anyway: `applyGameMove`
  rejects non-players at `game.service.ts:250-253`.
- **Chat:** keep one chat per game, which is what `createGame` does today.
  Whether tournament chat rules (`bannedWords`) apply to game chats is an open
  question (§6).
- **Who calls `launchTournamentRound`?** That's round creation, which is out
  of scope. The function is the interface it would call.

### 4.3 Linking

| Option                                                                                                              | Pros                                                                                                                                    | Cons                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Back-reference on `GameRecord`:** `tournament?: { tournamentId, tournamentRound, groupIndex }` _(recommended)_ | One small optional field; the game knows its context (useful for UI, results, access rules); no migration because the field is optional | Finding a tournament round's games means scanning `GameRepo` (the codebase already does this, e.g. `deleteTournament` scanning invites) |
| B. Forward list on `TournamentRecord`: `rounds: { tournamentRound, gameIds[] }[]`                                   | Fast lookup from the tournament                                                                                                         | Starts to model rounds, which is out of scope; two writes must stay in sync                                                             |
| C. A separate `TournamentGameRepo` join record per game                                                             | Clean place to put the result (§4.5)                                                                                                    | One more repo                                                                                                                           |

**Recommendation: A**, exposed in `GameInfo` (`tournament?: {...}`) so the
client can tell a tournament game from a casual one. Add a service helper
`getTournamentRoundGames(tournamentId, tournamentRound)`. If results get their
own record (§4.5), that record (option C) can hold the result without making
it the source of truth for membership.

### 4.4 Concurrency

**Supported today:** many games can run at once.

- Each game has its own record and state in `GameRepo`.
- Socket rooms are per game (`gameId`, `gameId-userId`).
- `serializeGameUpdate` queues moves per `gameId`, and `runBotTurns` uses the
  same queue.
- Bot ids are random UUIDs.
- Minigame timing is per game (`miniGame.startedAt`).

There's no module-level "current game".

Shared state and global assumptions to watch:

1. **Single server process.** `gameUpdateQueue` is an in-memory `Map`. Fine
   for this app, but two server instances could interleave writes to the same
   game _(inferred: this is the existing deployment assumption, not something
   new)_.
2. **Database write load.** Every tick is a full read and write of the game
   blob. During minigames each human client sends ticks every 200–250 ms
   (`JamboreeMiniGame.tsx:52-62`), so roughly 16 writes per second for a
   four-human game. The real minigame input (digging clicks, lumber moves)
   comes on top of that. With 25 simultaneous games, all in minigames at once,
   that could be several hundred writes per second to MongoDB _(inferred
   estimate)_. During e2e testing, the team's Atlas database already took ~2 s
   to answer `GET /api/tournament/list`. This is the main scaling risk.
3. **Simultaneous minigames.** Every game in a tournament round starts at the
   same moment and has the same turn structure, so minigames will tend to line
   up, which concentrates that load _(inferred)_.
4. **One user in two games.** Nothing stops it: `GameRecord.players` is per
   game, and a user could be seated in two tournament games if grouping had a
   bug. `groupPlayers` must guarantee each user appears once per tournament
   round.
5. **Public listing and watching.** `getGames` returns all games; with 25
   tournament games per tournament round, the Games page gets cluttered (§5,
   item 11).

### 4.5 Results

**What each completed game should report.** Proposed shape (new shared type):

```ts
interface TournamentGameResult {
  gameId: string;
  tournamentId: string;
  tournamentRound: number;
  status: "completed" | "abandoned"; // abandoned = ended by watchdog, see §4.7
  completedAt: Date;
  standings: {
    seat: number; // 0–3
    userId: string | null; // null for bots
    isBot: boolean;
    rank: number; // 1-based; ties share a rank
    stars: number; // final, bonuses included
    coins: number;
    bonusStars: number; // from finale.bonuses
    autopiloted: boolean; // seat was played by the server for some or all of the game
  }[];
}
```

**Does the game already produce this?** Partly.

- All the inputs exist: `players[].stars` and `coins`, `finale.basePlayers`,
  `finale.bonuses`, `finale.stats`, `isBot`, and seat-to-user mapping through
  `GameRecord.players`.
- There's no server-side ranking (it lives in `JamboreeFinale.tsx:40-46`) and
  no `results()`.
- Final stars **depend on ceremony clicks**, because bonuses are applied in
  `finaleAdvance` (`jamboree.ts:601-624`).

Options for when the result counts as "final":

| Option                                                  | Pros                                                                                                                                                                             | Cons                                                                                   |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A. Wait for `isDone` (podium)                           | No rule change                                                                                                                                                                   | Depends on one person clicking through four stages; never finishes if they leave       |
| **B. Lock the result at `startFinale`** _(recommended)_ | `startFinale` already knows `basePlayers` and both bonus winner sets, so final stars = base + bonus wins can be computed deterministically; the ceremony becomes purely cosmetic | Needs a small pure function and a decision about when the game record counts as "done" |
| C. Auto-advance the ceremony on a server timer          | Keeps the ceremony                                                                                                                                                               | Needs server timers anyway, and is still the slowest way to get a result               |

**Recommendation: B**:

- Add `jamboreeStandings(state)` in `jamboree.ts`. It returns per-seat final
  stars, coins and rank, using the same tie rule the UI shows: stars, then
  coins, with equal pairs sharing a rank.
- Implement `jamboreeLogic.results` on top of it, returning **one entry per
  human seat** so it satisfies `recordGameActivities`'s length check
  (`activity.service.ts`). That also fixes Jamboree missing from activity
  history.
- For tournament games, either allow any seated player to `finaleAdvance`, or
  auto-advance on a timer. Treat the game as complete for the tournament when
  `phase === "finished"`, rather than waiting for `isDone` / `done`.
- Have `JamboreeFinale` read the same ranking from the view so the UI and the
  server can't disagree.

Where to emit the result: in `applyGameMove`, when a tournament game first
enters `finished` (and in the watchdog's abandon path), write the
`TournamentGameResult` to `GameRecord` or a `TournamentGameRepo`, and notify
the tournament's players (§4.6). How the tournament uses it stops here, as
scoped.

### 4.6 Player experience

**Getting from the tournament to the game.**

- _Push:_ when a tournament round launches, send each player a real-time
  notification. The notification feature on this branch already does exactly
  that through `user:<userId>` rooms (`realtime.ts` `sendNotifications`,
  `NotificationCenter.tsx`). Add a notification kind such as
  `tournamentGameReady` whose `chatPath`-style link points to `/game/:gameId`.
  Because notifications are stored, players who are offline see it when they
  log in.
- _Pull:_ `TournamentLobby.tsx` should show "Your game for tournament round N
  → Join" when the logged-in user has an active tournament game. The lookup is
  a new endpoint, e.g. `GET /api/tournament/:id/round/:n/games`.
- _Recommendation:_ do both. Push gets people in quickly; pull covers missed
  or dismissed notifications and page refreshes (which log users out in this
  app).

**On the game page.** A pre-seated, already-started game skips `GamePanel`'s
lobby branch (`view` exists immediately), so most of the page works unchanged.
Add a small banner ("Tournament: _name_ — round N") with a link back to the
lobby, driven by `GameInfo.tournament`.

**While waiting for other games.** Games finish at different times. As a rough
guess, one game round is 4 turns plus a ~20 s minigame plus Continue, so a
5-game-round game takes about 10–15 minutes _(inferred, not measured)_. After
a player's game finishes:

- The finale screen is the natural first stop.
- Then a "Tournament round in progress" panel on `TournamentLobby` listing
  every game in the tournament round with live status (game round X of Y, or
  finished) and a **Watch** link. Watching already works for anyone through
  `socketWatch` with the watcher view.
- Status can be pushed with a new per-tournament socket room, e.g.
  `tournament:<id>`, emitted from `applyGameMove` when a tournament game's
  `round` or `phase` changes, or polled. Push is better because it matches how
  the rest of the app works.

### 4.7 Edge cases

The common fix is a **server-side watchdog** plus **autopilot seats**. Today
nothing on the server acts on its own.

- **Autopilot:** a per-seat flag, e.g. `players[i].autopilot`, that bot logic
  honors, so the server plays that seat with the existing bot policy:
  - `applyBotTurns` rolls, and buys a star when it has ≥ 20 coins.
  - Minigames: digging bot target scores, fishing bots and lumber bots in
    `advanceLumber`.
  - Results: the seat is treated as already `ready`.

  It's set by timeout or by never connecting. It differs from `isBot` because
  the seat still belongs to a user, and it can switch back off when the user
  returns.

- **Watchdog:** a per-game timer (in memory, rebuilt from `GameRepo` at server
  start, similar to `recordUnrecordedGames`) that fires when the phase
  deadline passes:
  - `turn` / `star-choice`: the current seat hasn't moved in T seconds →
    autopilot it.
  - `minigame`: play time has ended and no `minigameFinish` arrived → the
    server applies `minigameFinish` itself.
  - `minigame-results`: not everyone is ready within T seconds → mark missing
    seats ready.
  - `finished`: auto-advance the ceremony.
  - Overall ceiling: the game has run more than X minutes → end it with
    `status: "abandoned"` and standings computed from current stars and coins.

| Case                                                      | Today                                                                                                                                                            | Recommended                                                                                                              |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Disconnect mid-game                                       | State survives; game waits for that player                                                                                                                       | Timeout turns on autopilot for the seat; reconnecting (`gameWatch`) and making a move turns it off                       |
| Never joins their assigned game                           | Seat is pre-assigned, so the game waits on their first turn and blocks results                                                                                   | Same as disconnect; also record `autopiloted: true` in results so the tournament can decide what that means (§6)         |
| Game stalls (everyone gone, client bug, tick storm stops) | Stuck forever: `done` never set                                                                                                                                  | Watchdog forces phase progress; the overall ceiling yields `abandoned` with standings                                    |
| Ties within a game                                        | Minigame ties: all top scorers get +10 (`finishMiniGame`). Final standings: equal stars and coins share a rank in the UI; display order falls back to seat index | Report a shared `rank` and **don't** break ties in the game. Breaking them for elimination is a tournament decision (§6) |
| Host leaves during the finale                             | Game never becomes `done`                                                                                                                                        | Removed by locking results at `startFinale` (§4.5) and auto-advancing the ceremony                                       |
| Player is seated in two games                             | Not prevented                                                                                                                                                    | `groupPlayers` guarantees unique seating; `launchTournamentRound` asserts it                                             |
| Server restarts mid-round                                 | State persists; there are no timers to lose                                                                                                                      | Watchdog rebuilds its deadlines from stored state on boot                                                                |

---

## 5. Required changes

Effort is a rough guess for one developer who knows the codebase: **S** ≈
under half a day, **M** ≈ 1–2 days, **L** ≈ 3+ days.

| #   | Change                                                                                                                                                                   | Files                                                                                                                                                                                                       | Effort                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | Server-side standings `jamboreeStandings(state)` and `jamboreeLogic.results` (human seats only, to satisfy `recordGameActivities`); compute final stars at `startFinale` | `server/src/games/jamboree.ts`, `server/src/games/gameLogic.ts` (doc only), `server/tests/games/jamboree.spec.ts`                                                                                           | M                          |
| 2   | Make the finale ceremony non-blocking for tournament games: allow any seat, or the server, to advance; treat `phase === "finished"` as "result available"                | `server/src/services/game.service.ts` (`applyGameMove` finale gate), `server/src/games/jamboree.ts`, `client/src/games/JamboreeFinale.tsx` (read the server ranking, show the advance button appropriately) | S–M                        |
| 3   | Tournament link on games: `GameRecord.tournament?` and `GameInfo.tournament?`                                                                                            | `server/src/models.ts`, `shared/src/game.types.ts`, `server/src/services/game.service.ts` (`populateGameInfo`)                                                                                              | S                          |
| 4   | Pre-seated, auto-started game creation `createStartedGame(...)`, emitting the initial views and bot turns                                                                | `server/src/services/game.service.ts`, `server/src/controllers/game.controller.ts` (export or reuse `sendViewUpdates`, or move it to `realtime.ts`)                                                         | M                          |
| 5   | Grouping function `groupPlayers` and launcher `launchTournamentRound(tournamentId, tournamentRound, userIds)`                                                            | new `server/src/services/tournamentRound.service.ts` (or `tournament.service.ts`), tests in `server/tests/`                                                                                                 | M                          |
| 6   | Result record and emit: `TournamentGameResult` type; write it when a tournament game reaches `finished` or is abandoned                                                  | `shared/src/tournament.types.ts`, `server/src/models.ts` and `repository.ts` (if a separate repo), `server/src/services/game.service.ts`                                                                    | M                          |
| 7   | Autopilot seats: a `players[i].autopilot` flag honored by the bot paths, set and cleared by the server                                                                   | `shared/src/games/boardGame.types.ts`, `server/src/games/jamboree.ts` (`startMiniGame`, `finishMiniGame`/ready, lumber/fishing/digging bot paths), `server/src/services/game.service.ts` (`applyBotTurns`)  | L                          |
| 8   | Watchdog: per-game phase deadlines, an overall ceiling and the abandon path; rebuilt on boot                                                                             | new `server/src/services/gameWatchdog.ts`, `server/src/server.ts` (boot), `server/src/services/game.service.ts`                                                                                             | L                          |
| 9   | Real-time plumbing: a `tournamentGameReady` notification kind; a `tournament:<id>` room and status event                                                                 | `shared/src/notification.types.ts`, `shared/src/socket.types.ts`, `server/src/services/notification.service.ts`, `server/src/realtime.ts`, `client/src/components/NotificationCenter.tsx`                   | M                          |
| 10  | Tournament UI: "Your game" entry, round status board with Watch links; game-page tournament banner                                                                       | `client/src/pages/TournamentLobby.tsx`, new hook e.g. `client/src/hooks/useTournamentRound.ts`, `client/src/services/tournamentService.ts`, `client/src/pages/Game.tsx` or `components/GamePanel.tsx`       | M                          |
| 11  | Hide tournament games from the casual Games list (filter by `tournament` in `getGames`, or a query flag)                                                                 | `server/src/services/game.service.ts`, `client/src/pages/GameList.tsx`                                                                                                                                      | S                          |
| 12  | API for the round's games, e.g. `GET /api/tournament/:id/round/:n/games`                                                                                                 | `server/src/app.ts`, `server/src/controllers/tournament.controller.ts`                                                                                                                                      | S                          |
| 13  | Reduce database write load from minigame ticks (only one client ticks per game, a server-side tick in the watchdog, or an in-memory state cache for active games)        | `client/src/games/JamboreeMiniGame.tsx`, `server/src/services/game.service.ts`                                                                                                                              | M (becomes L with a cache) |
| 14  | Tests: unit (grouping, standings, results length, autopilot, watchdog transitions), socket (launch emits to the right rooms), e2e (multi-game round with 4–6 users)      | `server/tests/…`, `client/tests/e2e/…`                                                                                                                                                                      | M–L                        |

Rough total: about 3–4 weeks for one developer _(inferred)_. Items 1–6 are the
minimum to launch games and get results. Items 7–8 are what make it reliable
enough for a real tournament.

---

## 6. Risks and open questions

**Product decisions needed**

1. **Bots in tournament games.** Is grouping option B (balanced humans plus
   bot fill) acceptable, or must every game be all-human (byes)? Should a bot
   ever be allowed to finish ahead of a human for advancement purposes?
2. **Comparing across games.** Standings are only meaningful _within_ a game.
   If advancement compares players from different games (e.g. "top 50% by
   stars"), a game with bots or an easier draw isn't comparable. Advancement
   is out of scope, but it affects whether `rank` alone is enough output.
3. **Ties.** Report shared ranks (recommended), or should the game break ties
   (e.g. by `minigamesWon` or `peakCoins` from `finale.stats`)?
4. **No-shows and forfeits.** Does an autopiloted seat count as a real result,
   a forfeit (last place), or disqualification? How long are the timeouts
   (first turn, per turn, results, overall ceiling)?
5. **Seating.** Random each tournament round, seeded and reproducible, or
   seeded by previous results? Does seat 0 (who rolls first) need to rotate
   for fairness?
6. **Round robin meaning.** `roundRobin: true` says every player plays every
   other; with four-seat games that implies several games per player per
   tournament round, or a specific scheduling scheme. That needs defining
   before grouping is final.
7. **Chat.** One chat per game (today's behavior) or one tournament-round
   chat? Do `bannedWords`, `bannedWordLimit` and `kickOut` apply in game
   chats? There's no tournament chat yet, and no banned-word enforcement
   anywhere _(I didn't find any; inferred from searching for `bannedWords`
   usage)_.
8. **Spectating.** Should non-players (eliminated players, the host, the
   public) be able to watch tournament games? Today anyone can watch any game.
9. **Characters.** Tournament games would use the default seat characters,
   because `selectCharacter` isn't implemented. Is that fine?
10. **Who launches a tournament round** (the host clicking Start, or the clock
    reaching `date`)? This is out of scope, but `launchTournamentRound` needs
    a caller, and nothing currently starts a tournament.

**Technical risks**

1. **Write load on MongoDB Atlas** from minigame ticks across many
   simultaneous games (§4.4). The team's remote database is already slow under
   test load. This should be load-tested before the first real tournament.
2. **Single-process assumptions.** The move queue, and any watchdog timers,
   live in memory. Running more than one server process would need a shared
   lock or queue.
3. **Login doesn't survive a refresh.** A player who refreshes mid-game is
   logged out and has to log back in and find their game. The pull path (§4.6)
   and autopilot soften this, but it's a real-world pain point during a
   tournament.
4. **Ranking defined in two places.** Until `JamboreeFinale.tsx` reads the
   server's standings, the UI and the tournament result could disagree.
5. **Behaviour I couldn't verify from the code:**
   - Actual game length in minutes. It depends on player pace and was not
     measured.
   - How the lumber and fishing simulations behave when ticks arrive late or
     in bursts from several clients. The code catches up with `Date.now()`,
     which suggests it tolerates this, but I didn't test it.
   - Whether `boardLayoutId` has any meaning. It's validated but never read in
     `jamboree.ts`.
