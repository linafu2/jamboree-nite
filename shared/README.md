# GameNite shared

`shared` holds the TypeScript types and validation schemas that the `client`
and `server` both use, so the two cannot disagree about the shape of a
request, a response, or a socket message. It has no behavior of its own beyond
validation and a few small pure helpers. Everything is re-exported from
`src/index.ts`, and the other workspaces import it as `@gamenite/shared`.

Many request types are [zod](https://zod.dev) schemas with the TypeScript type
derived from them (`type X = z.infer<typeof zX>`). The server uses the schema
to reject a malformed request, and the client uses the type to build one.

## Sprint 2 features

Each feature's types live in one file, so a reader can start from the file
named for the feature.

| Feature                                  | Files                                            | What they define                                                                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Profile (3.1, 3.2)                       | `profile.types.ts`                               | `ProfileInfo` (what a profile page shows), `ProfileDetails`, `ProfileCustomization`, the profile update schema, and the rules for bios, avatar links and themes                                              |
| Activity recording (3.3)                 | `activity.types.ts`                              | `ActivityInfo`, one finished game as one player sees it: outcome, metrics, opponents, start and finish time                                                                                                  |
| Statistics (3.4)                         | `statistics.types.ts`                            | `OutcomeCounts` and `StatisticsInfo` (totals, per-game totals, win streaks, XP)                                                                                                                              |
| XP and levels                            | `xp.catalog.ts`, `xp.types.ts`                   | The XP every action gives (`gameXp`, `achievementXpTable`, `tournamentXp`) and `levelFromXp`, which turns total XP into a level and progress to the next one                                                 |
| Achievements (3.6)                       | `achievement.types.ts`, `achievement.catalog.ts` | The shape of an achievement, its condition and reward, a player's progress toward it, and the catalog of six achievements                                                                                    |
| Activity history (3.5)                   | `activity.types.ts`                              | `ActivityHistoryQuery` (filters, sorting, paging) and `ActivityHistoryPage`                                                                                                                                  |
| Charts and period comparison (3.5)       | `statistics.types.ts`                            | `TrendQuery` and `StatisticTrend` (a statistic over time), `ComparisonQuery` and `PeriodComparison` (two periods side by side), `ActivityMetricsInfo` (one activity's results next to the player's averages) |
| Chat and messages (3.8)                  | `chat.types.ts`, `message.types.ts`              | `ChatInfo`, `MessageInfo`, and the payloads for live chat events, including the read update                                                                                                                  |
| Group chats and conversation list (3.10) | `conversation.types.ts`                          | `ConversationSummary` (one row of the chat list, with its unread count) and the create, add, remove and leave requests                                                                                       |
| Live events                              | `socket.types.ts`                                | The Socket.io events in each direction, including `chatRead`, `chatReadUpdate`, `userSubscribe` and `conversationUpdated`                                                                                    |

### Profile rules

These rules are enforced by the server, and the client reuses them to warn the
user before they submit.

- A bio is at most `MAX_BIO_LENGTH` (300) characters, counted the way a person
  sees them, so an emoji counts once (`bioLength`). `normalizeBio` removes
  surrounding whitespace, control characters, and characters that hide or
  reverse text.
- An avatar link is an `http://` or `https://` URL of at most
  `MAX_AVATAR_URL_LENGTH` (2048) characters, with no username or password in
  it.
- The theme is one of `PROFILE_THEMES` (`neon`, `kawaii`, `sketchbook`,
  `arcade`, `cottagecore`, `academia`). Each is a whole aesthetic, not only a
  set of colors. The banner is one of `PROFILE_BANNERS` (`stars`, `waves`,
  `pines`, `dunes`, `synthwave`, `clouds`). Decorations are chosen from
  `PROFILE_DECORATIONS` (`confetti`, `sparkles`, `snowfall`, `bubbles`,
  `hearts`, `petals`): a repeated one counts once, and at most
  `MAX_PROFILE_DECORATIONS` (2) can be chosen. Each decoration is the reward
  of exactly one achievement (`reward.decoration` in the catalog), so it has
  to be unlocked before it can be shown. `appearance.catalog.ts` gives each
  option the name and description shown in the picker.
- `zProfileUpdateRequest` is a strict object, so any field besides `bio`,
  `avatar`, `theme`, `banner`, and `decorations` is rejected.
  `describeProfileUpdateError` turns a validation failure into the message
  shown to the user.
- A display name belongs to `SafeUserInfo` (`user.types.ts`), not to the
  profile.

### Achievements

An achievement is a definition (id, name, description, icon, a condition, and
an optional reward) plus a per-player progress record.

- A condition is a `metric`, an optional `game`, and a `target` of at least 1.
- The metrics are of two kinds. `played`, `wins`, `losses`, `draws` and
  `bestWinStreak` are calculated from a player's activities. `friends`,
  `tournamentWins` and `themeChanges` are reported by the feature they belong
  to.
- The catalog in `achievement.catalog.ts` is code, not data. Ids are stable
  and never reused. Adding an achievement means adding one definition there,
  and its XP in `achievementXpTable` (`xp.catalog.spec.ts` fails without it).
  `achievement.catalog.spec.ts` checks that the ids are unique and every
  definition is valid.
- `zShowcase` checks the achievements chosen for the showcase: each must be in
  the catalog, a repeated one counts once, the order is kept, and at most
  `MAX_SHOWCASED_ACHIEVEMENTS` (3) are allowed. Whether they are unlocked is
  checked by the server.
- `EligibleCustomization` lists the titles, badges, showcase items and
  decorations a player has unlocked. An achievement's `reward` can give a
  `title`, a `badge`, and a `decoration`.

### Statistics and charts

- A statistic you can chart (`TREND_STATISTICS`) is `played`, `wins`,
  `losses`, `draws`, or `winRate`. Points are grouped by `day` or `week`
  (`TIME_BUCKETS`). Days and weeks are in UTC, and a week starts on Monday.
- A trend never has more than `MAX_TREND_BUCKETS` (120) points, so a request
  cannot ask for an enormous chart.
- `zTrendQuery` and `zComparisonQuery` check the query string. Times must be
  ISO date-times ending in `Z`, `from` must be before `to`, and each compared
  period must end after it starts. A boolean such as `cumulative` is the text
  `true` or `false`.
- History queries accept a `game`, an `outcome`, an `opponent`, a `from` and
  `to` date, a `sort` (`date`, `game`, or `outcome`), an `order`, a `page`,
  and a `pageSize` of at most `MAX_HISTORY_PAGE_SIZE` (50).

### Chats and groups

- A message is plain text with its sender and the time it was sent.
- A chat list row (`ConversationSummary`) says whether the conversation is
  `direct` or a `group`, its title, who else is in it, its latest message, how
  many messages the player has not read, and whether the player owns the
  group.
- A group name is 1 to 50 characters after trimming, and a new group needs at
  least one other member (`zCreateGroupRequest`).

## Sprint 3 features

| Feature                | Files                                            | What they define                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Online status          | `presence.types.ts`                              | `PresenceInfo` (a player's `username`, whether they are `connected`, and when they were `lastActiveAt`), `IDLE_AFTER_MS` (5 minutes), and `presenceStatus`, which turns a presence into `online`, `idle` or `offline` |
| Titles and badges      | `profile.types.ts`                               | `zTitle` and `zBadges`: a title or badge must be one that an achievement rewards, badges have no repeats, and there are at most `MAX_PROFILE_BADGES` (3). The profile update schema uses them                         |
| Achievement collection | `achievement.types.ts`, `achievement.catalog.ts` | Nothing new: the page shows the existing `AchievementStatus` list (definition and progress). `rewardText` and `progressUnit` live in the client, `client/src/util/achievementFormat.ts`                               |
| XP and levels          | `xp.catalog.ts`, `xp.types.ts`                   | Described under Sprint 2 above                                                                                                                                                                                        |
| Live events            | `socket.types.ts`                                | The `presenceActive` and `presenceLeave` events a page sends, each carrying only the user's credentials                                                                                                               |

`presenceStatus` is a pure function of the presence and the current time, so
the client and the server work out "online" the same way, and the 5-minute
limit is in one place. A player who is connected but has never been active
counts as idle, and a player with no pages open is offline however recently
they were active.

## Tests

Tests sit next to the code, as `*.spec.ts`, and run with Vitest:

- `achievement.catalog.spec.ts` checks the catalog.
- `profile.types.spec.ts` and `profileValidation.types.spec.ts` check the
  profile update schema.
- `activityHistory.types.spec.ts` checks the history query.
- `chart.types.spec.ts` checks the trend and comparison queries.
- `conversation.types.spec.ts` checks the group requests.
- `friends.types.spec.ts` checks the friend requests.
- `presence.types.spec.ts` checks the online, idle and offline thresholds.
- `profileCustomization.types.spec.ts` checks the title and badge rules,
  including the limit of three badges.
- `xp.catalog.spec.ts` and `xp.types.spec.ts` check the XP amounts and the
  level curve.

Run them from the repository root with `npm run test -w shared`.
