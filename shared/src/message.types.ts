import { z } from "zod";
import { type SafeUserInfo } from "./user.types.ts";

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
 * Represents a chat message as exposed to the client
 * - `messageId`: database key
 * - `text`: message contents
 * - `createdBy`: message sender
 * - `createdAt`: when the message was sent
 * - `automated`: the app posted it for the sender (such as a host), rather
 *   than the sender typing it
 * - `tournamentSpot`: for an offer of a tournament spot, which spot it is
 */
export interface MessageInfo {
  messageId: string;
  text: string;
  createdBy: SafeUserInfo;
  createdAt: Date;
  automated?: boolean;
  tournamentSpot?: TournamentSpotOffer;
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
