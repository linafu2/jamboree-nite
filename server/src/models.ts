import type {
  ActivityOutcome,
  BoardGameLobbyConfig,
  BoardGameRoundCount,
  FriendRequestStatus,
  GameKey,
  NotificationKind,
  OutcomeCounts,
  ParticipantStatus,
  ProfileCustomization,
  ReactionEmoji,
  TournamentFormat,
  TournamentScheduledRound,
  XpSource,
} from "@gamenite/shared";

/**
 * Record identifiers used to look up records in a database. This type
 * abbreviation is intended to suggest that the key should be a randomly
 * generated unique ID.
 */
export type RecordId = string;

/**
 * Actual JavaScript Date objects can't stored in a database that only accepts
 * JSON objects; this type indicates that the string should be the result of
 * taking a Date object and turning it to a string with the Date.toISOString()
 * method.
 */
export type DateISO = string;

/**
 * Represents a user's authorization record in the database.
 * - `userId`: the user ID of the corresponding User model
 * - `password`: the password for this user
 */
export interface AuthRecord {
  userId: RecordId; // References User models
  password: string;
}

/**
 * Represents a chat document in the database.
 * - `kind`: "direct" or "group" for a private chat, none for public chats
 * - `messages`: the ordered list of messages in the chat
 * - `createdAt`: when the chat was created
 * - `members`: for a private chat, the only users who may join it or send
 *   messages, none for public chats
 * - `conversationId`: for a private chat, the conversation it belongs to
 *   none for public chats
 * - `tournamentId`: for a tournament's live lobby chat, the tournament; its
 *   banned players can't use it, and its banned word rules apply
 */
export interface ChatRecord {
  kind?: "direct" | "group";
  messages: RecordId[]; // References Message models
  createdAt: DateISO;
  members?: RecordId[]; // References User records
  conversationId?: RecordId; // References Conversation records
  tournamentId?: RecordId; // References Tournament records
}

/**
 * Represents a comment in the database.
 * - `text`: comment contents
 * - `createdBy`: user id of the commenter
 * - `createdAt`: when the comment was made
 * - `editedAt`: when the comment was last modified
 */
export interface CommentRecord {
  text: string;
  createdBy: RecordId; // References User records
  createdAt: DateISO;
  editedAt?: DateISO;
}

/**
 * Represents a game document in the database.
 * - `type`: picks which game this is
 * - `state`: absent if the game hasn't started, or the id for the game's state
 * - `chat`: id for the game's chat
 * - `players`: active players for the game
 * - `createdAt`: when the game was created
 * - `startedAt`: when the game started, if it has
 * - `completedAt`: when the game finished, if it has
 * - `createdBy`: user id of the person who created the game (for a
 *   tournament's game, the tournament's host, who isn't seated in it)
 * - `tournamentId`: the tournament the game is part of, if any
 * - `tournamentGame`: for a game the tournament made for its schedule, which
 *   scheduled game it is played for: the round's number, and the game's place
 *   in the round (from 0)
 * - `arrived`: for a tournament's game, the seated players who have opened it
 *   (a player who never does gets a bot in their seat when it starts itself)
 */
export interface GameRecord {
  type: GameKey;
  state?: unknown;
  boardGameLobby?: BoardGameLobbyConfig;
  done: boolean;
  chat: RecordId; // References Chat records
  players: RecordId[]; // References User records
  createdAt: DateISO;
  startedAt?: DateISO;
  completedAt?: DateISO;
  createdBy: RecordId; // References User records
  tournamentId?: RecordId; // References Tournament records, for games played in a tournament
  tournamentGame?: { round: number; game: number };
  arrived?: RecordId[]; // References User records
}

/**
 * Represents a message in the database.
 * - `text`: message contents
 * - `createdBy`: user id of message sender
 * - `createdAt`: when the message was sent
 * - `automated`: the app posted it on the sender's behalf
 * - `tournamentSpot`: for an automated offer of a tournament spot to a
 *   waitlisted player, which spot and which player
 * - `reactions`: for each emoji, the user ids of the players who reacted with
 *   it, in the order they reacted; an emoji nobody uses is left out
 */
export interface MessageRecord {
  text: string;
  createdBy: RecordId; // References User records
  createdAt: DateISO;
  automated?: boolean;
  tournamentSpot?: { tournamentId: RecordId; requestId: string; forUserId: RecordId };
  reactions?: Partial<Record<ReactionEmoji, RecordId[]>>; // References User records
}

