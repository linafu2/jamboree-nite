import type { SafeUserInfo } from "@gamenite/shared";
import { FriendRequestRepo } from "../repository.ts";
import type { FriendRequestRecord } from "../models.ts";

/**
 * The key for a player's friend request. using the same key would prevent the player from sending 
 * the same request to one player or if they already have a request from that player. 
 * @param userId1 the first player of the request
 * @param userId2 the decond player of the request
 * @returns a key that represents the request between two players
 */
export function friendKey(userId1: string, userId2: string) {
  const [user1, user2] = [userId1, userId2].sort()
  return `${user1}:${user2}`;
}

/**
 * Gets the specific friend request that between the given key.
 * @param key the two player to search for
 * @returns the record for the pair of users, or nothing if they never interacted
 */
export async function getFriendRecord(key: string) {
  return await FriendRequestRepo.get(key);
}

/**
 * Gets all the records/requests involving the given player.
 * @param userId the id of the player to search for
 * @returns all the records for the given player
 */
export async function getFriendInvolving(userId: string) {
  const keys = (await FriendRequestRepo.getAllKeys()).filter((key) => key.split(":").includes(userId));
  return await FriendRequestRepo.getMany(keys);
}

/**
 * Sends a friend request to another player if there is not already a request in place.
 * @param fromId the id of the player sending the request
 * @param toId the id of the player getting the request
 * @returns the key of the request
 */
export async function sendFriendRequest(fromId: string, toId: string){
  if (fromId === toId) throw new Error("Cannot send friend request to yourself.");
  
  const key = friendKey(fromId, toId);
  const existing = await getFriendRecord(key);
  
  if (existing?.status === "accepted") throw new Error("Already friends.")
  if (existing?.status === "pending") {
    throw new Error(existing.sentBy === fromId ? "Request already sent." : "This user already sent you a request.");
  }

  const record: FriendRequestRecord = {
    sentBy: fromId,
    sentTo: toId,
    status: "pending",
    createdAt: new Date().toISOString()
  }
  
  await FriendRequestRepo.set(key, record);
  return key;
}

export function getFriendInfo(userId: string) { // friend list, incoming, outgoing


}

export function areFriends(userId: string) { // check if they are friends for DM/game invites


}

export function revokeFriendRequest(){

}

export function declineFriendRequest(){

}

export function acceptFriendRequest(){

}

export function deleteFriend(){

}