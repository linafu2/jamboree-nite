import type { FriendRequest, FriendRequestInfo, SafeUserInfo } from "@gamenite/shared";
import { FriendRequestRepo, UserRepo } from "../repository.ts";
import type { FriendRequestRecord } from "../models.ts";
import { recordAchievementProgress } from "./achievement.service.ts";

/**
 * The key for a player's friend request. using the same key would prevent the player from sending
 * the same request to one player or if they already have a request from that player.
 */
export function friendKey(userId1: string, userId2: string): string {
  const [user1, user2] = [userId1, userId2].sort();
  return `${user1}:${user2}`;
}

/**
 * Gets the specific friend request that between the given key.
 */
export async function getFriendRecord(key: string): Promise<FriendRequestRecord | null> {
  try {
    return await FriendRequestRepo.get(key);
  } catch (error) {
    return null;
  }
}

/**
 * Gets all the records/requests involving the given player.
 */
export async function getFriendInvolving(
  userId: string,
): Promise<{ key: string; record: FriendRequestRecord }[]> {
  const keys = (await FriendRequestRepo.getAllKeys()).filter((key) =>
    key.split(":").includes(userId),
  );
  const records = await FriendRequestRepo.getMany(keys);
  return records.map((record, i) => ({ key: keys[i], record }));
}

/**
 * Gets a friend request and checks that it is still pending.
 */
export async function getPendingRequest(key: string): Promise<FriendRequestRecord> {
  const record = await getFriendRecord(key);
  if (!record) throw new Error("Request not found.");
  if (record.status !== "pending") throw new Error("Request is no longer pending.");
  return record;
}

/**
 * Checks whether two players are friends.
 */
export async function areFriends(userId1: string, userId2: string): Promise<boolean> {
  const key = friendKey(userId1, userId2);
  const record = await getFriendRecord(key);
  return record?.status === "accepted";
}

/**
 * Looks up a player by id and converts them to a SafeUserInfo.
 */
export async function toSafeUserInfoById(userId: string): Promise<SafeUserInfo> {
  const user = await UserRepo.get(userId);
  return {
    username: user.username,
    display: user.display,
    createdAt: new Date(user.createdAt),
  };
}

/**
 * Converts a stored friend request record into FriendRequest.
 */
async function toFriendRequest({
  key,
  record,
}: {
  key: string;
  record: FriendRequestRecord;
}): Promise<FriendRequest> {
  return {
    requestID: key,
    sentBy: await toSafeUserInfoById(record.sentBy),
    sentTo: await toSafeUserInfoById(record.sentTo),
    status: record.status,
    createdAt: new Date(record.createdAt),
  };
}

/**
 * Records a player's current number of friends.
 */
async function updateFriendCount(userId: string): Promise<void> {
  const records = await getFriendInvolving(userId);
  const count = records.filter(({ record }) => record.status === "accepted").length;
  await recordAchievementProgress(userId, "social-butterfly", count);
}

/**
 * Sends a friend request to another player if there is not already a request in place.
 * @param fromId the id of the player sending the request
 * @param toId the id of the player getting the request
 * @returns the key of the request
 * @throws if the players are the same, already friends, or already have a pending request
 */
export async function sendFriendRequest(fromId: string, toId: string): Promise<string> {
  if (fromId === toId) throw new Error("Cannot send friend request to yourself.");

  const key = friendKey(fromId, toId);
  const existing = await getFriendRecord(key);

  if (existing?.status === "accepted") throw new Error("Already friends.");
  if (existing?.status === "pending") {
    throw new Error(
      existing.sentBy === fromId
        ? "Request already sent."
        : "This user already sent you a request.",
    );
  }

  const record: FriendRequestRecord = {
    sentBy: fromId,
    sentTo: toId,
    status: "pending",
    createdAt: new Date().toISOString(),
  };

  await FriendRequestRepo.set(key, record);
  return key;
}

/**
 * Gets a player's friends, the requests they received, and the requests they sent.
 * @param userId the id of the player
 * @returns the player's friends and pending incoming and outgoing requests
 */
export async function getFriendInfo(userId: string): Promise<FriendRequestInfo> {
  const records = await getFriendInvolving(userId);

  const friends = records.filter((record) => record.record.status === "accepted");
  const incomingRequests = records.filter(
    (record) => record.record.status === "pending" && record.record.sentBy !== userId,
  );
  const outgoingRequests = records.filter(
    (record) => record.record.status === "pending" && record.record.sentBy === userId,
  );

  const friendIds = friends.map((record) =>
    record.record.sentBy === userId ? record.record.sentTo : record.record.sentBy,
  );

  return {
    friends: await Promise.all(friendIds.map((id) => toSafeUserInfoById(id))),
    incomingRequests: await Promise.all(incomingRequests.map((record) => toFriendRequest(record))),
    outgoingRequests: await Promise.all(outgoingRequests.map((record) => toFriendRequest(record))),
  };
}

/**
 * Cancels a friend request that the player sent.
 * @param key the key of the request
 * @param userId the id of the player cancelling the request
 * @throws if the request is not pending or the player did not send it
 */
export async function revokeFriendRequest(key: string, userId: string): Promise<void> {
  const pending = await getPendingRequest(key);
  if (pending.sentBy !== userId) throw new Error("Only the sender can revoke a request.");
  await FriendRequestRepo.delete(key);
}

/**
 * Declines a friend request that the player received.
 * @param key the key of the request
 * @param userId the id of the player declining the request
 * @throws if the request is not pending or the player did not receive it
 */
export async function declineFriendRequest(key: string, userId: string): Promise<void> {
  const pending = await getPendingRequest(key);
  if (pending.sentTo !== userId) throw new Error("Only the receiver can decline a request.");
  await FriendRequestRepo.set(key, { ...pending, status: "declined" });
}

/**
 * Accepts a friend request that the player received, making the two players
 * friends and updating both players' friend count.
 * @param key the key of the request
 * @param userId the id of the player accepting the request
 * @throws if the request is not pending or the player did not receive it
 */
export async function acceptFriendRequest(key: string, userId: string): Promise<void> {
  const pending = await getPendingRequest(key);
  if (pending.sentTo !== userId) throw new Error("Only the receiver can accept a request.");
  await FriendRequestRepo.set(key, { ...pending, status: "accepted" });
  await Promise.all([updateFriendCount(pending.sentBy), updateFriendCount(pending.sentTo)]);
}

/**
 * Removes a friend, ending the friendship for both players and updating
 * both players' friend count.
 * @param userId the id of the player removing the friend
 * @param friendId the id of the friend being removed
 * @throws if the two players are not friends
 */
export async function deleteFriend(userId: string, friendId: string): Promise<void> {
  const key = friendKey(userId, friendId);
  const friend = await getFriendRecord(key);
  if (friend?.status !== "accepted")
    throw new Error("Cannot delete someone that is not your friend.");
  await FriendRequestRepo.delete(key);
  await Promise.all([updateFriendCount(userId), updateFriendCount(friendId)]);
}