/**
 * Represents a forum post as it's stored in the database.
 * - `title`: post title
 * - `text`: post contents
 * - `createdAt`: when the thread was posted
 * - `createdBy`: user id of OP
 * - `comments`: replies to the post
 */
export interface ThreadRecord {
  title: string;
  text: string;
  createdAt: DateISO;
  createdBy: RecordId; // References User records
  comments: RecordId[]; // References Comment records
}

/**
 * Represents a user document in the database.
 * - `username`: Text username (a non-random key for looking up Auth records)
 * - `display`: A display name
 * - `createdAt`: when this user registered.
 */
export interface UserRecord {
  username: string; // References Auth records
  display: string;
  createdAt: DateISO;
}

/**
 * Represents a user's editable profile details in the database. Stored under
 * the user's own `RecordId` as the key, so there is at most one per user.
 * - `bio`: a short description of themself
 * - `avatar`: where to load the avatar image from
 * - `customization`: which titles, badges, achievements and appearance
 *   options they show on their profile
 */
export interface ProfileRecord {
  bio: string;
  avatar?: string;
  customization: ProfileCustomization;
}

/**
 * Represents one player's record of one completed game in the database.
 * Stored under the key `${gameId}:${userId}`, so recording a finished game
 * a second time overwrites the first record instead of double-counting it.
 * - `userId`: the player this activity belongs to
 * - `gameId`: the game that was played
 * - `type`: which game was played
 * - `outcome`: how the game ended for this player
 * - `metrics`: numeric details of the result
 * - `opponents`: the other players in the game
 * - `startedAt`: when the game started
 * - `completedAt`: when the game finished
 */
export interface ActivityRecord {
  userId: RecordId; // References User records
  gameId: RecordId; // References Game records
  type: GameKey;
  outcome: ActivityOutcome;
  metrics: Record<string, number>;
  opponents: RecordId[]; // References User records
  startedAt: DateISO;
  completedAt: DateISO;
}

/**
 * Represents a user's statistics summary in the database. Stored under the
 * user's own `RecordId` as the key. It is derived from the user's
 * `ActivityRecord`s and can be rebuilt from them.
 * - `overall`: counts across every game
 * - `byGame`: counts for each game the user has played
 * - `currentWinStreak`: consecutive wins ending at the latest activity
 * - `bestWinStreak`: the longest win streak ever reached
 * - `xp`: total experience points earned
 * - `lastActivityAt`: when the latest activity finished
 */
export interface StatisticsRecord {
  overall: OutcomeCounts;
  byGame: Partial<Record<GameKey, OutcomeCounts>>;
  currentWinStreak: number;
  bestWinStreak: number;
  xp: number;
  lastActivityAt?: DateISO;
}

/**
 * Represents a user's progress toward one achievement in the database. Only
 * achievements whose metric is reported by another feature (`friends`,
 * `tournamentWins`, `themeChanges`) are stored; the rest are calculated from
 * the user's `ActivityRecord`s.
 * Stored under the key `${achievementId}:${userId}`, so there is at most one
 * per user per achievement.
 * - `userId`: the user making progress
 * - `achievementId`: the id of an `AchievementDefinition` from the catalog
 * - `progress`: the user's current value for the achievement's metric
 * - `unlockedAt`: when it was unlocked; once set it is never changed
 */
export interface AchievementProgressRecord {
  userId: RecordId; // References User records
  achievementId: string; // References the static achievement catalog
  progress: number;
  unlockedAt?: DateISO;
}

/**
 * Represents one award of XP to a player in the database. Stored under the key
 * `${source}:${sourceId}:${userId}`, so each player is awarded for each thing at most once:
 * awarding again finds the record and changes nothing. A player's XP is the total
 * of their records, so it can always be rebuilt from the games, achievements and
 * tournaments that gave it.
 * - `userId`: the player who earned the XP
 * - `source`: what kind of thing gave the XP
 * - `sourceId`: which one: a game id, an achievement id, or a tournament id
 * - `amount`: how much XP was awarded, as it was when the award was made
 * - `awardedAt`: when the thing happened (when the game finished, the
 *   achievement unlocked, or the tournament ended)
 */
export interface XpAwardRecord {
  userId: RecordId; // References User records
  source: XpSource;
  sourceId: string; // References a Game, an AchievementDefinition, or a Tournament
  amount: number;
  awardedAt: DateISO;
}

