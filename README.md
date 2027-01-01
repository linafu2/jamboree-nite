# JamboreeNite

**A multiplayer gaming platform where friends play competitive board games,
chat in real-time, compete in tournaments, and climb global leaderboards.**

JamboreeNite is a full-stack web application built with TypeScript, React,
Express, Socket.io, and MongoDB. It features a custom four-player party board
game called Jamboree with minigames, structured tournament support with
multiple formats, player profiles with customization and achievement systems,
real-time messaging with group chat, and social features including friends
lists and online status tracking.

**Live Demo:** [JamboreeNite](https://fa26-fp-group-201.onrender.com) — Log in
with `user0` / `pwd0000`

![Jamboree board game in progress, showing four players, their coins and stars, and the board](readme-assets/board-gameplay.webp)

[View the project flyer](readme-assets/flyer.webp)

---

## Features

### 🎮 Jamboree Board Game

A competitive 4-player party board game inspired by Mario Party:

- **Core Gameplay**: Roll a 10-sided die, move forward or backward on the
  board, and collect coins. Land on star spaces to purchase stars for 20
  coins. The player with the most stars at the end wins.
- **Customizable Rounds**: Choose between 5, 10, or 15 rounds per game.
- **AI Bots**: Play with optional AI bots to fill empty seats, each with
  strategic behaviors.
- **Character Selection**: Choose from multiple character options before the
  game starts.
- **Interactive UI**: Watch animated dice rolls, movement, and coin/star
  changes in real-time.
- **Activity Log**: Track all player actions including rolls, movements, and
  gains/losses.

<table>
<tr>
<td width="50%"><img src="readme-assets/board-lobby.webp" alt="Lobby with character selection"><br><sub>Lobby with character selection</sub></td>
<td width="50%"><img src="readme-assets/board-how-to-play.webp" alt="Rules shown when the game starts"><br><sub>Rules shown when the game starts</sub></td>
</tr>
<tr>
<td width="50%"><img src="readme-assets/board-gameplay.webp" alt="Turn result after a roll"><br><sub>Turn result after a roll</sub></td>
<td width="50%"><img src="readme-assets/board-activity-log.webp" alt="Activity log of every roll and coin change"><br><sub>Activity log of every roll and coin change</sub></td>
</tr>
</table>

#### Minigames

After each round, players compete in one of three mini-games to earn extra
coins:

1. **Lumber Tumble** — Dodge falling logs using arrow keys or swipes. Push
   other players off the platform. The last players standing win and earn 10
   coins.
2. **Fishing Frenzy** — Tap fish shadows and reel in catches. Small, medium,
   and large fish award increasing points. Highest scorers win 10 coins.
3. **Digging Dash** — Click anywhere to dig for points. Highest scorers win 10
   coins.

<table>
<tr>
<td width="33%"><img src="readme-assets/minigame-lumber-tumble.webp" alt="Lumber Tumble"><br><sub>Lumber Tumble</sub></td>
<td width="33%"><img src="readme-assets/minigame-fishing-frenzy.webp" alt="Fishing Frenzy"><br><sub>Fishing Frenzy</sub></td>
<td width="33%"><img src="readme-assets/minigame-digging-dash.webp" alt="Digging Dash"><br><sub>Digging Dash</sub></td>
</tr>
</table>

#### Final Ceremony

After the final round, view:

- Pre-bonus standings
- Two random bonus star categories (Minigame wins, Most coins held, Most red
  spaces, Most spaces traveled, Fewest spaces traveled)
- Final rankings
- Superstar podium with detailed match statistics

<table>
<tr>
<td width="50%"><img src="readme-assets/finale-bonus-stars.webp" alt="Bonus star roulette"><br><sub>Bonus star roulette</sub></td>
<td width="50%"><img src="readme-assets/finale-podium.webp" alt="Superstar podium with match statistics"><br><sub>Superstar podium with match statistics</sub></td>
</tr>
</table>

---

### 🏆 Tournaments

Host and manage structured tournaments with multiple formats:

- **Tournament Formats**:
  - **Round Robin**: Everyone plays every opponent multiple times
  - **Partial Round Robin**: Each player meets others a set number of times
  - **Bracket**: Top finishers advance in elimination rounds
  - **Hybrid**: Round Robin followed by Bracket finals

- **Tournament Management**:
  - Customize tournament name, description, and rules
  - Set team size capacity (2-100 players)
  - Invite players by username, link, or friend list
  - Designate co-hosts to share management duties
  - Adjust rounds and minigame difficulty levels

- **Moderation & Safety**:
  - Define banned words and set violation thresholds
  - Mute or kick disruptive players
  - Kicked players cannot rejoin
  - 90% complete auto-kick feature for banned word violations

- **Live Features**:
  - Live leaderboards showing tournament standings and global rankings
  - Spectator waiting room for viewers
  - Elect viewers to replace players who leave mid-tournament
  - Real-time tournament lobby with live notifications
  - Award ceremony with trophy awarding for winners

- **Tournament Invites**: Send tournament invites through direct messages or
  group chats. Players can join or enter the waitlist if the tournament is
  full.

<table>
<tr>
<td width="50%"><img src="readme-assets/tournament-host.webp" alt="Host a tournament"><br><sub>Host a tournament</sub></td>
<td width="50%"><img src="readme-assets/tournament-lobby.webp" alt="Tournament lobby with chat moderation"><br><sub>Tournament lobby with chat moderation</sub></td>
</tr>
<tr>
<td width="50%"><img src="readme-assets/tournament-live-lobby.webp" alt="Live lobby with bracket rounds"><br><sub>Live lobby with bracket rounds</sub></td>
<td width="50%"><img src="readme-assets/tournament-leaderboard.webp" alt="Local tournament leaderboard"><br><sub>Local tournament leaderboard</sub></td>
</tr>
<tr>
<td width="50%"><img src="readme-assets/tournament-awards.webp" alt="Award ceremony"><br><sub>Award ceremony</sub></td>
<td></td>
</tr>
</table>

---

### 👤 Player Profiles & Progression

#### Profile & Customization

- **Display Information**: Avatar, name, bio (up to 300 characters), and
  level.
- **Profile Themes**: Choose from multiple customizable themes to personalize
  your profile appearance app-wide.
- **Banners & Decorations**: Select banners and up to two decorative elements
  (some locked behind achievements).
- **Titles & Badges**: Display earned titles and showcase up to three
  achievement badges on your profile.

#### Experience & Leveling

- **Automatic XP Rewards**:
  - Wins: 50 XP
  - Draws: 30 XP
  - Losses: 20 XP
  - Achievements: 50-250 XP each
  - Tournament participation: 75-300 XP

- **Leveling System**:
  - Level 1 requires 100 XP
  - Each subsequent level requires 25 additional XP
  - Track progress toward the next level with a visual progress bar

#### Achievements

Unlock achievements by meeting specific in-game milestones:

- **First Win** — Win your first match
- **Hot Streak** — Win 3 consecutive matches
- **Veteran** — Complete 25 matches
- **Social Butterfly** — Add 5 friends
- **Winner** — Win a tournament
- **Customizer** — Change your profile theme for the first time

Each achievement displays the requirement, your progress, and the XP reward.
Unlocked achievements can be displayed on your profile.

<table>
<tr>
<td width="50%"><img src="readme-assets/profile-level.webp" alt="Profile showcase and level card"><br><sub>Profile showcase and level card</sub></td>
<td width="50%"><img src="readme-assets/profile-appearance.webp" alt="Theme and banner choices"><br><sub>Theme and banner choices</sub></td>
</tr>
</table>

![Achievement collection with locked and unlocked achievements](readme-assets/profile-achievements.webp)

#### Statistics Dashboard

Analyze your performance with:

- **Core Metrics**: Total wins, losses, draws, games played, and win rate.
- **Custom Filtering**: Filter by game type, date range (last 7/30 days or
  custom), and view running totals.
- **Comparison Charts**: Compare your performance across two time periods
  side-by-side.
- **Detailed History**: View every completed game with opponent, outcome,
  date, and game-specific statistics.
- **Activity Charts**: Select any metric and visualize your progress over time
  with interactive charts. Hover to see detailed stats for any point.

![Statistic-over-time chart with filters for statistic, grouping, game, and time range](readme-assets/profile-statistics.webp)

---

### 💬 Messaging & Social

#### Friends

- **Friend List**: View all friends with their online status (green = online,
  yellow = idle, red = offline).
- **Add Friends**: Send friend requests by username.
- **Request Management**: View pending outgoing and incoming requests. Accept,
  decline, or cancel requests.
- **Online Presence**: See when friends are actively online, idle, or last
  seen.

<img src="readme-assets/social-friends.webp" alt="Friends list with online status and request tabs" width="600">

#### Direct Messages

- **Real-Time Chat**: Send and receive messages instantly.
- **Read Receipts**: Messages show "Sent" until read, then change to "Read".
- **Timestamps**: View messages with local timestamps. Conversations display
  times appropriately (today, yesterday, or full date). Each user sees times
  in their own time zone.
- **Message History**: Easily browse past conversations with preview text and
  unread indicators.

#### Group Chat

- **Create Groups**: Start a group chat with multiple friends.
- **Member Management**:
  - Group creators can remove members
  - Creators can add additional friends at any time
  - Other members can only view the member list
- **Real-Time Communication**: All members receive messages instantly with
  sender names.
- **Online Status**: Group headers show online member count and total member
  count.
- **Leave Group**: Exit the group chat anytime.

<img src="readme-assets/social-new-group.webp" alt="Creating a group chat by naming it and choosing friends" width="600">

#### Reactions

Add emoji reactions to any message:

- Hover over a message and click the reaction button
- Choose from available emoji
- See who reacted by hovering over the reaction chip
- Click reactions to add or remove your own reaction
- Reactions update live for all group members

<table>
<tr>
<td width="50%"><img src="readme-assets/social-reactions.webp" alt="Emoji reactions on a message"><br><sub>Emoji reactions on a message</sub></td>
<td width="50%"><img src="readme-assets/social-tournament-invite.webp" alt="Tournament invite sent in a chat"><br><sub>Tournament invite sent in a chat</sub></td>
</tr>
</table>

---

## Tech Stack

- **Frontend**: React with TypeScript, Vite for fast development and optimized
  builds
- **Backend**: Express.js server with Socket.io for real-time communication
- **Database**: MongoDB (with in-memory fallback for development)
- **Testing**: Vitest for unit tests, Playwright for end-to-end tests
- **Deployment**: Render

---

## Architecture Highlights

### Design Patterns

- **Stateless Game Logic**: The Jamboree game uses a server-side state machine
  to handle all game rules and move validation. The client displays the
  current game state but cannot modify it, preventing cheating.
- **Activity-Based Statistics**: Player statistics are calculated from
  activity records on each request rather than stored, ensuring they never
  drift out of sync.
- **Real-Time Synchronization**: Socket.io rooms organize players and
  tournament viewers. REST APIs handle message loading and sending, with
  socket delivery for live updates.
- **Transactional Queue System**: Each tournament uses a single update queue
  to prevent concurrent modification issues (e.g., double-booking player
  spots).

### Key Features

- **Extensible Game Support**: New games can be added without breaking
  existing ones. The optional GameLogic hooks allow games like Jamboree to
  implement complex features while simpler games like Nim remain unchanged.
- **Timezone Awareness**: All tournament times and message timestamps are
  converted to each user's local timezone.
- **Persistent Read Status**: Chat tracks one read position per conversation
  per user, enabling accurate unread counts and Sent/Read receipts.
- **Fault Tolerance**: The server records finished games that arrive after a
  restart, ensuring player statistics are always accurate.

---

## Development & Deployment

### Local Development

**Prerequisites**: Node.js, npm, and optionally MongoDB

**Quick Start**:

```bash
# Install dependencies
npm install

# Start development server and client
npm run dev

# Or run them separately in different terminals
npm run dev -w=server
npm run dev -w=client
```

Access the app at `http://localhost:4530/` and log in with `user0` /
`pwd0000`.

**Default Test Users**: user0–user5 with passwords pwd0000–pwd5555

### Running Checks

```bash
# Type checking
npm run check

# Linting
npm run lint

# Tests (Vitest + Playwright)
npm run test
```

### Production Build

```bash
# Build client
npm run build -w=client

# Start production server
npm start -w=server

# Access at http://localhost:8000/
```

### Deployment to Render

JamboreeNite is deployed to [Render](https://render.com) as a single Node.js
web service. The Express server serves both the API and the built React
frontend.

**Environment Variables**:

| Variable        | Description                                         | Default    |
| --------------- | --------------------------------------------------- | ---------- |
| `MONGO_STR`     | MongoDB connection string (omit for in-memory mode) | —          |
| `MONGO_DB_NAME` | Database name within MongoDB                        | `GameNite` |
| `PORT`          | Server port (set by Render)                         | `8000`     |
| `MODE`          | Set to `production` for production builds           | —          |

**Deployment Notes**:

- The database is seeded with example data only on first start. To reset data,
  change `MONGO_DB_NAME`.
- CI checks (TypeScript, formatting, linting, tests) run on every pull request
  and push to main.
- Render auto-deploys on push to the connected branch.

---

## Project Structure

- **`client/`** — React frontend with pages, components, and routes for
  profiles, games, tournaments, chats, and social features
- **`server/`** — Express backend with API routes, Socket.io handlers, game
  logic, and database services
- **`shared/`** — TypeScript type definitions and validation schemas used by
  both client and server

## Documentation by area

Each workspace has its own README. Sprint 3 features are in the "Sprint 3
features" section of each, with what they are for and how they work:

| Feature                     | Client                                | Server                             | Shared                         |
| --------------------------- | ------------------------------------- | ---------------------------------- | ------------------------------ |
| XP and levels               | `client/README.md` (Profile overview) | `server/README.md` (XP and levels) | `xp.catalog.ts`, `xp.types.ts` |
| Achievement collection page | Sprint 3 features                     | (uses the profile route)           | `achievement.types.ts`         |
| Titles and badges           | Sprint 3 features                     | Sprint 3 features                  | `profile.types.ts`             |
| Online status               | Sprint 3 features                     | Sprint 3 features                  | `presence.types.ts`            |
| Theme across the whole app  | The theme across the whole app        | none                               | `profile.types.ts`             |
| Deploying                   | this file                             | this file                          |                                |

## Codebase Folder Structure

- `client`: Contains the frontend application code, responsible for the user
  interface and interacting with the backend. This directory includes all
  React components and related assets.
- `server`: Contains the backend application code, handling the logic, APIs,
  and database interactions. It serves requests from the client and processes
  data accordingly.
- `shared`: Contains all shared type definitions that are used by both the
  client and server. This helps maintain consistency and reduces duplication
  of code between the two folders.

Each folder has its own README that explains the features it implements:

- [`client/README.md`](client/README.md): the pages, components and routes for
  the profile, statistics and charts, activity history, chats, and group
  chats.
- [`server/README.md`](server/README.md): the services, API routes and socket
  events behind them, how games are recorded, and how the server is
  configured.
- [`shared/README.md`](shared/README.md): the types and validation rules that
  the client and server share.

## API Routes

The server provides the following REST endpoints: requests are routed to these
endpoints in `server/src/app.ts`.

#### `/api/game`

| Endpoint  | Method | Description                            |
| --------- | ------ | -------------------------------------- |
| `/create` | POST   | Create new game                        |
| `/list`   | GET    | List all games except tournament games |
| `/:id`    | GET    | Get information about a specific game  |

#### `/api/thread`

| Endpoint       | Method | Description                       |
| -------------- | ------ | --------------------------------- |
| `/create`      | POST   | Create new forum post             |
| `/list`        | GET    | List all forum posts              |
| `/:id`         | GET    | Get information about a form post |
| `/:id/comment` | POST   | Add a comment to a forum post     |

#### `/api/user`

| Endpoint                       | Method | Description                                            |
| ------------------------------ | ------ | ------------------------------------------------------ |
| `/list`                        | POST   | Get details of a list of users                         |
| `/login`                       | POST   | Validate username/password entry                       |
| `/signup`                      | POST   | Create a new user                                      |
| `/:username`                   | POST   | Update user's displayname or password                  |
| `/:username`                   | GET    | Get information about a user                           |
| `/:username/tournament-badges` | GET    | Every tournament badge a user has earned, newest first |

#### `/api/profile`

| Endpoint                            | Method | Description                                                                |
| ----------------------------------- | ------ | -------------------------------------------------------------------------- |
| `/:username`                        | GET    | Get a user's profile page: details, statistics, achievements, and activity |
| `/:username`                        | POST   | Update the signed-in user's bio, avatar, or appearance (any subset)        |
| `/:username/trend`                  | GET    | Get how a statistic changed over time, for the line chart                  |
| `/:username/compare`                | GET    | Compare how a user did in two time periods                                 |
| `/:username/activities`             | GET    | List a user's most recent activities (up to 100)                           |
| `/:username/activities/:activityId` | GET    | Get one activity's metrics next to the user's averages                     |
| `/:username/history`                | GET    | Get one page of a user's activity history, filtered and sorted             |

`GET` returns 404 for an unknown username. `POST` takes `auth` and a `payload`
with optional `bio`, `avatar` (an `http://` or `https://` link, or `null` to
remove it), `theme` (one of `neon`, `kawaii`, `sketchbook`, `arcade`,
`cottagecore`, `academia`, or `null` for the default), `banner` (one of
`stars`, `waves`, `pines`, `dunes`, `synthwave`, `clouds`, or `null` for
none), and `decorations` (a list of `confetti`, `sparkles`, `snowfall`,
`bubbles`, `hearts`, and `petals`; the list replaces the old one, and an empty
list removes them all), and `showcase` (a list of achievement ids to feature,
in order; the list replaces the old one, and an empty list removes the
showcase). Display name and password are still changed through
`/api/user/:username`.

Profile updates are checked before anything is saved, and a rejected update
saves nothing:

- A bio is cleaned up first: whitespace at either end, control characters, and
  characters that hide or reverse text are removed, and a bio of only
  whitespace becomes the empty bio. The limit of 300 counts characters as a
  person sees them, so an emoji counts once.
- An avatar link cannot be longer than 2048 characters or contain a username
  or password. Whitespace around it is dropped.
- A decoration that is listed twice counts once, and at most 2 decorations can
  be chosen. An unknown banner or decoration is rejected, with "Unknown
  banner" or "Unknown decoration" as the error.
- A decoration has to be unlocked. Each one is the reward of an achievement,
  and one that is still locked is rejected with a message that names the
  achievement, such as "The Confetti decoration is locked. Unlock it with the
  First Win achievement." The 400 is checked after the credentials, and a
  rejected update saves nothing.
- The showcase has at most 3 achievements. Each has to exist ("Unknown
  achievement") and has to be unlocked ("You haven't unlocked the Veteran
  achievement yet."), a repeated one counts once, and the order is kept.
- Fields other than `bio`, `avatar`, `theme`, `banner`, `decorations`, and
  `showcase` are rejected.
- The response is 400 with an `error` that names the rule that was broken (for
  example, "Bios can be at most 300 characters"), or "Poorly-formed request"
  for a request of the wrong shape, and 403 for wrong credentials or another
  user's profile.

Profiles are stored in the `profile` collection, one record per user keyed by
user id. A stored profile that is missing a field or has one of the wrong type
is read back with defaults for the damaged parts instead of failing, and
changes to one user's profile are applied one at a time so that two saves at
once keep both changes.

The `GET` routes after `/:username` take their options in the query string and
return 400 for a malformed one and 404 for an unknown username. `/history`
accepts `game`, `outcome` (`win`, `loss`, or `draw`), `opponent` (text in a
username or display name), `from` and `to` (UTC dates like `2026-01-31`; the
`to` day is included), `sort` (`date`, `game`, or `outcome`), `order` (`asc`
or `desc`), `page`, and `pageSize` (at most 50). It returns the page's `items`
along with `total`, `page`, `pageSize`, and `pageCount`; a page past the end
returns the last page.

#### `/api/leaderboard`

| Endpoint | Method | Description                                                   |
| -------- | ------ | ------------------------------------------------------------- |
| `/`      | GET    | One page of the global leaderboard: every user, by total wins |

It takes `page`, `pageSize` (at most 50, default 20), and `viewer` (a
username, whose own row comes back as `you` even when it isn't on the page).

#### `/api/friend`

| Endpoint          | Method | Description                                                                        |
| ----------------- | ------ | ---------------------------------------------------------------------------------- |
| `/info`           | POST   | Get the user's friends and pending requests                                        |
| `/request`        | POST   | Send a friend request to a username                                                |
| `/accept`         | POST   | Accept a received friend request                                                   |
| `/decline`        | POST   | Decline a received friend request                                                  |
| `/revoke`         | POST   | Cancel a sent friend request                                                       |
| `/remove`         | POST   | Remove a friend                                                                    |
| `/chat`           | POST   | Open the direct chat with a friend                                                 |
| `/chats`          | POST   | The user's conversations, direct and group                                         |
| `/presence`       | POST   | Whether each friend is online, inactive or offline, and when they were last active |
| `/chats/presence` | POST   | The same for everyone the user shares a direct or group chat with                  |

#### `/api/tournament`

| Endpoint                       | Method | Description                                                                            |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------- |
| `/create`                      | POST   | Create a new tournament hosted by the user                                             |
| `/invite/create`               | POST   | Host or cohost creates an invite link for one user or a group chat                     |
| `/invite/check`                | POST   | Check whether an invite link works for the user, and get the event                     |
| `/invite/join`                 | POST   | Use an invite link to join, or join the waitlist if at capacity                        |
| `/list`                        | GET    | List all tournaments, newest first                                                     |
| `/:id`                         | GET    | Get information about a specific tournament                                            |
| `/:id/edit`                    | POST   | Host or cohost changes the settings, before the lineup locks                           |
| `/:id/delete`                  | POST   | Host or cohost deletes the tournament and its invite links                             |
| `/:id/join`                    | POST   | Join with an unused invite link from a direct or group chat                            |
| `/:id/request`                 | POST   | Ask the hosts to let you join, without an invite                                       |
| `/:id/waitlist`                | POST   | Join the waitlist, once the tournament has been full                                   |
| `/:id/leave`                   | POST   | Leave as a contestant or from the waitlist                                             |
| `/:id/invited`                 | POST   | Check whether you have an invite link you could use right now                          |
| `/:id/participant`             | POST   | Host or cohost accepts or removes a waitlisted player or a request                     |
| `/:id/leave-request`           | POST   | Contestant asks to leave after the lineup locks (a bot takes the spot if nobody waits) |
| `/:id/leave-request/cancel`    | POST   | The player who asked cancels their request to leave                                    |
| `/:id/leave-request/interest`  | POST   | Waitlisted player says they'd like an open spot                                        |
| `/:id/leave-request/elect`     | POST   | Host or cohost elects a waitlisted player to take an open spot                         |
| `/:id/leave-request/bot`       | POST   | Host or cohost gives an open spot to an AI bot                                         |
| `/invite/:inviteId/tournament` | GET    | Which tournament an invite link is for                                                 |
| `/:id/games`                   | GET    | The tournament preview of each board game being played in the tournament               |
| `/:id/leaderboard`             | GET    | Each player's stars, coins, and mini-game wins across the tournament's games, ranked   |
| `/:id/leaderboard/full`        | GET    | Every player in the tournament, ranked, with achievements (`?viewer=` marks your row)  |
| `/:id/chat`                    | POST   | The tournament's chat as the user sees it (and whether they are muted)                 |
| `/:id/chat/mute`               | POST   | Host or cohost mutes or unmutes a player in the tournament's chat                      |
| `/:id/ban`                     | POST   | Host or cohost bans a player from the tournament                                       |
| `/:id/schedule`                | GET    | The rounds, games, results, standings, and who advances, once the rounds have started  |
| `/:id/schedule/start`          | POST   | Host or cohost starts the rounds, once the lineup locks (makes round 1's board games)  |
| `/:id/schedule/result`         | POST   | Host or cohost records how a game of the current round ended, by hand                  |
| `/:id/schedule/abandon`        | POST   | Host or cohost ends a game that won't finish, with the score it has                    |
| `/:id/schedule/complete-round` | POST   | Host or cohost completes a round once every game has a result                          |
| `/:id/ceremony`                | GET    | A finished tournament's award ceremony: winner, standings, and badges                  |

### Websockets

The Socket.io API for event-driven communication between clients and the
server is detailed in `shared/src/socket.types.ts`. Every signed-in page sends
`presenceActive` while the player uses it and `presenceLeave` when they log
out, which is how the server knows who is online (see "Online status" in
`server/README.md`).

## Data Architecture

This web application stores information about users, forum posts, and games.
The structure of the data can be described by this diagram:

```mermaid
erDiagram
    Auth {
        string username "unique key"
        userId userId "unique"
        string password ""
    }

    User {
        userId userId "generated key"
        username username "unique"
        string display ""
        Date createdAt ""
    }
    User ||--|| Auth: "User.username"
    Auth ||--|| User: "Auth.userId"

    Thread {
        threadId threadId "generated key"
        string title ""
        string text ""
        Date createdAt ""
        userId createdBy ""
        commentId[] comments ""
    }
    Thread ||--|| User: "Thread.createdBy"
    Thread ||--o{ Comment: "Thread.comments"

    Comment {
        commentId commentId "generated key"
        string text ""
        userId createdBy ""
        Date createdAt ""
        Date editedAt "can be null"
    }
    Comment ||--|| User: "Comment.createdBy"

    Game {
        gameId gameId "generated key"
        GameKey type ""
        unknown state ""
        boolean done ""
        chatId chat ""
        userId[] players ""
        Date createdAt ""
        userId createdBy ""
    }
    Game ||--|| Chat: "Game.chat"
    Game ||--|| User: "Game.createdBy"
    Game ||--o{ User: "Game.players"

    Chat {
        chatId chatId "generated key"
        messageId[] messages ""
        Date createdAt ""
        userId[] members "group chats only; can be null"
    }
    Chat ||--o{ Message: "Chat.messages"

    Message {
        messageId messageId "generated key"
        string text ""
        Date createdAt ""
    }
    Message ||--|| User: "Message.createdBy"
```

### Profile, activity, statistics, and achievement models

These models back the profile page. The types for the client and server are in
`shared/src/{profile,activity,statistics,achievement}.types.ts`, and the
database records are in `server/src/models.ts`. Records whose key is described
as "user id" are stored under the user's own `RecordId`, so there is at most
one per user; the others use a composite key so that writing the same fact
twice replaces it instead of duplicating it.

```mermaid
erDiagram
    Profile {
        userId userId "key (= User id)"
        string bio "at most 300 characters"
        string avatar "can be null"
        ProfileCustomization customization "title, badges, showcase, theme, banner, decorations"
    }
    Profile ||--|| User: "key"

    Activity {
        string key "gameId:userId"
        userId userId ""
        gameId gameId ""
        GameKey type ""
        ActivityOutcome outcome "win, loss, or draw"
        map metrics "string to number"
        userId[] opponents ""
        Date startedAt ""
        Date completedAt ""
    }
    Activity ||--|| User: "Activity.userId"
    Activity ||--|| Game: "Activity.gameId"

    Statistics {
        userId userId "key (= User id)"
        OutcomeCounts overall "played, wins, losses, draws"
        map byGame "GameKey to OutcomeCounts"
        number currentWinStreak ""
        number bestWinStreak ""
        number xp "level is calculated from this"
        Date lastActivityAt "can be null"
    }
    Statistics ||--|| User: "key"
    Statistics ||--o{ Activity: "derived from"

    AchievementProgress {
        string key "achievementId:userId"
        userId userId ""
        string achievementId "references the catalog"
        number progress ""
        Date unlockedAt "can be null; never changes once set"
    }
    AchievementProgress ||--|| User: "AchievementProgress.userId"
    AchievementProgress }o--|| AchievementDefinition: "achievementId"

    AchievementDefinition {
        string id "unique, stable, never reused"
        string name ""
        string description ""
        string icon ""
        AchievementCondition condition "metric, optional game, target"
        AchievementReward reward "optional title and badge"
    }
```

Design decisions:

- **Display name stays on `User`.** It has to be unique, so it is not
  duplicated in `Profile`; the profile only holds bio, avatar, and
  customization.
- **One `Activity` per player per game.** A finished game with N players
  creates N activities keyed `gameId:userId`. Recording a game twice
  overwrites rather than double-counts, and one player's history can be
  filtered without touching anyone else's. The game service records them as
  soon as a move finishes a game, using the `results` that each game's logic
  reports (Nim and Number Guesser do; a game without `results`, like Jamboree
  for now, is not recorded). Every activity also gets a `durationSeconds`
  metric, and Number Guesser adds `offBy`.
- **A finished game is recorded even if recording fails.** The finish time is
  saved on the game (`completedAt`) together with the winning move, and the
  activities reuse it. If writing the activities fails, or the server stops
  right after the move, the move still counts, and `recordUnrecordedGames`
  adds the missing activities the next time the server starts. It only touches
  games that have a `completedAt`, so the example games, and games finished
  before activities were recorded, are left as they are.
- **`Activity` is the source of truth; `Statistics` is a summary.** Stats can
  be rebuilt by replaying a user's activities in `completedAt` order.
  Statistics are computed on demand from the activities each time a profile is
  requested, so they are never stored and cannot drift out of date.
  - **One finished game updates the whole profile.** Achievements measured
    from statistics (wins, games played, win streak) are worked out from the
    same activities, so the game that finishes a match changes the statistics,
    the recent activity, the achievement status, and what the player may show
    on their profile in one step, with nothing to keep in sync. A profile page
    reports the titles, badges, showcase items, and decorations the player's
    unlocked achievements allow as `eligible`, and `details.customization`
    never contains anything outside it (`customization.service.ts`). Players
    start with the seeded matches only because the example data needs
    something to show; real games are recorded the same way and count the
    same. Progress that comes from other features (friends, theme changes) is
    still recorded by those features, and tournaments do not report wins yet.
- **Levels are not stored.** Only `xp` is, so level thresholds can change
  without a migration.
- **The achievement catalog is code, not data.** `AchievementDefinition`s are
  written in `shared/src/achievement.catalog.ts` (task 21). There are six:
  First Win (win 1 match), Hot Streak (win 3 matches in a row), Veteran
  (complete 25 matches), Social Butterfly (add 5 friends), Winner (win 1
  tournament), and Customizer (change the profile theme for the first time).
  Conditions are a `metric`, an optional `game`, and a `target`.
- **Two kinds of metric.** `played`, `wins`, `losses`, `draws`, and
  `bestWinStreak` come from the player's activities, so their progress is
  calculated on demand and never stored. `friends`, `tournamentWins`, and
  `themeChanges` are reported by the feature they belong to, which calls
  `recordAchievementProgress` or `incrementAchievementProgress` on the server;
  only these are stored as `AchievementProgress`.
- **Achievements unlock automatically, once.** `unlockedAt` is set the first
  time progress reaches the target and is never cleared, even if progress
  later goes down (for example, a friend is removed) or is recalculated.

#### Profile pages and themes

- `/profile/:username` shows the avatar, bio, overall and per-game statistics,
  the six achievements with progress, and the five most recent activities
  (opponents link to their own profiles). Users with no activity see empty
  states instead. Only the signed-in user sees an edit button on their own
  profile.
- `/profile/:username/edit` is the Edit Profile form for display name, bio,
  avatar link, appearance, and password. It edits a draft: a preview shows the
  chosen theme, banner, and decorations and lists the pending changes, and
  nothing is saved until the form is submitted. Discard resets the draft.
  Profile fields are saved first through `/api/profile`, then display name or
  password through `/api/user`. Changing the display name or password logs the
  user out, so they sign in again with the new details.
- Themes are `neon`, `kawaii`, `sketchbook`, `arcade`, `cottagecore`, and
  `academia`, applied on the profile page through a `data-profile-theme`
  attribute and the CSS in `client/src/components/ProfileThemes.css`. The
  first time a user's theme actually changes, the server records progress for
  the Customizer achievement; saving the same theme again does not count. A
  profile saved with a theme that is no longer offered (an older version had
  `ocean`, `forest`, `sunset`, and `midnight`) reads as having no theme.
- **Appearance.** The Edit Profile form shows every option at once as a card
  with a picture and a description, so players can compare before choosing. A
  player picks one theme, one banner, and up to 2 decorations. Banners are
  `stars` (the "Star banner"), `waves`, `pines`, `dunes`, `synthwave`, and
  `clouds`, drawn as a strip across the top of the profile header. Decorations
  are `confetti`, `sparkles`, `snowfall`, `bubbles`, `hearts`, and `petals`,
  small animated pieces drawn over the header; they stand still for players
  whose device asks for reduced motion. The names, descriptions, and ids are
  in `shared/src/appearance.catalog.ts`, and the styles are in
  `client/src/components/Appearance.css`. Themes and banners are open to every
  player, but **decorations are earned**: each is the reward of one
  achievement, so a new player has none, and the picker shows the others
  locked with what unlocks them. Confetti comes with First Win, Sparkles with
  Hot Streak, Snowfall with Veteran, Hearts with Social Butterfly, Bubbles
  with Winner, and Petals with Customizer. Changing the banner or decorations
  does not count toward Customizer.
- **Achievement showcase.** A player picks up to 3 of their unlocked
  achievements to feature, in an order they choose, in the Showcase section of
  Edit Profile. The picker lists all six achievements, with the locked ones
  disabled and showing what they need and how far along the player is (for
  example "Locked. Complete 25 matches. (11/25)"), and shows the chosen ones
  in an ordered list with buttons to move them up and down. The profile page
  shows the showcase as tiles between the header and the statistics, each with
  the achievement's icon, name, description, and when it was unlocked, and
  shows nothing if the showcase is empty. The full Achievements section with
  progress is still below it. The server refuses a locked achievement, and the
  profile never shows a saved one that is not unlocked. Changing the showcase
  does not count toward Customizer.
- **Themes are whole aesthetics.** A theme restyles everything inside the
  themed part of the page (the profile, statistics, history, and activity
  pages and the edit preview), including the font, the page background, cards
  and tiles, borders and glow, buttons and form fields, progress bars, the
  avatar frame, and the charts. The site's navigation and header are not
  themed. Neon is glowing pink and cyan on black in a mono font. Kawaii is
  pastel pink polka dots with dashed borders and round corners. Sketchbook is
  ruled notebook paper with blue ink, a handwriting font, and highlighted
  headings. Arcade is chunky yellow borders and scanlines on navy with a
  blinking cursor. Cottagecore is sage gingham with cream cards, double
  borders, and an italic storybook serif. Dark Academia is a candlelit dark
  wood page with gold double-line borders, a classic serif in small capitals,
  and a wax-seal avatar. To add a theme, add its id to `PROFILE_THEMES` and
  its description to the catalog, set the variables listed at the top of
  `client/src/components/ProfileThemes.css` in a new
  `[data-profile-theme="..."]` block, and add the id to the `:is(...)` list
  that turns the shared rules on. `server/tests/appearanceStyles.spec.ts`
  fails if an id has no styles, a theme is missing a variable, or two themes
  share a background, font, border, or accent.
- The seed data (`server/src/initRepository.ts`) gives user0 through user2
  match histories, plus recorded friends and tournament progress, so every
  achievement state can be seen when running locally.

Tests for this feature:

- `shared/src/achievement.catalog.spec.ts` and
  `shared/src/profile.types.spec.ts` check the catalog and the profile update
  schema.
- `server/tests/service/statistics.service.spec.ts`,
  `server/tests/service/achievement.service.spec.ts`, and
  `server/tests/profile.api.spec.ts` cover statistics, unlock logic, and the
  profile endpoints, including auth errors and the Customizer unlock.
- `client/tests/e2e/profile.e2e.spec.ts` drives the profile page and the Edit
  Profile form in a browser with Playwright.

### Friend models

These models back friend requests and friendships. The types for the client
and server are in `shared/src/friend.types.ts`, and the database record is in
`server/src/models.ts`.

```mermaid
erDiagram
    FriendRequest {
        string key "userId:userId, sorted"
        userId sentBy ""
        userId sentTo ""
        FriendRequestStatus status "pending, accepted, or declined"
        Date createdAt ""
    }
    FriendRequest ||--|| User: "FriendRequest.sentBy"
    FriendRequest ||--|| User: "FriendRequest.sentTo"
```

Design decisions:

- **One record per pair of players.** The key is both user ids in sorted
  order, so a request from A to B and from B to A share a key and can't both
  exist. The key is also used as the request's id.
- **A friendship is an accepted request.** There is no separate friend list; a
  player's friends and pending requests are built from the records that
  include them.
- **Revoking and removing delete the record,** so the players can send a new
  request later. Declined requests are kept, and can be replaced by a new
  request.
- **Friend counts are reported to achievements.** Accepting a request or
  removing a friend records both players' current friend count toward Social
  Butterfly.

### Tournament models

These models back tournaments. The types for the client and server are in
`shared/src/tournament.types.ts`, and the database records are in
`server/src/models.ts`. How a tournament moves through them is drawn in
[`docs/tournaments.md`](docs/tournaments.md).

- **The schedule lives inside the tournament.** It is written once an
  organizer starts the rounds, and identifies contestants by _slot_, so a
  replacement (or a bot) who takes over a spot keeps the slot's games and
  standing.
- **A tournament's board games are ordinary games,** marked with the
  tournament and the scheduled game they are played for. Each one's key is
  `<tournamentId>-round-<n>-game-<k>`, so a scheduled game never gets two.
- **Chats and invites are stored apart from the tournament,** keyed by it.

```mermaid
erDiagram
    Tournament {
        string tournamentId "key"
        string tournamentName "required; can't be blank"
        string description ""
        string rules ""
        userId createdBy ""
        Date createdAt ""
        userId host ""
        userId coHost "can be null"
        Participant[] participants "user and ParticipantStatus"
        enum format "roundRobin, partialRoundRobin, bracket, or combination; can be null"
        number rotations "partial round robin only; 1 to 10"
        boolean roundRobin "older flag, kept in step with format"
        boolean bracket "older flag, kept in step with format"
        number roundCount "can be null; 1 to 10"
        number gameRoundCount "board game rounds per game; 5, 10, or 15"
        number capacity "most contestants; 2 to 100"
        string[] bannedWords ""
        number bannedWordLimit "can be null; 1 to 1000"
        boolean kickOut "can only be on with a limit"
        boolean hasBeenFull "set once contestants first reach capacity; never cleared"
        number botCount "AI bots that filled open spots when the lineup locked"
        Date lineupFilledAt "can be null; when the lineup was filled"
        LeaveRequest[] leaveRequests "contestants asking to leave after the lock"
        Schedule schedule "can be null until an organizer starts it"
        Date editedAt "can be null"
        Date date "when the tournament starts"
    }
    Tournament ||--|| User: "Tournament.host"
    Tournament |o--o| User: "Tournament.coHost"
    Tournament ||--o{ User: "Tournament.participants"

    ParticipantStatus {
        enum status "invited, accepted, banned, waitlist, or requested"
    }
    Tournament ||--o{ ParticipantStatus: "Tournament.participants"

    LeaveRequest {
        string requestId "random; names the open spot"
        userId userId "the contestant leaving"
        Date createdAt ""
        userId[] interested "waitlisted players who want the spot"
    }
    Tournament ||--o{ LeaveRequest: "Tournament.leaveRequests"

    Schedule {
        enum format ""
        number seed "shuffles who plays whom"
        number playersPerGame "4"
        userIdOrNull[] slots "who holds each slot now; null for a bot"
        number roundRobinRounds ""
        number bracketRounds ""
        ScheduledRound[] rounds "bracket rounds are made one at a time"
        number[] bracketEntrants "combination only: slots that reached the bracket"
        Date startedAt ""
        Date completedAt "can be null"
        numberOrNull winner "the winning slot; null if no player could win"
    }
    Tournament |o--o| Schedule: "Tournament.schedule"

    ScheduledRound {
        number round "from 1"
        enum phase "roundRobin or bracket"
        enum status "pending, active, or complete"
    }
    Schedule ||--|{ ScheduledRound: "Schedule.rounds"

    ScheduledGame {
        number[] slots "the contestants seated in it"
        gameId gameId "can be null until its board game is made"
        GameResult result "can be null until it ends"
    }
    ScheduledRound ||--|{ ScheduledGame: "ScheduledRound.games"
    ScheduledGame |o--o| Game: "ScheduledGame.gameId"

    GameResult {
        enum status "completed or abandoned"
        Placement[] placements "each seat's slot, rank, stars, coins, mini-games won"
    }
    ScheduledGame |o--o| GameResult: "ScheduledGame.result"

    Game {
        tournamentId tournamentId "can be null; set for a tournament's games"
        RoundAndGame tournamentGame "which scheduled game it is played for"
        userId[] arrived "seated players who opened it before it started"
    }
    Game }o--o| Tournament: "Game.tournamentId"

    TournamentInvite {
        string inviteId "random key; the secret part of the link"
        tournamentId tournamentId ""
        userId createdBy "host or cohost"
        Date createdAt ""
        Audience audience "one userId, or a group chatId"
        userId[] redeemedBy "the link no longer works for these users"
    }
    TournamentInvite }o--|| Tournament: "TournamentInvite.tournamentId"
    TournamentInvite }o--o| User: "audience.userId"
    TournamentInvite }o--o| Chat: "audience.chatId"

    TournamentChat {
        tournamentId key "one per tournament"
        chatId chatId "the chat in both lobbies"
        Record strikes "banned words each user has said"
        userId[] muted "can't send messages"
    }
    TournamentChat ||--|| Tournament: "key"
    TournamentChat ||--|| Chat: "TournamentChat.chatId"

    TournamentWaitlistChat {
        string key "tournamentId:userId"
        chatId chatId "group chat of the organizers and one waitlisted player"
    }
    TournamentWaitlistChat }o--|| Tournament: "key"
    TournamentWaitlistChat ||--|| Chat: "TournamentWaitlistChat.chatId"

    Notification {
        userId userId "who it is for"
        enum kind "tournamentInvite, tournamentGameReady, and other tournament news"
        userId sentBy "the organizer who caused it"
        tournamentId tournamentId ""
        gameId gameId "tournamentGameReady only: the game to open"
    }
    Notification }o--|| Tournament: "Notification.tournamentId"
```

## Games

To create a new game `example`, you need to take the following steps:

- In a new file `shared/src/games/example.types.ts`, define the game's state:
  what gets stored on the server as an `ExampleState`, what gets sent to
  players as an `ExampleView`, and what players send as moves as an
  `ExampleMove`.
- In the existing file `shared/src/game.types.ts`:
  - The `ExampleView` needs to be imported from
    `shared/src/games/example.types.ts`.
  - Everything in `shared/src/games/example.ts` file needs be _exported_ (so
    it can be used in other files that import `game.types.ts`).
  - The GameKey `example` needs to be added to `zGameKey` and
    `{ type: 'example'; view: ExampleView }` needs to be added to
    `TaggedGameView`.
- In a new file `server/src/games/example.ts`, the rules of the game, which
  are evaluated in the backend server, need to be added. This file should
  export `exampleLogic` and `exampleGameService`.
- In the existing file `server/src/services/game.service.ts`, the mapping from
  `example` to `exampleGameService` needs to be added to `gameServices`.
- In a new file `client/src/games/ExampleGame.tsx`, a React component
  `ExampleGame` needs to be defined, which takes
  `GameProps<ExampleView, ExampleMove>` as its props.
- In the existing file `client/src/games/GameDispatch.tsx`, a case statement
  for `'example'` needs to be added.
- In the existing file `client/src/util/consts.ts`, a mapping from `example`
  to the user-facing name for the game needs to be added.

### Jamboree Board Game

#### Rules

- Four players take turns in order joined. Host chooses 5, 10, or 15 rounds.
  Each player starts with 10 coins and 0 stars on position 0 of 24 spaces on
  board loop.
- Joined players can choose from 14 characters in the lobby; each character
  can be selected by only one player. Choices are visible to everyone and can
  be changed until the game starts. Any unselected human and bot seats receive
  distinct available characters automatically at the start.
- On a turn, the server rolls a 10-sided die. After the roll animation,
  players see both landing spaces and choose to move forward or backward by
  the rolled amount. The displayed distance to the star is the shortest route
  in either direction from each destination. Everyone sees the selected
  direction before movement. Bots prefer an affordable star, then a
  coin-gaining space, then the shorter displayed distance to the star
  (choosing forward on a tie). Their turns are shown one step at a time. Blue
  spaces award 3 coins. Red spaces remove 3 coins, down to a minimum of 0. The
  token and landing coin change are shown to everyone before the next turn or
  minigame begins.
- At game start, the star is randomly placed on one of the spaces. A player
  who lands on it with at least 20 coins may spend 20 coins to gain one star.
  The board star moves randomly to a different space, and everyone sees a star
  animation before the next turn begins. Declining leaves it in place.
- After each round, a randomly selected minigame begins with a 5 second
  instructions period followed by 15 seconds of play. Bot players actions and
  scores are interactive and visible. Winners each get 10 coins.
  - Digging Dash: Players click or tap anywhere on the minigame to dig for
    points. The highest scorers win. Bot scores range from 60-90.
  - Fishing frenzy: Players tap a fish shadow, then tap the water when it
    bites. Moving fish are reserved by one player at a time until they reel or
    the bite expires, with a short grace period for network delay. Players see
    their own biting fish highlighted. Small, medium, and large fish award 1,
    2, and 4 points, with progressively shorter bite windows. Bots favor the
    largest available fish. The highest scorers win.
  - Lumber Tumble: Players use arrow keys or swipes in any direction to dodge
    logs and push other players. Horizontal movement stays within the left
    area. a log hit or falling off the top or bottom eliminates the player.
    All players still standing when time expires win; if only one remains, the
    game ends early. If everyone is eliminated, nobody wins. Bots plan moves
    to dodge logs and push opponents toward the edges or into a log's path.
- After the final minigame, the host (in a tournament's game, any seated
  player) advances a shared final ceremony showing pre-bonus standings, two
  randomly selected distinct bonus categories, final standings, and the
  superstar podium. Each category gives a star to every player tied for its
  best result: Minigame (wins, including ties), Rich (most coins held at
  once), Eventful (red spaces landed on), Sightseer (most spaces traveled),
  and Slowpoke (fewest spaces traveled). Zero results can tie. Final standings
  rank stars first, then coins. A tie on both is a shared win. The podium
  includes expandable match statistics.

Initial board spaces, indexed from 0 (`B` = +3 coins, `R` = -3 coins):

```text
B B R B B B B R B B B B R B B B R B B B R B B B
```

#### Screens

- **Lobby:** Host, four player seats, and character choices. The game creation
  screen provides a round selector and an AI bot selector (0-3 bots). The
  host-only start button is enabled when human and bot seats together fill all
  four places.
- **Board:** Board is the main visual. Show round and active turn at the top,
  roll and star purchase controls in middle, and all four characters'
  coin/star totals in a persistent bottom strip.
- **Minigame/Results:** Use an interaction view with a timer and four scores.
  Show awards, then continue to the next round or final standings.

#### Integration Notes

- Follows existing pipeline: shared tagged views and `GameKey`, server
  `GameLogic` and `GameService`, socket updates, and client `GameDispatch`.
  Register the game in each location and add service, socket, and end-to-end
  tests.
- Validates every action against the current phase, player, and round on the
  server. Dice rolls, movement, and scores server-authoritative. The server
  moves to the minigame phase after four turns.
- Current controller auto-starts games when full. For this game, require an
  explicit start from the creator/host once all four seats are filled, and
  disable auto-start.
- Persists round count, board layout, and four seat character choices in the
  existing `GameRecord.boardGameLobby` field and expose it through `GameInfo`.
  Keeps runtime data in `GameRecord.state`. `BoardGameView` omits server-only
  player IDs from `BoardGameState`.
- Reuses `SafeUserInfo[]` for player identity and display names. Fetches
  profile details separately only if avatars or customization are needed.
- Supports 0-3 server-controlled bot seats. Bot IDs are separate from user
  accounts, and automated rolls use the same validated game update path as
  human rolls.

### Jamboree Tournament

#### Rules

- Built on top of the Jamboree Board Game: tournament matches are Jamboree
  games, played between the tournament's contestants.
- Any logged-in player can host a tournament, and must give it a name. They
  can optionally add one cohost. The host and cohost share organizing powers,
  such as inviting players and deciding who gets in; the host can't be the
  cohost or invite themself.
- The host sets the tournament's date and time (with a time zone), which must
  be in the future.
- The host picks a format and a number of rounds from 1 to 10: round robin
  (everyone plays every round), partial round robin (everyone meets a set
  number of times, its _rotations_), bracket (the top two people of each game
  advance until a single final), or round robin then bracket (the round
  robin's best go on to a bracket). The form says how many rounds a format
  needs. A tournament can be created without a format, but can't start until
  it has one. How each format advances players is drawn in
  [`docs/tournaments.md`](docs/tournaments.md).
- Capacity is the most contestants (accepted players), from 2 to 100.
- The host also picks how many board game rounds each Jamboree game in the
  tournament lasts: 5, 10, or 15.
- The Tournaments page lists every tournament, newest first, as "A tournament:
  [name]". For the host or cohost, until the lineup locks, the link goes to
  the edit page, `/tournament/:tournamentId/edit`; for everyone else, and for
  the host and cohost once the lineup has locked, it goes to the lobby,
  `/tournament/:tournamentId`. Opening the edit page after the lineup has
  locked goes to the lobby instead.
- On the edit page, the host or cohost can change every setting except the
  cohost and invited players: name, description, rules, format, rounds, board
  game rounds per game, capacity (not below the number of contestants), banned
  words, and date and time (which must stay in the future). They can also
  delete the tournament, after confirming "Are you sure you want to delete
  [name]?"; this also deletes its invite links.
- The host can list banned words for tournament chat, which are hidden in
  every message, with a limit from 1 to 1000 uses. A player who reaches the
  limit can no longer send messages. Kick out can only be turned on with a
  limit, and for now does nothing more: nobody is removed from the tournament.
- Each participant has a status: `invited` (sent an invite they haven't used),
  `accepted` (a contestant), `waitlist`, `requested` (asked to join without an
  invite), or `banned`.

#### Lobby

- The lobby shows the tournament's name; "Hosted by [host's name]" (and "with
  [cohost's name]" if there is a cohost); when it starts; its description; its
  details (format, rounds, board game rounds per game, players including AI
  bots, banned words, and the banned word limit); its rules; and its
  participants, grouped by status.
- The host and cohost also get the same invite tools as the host-a-tournament
  form (search by username, friends, and group chats), which send invite links
  right away.
- Opening an invite link (from its card in a chat) uses it: the player joins
  as a contestant, or goes on the waitlist if the tournament is full, and
  lands in the lobby with a message saying which. Opening it again, or as the
  host, just opens the lobby.
- Beside the details are the contestants and the waitlist, with the buttons
  for getting in and out. The host and cohost never see these buttons.
- **Contestants:** a contestant can **Leave Tournament**, after confirming;
  they leave at once, with no host approval. A player with an invite link they
  haven't used, from a direct or group chat, can **Join Tournament**. Anyone
  else can **Request to Join**; the host or cohost then accepts the request
  (✓), which makes them a contestant, or puts them on the waitlist if the
  contestants are full, or declines it (✗).
- **Waitlist:** once the contestants have reached capacity, the waitlist opens
  and stays open, even if someone leaves later: from then on, new players can
  only **Join Waitlist** (an invite or a request no longer gets them in
  directly), and anyone waiting can **Leave Waitlist**. The host or cohost
  moves waitlisted players in with ✓ (only while there is room) or removes
  them with ✗. Nobody is moved up automatically when a contestant leaves.
- A player is notified whenever the host or cohost accepts, waitlists,
  removes, or declines them.
- **The lineup locks 15 minutes before the start**
  (`TOURNAMENT_LINEUP_LOCK_MINUTES` in `shared/src/tournament.types.ts`). Then
  the open contestant spots are filled, once: first by moving waitlisted
  players in, in the order they joined the waitlist (they are notified), then
  with AI bots for any spots still open. After that nobody can join, leave, or
  be moved in or out, no invites can be sent or used, and the tournament can't
  be edited. The lobby says "This tournament is about to begin, so the lineup
  is final." The server fills locked lineups once a minute, and whenever a
  tournament is loaded. Waitlisted players can still leave the waitlist.
- AI bots are listed as "🤖 Bot 1", "Bot 2", and so on, labelled "AI player".
- The lobby and live lobby update live, over a `tournament:<id>` socket room
  (`tournamentWatch`, `tournamentUpdated`): joins, leaves, requests, interest,
  elections, and bots joining all show up without refreshing.

#### Live Lobby

- Once a tournament starts, its waiting room is replaced by the live lobby,
  `/tournament/:tournamentId/live`. Tournament lists, notifications, chat
  invite links, and the waiting room URL all go there, and anyone with the
  waiting room open is moved there when the start time arrives. Before the
  start, the live lobby sends visitors back to the waiting room.
- On the left, the live lobby shows the tournament's name, hosts, start time,
  and the **tournament preview**. It has two parts:
  - **The rounds view:** each round as a column, each of its board games as a
    card with 4 positions. Empty positions fill in as players advance;
    advancing players are marked with where they go next, eliminated players
    are struck through, and your own position and the current round are
    highlighted. Each card links to its board game ("Play your game" or "Watch
    game"). **Next** jumps to the current round, and to your own game in it.
    Organizers also get **Start tournament**, **Abandon** on each game, and
    **Complete round N** (see Running the Rounds).
  - **Board games:** a live map of each board game, with a numbered token for
    each player on the space they're on, the star, the game round, and each
    seat's stars and coins. Games are linked to their tournament by the game's
    `tournamentId`.
- Under the tournament preview is the **leaderboard preview**. Once the rounds
  have started it shows the official standings (placement points, then stars
  and coins, updated as each game finishes); before that, it is built from
  every board game linked to the tournament so far: the top 3 players for
  **Most Stars**, **Most Coins**, and **Most Mini-games** (wins, with ties
  counted as wins, as the game's finale does), and the top 6 of the **Overall
  Leaderboard**, which ranks by total stars, then total coins (players with
  equal stars and coins share a rank). Each bot seat in each game counts as
  its own bot ("Bot N"). It updates live: after every move in a tournament
  game, the server sends the new leaderboard to the live lobby
  (`tournamentLeaderboardUpdated`), and the page reloads it after
  reconnecting.
- Tournaments make their own board games once their rounds start. To give a
  tournament example data for the previews without playing it, run
  `node ./src/seedTournamentGames.ts "<tournament id or name>" [ongoing|concluded]`
  from the `server` folder. It adds real Jamboree games linked to the
  tournament, one per four of its contestants and bots (people spread evenly,
  bots in the other seats), played by Jamboree's rules: partway through
  (`ongoing`, the default) or finished with the finale's bonus stars
  (`concluded`). Add `--clear` to delete the tournament's games first (on its
  own, it only deletes them). Seeded games have no finish time, so they never
  appear in anyone's activity history or achievements. It uses the database in
  `server/.env`.
- On the right are the contestants (with bots, and an "asked to leave" tag),
  the waitlist, and the open spots.

#### Running the Rounds

How a round is played is drawn in
[`docs/tournaments.md`](docs/tournaments.md).

- **Starting:** once the lineup has locked, the host or cohost presses **Start
  tournament** in the live lobby. The schedule is built from the format, the
  round count, and a random seed, and round 1's board games are made at once,
  one per scheduled game: its contestants seated in the schedule's order, AI
  bots in the other seats, and its mini-games picked by the round's level mix.
  Each seated player is notified, with a link to their game. Other players see
  "Rounds begin when the host starts the tournament."
- **Playing:** any seated player can start their game; it isn't listed on the
  public Games page. A game nobody starts within 5 minutes starts itself, with
  bots in the seats of players who never opened it; if nobody came, bots play
  it out. A game seating only bots is played out the moment it is made.
- **Results:** a game's result is recorded the moment it reaches its finale.
  Once every game of a round has finished, the round completes itself and the
  next round's games are made (and their players notified). After the final
  round, the winner is set and every player who held a spot is awarded XP (300
  for the winner, 75 for the others).
- **By hand:** the host or cohost can **Abandon** a game that won't finish
  (after confirming), ending it with the score it has, and then **Complete
  round N** once every game has a result. Results entered by hand never
  complete a round by themselves.
- **Mini-game levels:** Digging Dash is level 1, Fishing Frenzy level 2, and
  Lumber Tumble level 3, shown in each mini-game's header. Early rounds play
  mostly level 1; the final round mostly level 3
  (`shared/src/games/miniGameLevels.ts`).
- **Catching up:** once a minute, the server starts tournament games that are
  due, makes any board games an active round is missing, and records any
  finished game whose result wasn't recorded, so nothing is left waiting if a
  step fails.

#### Leaderboard

- The waiting room and the live lobby both have a **Full Leaderboard** button
  under the waitlist, which opens `/tournament/:tournamentId/leaderboard`.
- It shows one leaderboard at a time, chosen with two tabs, **Local** (left,
  the default) and **Global** (right). The arrow keys move between the tabs,
  and the choice and page are kept in the URL (`?view=global&page=2`).
- **Local:** the tournament's players. Before the start, contestants (and any
  AI bots) are ranked by their total wins across GameNite. Once the rounds
  have started, it shows the official standings, with a Points column:
  placement points (3, 2, 1, 0 for first to fourth in each game), then stars
  and coins, with players who went further in a bracket first. Before any game
  has a result it says "No tournament results yet." (A tournament without
  rounds but with linked example games ranks them by stars, then coins.) Bots
  appear as "🤖 Bot N · AI player". It updates live as the tournament or its
  games change.
- **Global:** every GameNite user (never bots) ranked by total wins, 20 to a
  page. Only Nim and Number Guesser record wins; Jamboree games don't count
  yet. If your own row isn't on the page, it's pinned below the table.
- **Ties:** players with equal scores share a rank (1, 1, 3). Within a tie,
  fewer games played comes first, then alphabetical order, so the order never
  changes between pages.
- **Each row:** rank, the player (linking to their profile), wins, games
  played and win rate (or the tournament's stars, coins, mini-games, and
  games), and achievements. Your own row is highlighted and tagged "You". On
  narrow screens the less important columns are hidden.
- **Achievements:** the three rarest a player has unlocked (fewest users have
  them; ties go to the most recent) show as icons, then "+N" for the rest.
  Hovering over, focusing, or tapping an icon shows its name and description;
  clicking an icon or "+N" opens a list of all their unlocked achievements.
  They come in the leaderboard response, worked out for every player at once
  from one read each of the users, activities, and achievement progress, with
  the same code as profiles.

#### Award Ceremony and Badges

- Once a tournament's final round ends, the live lobby shows **🏆 View Award
  Ceremony**, which opens `/tournament/:tournamentId/ceremony`.
- The ceremony shows the champion, a podium for the top three, the final
  standings of every contestant (ties and bots included), and every badge
  awarded. A short opening animation plays once the ceremony has loaded; it
  can be skipped, and never plays for someone who prefers reduced motion.
- **Badges:** Champion (the winner), Runner-up (second), and either Finalist
  (the rest of a bracket's final) or Third place (in a round robin), plus any
  achievement a contestant unlocked between the tournament's start and its
  finish. Bots can be placed, but only people's badges appear on profiles.
- Every player's profile lists their badges under **Achievements → Tournament
  badges**, for anyone to see, each linking back to its ceremony.

#### Leaving After the Lineup Locks

- From the lineup lock on (in the waiting room's last 15 minutes and in the
  live lobby), contestants can't leave directly. **Request to Leave** (after
  confirming) opens their spot instead; they keep playing until it is filled,
  and can **Cancel request** until then. A player has at most one pending
  request. The host and cohost aren't contestants, so they can't ask.
- If nobody is on the waitlist, an AI bot takes the spot right away.
- Otherwise the hosts are notified, and each waitlisted player is offered the
  spot in a group chat with the host and cohost: one chat per tournament and
  player, named "[tournament]: waitlist", made the first time and reused
  after. The host's automated message says whose spot it is and has an **I'm
  interested** button for that player; the live lobby has the same button.
- The host or cohost fills the spot from the live lobby (or the waiting room's
  last minutes): each open spot lists the waitlisted players, marked
  "interested" if they said so, with **Elect** beside each, and **Replace with
  bot**. Both ask for confirmation.
- Electing someone removes the leaving player, makes the replacement a
  contestant (and takes them off the waitlist), notifies them both, and tells
  the other waitlisted players' chats that the spot has been filled. Replacing
  with a bot notifies the leaving player and tells the chats the same.
- Swaps change the lineup straight away, and the replacement takes over the
  leaving player's slot in the schedule, results so far included. A board
  game's seats can't change once it has started, so a replacement plays from
  the next round's game.
- Every change to a tournament is queued, one at a time per tournament
  (`serializeTournament` in `server/src/services/tournamentQueue.ts`), so two
  hosts can't fill one spot, and one player can't be elected for two spots.
  The second attempt is told "This spot has already been filled" or "[player]
  isn't on the waitlist". This holds within one server process.
- Several requests at once are separate open spots; with one waitlisted player
  left, the other spots stay open until a host elects someone else or gives
  them to bots. Someone who leaves the waitlist loses their interest in any
  open spot. Nobody can join the waitlist after the lineup locks.

#### Invite Links

- The host or cohost makes an invite link, `/tournament/invite/:inviteId`, for
  either one player (shared in an individual chat) or a group chat.
- A link for one player only works for that player. A group link works for
  whoever is a member of the group chat when the link is used, so players who
  join the chat later can use it and players who left cannot.
- Sending an invite lists the players it was sent to as `invited`: the one
  player, or every member of the group chat except the host and cohost.
- Using a link makes the player a contestant if there is room and the
  tournament has never been full, and puts them on the waitlist otherwise.
  Either way, the link stops working for that player; a group link keeps
  working for the other members.
- A link doesn't work once the lineup has locked, or if the player is the
  host, is banned, or has already joined (as a contestant or on the waitlist).
- Wherever group chats can be invited (the host-a-tournament form, the lobby,
  and the 🏆 Invite button in a group chat), a group whose members are all
  already invited is greyed out: each member is invited on their own, is in
  another group already chosen (such as a different group chat with the same
  members), is already listed in the tournament, or is the host or cohost.
  Clicking it invites nobody and shows "All members of this group have been
  invited."
