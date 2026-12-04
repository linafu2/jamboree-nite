/**
 * A basic error object containing a message.
 *
 * Check for this type with the TypeScript conditional `if ('error' in obj)`
 */
export interface ErrorMsg {
  error: string;
}
export * from "./achievement.catalog.ts";
export * from "./appearance.catalog.ts";
export * from "./achievement.types.ts";
export * from "./activity.types.ts";
export * from "./auth.types.ts";
export * from "./awardCeremony.types.ts";
export * from "./chat.types.ts";
export * from "./comment.types.ts";
export * from "./game.types.ts";
export * from "./leaderboard.types.ts";
export * from "./games/boardGame.types.ts";
export * from "./games/miniGameLevels.ts";
export * from "./message.types.ts";
export * from "./profile.types.ts";
export * from "./seededRandom.ts";
export * from "./socket.types.ts";
export * from "./statistics.types.ts";
export * from "./thread.types.ts";
export * from "./tournament.types.ts";
export * from "./user.types.ts";
export * from "./friends.types.ts";
export * from "./conversation.types.ts";
export * from "./notification.types.ts";
export * from "./presence.types.ts";
export * from "./xp.catalog.ts";
export * from "./xp.types.ts";