/**
 * Represents a friend request (and, once accepted, a friendship) in the
 * database. Stored under the key `${userIdA}:${userIdB}` with the two ids
 * sorted, so there is at most one record per pair of users.
 * - `sentBy`: user id of the sender
 * - `sentTo`: user id of the receiver
 * - `status`: pending, accepted, or declined
 * - `createdAt`: when the request was sent
 */
export interface FriendRequestRecord {
  sentBy: RecordId; // References User records
  sentTo: RecordId; // References User records
  status: FriendRequestStatus;
  createdAt: DateISO;
}

/**
 * Represents a tournament in the database.
 * - `tournamentName`: tournament name
 * - `description`: tournament description
 * - `rules`: tournament rules
 * - `createdBy`: user id of the person who created the tournament
 * - `createdAt`: when the tournament was created
 * - `host`: user id of the tournament host
 * - `coHost`: user id of the tournament cohost (if there is one)
 * - `participants`: each participant's user id and their status
 * - `roundRobin`: every player plays against each other in the first half of tournament
 * - `bracket`: top two players progress to next round in second half of tournament
 * - `bannedWords`: words not allowed in tournament chat
 * - `bannedWordLimit`: number of times contestant can say banned words before being banned
 * - `kickOut`: kick out contestants after reaching banned word limit
 * - `roundCount`: total number of rounds
 * - `gameRoundCount`: number of board game rounds in each Jamboree game
 * - `capacity`: the most participants who can be accepted
 * - `hasBeenFull`: set the first time the accepted participants reach
 *   capacity, and never cleared; from then on, new players join the waitlist
 * - `botCount`: AI bots that filled the open contestant spots when the lineup locked
 * - `lineupFilledAt`: when the lineup was filled (waitlist moved in, then
 *   bots); it is filled only once
 * - `leaveRequests`: contestants asking to leave after the lineup locked,
 *   waiting for a host to elect a replacement; a request is removed once it is
 *   cancelled or its spot is filled
 * - `editedAt`: when the tournament was last modified (if, indeed, it was)
 * - `date`: when the tournament will be hosted
 * - `format`: how the rounds are organized; absent for tournaments that only
 *   have the `roundRobin` and `bracket` flags (see `tournamentFormatOf`)
 * - `rotations`: for a partial round robin, how many rotations it has
 * - `schedule`: the tournament's rounds and results, once an organizer starts it
 */
export interface TournamentRecord {
  tournamentName: string;
  description: string;
  rules: string;
  createdBy: RecordId; // References User records
  createdAt: DateISO;
  host: RecordId; // References User records
  coHost?: RecordId; // References User records
  participants: { userId: RecordId; status: ParticipantStatus }[]; // References User records
  roundRobin: boolean;
  bracket: boolean;
  bannedWords: string[];
  bannedWordLimit?: number;
  kickOut: boolean;
  roundCount?: number;
  gameRoundCount: BoardGameRoundCount;
  capacity: number;
  hasBeenFull?: boolean;
  botCount?: number;
  lineupFilledAt?: DateISO;
  leaveRequests?: TournamentLeaveRequestRecord[];
  editedAt?: DateISO;
  date: DateISO;
  format?: TournamentFormat;
  rotations?: number;
  schedule?: TournamentScheduleRecord;
}

/**
 * A tournament's schedule: who plays in which game of each round, and how
 * each game ended. Contestants are identified by slot number, so a player who
 * replaces another (or a bot that takes over) keeps the slot's games and
 * standing.
 * - `format`: the format it was scheduled for
 * - `seed`: the seed it was shuffled with
 * - `playersPerGame`: seats in each game
 * - `slots`: who holds each slot now: a user id, or null for an AI bot
 * - `roundRobinRounds`, `bracketRounds`: how many rounds of each kind it has
 * - `rounds`: the rounds made so far (bracket rounds are made one at a time)
 * - `bracketEntrants`: for a combination, the slots that advanced from the
 *   round robin into the bracket
 * - `startedAt`: when an organizer started it
 * - `completedAt`: when its last round was completed
 * - `winner`: the winning slot, once the tournament is over (null if no player
 *   could win)
 */
export interface TournamentScheduleRecord {
  format: TournamentFormat;
  seed: number;
  playersPerGame: number;
  slots: (RecordId | null)[]; // References User records
  roundRobinRounds: number;
  bracketRounds: number;
  rounds: TournamentScheduledRound[];
  bracketEntrants?: number[];
  startedAt: DateISO;
  completedAt?: DateISO;
  winner?: number | null;
}

