import { z } from "zod";
import { type SafeUserInfo } from "./user.types.ts";

/** The emoji players can react to a message with, in the order they are shown */
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🎉"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

/**
 * An automated message offering a waitlisted player a tournament spot that
 * opened when a contestant asked to leave. The chat shows it with an "I'm
 * interested" button for that player.
 * - `tournamentId`: the tournament
 * - `requestId`: the leave request, which identifies the spot
 * - `forUsername`: the waitlisted player the offer is for
 */
export interface TournamentSpotOffer {
  tournamentId: string;
  requestId: string;
  forUsername: string;
}

/**
 * Everyone who reacted to a message with one emoji.
 * - `emoji`: the reaction
 * - `users`: who reacted with it, in the order they reacted
 */
export interface MessageReaction {
  emoji: ReactionEmoji;
  users: SafeUserInfo[];
}

/**
 * Represents a chat message as exposed to the client
 * - `messageId`: database key
 * - `text`: message contents
 * - `createdBy`: message sender
 * - `createdAt`: when the message was sent
 * - `automated`: the app posted it for the sender (such as a host), rather
 *   than the sender typing it
 * - `tournamentSpot`: for an offer of a tournament spot, which spot it is
 * - `reactions`: each emoji players reacted with, in the order of
 *   `REACTION_EMOJIS`; absent when nobody has reacted
 */
export interface MessageInfo {
  messageId: string;
  text: string;
  createdBy: SafeUserInfo;
  createdAt: Date;
  automated?: boolean;
  tournamentSpot?: TournamentSpotOffer;
  reactions?: MessageReaction[];
}

/*** TYPES USED IN THE MESSAGE API ***/

/**
 * Relevant information for creating a new message
 */
export type NewMessagePayload = z.infer<typeof zNewMessageRequest>;
export const zNewMessageRequest = z.object({
  chatId: z.string(),
  text: z.string(),
});

/**
 * A request to add a reaction to a message, or take it away if the player
 * already reacted with that emoji.
 * - `chatId`: the chat the message is in
 * - `messageId`: the message
 * - `emoji`: one of `REACTION_EMOJIS`
 */
export type ReactionPayload = z.infer<typeof zReactionRequest>;
export const zReactionRequest = z.object({
  chatId: z.string(),
  messageId: z.string(),
  emoji: z.enum(REACTION_EMOJIS),
});
