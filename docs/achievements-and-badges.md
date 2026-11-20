# Achievements and badges in GameNite

Analysis of the `feature/notification` branch at commit `dda777c`. No code was
changed. Statements marked _(inferred)_ are my conclusions rather than
something the code states directly.

---

## 1. Summary

GameNite has **one** unlockable system, **achievements**. **Badges** (and
**titles**) are not a separate system; they are optional **rewards attached to
achievements**. Unlocking an achievement makes its badge or title _eligible_
to show on your profile. There are no badge definitions, badge images or badge
tiers anywhere, only three badge-id strings: `flame`, `butterfly`, `trophy`.

There are **6 achievements**, all defined in code in
`shared/src/achievement.catalog.ts`. There are no tiers; each unlocks once.
All six show a progress bar (`n/target`) on the profile.

- **First Win, Hot Streak and Veteran** are worked out **on the fly** from the
  player's game history every time a profile is viewed. They're never stored,
  so they're fully retroactive. A player sees an unlock only when they open
  the profile or a game's detail page; nothing pops up.
- **Social Butterfly, Customizer and Winner** depend on progress that other
  features **record** in the database when something happens.

Main findings:

1. **Winner (1 tournament win) can't be unlocked.** Nothing in the app records
   tournament wins. Only the seed data grants it, to `user2`.
2. **Badges and titles are unreachable end to end.** The server works out
   which rewards a player may show, but there's no API to choose them and no
   UI that displays them. The `eligible` field on the profile is never read by
   the client.
3. **Jamboree games count toward nothing.** The board game has no `results()`
   function, so its matches never reach activity history. First Win, Hot
   Streak and Veteran only count **Nim and Number Guesser**.
4. **"Add 5 friends" really means "have 5 friends at the same time."**
   Progress is the current friend count, not friends ever added.
5. **No unlock notification** of any kind.
6. **A read-then-write race in `recordAchievementProgress`** could in rare
   cases erase an unlock _(inferred; not reproduced)_.

---

## 2. System overview

### 2.1 Where things are defined

| What                                                 | Where                                                                                                                                                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Achievement catalog (source of truth)                | `shared/src/achievement.catalog.ts` → `ACHIEVEMENT_CATALOG`                                                                                                                                   | Static array of 6 `AchievementDefinition`s, written in code, not in the database. The file's comment explains how to add one.                                                                                                                                                                                                                                                                                          |
| Types and schemas                                    | `shared/src/achievement.types.ts`                                                                                                                                                             | `zStatisticMetric` (`played`, `wins`, `losses`, `draws`, `bestWinStreak`), `zEventMetric` (`friends`, `tournamentWins`, `themeChanges`), `zAchievementCondition` (`metric`, optional `game`, `target ≥ 1`), `zAchievementReward` (`title?`, `badge?`), `zAchievementDefinition` (`id`, `name`, `description`, `icon`, `condition`, `reward?`), `AchievementProgressInfo`, `AchievementStatus`, `EligibleCustomization` |
| Per-user stored progress                             | `server/src/models.ts` → `AchievementProgressRecord` (`userId`, `achievementId`, `progress`, `unlockedAt?`); `server/src/repository.ts` → `AchievementProgressRepo` (`"achievementProgress"`) | Key `${achievementId}:${userId}` (`progressKey`). **Only event-metric achievements are stored**; statistic ones are computed.                                                                                                                                                                                                                                                                                          |
| Profile customization (where rewards would be shown) | `shared/src/profile.types.ts` → `zProfileCustomization` (`title?`, `badges[]`, `showcase[]` max 5, `theme?`, `banner?`, `decorations[]`)                                                      | Stored in `ProfileRecord.customization` (`ProfileRepo`).                                                                                                                                                                                                                                                                                                                                                               |
| Seed data                                            | `server/src/initRepository.ts` → `resetStoredAchievementProgress`                                                                                                                             | Records `social-butterfly` 5 for user0, 2 for user1, and `winner` 1 for user2, all backdated.                                                                                                                                                                                                                                                                                                                          |
| Icons                                                | The `icon` field of each catalog entry                                                                                                                                                        | **Emoji** only. There are no image files (`client/public` has only `favicon.ico` and `robots.txt`).                                                                                                                                                                                                                                                                                                                    |

### 2.2 Services that check and grant

