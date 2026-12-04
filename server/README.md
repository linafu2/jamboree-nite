# GameNite server

The server is an [Express](https://expressjs.com) REST API with a
[Socket.io](https://socket.io) server for live updates. It owns the rules and
the data: the client never decides who won a game, which achievements are
unlocked, or who may read a chat. Types shared with the client are in
`../shared`.

```text
src/
  app.ts            Routes and socket events
  server.ts         Starts the server, chooses the database, seeds it once
  initRepository.ts Example data (users, matches, friends, ...)
  models.ts         The records stored in the database
  repository.ts     One typed repository per record kind
  controllers/      Read the request, check the user, call a service, reply
  services/         The logic; no HTTP in here
  games/            The rules of each game
  realtime.ts       Lets REST controllers push live socket updates
tests/              Vitest tests (supertest for the API)
```

Controllers stay thin: they validate the request with a `shared` schema, check
the credentials, and call a service. The services hold the logic and are what
most of the tests exercise.

## Running the server

```bash
npm run dev -w server    # watches files; http://localhost:8000
npm start -w server      # production mode (MODE=production), also serves client/dist
npm run test -w server   # Vitest with coverage
```

| Environment variable | Meaning                                                                         |
| -------------------- | ------------------------------------------------------------------------------- |
| `MONGO_STR`          | MongoDB connection string. Without it, data lives in memory and resets on exit. |
| `MONGO_DB_NAME`      | Database to use inside that MongoDB. Defaults to `GameNite`.                    |
| `PORT`               | Port to listen on. Defaults to `8000`.                                          |
| `MODE`               | `production` serves the built client from `client/dist`.                        |

Variables can be set in `server/.env`. See the root README for how the server
is deployed.

**The database is seeded only once.** The first start writes an
`is_initialized` marker and loads the example data. A later start, even with
newer example data in the code, does not seed again. To get a fresh seeded
database, point `MONGO_DB_NAME` at a name that has never been used. On every
start the server also adds activities for finished games that were not
recorded (see below).

## Sprint 2 features

### Activity recording and statistics (3.3, 3.4)

A finished game becomes one **activity** per player, keyed `gameId:userId`.
Writing the same activity twice replaces it, so nothing is double counted.

- `game.service.ts`: when a move finishes a game, `updateGame` saves the game
  with a `completedAt` time and then calls `recordFinishedGame`. The game's
  own logic reports `results`, a win, loss or draw for each player, plus
  metrics. Nim and Number Guesser report results; Jamboree does not yet, so
  its games are not recorded. Every activity gets a `durationSeconds` metric,
  and Number Guesser adds `offBy`.
- **Recording cannot lose a game.** If writing the activities fails, the move
  still counts, the error is logged, and `recordUnrecordedGames` adds the
  missing activities the next time the server starts. It only looks at games
  with a `completedAt`, so the example games are left alone.
- `activity.service.ts` stores and reads activities.
- `statistics.service.ts` calculates statistics (totals, totals per game,
  current and best win streak, XP) by replaying a player's activities in the
  order they finished. They are calculated each time a profile is requested
  and never stored, so they cannot drift out of date.

### Achievements (3.6)

- The six achievements are defined in `shared/src/achievement.catalog.ts`.
- `achievement.service.ts` calculates progress. Progress for `played`, `wins`,
  `losses`, `draws` and `bestWinStreak` comes from the player's activities.
  Progress for `friends`, `tournamentWins` and `themeChanges` is reported by
  the feature that owns it (accepting a friend request, changing a theme) and
  stored.
- An achievement unlocks the first time progress reaches its target.
  `unlockedAt` is then fixed and is not cleared if progress later drops.
- `customization.service.ts` works out the titles, badges, showcase items and
  decorations an unlocked achievement allows (`eligible`), and the profile
  never reports a customization outside of that list. Themes and banners are
  not in it, because they are open to everyone.

### XP and levels

Players earn **XP** for what they do, and levels come from their total XP.

- **The amounts** are in one file, `shared/src/xp.catalog.ts`:

  | What                                         | XP                                 |
  | -------------------------------------------- | ---------------------------------- |
  | Finish a game: win / draw / loss             | 50 / 30 / 20                       |
  | Unlock an achievement (`achievementXpTable`) | 50 to 250, each has its own amount |
  | Win a tournament                             | 300                                |
  | Take part in a tournament, not winning       | 75                                 |

  Every achievement has to have an amount there (a shared test checks it), so
  adding an achievement means choosing what it is worth.

- **The curve** is a pure function in `shared/src/xp.types.ts`. `levelFromXp`
  gives the level, the XP earned into it, the XP the level takes, and the XP
  left to the next one. Level 1 to 2 takes 100 XP and each level takes 25 more
  than the one before (125, 150, ...), so level 2 starts at 100 XP, level 3 at
  225 and level 6 at 750. Levels are never stored, so changing the constants
  changes everyone's level together.
- **Awards are stored** as one record per player per thing in the `xpAward`
  repo, keyed `source:sourceId:userId` (`xp.service.ts`). The key is why
  nothing is paid twice: awarding the same game, achievement or tournament to
  a player again finds the record and changes nothing, and an earlier award
  keeps its amount even if the catalog changes. A player's XP is the total of
  their records, so it can be rebuilt from the games, achievements and
  tournaments that gave it.
- **Where awards are made**, reusing the places that already record things:
  - `recordFinishedGame` (`game.service.ts`) awards each player for the
    finished game, then for any achievement it unlocked. So games recorded
    late by `recordUnrecordedGames` are awarded too.
  - `recordAchievementProgress` (`achievement.service.ts`) awards when an
    achievement that another feature reports (friends, tournament wins, theme
    changes) unlocks. Achievements from statistics are awarded by
    `awardUnlockedAchievementXp` (`xpSync.service.ts`), which finds the ones a
    player has unlocked.
  - `completeScheduledRound` (`tournamentRound.service.ts`) awards when the
    last round finishes: the winner the win amount, and every other player who
    held a slot at the end the participation amount. AI bots earn nothing.
    Nothing is awarded for the tournament if awarding fails; the result is
    still saved.
  - `awardAllMissingXp` runs when the server starts and when the example data
    is reset. It awards anything a player is owed for games and achievements
    that was not awarded yet, which is how players who were already playing
    before XP existed get theirs, and it is safe to run any number of times.
- **The profile API** returns `level` (a `LevelInfo`: `xp`, `level`,
  `xpIntoLevel`, `xpForNextLevel`, `xpToNextLevel` and `progress`) and sets
  `statistics.xp` to the same total. A player with no XP is level 1 with
  `xp: 0` and `progress: 0`.
- Not done yet: nothing records `tournamentWins` for the Winner achievement,
  so winning a tournament gives the tournament's XP but does not unlock Winner
  (and its XP) until that feature calls `incrementAchievementProgress`.

### Profile and validation (3.1, 3.2)

- `profile.service.ts` builds the profile page: details, statistics, level and
  XP, achievements, the five most recent activities, and `eligible`.
- Profile updates are validated before anything is saved, and a rejected
  update saves nothing. The rules are in the root README and in
  `shared/README.md`. Changes to one user's profile are applied one at a time
  so that two saves at once keep both.
- A profile's appearance is its theme, banner, and decorations. Saving
  replaces the whole list of decorations, keeps what is not mentioned, and
  removes the banner or theme when given `null`. Themes and banners are open
  to every player, but a decoration has to be unlocked: the controller refuses
  a locked one with a 400 that names the achievement (`findLockedDecoration`),
  and the profile page never shows a saved one that is not unlocked. Only a
  theme change counts toward the Customizer achievement.
- The achievement showcase is a list of achievement ids, saved in order, that
  replaces the old one. The controller refuses an achievement that is not
  unlocked with a 400 that names it (`findLockedShowcase`), and the profile
  page never shows a saved one that is not unlocked. Changing it does not
  count toward Customizer.
- Display names are changed through `/api/user/:username`.

### Activity history, detail view, and charts (3.5)

- `history.service.ts` filters, sorts and pages a player's activities for the
  history page. A page past the end returns the last page.
- `chart.service.ts` calculates the data behind the charts:
  - `computeTrend`: a statistic over time. There is one point for every day or
    week in the range, including those with no games, so gaps in play show as
    gaps. A win rate is `null` where nothing was played. A trend never has
    more than 120 points.
  - `comparePeriods`: two periods side by side, with the change from A to B.
    The periods may overlap and may have different lengths.
  - `describeActivityMetrics`: one activity's metrics next to the player's
    average for the same game.
- All days and weeks are in UTC. A week starts on Monday.

### Chat, messages, and read status (3.8)

- A message is stored with its sender and its creation time
  (`message.service.ts`). `chat.service.ts` adds it to its chat and decides
  who may use a chat. Game chats are open to everyone; a private chat is only
  for its members, and the two members of a direct chat must still be friends.
- Live chat uses Socket.io: `chatJoin`, `chatLeave` and `chatSendMessage` from
  the client, and `chatJoined`, `chatNewMessage`, `chatUserJoined` and
  `chatUserLeft` back. See `shared/src/socket.types.ts`.
- **Read status.** Each member of a private chat has a read count: how many of
  the chat's messages they have read. The client sends `chatRead` when it
  opens a chat; the server saves the count and sends `chatReadUpdate` to the
  chat's members, so the sender sees "Read" without a refresh. A
  conversation's unread number is the number of messages in it minus the
  player's read count. The chat list shows conversations by their latest
  message, newest first. A direct conversation with no messages yet is not
  listed; a group always is.
- A player sends `userSubscribe` to be told, with `conversationUpdated`, when
  their chat list changes (a new message, or being added to or removed from a
  group) (`realtime.ts`).

### Group chats (3.10)

`conversation.service.ts` and `group.controller.ts`:

- Any player can create a group with a name and at least one other player. The
  creator is the owner. A group needs at least two members.
- Only the owner can add or remove members. The owner cannot remove themself;
  they leave instead. A member added later starts with the existing messages
  marked as read.
- A member can leave. If the owner leaves, the next member becomes the owner.
  If the last member leaves, the group is deleted.
- A removed or departed member stops receiving the group's messages straight
  away.

### Message times and time zones (3.9)

The server stores every message time as a UTC time. It does not choose a time
zone for anyone. The client shows each time in the viewer's own time zone (see
`client/README.md`), so the same message reads differently for two players in
two places. Statistics, charts and history filters are the exception and use
UTC days, so every viewer sees the same buckets.

## API routes added in Sprint 2

The earlier routes are listed in the root README.

| Route                                   | Method | What it does                                                               |
| --------------------------------------- | ------ | -------------------------------------------------------------------------- |
| `/api/profile/:username/trend`          | GET    | A statistic over time, for the line chart                                  |
| `/api/profile/:username/compare`        | GET    | Two periods compared                                                       |
| `/api/profile/:username/activities`     | GET    | A player's most recent activities (up to 100)                              |
| `/api/profile/:username/activities/:id` | GET    | One activity's metrics next to the player's averages                       |
| `/api/profile/:username/history`        | GET    | One page of the activity history                                           |
| `/api/friend/chat`                      | POST   | Open the direct chat with a friend, and how much of it the friend has read |
| `/api/friend/chats`                     | POST   | The player's conversations, direct and group                               |
| `/api/group/create`                     | POST   | Create a group chat                                                        |
| `/api/group/add`                        | POST   | The owner adds a member                                                    |
| `/api/group/remove`                     | POST   | The owner removes a member                                                 |
| `/api/group/leave`                      | POST   | Leave a group                                                              |

A request that is not shaped correctly gets 400, wrong credentials get 403,
and an unknown username or user gets 404.

## Sprint 3 features

Sprint 3 added online status, server checks for the title and badge a player
chooses, and XP and levels (described above, under "XP and levels"). The
achievement collection page needs nothing new from the server: it reads the
`achievements` the profile route already returns.

### Online status

Online status tells friends and chat members who is around. The server decides
it, from two things it keeps for every player:

- **Which pages are connected.** `services/presence.service.ts` keeps, in
  memory, which sockets belong to which player. A client sends
  `presenceActive` (handled by `socketActive` in
  `controllers/presence.controller.ts`) when a page opens, reconnects, becomes
  visible, and while it is used, and `presenceLeave` when the player logs out.
  The socket's own `disconnect` (in `app.ts`) also removes it. A player is
  **connected** while at least one of their sockets is, so having two tabs
  open and closing one keeps them connected. A socket that is reused by
  someone else after a log out is moved to the new player.
- **When they were last active.** Each `presenceActive` stores the time in the
  `presence` collection (`PresenceRepo`, a `PresenceRecord` with
  `lastActiveAt`), so "last online" survives a restart. Connected pages are
  not stored, because they cannot outlive the server.

`getPresence` combines the two into a `PresenceInfo` (`username`, `connected`,
`lastActiveAt`). The server does not say "online" or "inactive" itself:
`presenceStatus` in `shared/src/presence.types.ts` does that from the time, so
the server and client agree (online: connected and active in the last 5
minutes; inactive: connected but longer than that; offline: not connected).

Two routes return presence, both `POST` with the signed-in user's credentials:

- `getFriendPresence` returns one entry for each **accepted** friend. A
  pending request does not show presence.
- `getChatPresence` returns one entry for each person the player shares a
  direct or group chat with, once, even if they share several chats. This
  includes group members who are not friends.

A malformed request gets 400 and wrong credentials get 403, like the other
routes. A bad socket message is logged and ignored.

### Titles and badges

Titles and badges are rewards of achievements (`reward.title` and
`reward.badge` in the catalog), and what a player may choose comes from
`customization.service.ts` ("eligible" items), as for decorations and the
showcase. `profile.controller.ts` checks this when a profile is saved, after
the `shared` schema has checked that the title or badge exists at all and that
there are at most `MAX_PROFILE_BADGES` (3), without repeats:

- `findLockedTitle` returns the title if the player has not unlocked the
  achievement that rewards it, and the update is rejected with 400 and a
  message naming the achievement ("The Winner title is locked. Unlock it with
  the Winner achievement.").
- `findLockedBadge` does the same for badges.
- A `null` title removes the title, and an empty `badges` list removes the
  badges. Leaving them out leaves them as they were.

This check is on the server so that the form's disabled options are not the
only protection: a request that skips the form is refused as well.

## API routes added in Sprint 3

| Route                        | Method | What it does                                                           |
| ---------------------------- | ------ | ---------------------------------------------------------------------- |
| `/api/friend/presence`       | POST   | The presence of each of the player's friends                           |
| `/api/friend/chats/presence` | POST   | The presence of everyone the player shares a direct or group chat with |

The socket events `presenceActive` and `presenceLeave` are listed in
`shared/src/socket.types.ts`. `/api/profile/:username` (POST) now also accepts
a `title` and `badges`.

## Tests

| Area                    | Tests                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activity recording      | `service/activityRecording.spec.ts`                                                                                                               |
| Statistics              | `service/statistics.service.spec.ts`                                                                                                              |
| Achievements            | `service/achievement.service.spec.ts`, `service/customization.service.spec.ts`                                                                    |
| XP and levels           | `service/xp.service.spec.ts`, `xp.api.spec.ts` (and `shared/src/xp.*.spec.ts` for the amounts and the curve)                                      |
| One game updates it all | `service/matchIntegration.spec.ts` plays real games and checks statistics, achievements and eligible items together                               |
| Profile and validation  | `profile.api.spec.ts`, `profileValidation.api.spec.ts`, `service/profile.service.spec.ts`                                                         |
| History                 | `history.api.spec.ts`, `service/history.service.spec.ts`                                                                                          |
| Charts                  | `chart.api.spec.ts`, `service/chart.service.spec.ts`, `service/chartEdgeCases.spec.ts`, `service/chartIntegration.spec.ts`, `chartFormat.spec.ts` |
| Chat and messages       | `chat.api.spec.ts`, `chat.controller.spec.ts`, `service/chat.service.spec.ts`                                                                     |
| Group chats             | `group.api.spec.ts`, `service/group.service.spec.ts`, `service/conversation.service.spec.ts`                                                      |
| Time formatting         | `formatTime.spec.ts`                                                                                                                              |
| Online status           | `presence.api.spec.ts`, `presence.sockets.spec.ts`, `service/presence.service.spec.ts` (and `shared/src/presence.types.spec.ts` for the status)   |
| Collection page wording | `achievementFormat.spec.ts`                                                                                                                       |
| Titles and badges       | `service/customization.service.spec.ts`, `profile.api.spec.ts`                                                                                    |

The tests reset the database to the example data before each test, so they do
not depend on each other.

## Known limitations

- Jamboree games and tournaments do not produce activities yet, so they do not
  count toward statistics or achievements.
- Display names are not checked for uniqueness when they are changed.
- Read status is a count per member, so the server does not record when a
  message was delivered or read.
- Which pages are connected is kept in memory, so with more than one server
  process each would only know about its own sockets. GameNite runs one. After
  a restart every player is offline until their page reconnects, which it does
  on its own.
- Presence is only recomputed when asked, so a friend's status changes on the
  next reload of the client (every 30 seconds), not instantly.
