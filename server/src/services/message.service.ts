import {
  REACTION_EMOJIS,
  type MessageInfo,
  type MessageReaction,
  type ReactionEmoji,
} from "@gamenite/shared";
import { populateSafeUserInfo } from "./user.service.ts";
import { type UserWithId } from "../types.ts";
import { type MessageRecord } from "../models.ts";
import { MessageRepo } from "../repository.ts";
import { withLock } from "../lock.ts";

/**
 * Expand a stored message
 *
 * @param messageId - Valid message id
 * @returns the expanded message info object
 */
async function populateMessageInfo(messageId: string): Promise<MessageInfo> {
  const message = await MessageRepo.get(messageId);
  const spot = message.tournamentSpot;
  const reactions = await populateReactions(message.reactions ?? {});
  return {
    messageId,
    text: message.text,
    createdAt: new Date(message.createdAt),
    createdBy: await populateSafeUserInfo(message.createdBy),
    ...(message.automated ? { automated: true } : {}),
    ...(spot
      ? {
          tournamentSpot: {
            tournamentId: spot.tournamentId,
            requestId: spot.requestId,
            forUsername: (await populateSafeUserInfo(spot.forUserId)).username,
          },
        }
      : {}),
    ...(reactions.length > 0 ? { reactions } : {}),
  };
}

/**
 * Expands a message's stored reactions, in the order of `REACTION_EMOJIS`,
 * leaving out emoji nobody has reacted with
 *
 * @param stored - The user ids who reacted with each emoji
 * @returns each used emoji, with who reacted with it
 */
async function populateReactions(
  stored: Partial<Record<ReactionEmoji, string[]>>,
): Promise<MessageReaction[]> {
  const used = REACTION_EMOJIS.filter((emoji) => (stored[emoji] ?? []).length > 0);
  return Promise.all(
    used.map(async (emoji) => ({
      emoji,
      users: await Promise.all((stored[emoji] ?? []).map((id) => populateSafeUserInfo(id))),
    })),
  );
}

/**
 * Creates and stores a new message
 *
 * @param user - a valid user
 * @param text - the message's text
 * @param createdAt - the time of message creation
 * @param extra - for a message the app posts on the user's behalf: that it is
 *   automated, and any tournament spot it offers
 * @returns the message's info object
 */
export async function createMessage(
  user: UserWithId,
  text: string,
  createdAt: Date,
  extra: Pick<MessageRecord, "automated" | "tournamentSpot"> = {},
): Promise<MessageInfo> {
  const messageId = await MessageRepo.add({
    text,
    createdAt: createdAt.toISOString(),
    createdBy: user.userId,
    ...extra,
  });
  return populateMessageInfo(messageId);
}

/**
 * Retrieves a list of message ids from the database
 *
 * @param ids - A list of valid message ids
 * @returns the MessageInfo objects corresponding to those ids
 * @throws if any of the ids are not valid
 */
export async function getMessagesById(ids: string[]): Promise<MessageInfo[]> {
  return Promise.all(ids.map(populateMessageInfo));
}

/**
 * Adds a player's reaction to a message, or takes it away if they already
 * reacted with that emoji. A player can react with several different emoji.
 *
 * @param messageId - A valid message id
 * @param userId - The player reacting
 * @param emoji - The reaction
 * @returns the updated message
 */
export async function toggleReaction(
  messageId: string,
  userId: string,
  emoji: ReactionEmoji,
): Promise<MessageInfo> {
  // One reaction at a time, so two players reacting at once can't overwrite each other
  await withLock(`message:${messageId}`, async () => {
    const message = await MessageRepo.get(messageId);
    const reactions = { ...message.reactions };
    const users = reactions[emoji] ?? [];
    if (users.includes(userId)) {
      const others = users.filter((id) => id !== userId);
      if (others.length > 0) reactions[emoji] = others;
      else delete reactions[emoji];
    } else {
      reactions[emoji] = [...users, userId];
    }
    await MessageRepo.set(messageId, { ...message, reactions });
  });
  return populateMessageInfo(messageId);
}