| Function                                              | File                                           | Role                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `evaluateAchievements(activities, recorded, catalog)` | `server/src/services/achievement.service.ts`   | Replays all of a player's activities in completion order (`byCompletionTime`, `applyActivity` from `statistics.service.ts`). A statistic achievement unlocks at the `completedAt` of the first activity that makes `measureProgress ≥ target`. Event achievements copy `progress` and `unlockedAt` from the stored records. |
| `measureProgress(condition, stats)`                   | same                                           | `bestWinStreak`, or `overall[metric]`, or `byGame[game][metric]`                                                                                                                                                                                                                                                            |
| `recordAchievementProgress(userId, id, progress, at)` | same                                           | Upsert for event achievements. Sets `unlockedAt` the first time `progress ≥ target`; once set, it's kept even if progress drops. Throws for an id that isn't in the catalog.                                                                                                                                                |
| `incrementAchievementProgress(userId, id, by, at)`    | same                                           | Reads the stored progress, adds `by`, then calls `recordAchievementProgress`                                                                                                                                                                                                                                                |
| `getRecordedProgress(userId)`                         | same                                           | Scans **all** `AchievementProgressRepo` keys for the suffix `:${userId}`                                                                                                                                                                                                                                                    |
| `updateFriendCount(userId)`                           | `server/src/services/friend.service.ts`        | Counts accepted friendships, then calls `recordAchievementProgress(userId, "social-butterfly", count)`. Called from `acceptFriendRequest` (both users) and `deleteFriend` (both users).                                                                                                                                     |
| `updateProfileDetails`                                | `server/src/services/profile.service.ts`       | When the theme actually changes, calls `incrementAchievementProgress(user.userId, "customizer")`                                                                                                                                                                                                                            |
| `getProfileInfo(username)`                            | same                                           | Runs `evaluateAchievements` plus `eligibleCustomization` and `limitToEligible`, and returns `achievements` and `eligible` on `ProfileInfo`                                                                                                                                                                                  |
| `eligibleCustomization`, `limitToEligible`            | `server/src/services/customization.service.ts` | Turn unlocked achievements into allowed `titles`, `badges` and `showcase`; remove anything not eligible from the saved customization                                                                                                                                                                                        |
| `describeContribution(activities, activityId)`        | `server/src/services/chart.service.ts`         | Runs `evaluateAchievements` before and after one activity to list the achievements **that game** unlocked (statistic achievements only, since no recorded progress is passed)                                                                                                                                               |

### 2.3 UI

