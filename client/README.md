# GameNite client

The client is a [React](https://react.dev) single-page app built with
[Vite](https://vite.dev). It shows what the server decides and sends the
player's actions back; it does not decide results itself. It talks to the
server over REST (`src/services/`) and Socket.io (`src/hooks/useSockets*`).
Types come from `../shared`.

```text
src/
  App.tsx        Routes
  pages/         One component per route
  components/    Pieces that pages are built from (each has its own CSS)
  hooks/         Loading data, sockets, and form state
  services/      One file of REST calls per area
  games/         The screen for each game
  util/          Formatting helpers and constants
tests/e2e/       Playwright tests that drive a real browser
```

## Running the client

```bash
npm run dev -w client      # http://localhost:4530, proxies /api and sockets to :8000
npm run build -w client    # production build in client/dist
npm run test -w client     # Playwright end-to-end tests
```

The end-to-end tests start the client and the server themselves, or reuse them
if they are already running. Log in with `user0`/`pwd0000` through
`user5`/`pwd5555`.

## Sprint 2 routes

| Route                           | Page              | Feature                                  |
| ------------------------------- | ----------------- | ---------------------------------------- |
| `/profile/:username`            | `Profile`         | Profile overview (3.1)                   |
| `/profile/:username/edit`       | `EditProfile`     | Edit profile (3.2)                       |
| `/profile/:username/statistics` | `Statistics`      | Charts and comparisons (3.5)             |
| `/profile/:username/history`    | `ActivityHistory` | Full activity history with filters (3.5) |
| `/chats`                        | `Chats`           | The chat list (3.8)                      |
| `/chats/:username`              | `Chats`           | A direct chat with a friend (3.8)        |
| `/chats/new-group`              | `Chats`           | Create a group chat (3.10)               |
| `/chats/group/:chatId`          | `Chats`           | An open group chat (3.10)                |

Sprint 3 adds one route:

| Route                             | Page                    | Feature                                    |
| --------------------------------- | ----------------------- | ------------------------------------------ |
| `/profile/:username/achievements` | `AchievementCollection` | The full achievement collection (Sprint 3) |

## Sprint 2 features

### Profile overview (3.1)

`Profile.tsx` loads one profile (`useProfile`) and lays it out in sections,
each of which has an empty state for a player with no activity:

- `ProfileHeader`: avatar, display name, bio and join date. Only the signed-in
  user sees the **Edit Profile** button, on their own profile.
- `LevelSummary`: the player's level and total XP as two tiles, and a progress
  bar toward the next level with "190 / 200 XP · 10 XP to level 6". The bar is
  a native `<progress>` with the label "Progress to level 6" and a text value,
  so screen readers read it. A player with no XP sees level 1, an empty bar
  and "No XP yet. Finish a game to earn your first XP." The data comes from
  the profile's `level` (see "XP and levels" in `server/README.md` for how XP
  is earned and the curve).
- `StatisticsSummary`: overall and per-game wins, losses and draws, the win
  rate, and the best win streak, with a link to the charts page.
- `AchievementSummary`: every achievement with a progress bar toward it and an
  **Unlocked** tag on the ones that are done, such as "2 of 6 unlocked".
- `RecentActivityList` and `ActivityItem`: the five most recent games, with
  the outcome, the game, linked opponents, and how long ago it finished (hover
  for the exact date), and a link to the full history.

Between the header and the statistics, `AchievementShowcase` shows the
achievements the player chose to feature, as tiles in the order they chose,
each with its icon, description, and when it was unlocked. It shows nothing if
the player has not chosen any.

The profile page picks up the player's chosen theme (`neon`, `kawaii`,
`sketchbook`, `arcade`, `cottagecore`, or `academia`) through a
`data-profile-theme` attribute and the CSS in `components/ProfileThemes.css`.
`LevelSummary` is made from the cards, text and progress bar that every theme
already styles, so it needs no theme of its own and follows each theme's
colors and fonts. `ProfileHeader` also draws the chosen banner as a strip
across the top, and the chosen decorations over the header. A banner or
decoration that this version of the app does not know is left out rather than
breaking the page.

### Edit profile (3.2)

