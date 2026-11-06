The individual and team project for this class are designed to mirror the
experiences of a software engineer joining a new development team: you will be
“onboarded” to our codebase, make several individual contributions, and then
form a team to propose, develop and implement new features. The codebase that
we'll be developing is GameNite, a website that answers the question "what if
Twitch, but for correspondence chess?"

You will get an opportunity to work with the starter code which provides basic
skeleton for the app and then additional features will be proposed and
implemented by you! All implementation will take place in the TypeScript
programming language, using React for the user interface.

Read the complete assignment specification
[here](https://neu-se.github.io/CS4530-Fall-2026/activities/continuous-deployment)

## Getting Started

Run `npm install` in the root directory to install all dependencies for the
`client`, `server`, and `shared` folders.

### Working on the application

While you're working on the application, it's useful to run it in "development
mode" locally. Development mode watches files for changes and updates the
application when changes happen.

To run gamenite locally in development mode, do one of the following:

1. Run `npm run dev` in the top-level directory
2. Open two terminal windows
   - In the first, navigate to the `server` directory and run `npm run dev`
   - In the second, navigate to the `client` directory and also run
     `npm run dev`

The second terminal window, the one in the `client` directory, shows a URL
that you should go to to preview the application, probably
<http://localhost:4530/>. You can use the default username/password
combinations user0/pwd0000, user1/pwd1111, user2/pwd2222, and user3/pwd3333 to
log in.

### Checking the application

Checks can be run on every part of the application at once by running the
following commands from the repository root:

- `npm run check` - Checks all three projects with TypeScript
- `npm run lint` - Checks all three projects with ESLint
- `npm run test` - Runs Vitest tests on all three projects and end-to-end
  Playwright tests

### Building the application

If you want to deploy the application or build it in production mode, running
`npm run build -w=client` in the root of the repository will create the
production build of the client. Then, the server can be started in production
mode by running `npm start -w=server` and accessed by going to
<http://localhost:8000/>.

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

## API Routes

The server provides the following REST endpoints: requests are routed to these
endpoints in `server/src/app.ts`.

#### `/api/game`

| Endpoint  | Method | Description                           |
| --------- | ------ | ------------------------------------- |
| `/create` | POST   | Create new game                       |
| `/list`   | GET    | List all games                        |
| `/:id`    | GET    | Get information about a specific game |

#### `/api/thread`

| Endpoint       | Method | Description                       |
| -------------- | ------ | --------------------------------- |
| `/create`      | POST   | Create new forum post             |
| `/list`        | GET    | List all forum posts              |
| `/:id`         | GET    | Get information about a form post |
| `/:id/comment` | POST   | Add a comment to a forum post     |

#### `/api/user`

| Endpoint     | Method | Description                           |
| ------------ | ------ | ------------------------------------- |
| `/list`      | POST   | Get details of a list of users        |
| `/login`     | POST   | Validate username/password entry      |
| `/signup`    | POST   | Create a new user                     |
| `/:username` | POST   | Update user's displayname or password |
| `/:username` | GET    | Get information about a user          |

#### `/api/tournament`
| Endpoint         | Method | Description                                    |
| ---------------- | ------ | ---------------------------------------------- |
| `/create`        | POST   | Create new tournament                          |
| `/:id`           | GET    | Get information about a specific tournament    |
| `/list`          | GET    | List all games                                 |
| `/invite/create` | POST   | Create invite link for user or group           |

### Websockets

The Socket.io API for event-driven communication between clients and the
server is detailed in `shared/src/socket.types.ts`.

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
  filtered without touching anyone else's.
- **`Activity` is the source of truth; `Statistics` is a summary.** Stats can
  be rebuilt by replaying a user's activities in `completedAt` order. Whether
  to update the summary incrementally or compute it on demand is still open
  (tasks 10 and 11); either works with these models.
- **Levels are not stored.** Only `xp` is, so level thresholds can change
  without a migration.
- **The achievement catalog is code, not data.** `AchievementDefinition`s are
  written in the codebase (task 21); only each player's `AchievementProgress`
  is stored. Conditions are a `metric` (`played`, `wins`, `losses`, `draws`,
  `bestWinStreak`), an optional `game`, and a `target`, so new achievements
  need no new code.
- **Achievements unlock once.** `unlockedAt` is set the first time progress
  reaches the target and is never cleared, even if progress is recalculated.

### Tournament models

These models back tournaments. The types for the client and server are in
`shared/src/tournament.types.ts`.

```mermaid
erDiagram
    Tournament {
        string tournamentId "key"
        string description ""
        string rules ""
        userId createdBy ""
        Date createdAt ""
        userId host ""
        userId coHost "can be null"
        Participant[] participants "user and ParticipantStatus"
        boolean roundRobin ""
        boolean bracket ""
        string[] bannedWords ""
        number bannedWordLimit "can be null"
        number roundCount "can be null"
        Date editedAt "can be null"
        Date date "when the tournament is hosted"
    }
    Tournament ||--|| User: "Tournament.createdBy"
    Tournament ||--|| User: "Tournament.host"
    Tournament |o--o| User: "Tournament.coHost"
    Tournament ||--o{ User: "Tournament.participants"

    ParticipantStatus {
        enum status "invited, accepted, banned, or waitlist"
    }
    Tournament ||--o{ ParticipantStatus: "Tournament.participants"

    TournamentRounds {
        number fullRoundRobinRounds "every contestant plays every other"
        number partialRoundRobins "partial round rotations"
        number normalRounds "one contestant progresses"
        number[] brackets "contestants progressing per bracket round; defaults to []"
    }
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
- On a turn, the server rolls a 10-sided dice and moves the player 1-10 spaces
  clockwise. Blue spaces award 3 coins. Red spaces remove 3 coins, down to a
  minimum of 0.
- The first star is at space 6. Landing on a star space lets a player with at
  least 20 coins spend 20 coins for one star. After purchase, the star moves
  through spaces 12, 18, 24, then repeats. Declining leaves it in place.
- After each round, including the last, play one randomly selected minigame:
  digging (10-second click contest), fishing (three casts each), or lumber
  tumble (five lane-dodge waves). Winner gets 10 coins.
- Player with most stars wins. Most coins breaks a star tie. A tie on both is
  a shared win.

Initial board spaces, indexed from 0 (`B` = +3 coins, `R` = -3 coins, `*` =
star):

```text
B B R B B * B R B B B * R B B B R * B B R B B *
```

#### Screens

- **Lobby:** Invite link, host, four player seats, character choices, round
  selector, and an AI bot selector (0-3 bots). The host-only start button is
  enabled when human and bot seats together fill all four places.
- **Board:** Board is the main visual. Show round and active turn at the top,
  roll and star purchase controls in middle, and all four characters'
  coin/star totals in a persistent bottom strip.
- **Minigame/Results:** Use an interaction view with a timer and four scores.
  Show awards, then continue to the next round or final standings.

### Jamboree Tournament

#### Rules

- Built on top of the Jamboree Board Game: tournament matches are Jamboree
  games, played between the tournament's accepted participants.
- Any logged-in player can host a tournament, and can optionally add one
  cohost. The host and cohost share organizing powers, such as making invite
  links; the host can't be the cohost or invite themself.
- The host sets the tournament's date and time (with a time zone), which must
  be in the future. Once that time arrives, invite links stop working.
- The host sets the format: round robin (every player plays every other in the
  first half), bracket (the top two players progress each round in the second
  half), or both, and a number of rounds from 1 to 10.
- Capacity is the most players who can be accepted, from 2 to 100. Players who
  join after that are put on the waitlist.
- The host can list banned words for tournament chat, with a limit from 1 to
  1000 uses. If kick out is turned on, a limit is required, and a player who
  reaches it is banned from the tournament.
- Each participant has a status: `invited`, `accepted`, `waitlist`, or
  `banned`.

#### Invite Links

- The host or cohost makes an invite link, `/tournament/invite/:inviteId`, for
  either one player (shared in an individual chat) or a group chat.
- A link for one player only works for that player. A group link works for
  whoever is a member of the group chat when the link is used, so players who
  join the chat later can use it and players who left cannot.
- Using a link accepts the player if there is room and waitlists them
  otherwise. Either way, the link stops working for that player; a group link
  keeps working for the other members.
- A link doesn't work if the tournament has started, if the player is the
  host, is banned, or has already joined (accepted or waitlisted).