| Component                | File                                                                                                                    | Shows                                                                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AchievementSummary`     | `client/src/components/AchievementSummary.tsx`, used by `client/src/pages/Profile.tsx`                                  | Every catalog achievement, locked and unlocked: emoji, name, description, `<progress>` bar and `n/target` (capped at `target`), an "Unlocked" tag, and "X of 6 unlocked" |
| `ActivityContribution`   | `client/src/components/ActivityContribution.tsx` (on `ActivityDetail`, route `/profile/:username/activity/:activityId`) | "Achievements unlocked by this game" chips (`achievementBadge` CSS classes; despite the name, these are achievements, not badges)                                        |
| Badges, titles, showcase | none                                                                                                                    | Nothing in `client/src` reads `eligible`, `customization.badges`, `customization.title`, `showcase`, `banner` or `decorations`                                           |

### 2.4 Achievements vs badges

They are **not separate systems**. A badge is a string id in an achievement's
`reward.badge`; a title is a string in `reward.title`. Unlocking the
achievement makes that badge or title _eligible_ (`eligibleCustomization`),
and any unlocked achievement is also eligible for the profile _showcase_. Only
3 of the 6 achievements carry a badge (Hot Streak → `flame`, Social Butterfly
→ `butterfly`, Winner → `trophy`), and 2 carry a title (Veteran → "Veteran",
Winner → "Winner").

The badge half is **unfinished**: no definitions, images or display, and no
way to select one (see §5).

---

## 3. Catalog

All six are in `shared/src/achievement.catalog.ts`. All show progress
(`n/target`) in `AchievementSummary`. **None have tiers.**

| ID / Name                             | Description shown                               | Unlock criteria in code                                                                                                            | Feature                                       | Progress / one-time                                                                      | Icon | Reward                         | Checked / granted in                                                                                                                                             | Matches description?                                                                                  |
| ------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------- | ---- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `first-win` / First Win               | "Win 1 match."                                  | `wins ≥ 1` over **all** games: an activity with `outcome: "win"`                                                                   | Games (Nim, Number Guesser; **not Jamboree**) | Progress bar 0/1; unlocks once                                                           | 🏅   | none                           | Computed in `evaluateAchievements` on each profile or activity view (`achievement.service.ts`)                                                                   | Yes. Jamboree wins don't count (§5.3), which the description doesn't mention                          |
| `hot-streak` / Hot Streak             | "Win 3 matches in a row."                       | `bestWinStreak ≥ 3`; the streak resets on any `loss` **or `draw`** (`applyActivity`, `statistics.service.ts`); counts across games | Games                                         | Progress shows the **best** streak so far (0–3), not the current one; once               | 🔥   | badge `flame`                  | `evaluateAchievements`                                                                                                                                           | Yes. A draw (a Number Guesser tie) breaks the streak; not stated, but reasonable                      |
| `veteran` / Veteran                   | "Complete 25 matches."                          | `played ≥ 25` (wins, losses and draws all count)                                                                                   | Games                                         | Progress 0–25; once                                                                      | 🛡️   | title "Veteran"                | `evaluateAchievements`                                                                                                                                           | Yes (Jamboree excluded)                                                                               |
| `social-butterfly` / Social Butterfly | "Add 5 friends."                                | Stored progress = **current** number of accepted friendships; unlocks when it is ≥ 5 at the time of an accept or remove            | Friends                                       | Progress 0–5, can go down (unlock is kept); once                                         | 🦋   | badge `butterfly`              | `updateFriendCount` → `recordAchievementProgress` (`friend.service.ts`, `achievement.service.ts`); read by `evaluateAchievements`                                | **Partly.** "Add 5 friends" suggests five ever added; the code needs five **at the same time** (§5.4) |
| `winner` / Winner                     | "Win 1 tournament."                             | Stored `tournamentWins ≥ 1`                                                                                                        | Tournaments                                   | Progress 0–1; once                                                                       | 🏆   | title "Winner", badge `trophy` | Only `recordAchievementProgress` / `incrementAchievementProgress`, but **no production code calls them for `winner`**; only `initRepository.ts` (seed) and tests | **Can't be unlocked** (§5.1)                                                                          |
| `customizer` / Customizer             | "Change your profile theme for the first time." | Stored `themeChanges ≥ 1`; incremented each time the saved theme actually differs (including switching back to the default theme)  | Profile                                       | Progress shown capped at 1/1, but the stored value keeps growing with every change; once | 🎨   | none                           | `updateProfileDetails` → `incrementAchievementProgress` (`profile.service.ts`)                                                                                   | Yes. Saving the same theme again doesn't count                                                        |

Metrics the schema supports but no achievement uses: `losses`, `draws`, and
the per-game `condition.game` filter.

---

## 4. Unlock flow

### 4.1 Triggers

| Trigger                                              | Path                                                                                                                                                                                                                                               | Achievements                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| A game finishes                                      | `applyGameMove` → `recordFinishedGame` → `recordGameActivities` writes `ActivityRecord`s (`game.service.ts`, `activity.service.ts`). **No achievement code runs here.** The new activity is simply picked up the next time a profile is evaluated. | first-win, hot-streak, veteran |
| A friend request is accepted, or a friend is removed | `acceptFriendRequest` / `deleteFriend` → `updateFriendCount` for both users (`friend.service.ts`)                                                                                                                                                  | social-butterfly               |
| A profile theme change is saved                      | `POST /api/profile/:username` → `updateProfileDetails` → `incrementAchievementProgress` (`profile.service.ts`)                                                                                                                                     | customizer                     |
| Tournament won                                       | **none exists**                                                                                                                                                                                                                                    | winner                         |
| Login, chat messages, etc.                           | none                                                                                                                                                                                                                                               | —                              |

### 4.2 Timing

- **Statistic achievements are lazy.** They're evaluated during a read, by
  `getProfileInfo` (`GET /api/profile/:username`) or `describeContribution`
  (activity detail). Every view replays the player's full activity list, so
  there's no stored unlock to fall out of date.
- **Event achievements are evaluated in real time**, inside the request that
  caused the event.
- There is **no scheduled or batch job** for achievements. At startup,
  `recordUnrecordedGames` (`game.service.ts`, called from `server.ts`)
  backfills missing _activities_, which indirectly fixes statistic
  achievements.

### 4.3 Storage and duplicate prevention

- **Statistic achievements:** not stored. `unlockedAt` is derived as the
  `completedAt` of the activity that first reached the target, so it's
  deterministic and can't be duplicated. Activities are keyed
  `${gameId}:${userId}` (`activityKey`), so a game can't be counted twice for
  one player.
- **Event achievements:** one `AchievementProgressRecord` per user per
  achievement under the key `${achievementId}:${userId}`.
  `recordAchievementProgress` keeps an existing `unlockedAt`, so each
  achievement unlocks once. It returns `true` only on the call that newly
  unlocked it, but **every caller ignores that return value**.
- `getRecordedProgress` scans every key in the repo each time a profile is
  viewed _(inferred: this is O(all users × achievements); fine at today's
  scale)_.

### 4.4 Feedback

**There is none at the moment of unlock.** No toast, notification or socket
event exists for unlocks; the `newlyUnlocked` boolean is discarded. A player
finds out by:

- opening a profile (`AchievementSummary`: "Unlocked" tag and the count), or
- opening a finished game's detail page (`ActivityContribution`: "Achievements
  unlocked by this game"). That only covers First Win, Hot Streak and Veteran,
  because `describeContribution` passes no recorded progress.

### 4.5 Display

- **Own and others' achievements:** `/profile/:username` shows the full list
  for any user, because `getProfileInfo` takes any username. Locked
  achievements are shown with their progress.
- **Leaderboards:** none.
- **Badges, titles, showcase:** never shown, as described in §2.3.

### 4.6 Retroactivity

- **Statistic achievements: fully retroactive.** They're recomputed from all
  stored activities on every view, so games played before an achievement was
  added count, unlocked at the original game's completion time. Games from
  before activity tracking existed don't count, since they have no activity
  (`recordUnrecordedGames` only records games with a `completedAt`).
- **Social Butterfly: not retroactive.** Progress is written only when a
  friendship is accepted or removed, so a user who already had 5 friends
  before this code existed shows 0 until their next friend event _(inferred
  from the code; seed data sidesteps this by recording progress directly)_.
- **Customizer: not retroactive.** A theme chosen before tracking existed
  doesn't count until the next change.
- **Winner:** there's nothing to be retroactive about.

---

## 5. Problems and gaps

### 5.1 Achievements that can't be unlocked

- **`winner`.** The `tournamentWins` metric has no producer. A search for
  `recordAchievementProgress`, `incrementAchievementProgress`, `"winner"` and
  `tournamentWins` finds calls only in `initRepository.ts` (seed: user2) and
  tests (`achievement.service.spec.ts`, "unlocks Winner with the first
  tournament win"). Tournaments have no completion or winner concept yet
  (`tournament.service.ts`). As a result, the **"Winner" title and `trophy`
  badge are unreachable** for real users. The seeded unlock for user2 refers
  to a tournament win that never happened.

### 5.2 The badge, title and showcase system is unfinished

- **No way to choose:** `zProfileUpdateRequest` (`profile.types.ts`) is a
  `strictObject` with only `bio`, `avatar` and `theme`. A request containing
  `badges`, `title` or `showcase` is rejected, so
  `ProfileCustomization.badges`, `title`, `showcase`, `banner` and
  `decorations` can only ever be their defaults. Seed profiles set them to
  empty arrays.
- **No display:** no client code reads `ProfileInfo.eligible` or those
  customization fields.
- **No badge definitions:** `flame`, `butterfly` and `trophy` have no name,
  icon, image or description anywhere. Only the achievement's own emoji
  exists.
- **Dead code as a result:** the server-side `eligibleCustomization` and
  `limitToEligible` (`customization.service.ts`) are well tested but have no
  effect in practice. `banner` and `decorations` have no eligibility logic at
  all.

### 5.3 Jamboree never counts

`jamboreeLogic` (`server/src/games/jamboree.ts`) has no `results` function, so
`recordFinishedGame` returns early and Jamboree matches create no activities.
First Win, Hot Streak and Veteran therefore ignore the main board game. Adding
`results` needs care: `recordGameActivities` requires one result per **human**
player, while Jamboree has four seats including bots.

### 5.4 Description vs code

- **Social Butterfly** says "Add 5 friends", but the code needs **5 friends at
  once**. Someone who adds 5 friends over time but removes one before adding
  the fifth never unlocks it. Either reword ("Have 5 friends") or switch to an
  increment-on-accept counter.
- **Hot Streak:** draws break a streak. The description is still accurate, but
  players may not expect a tie to reset it.
- **Customizer:** the stored progress grows with every theme change
  (`incrementAchievementProgress`), while the UI caps the display at 1/1.
  Harmless, but the stored number isn't what the bar shows.

### 5.5 Bugs, races and edge cases

1. **Read-then-write race in `recordAchievementProgress`** _(inferred; not
   reproduced)_. The function reads `existing`, then writes a whole new
   record, with no lock. Two concurrent calls for the same user and
   achievement can interleave. For example, two friend accepts in quick
   succession could produce two `updateFriendCount` calls:
   - Call A reads "no unlock" (count 4).
   - Call B reads "no unlock", sees count 5, and writes `unlockedAt`.
   - Call A, still holding its old read, writes progress 4 **without
     `unlockedAt`**, erasing the unlock.

   The next friend event would re-unlock it, but with a new date. Contrast
   this with game moves, which are serialized per game (`serializeGameUpdate`
   in `game.service.ts`).

2. **Lost increments:** `incrementAchievementProgress` has the same race, so
   concurrent theme saves could count once. That's harmless with target 1.
3. **Partial failure:** `acceptFriendRequest` and `deleteFriend` save the
   friendship _before_ `updateFriendCount`. `updateProfileDetails` saves the
   theme _before_ incrementing. If the progress write fails, the main action
   has already succeeded and progress stays stale until the next event.
   Nothing repairs it, unlike `recordUnrecordedGames` for activities.
4. **The unlock signal is ignored:** `recordAchievementProgress` returns
   `newlyUnlocked`, but no caller uses it. That's the natural hook for a
   notification.
5. **"Unlocked" tag vs a later bar:** for Social Butterfly, after removing
   friends the bar shows e.g. 3/5 next to an "Unlocked" tag. That's intended
   (the unlock is kept), but it may confuse users.
6. **The seed `winner` unlock for user2** has no tournament behind it. Its
   `unlockedAt` is "5 days ago".

### 5.6 Dead code and unused pieces

- Unused metrics: `losses`, `draws`; the per-game `condition.game` filter is
  supported and tested but used by no achievement.
- Unused customization fields: `title`, `badges`, `showcase`, `banner`,
  `decorations` (§5.2); `EligibleCustomization` is computed but unused.
- No TODO or FIXME comments in the achievement files.
- No unused image assets (there are none).

### 5.7 Tests

Covered well:

- `shared/src/achievement.catalog.spec.ts`: catalog shape, ids and the exact
  six entries.
- `server/tests/service/achievement.service.spec.ts`: `measureProgress`,
  `evaluateAchievements` (per-achievement cases, ordering, unlock-once),
  `recordAchievementProgress`, `incrementAchievementProgress`.
- `server/tests/service/customization.service.spec.ts`.
- `server/tests/friend.api.spec.ts`: Social Butterfly progress for both users,
  kept after removal.
- `server/tests/service/profile.service.spec.ts`: Customizer progress.
- `server/tests/service/matchIntegration.spec.ts`: a finished game unlocks
  First Win at its completion time.
- `server/tests/profile.api.spec.ts`,
  `server/tests/service/chart.service.spec.ts` (`describeContribution`
  unlocks).
- `client/tests/e2e/profile.e2e.spec.ts`: "3 of 6 unlocked", locked and
  unlocked list.

Missing:

- Any concurrency test for `recordAchievementProgress` (§5.5.1).
- A production path for Winner (there's nothing to test).
- An e2e test for "Achievements unlocked by this game" on the activity detail
  page _(none found when searching `client/tests` for that text)_.
- A test that Jamboree games don't count. That's arguably a gap to fix rather
  than a behaviour to lock in.
- A Customizer test through the HTTP API with a `null` theme (resetting to
  default counts as a change).

---

## 6. Open questions

1. **Badges and titles:** is the plan to let players choose a title, badges
   and showcase items on the edit-profile page? If so, what do `flame`,
   `butterfly` and `trophy` look like? Nothing in the code defines them.
2. **Winner:** what counts as winning a tournament (first place in the final
   tournament round? any co-winners on ties?), and which feature records it?
   It depends on tournament round progression, which doesn't exist yet.
3. **Jamboree:** should board-game matches count toward First Win, Hot Streak
   and Veteran? If so, what is a "win" in a four-seat game with ties and bots
   (first place only? shared first place?), and do games with bots count?
4. **Social Butterfly:** is "5 friends at once" intended, or should it be "5
   friends ever added"?
5. **Draws and streaks:** should a draw break a Hot Streak, or merely not
   extend it?
6. **Notifications:** should unlocking trigger a toast or notification? The
   notification system on this branch (`NotificationCenter`, `user:<userId>`
   socket rooms) could carry it, and `recordAchievementProgress` already
   returns `newlyUnlocked`. Statistic achievements, though, are only evaluated
   lazily, so a game-end hook would be needed for those.
7. **Privacy:** every user's achievements and progress are visible to anyone
   logged in. Is that intended?
8. **Couldn't verify:** whether any external process or admin tool writes to
   `AchievementProgressRepo` in deployed environments. Nothing in this repo
   does, apart from the services and seed data above.