`EditProfile.tsx`, `EditProfileForm.tsx` and `useEditProfileForm.ts` edit a
**draft**: a preview shows the chosen theme, banner, and decorations and lists
the pending changes, and nothing is saved until the form is submitted.
**Discard** resets the draft. The form applies the same limits as the server
(a bio of at most 300 characters) and shows the server's error if it rejects
an update. Changing the display name or password signs the user out, so they
sign in again with the new details.

The **Showcase** section (`ShowcasePicker.tsx`) lists every achievement. The
unlocked ones are checkboxes, up to three of which can be on at once. The
locked ones are disabled, with a padlock and what they need, including the
player's progress, such as "Locked. Complete 25 matches. (11/25)". The chosen
ones also appear in an "Order on your profile" list with buttons to move each
up or down, and the order is saved along with the choice. The preview beside
the form shows the showcase as it will look, and a different order counts as
an unsaved change.

The **Appearance** section (`AppearancePicker.tsx`) shows every option at once
as a card with a picture and a description: seven themes (Default, and six
aesthetics: **Neon**, **Kawaii**, **Sketchbook**, **Arcade**, **Cottagecore**,
and **Dark Academia**), seven banners (no banner, **Star banner**, **Waves**,
**Pines**, **Dunes**, **Synthwave**, **Clouds**), and six decorations
(**Confetti**, **Sparkles**, **Snowfall**, **Bubbles**, **Hearts**,
**Petals**). A theme's card shows a sample of it in its own font, background,
and colors. Themes and banners are radio buttons, so one can be chosen at a
time. Decorations are checkboxes, with at most two on at once; when two are
on, the others are disabled until one is turned off. Decorations are also
earned: one the player has not unlocked is grayed out with a padlock and says
which achievement unlocks it (for example "Locked. Unlock it with First Win:
Win 1 match."), and it can't be turned on. The group shows how many are
selected and unlocked, such as "1 of 2 selected · 3 of 6 unlocked". Each card
is one large target that can also be used from the keyboard, and the preview
beside the form changes as soon as a choice is made. The pictures on the cards
use the same styles as the real banners (`components/Appearance.css`), so what
you pick is what you get. Decorations are animated, and are drawn still when
the device asks for reduced motion.

A theme (`ProfileThemes.css`) restyles everything inside the themed part of
the page through a set of variables: the font, page background, surfaces,
borders, glow, buttons, form fields, progress bars, avatar frame, and charts.
Each theme also has a little extra of its own, such as Neon's flickering
heading, Kawaii's hearts before section headings, Sketchbook's highlighter and
crooked tiles, Arcade's blinking cursor, Cottagecore's leaf ornaments and
italic headings, and Dark Academia's gold rules and hedera leaves.

Every theme is kept readable. Text sits on a calm surface rather than on the
page pattern (the dots, ruled lines, and gingham stay in the margins), small
text is at least 14px. Sketchbook's small handwriting letters are scaled up to
a normal size. Each theme picks its own colors for win and loss labels and for
the "Unlocked" tag, so they stand out on its dark or light surfaces. A test in
the server's `appearanceStyles.spec.ts` checks that every text color in every
theme has a contrast ratio of at least 4.5 against the page, its sections, and
its cards, and that button labels are readable on their buttons.

The same readable look carries over to the pages behind the profile: the game
details page, the full activity history, and the statistics page. Their
titles, filters, and lists sit on a section surface like the profile's, the
chips that show how a statistic changed ("+1", "No change") are tinted from
the theme's win, loss, and text colors, plain buttons such as Previous and
Next use the theme's button colors (with a clear disabled state), and the dark
themes ask for dark date pickers and drop-down menus.

### The theme across the whole app

The theme a player chooses is not only for their profile. `Layout.tsx` loads
the signed-in player's theme (`useLoadedViewerTheme`) and puts it on the whole
app, so the header, the sidebar, and every page in it (Home, Games,
Tournaments, Forum, Profile, Friends, and Chats, and the pages they lead to)
use the same fonts, colors, and controls. The edit form tells the layout when
a new theme is saved (`useViewerTheme`), so the app changes the moment the
player saves. Until the theme has loaded, and for a player with no theme, the
app has its usual look. Someone else's profile still shows the theme its owner
chose, inside the viewer's own.

`AppThemes.css` holds the rules for this: the header and sidebar, and every
place where a page chose its own light or dark colors, such as white cards,
chat bubbles, tabs, tables, dialogs, and the award ceremony. They are swapped
for the theme's colors so that text is never light on light or dark on dark.
The lists of games and posts, which have fixed columns, are made wider so the
wide letters of a theme do not run into each other. Every page is held to the
same standard as a profile. Its text sits on a calm surface
(`--profile-read`), so the dots, ruled lines, and gingham of a theme stay in
the margins, and print such as times, usernames, and table headings is at
least 14px. The audit that checks this, by measuring the contrast of every
piece of text on every page in every theme, found no text below 4.5:1 outside
the Jamboree board's own icons.

The Jamboree board is a picture, with its own board, scoreboard, and minigames
drawn in light colors. So it stays on a light "table" in every theme
(`.jamboreeFrame` in `GamePanel.tsx`), with its own font and buttons, and the
theme's border around it. The rest of the game page, such as the room's name,
the player list, the chat, and the other games (Nim and Number Guesser), use
the theme like any other page. The theme's own buttons, headings, and extras
are kept off the table, so they cannot change the board's colors.

### Statistics page: charts and comparisons (3.5)

`Statistics.tsx` has three sections, each its own component.

- **Statistic over time** (`TrendChart`): a line chart of games played, wins,
  losses, draws or win rate. Choose how to group the points (day or week), one
  game or all games, how far back to look (all time, 7, 30 or 90 days), and
  whether to show a running total. A day with no games is still a point, and a
  win rate with no games leaves a gap in the line instead of dropping to 0.
- **Compare time periods** (`PeriodComparison`): "last 7 days against the 7
  before", the same for 30 days, or two custom periods chosen with date
  inputs. It shows a table of games, wins, losses, draws, win rate and average
  metrics with the change from period A to B, and paired bars.
- **Activity results** (`ActivityResults`): pick any activity and see its
  results, such as moves and duration, as bars next to the player's average
  for that game.

The drawing is done by two small components in `components/Charts.tsx`,
`LineChart` and `PairedBars`. Both are built to be explored without a mouse:
hover over, tab to, or click a point or row, and its details appear in a
readout under the chart and in the point's accessible name. The vertical axis
of a small chart uses whole numbers, a win-rate chart always runs from 0% to
100%, and each bar in a row is drawn to scale against the larger of its two
values, so rows with different units can share a chart. `util/chartFormat.ts`
turns numbers, dates and metric names into the text shown. Days and weeks are
in UTC, and the comparison table says so.

### Activity history (3.5)

`ActivityHistory.tsx` lists every activity a player has played. The list can
be filtered by game, result, opponent (part of a username or display name),
and from and to dates, and sorted by date, game or result in either order. It
loads one page at a time, with Previous and Next buttons and a line such as
"Showing 1 to 10 of 11 activities". The filters live in the URL's query
string, so a filtered view can be bookmarked or shared and the back button
works. **Clear filters** appears whenever a filter is on.

### Chats (3.8)

`Chats.tsx` has the conversation list on the left and the open conversation on
the right (the list alone on a small screen).

- `ChatPanel`, `MessageList` and `MessageCreation` show and send messages.
  Messages arrive live over a socket, with no refresh (`useSocketsForChat`).
  Enter sends and Shift+Enter starts a new line.
- A conversation with unread messages is bold and has a dot, and the **Chats**
  link in the sidebar shows the total number of unread messages. Opening a
  chat marks it as read (`useMarkChatRead`).
- Under the last message you sent in a direct chat, a small label says
  **Sent** until your friend opens the chat and then **Read**. It updates
  live.

### Group chats (3.10)

- `NewGroupForm` creates a group from a name and a choice of your friends.
- `GroupChats.tsx` is an open group: its name, a **members** button that lists
  everyone with links to their profiles, and **Leave** (with a confirmation).
  The owner also gets **Remove** beside each member and an **Add a friend**
  menu of friends who are not in the group yet.

### Message times (3.9)

`util/formatTime.ts` shows when a message was sent in the viewer's own time
zone: just the time for today ("3:42 PM"), "Yesterday, 9:05 AM", or
"MM/DD/YYYY 9:05 AM" for older ones. `TimeContext` supplies the current time
and refreshes it on a timer (`UpdatingTimeContext`), so "today" and
"yesterday" stay correct while the page is open. The messages themselves are
stored as UTC times, so two players in different time zones see the same
message at their own local times.

## Sprint 3 features

Sprint 3 added the achievement collection page, title and badge selection,
online status, levels on the profile, and a theme for the whole app. The theme
and the level are described above ("The theme across the whole app" and
`LevelSummary` under "Profile overview"); the rest are here. Why each one
exists, in a sentence: the collection shows a player everything there is to
earn, titles and badges let them show off what they earned, and online status
tells friends and chat members who is around to play or talk.

### Achievement collection

`pages/AchievementCollection.tsx` is a full page for one player's
achievements, reached from **View full collection** in `AchievementSummary` on
the profile (and **Back to profile** goes back). It shows every achievement in
the catalog, unlocked and locked, in catalog order.

- A summary bar at the top, "2 of 6 unlocked".
- Each card (`AchievementCard`) has the icon (with a padlock while locked),
  the name, **Unlocked** and the date or **Locked**, the requirement, a
  progress bar with the numbers and a percentage ("2 / 3 wins in a row ·
  67%"), and the reward, such as
  `"Winner" title, a profile badge, Bubbles decoration`. Progress never shows
  more than the target.
- **All**, **Unlocked** and **Locked** buttons (each with its count) filter
  the cards. An empty filter says why, for example "No achievements unlocked
  yet."
- The page uses the theme of the player whose collection it is.

`util/achievementFormat.ts` turns the catalog data into words: `progressUnit`
gives what a metric counts ("wins in a row", or "wins in Nim" when the
achievement counts one game) and `rewardText` lists the reward's title, badge
and decoration.

### Title and badge selection

The **Title and badges** section of the edit form (`EditProfileForm.tsx`, with
the state in `useEditProfileForm.ts`) lets a player choose what appears next
to their display name. Both are rewards for achievements, so only unlocked
ones can be picked.

- **Title** is a single choice, with **No title** to remove it. The locked
  titles are listed under the choices, along with the achievement and the
  requirement that unlock each one.
- **Badges** are a limited choice of up to three (`MAX_PROFILE_BADGES`). A
  badge looks like the icon of the achievement that rewards it. Locked badges
  are disabled and say which achievement unlocks them, and once three are
  chosen the rest cannot be added.
- Like the rest of the form, the choice is a draft: the preview beside the
  form shows the title and badges next to the name, they are listed under the
  pending changes, **Discard** puts back what was saved, and nothing is saved
  until the form is submitted. The server checks the choice again, so a locked
  title or badge is rejected even if someone sends it directly.

`ProfileHeader.tsx` shows the saved title next to the name, and the badges as
small icons with the achievement's name as a tooltip and for screen readers.

### Online status

Every signed-in page tells the server the player is here, and friends and chat
members see a colored dot for each person.

| Status   | Dot    | Label                   | When                                                       |
| -------- | ------ | ----------------------- | ---------------------------------------------------------- |
| Online   | green  | Online                  | A page is open and used in the last 5 minutes              |
| Inactive | yellow | Inactive for 12 minutes | A page is open but has not been used for 5 minutes or more |
| Offline  | red    | Last online 3 hours ago | No page is open (or "Offline" if never seen)               |

- `usePresenceActive` (called once, in `Layout.tsx`) sends a `presenceActive`
  socket message when the page opens, when the socket reconnects, when the
  player comes back to the tab, and while they use it (clicks, mouse movement,
  keys, scrolling and touches, at most once a minute, and only while the tab
  is visible). When the player logs out, it sends `presenceLeave`. A page that
  is closed or loses its connection counts as gone because the socket
  disconnects.
- `useFriendPresence` (Friends page) and `useChatPresence` (Chats page) load
  the presence of the player's friends and of everyone they share a chat with,
  and reload every 30 seconds. They keep the last statuses if a reload fails.
- `PresenceStatus.tsx` draws the dot and label. With `dotOnly` it shows just
  the dot, with the label as a tooltip and for screen readers, which is how
  the chat list does it. Times come from `TimeContext` and `useTimeSince`, so
  they keep updating.
- On the **Friends** page each friend has a dot and label. In **Chats**, each
  conversation in the list has a dot on its avatar, and an open direct chat
  shows the friend's label. An open group lists each member's status, and the
  header counts how many people are online in it, including you.

## Tests

End-to-end tests are in `tests/e2e/` and run with Playwright. Seeded users
`user0`, `user1` and `user2` have recorded games, so the profile and chart
tests can check exact numbers.

| Feature                  | Test                                                            |
| ------------------------ | --------------------------------------------------------------- |
| Profile and edit profile | `profile.e2e.spec.ts`                                           |
| Level and XP             | `level.e2e.spec.ts`                                             |
| Achievement collection   | `achievementCollection.e2e.spec.ts`                             |
| Online status            | `onlineStatus.e2e.spec.ts`                                      |
| Titles and badges        | `profileTitleBadges.e2e.spec.ts`, `titlesAndBadges.e2e.spec.ts` |
| Charts and comparisons   | `statistics.e2e.spec.ts`, `chartDetails.e2e.spec.ts`            |
| Activity history         | `history.e2e.spec.ts`                                           |
| Chat inside a game       | `chat.e2e.spec.ts`                                              |
| Message times            | `server/tests/formatTime.spec.ts`                               |

Online status is covered by `onlineStatus.e2e.spec.ts` (a friend who has the
site open, logged out, closed it, or stopped using it, and the status in chats
and the chat list), and its rules are also tested without a browser: the
status thresholds in `shared/src/presence.types.spec.ts` and the server side
in `server/tests/presence.*.spec.ts` (see `server/README.md`). The wording of
progress and rewards on the collection page is tested in
`server/tests/achievementFormat.spec.ts`.

### Coverage tests

The `cov*.e2e.spec.ts` files fill in what the feature tests above do not
reach: error pages, empty and loading states, and the less common branches of
every page, hook and component. They get there by answering API requests with
errors or stubbed data (`page.route`), by acting as a second user in a second
browser context, by injecting socket messages, and, for hooks that no page
uses in a particular way, by mounting a small probe component in the page
(`fixtures/covGames.tsx`, `fixtures/covLast.tsx`). Each area has its own
helper file that the specs share.

| Area                                                 | Specs                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile, statistics, achievements, activity          | `covProfileEdit`, `covProfileActivity`, `covProfileAchievements`, `covProfileMisc` (helpers: `covProfileHelpers.ts`)                                                                                                                            |
| Tournaments, lobbies, leaderboard                    | `covTournamentCreate`, `covTournamentEdit`, `covTournamentLobby`, `covTournamentLive`, `covTournamentBoard`, `covTournamentChat`, `covTournamentChatStates`, `covTournamentInvites`, `covTournamentExtras` (helpers: `covTournamentHelpers.ts`) |
| Login, forum, header, side bar                       | `covShellAuth`, `covShellForum` (helpers: `covShellHelpers.ts`)                                                                                                                                                                                 |
| Games                                                | `covGamesPages`, `covGamesPlay`, `covGamesSockets`, `covGamesBoard` (helpers: `covGamesUtils.ts`)                                                                                                                                               |
| Chats, friends, groups, notifications, online status | `covChat`, `covFriends`, `covGroups`, `covNotify` (helpers: `covSocketTap.ts`)                                                                                                                                                                  |
| Hooks and helpers the pages never reach on their own | `covLastHooks` (helpers: `covLastHelpers.ts`)                                                                                                                                                                                                   |

With the existing specs, the browser tests reach at least 90% of the
statements, branches, functions and lines of every file in `src/`. The server
and shared tests do the same for their workspaces (`npm run test -w server`
prints the table, and `npm run test -w shared -- --coverage` does for shared).
The client has no coverage command of its own yet.

`formatTime` needs no browser, so its test lives with the server's Vitest
tests. The chat list, read status and group chats are covered by the server's
API and service tests (see `server/README.md`), not by a browser test.

## Known limitations

- The **Sent** and **Read** label is only shown for the last message you sent
  in a direct chat. There is no separate "Delivered" state, no time for when
  it was read, and group chats do not show read status.
- A new message shows up as a bold conversation, a dot, and the unread count
  in the sidebar. Pop-up notifications (`NotificationCenter`) are only sent
  for tournament invites, not for chat messages.
- Message times follow the time zone of the browser. The app does not look up
  the player's location itself.
- There is no button for friending someone from a group's member list. Group
  members link to their profiles, and friend requests are sent from the
  Friends page.
- Online status is refreshed every 30 seconds, so a friend who just closed the
  site can still look online for up to that long, and nothing pops up when a
  friend comes online.
- The collection page cannot be sorted, and the achievements are always in the
  catalog's order.
- A title is only shown on the profile, not next to the name in chats, the
  friends list or the leaderboard.