/**
 * Represents a tournament invite link in the database. The key is random, and
 * is the secret part of the link.
 * - `tournamentId`: the tournament the link invites players to
 * - `createdBy`: user id of the host or cohost who made the link
 * - `createdAt`: when the link was made
 * - `audience`: who the link is for: one user, or every member of a group chat
 * - `redeemedBy`: users who have joined or been waitlisted with this link; the
 *   link no longer works for them
 */
export interface TournamentInviteRecord {
  tournamentId: RecordId; // References Tournament records
  createdBy: RecordId; // References User records
  createdAt: DateISO;
  audience: { kind: "user"; userId: RecordId } | { kind: "group"; chatId: RecordId };
  redeemedBy: RecordId[]; // References User records
}

/**
 * Represents a notification in the database. Each notification belongs to
 * one user, and only that user can see or delete it.
 * - `userId`: the user the notification is for
 * - `kind`: what the notification is about (see `NotificationKind`)
 * - `sentBy`: user id of the host or cohost who caused it
 * - `tournamentId`: the tournament it is about
 * - `createdAt`: when the notification was made
 *
 * Invite notifications also have:
 * - `inviteId`: the invite that was sent
 * - `chat`: the chat the invite was sent in: the direct chat with the
 *   sender, or a group chat
 */
export type NotificationRecord = {
  userId: RecordId; // References User records
  sentBy: RecordId; // References User records
  tournamentId: RecordId; // References Tournament records
  createdAt: DateISO;
} & (
  | {
      kind: "tournamentInvite";
      inviteId: RecordId; // References TournamentInvite records
      chat: { kind: "direct" } | { kind: "group"; chatId: RecordId };
    }
  | { kind: "tournamentGameReady"; gameId: RecordId } // References Game records
  | { kind: Exclude<NotificationKind, "tournamentInvite" | "tournamentGameReady"> }
);

/**
 * Represents a private conversation: a direct message between two friends,
 * or a group chat.
 * - `kind`: "direct" or "group" for a private chat, none for public chats
 * - `name`: the group's name, or nothing for direct messages
 * - `owner`: who created the group, or nothing for direct messages
 * - `members`: the players in the conversation
 * - `chat`: the chat that holds the messages
 * - `createdAt`: when the conversation was started
 * - `readCounts`: how many of the chat's messages each member has read,
 *   by user id; a missing member has read none
 */
export interface ConversationRecord {
  kind: "direct" | "group";
  name?: string;
  owner?: RecordId; // References User records
  members: RecordId[]; // References User records
  chat: RecordId; // References Chat records
  createdAt: DateISO;
  readCounts?: Record<RecordId, number>;
}

/**
 * A contestant's request to leave a tournament after its lineup locked.
 * - `requestId`: random id for the request (and the spot it opens)
 * - `userId`: the contestant asking to leave
 * - `createdAt`: when they asked
 * - `interested`: waitlisted players who said they'd like the spot
 */
export interface TournamentLeaveRequestRecord {
  requestId: string;
  userId: RecordId; // References User records
  createdAt: DateISO;
  interested: RecordId[]; // References User records
}

/**
 * The group chat a tournament's hosts use with one waitlisted player, to
 * offer them spots that open up. Stored under the key
 * `${tournamentId}:${userId}`, so there is at most one per tournament and
 * player, and it is reused for every spot.
 * - `tournamentId`: the tournament
 * - `userId`: the waitlisted player
 * - `chatId`: the group chat with the host, the cohost (if any), and the player
 */
export interface TournamentWaitlistChatRecord {
  tournamentId: RecordId; // References Tournament records
  userId: RecordId; // References User records
  chatId: RecordId; // References Chat records
}

/**
 * Represents when a user was last active on the site. Stored under the
 * user's own `RecordId` as the key. Whether they are connected right now is
 * kept in memory by the presence service, not here.
 * - `lastActiveAt`: the last time they interacted with any page
 */
export interface PresenceRecord {
  lastActiveAt: DateISO;
}

/**
 * A tournament's live lobby chat. Stored under the tournament's id, so each
 * tournament has at most one.
 * - `chatId`: the chat that holds the messages
 * - `strikes`: how many banned words each user has said in it, by user id; a
 *   missing user has said none
 * - `muted`: users a host or cohost has muted, who can read the chat but not
 *   send to it
 */
export interface TournamentChatRecord {
  chatId: RecordId; // References Chat records
  strikes: Record<RecordId, number>;
  muted?: RecordId[]; // References User records
}
