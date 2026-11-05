// hooks/useFriends.ts
import { useEffect, useState } from "react";
import type { FriendRequestInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import {
  acceptFriendRequest,
  declineFriendRequest,
  getFriendInfo,
  removeFriend,
  revokeFriendRequest,
  sendFriendRequest,
} from "../services/friendService.ts";

/**
 * Custom hook to manage the friends page.
 * @returns an object containing:
 * - info: The user's friends and pending requests, or null while loading
 * - err: The current error message, if any
 * - handleSend, handleAccept, handleDecline, handleRevoke, handleRemove:
 *   Functions that perform each friend action and update the lists
 */
export default function useFriends() {
  const auth = useAuth();
  const [info, setInfo] = useState<FriendRequestInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    getFriendInfo(auth)
      .then(setInfo)
      .catch((error) => setErr(`${error}`));
  }, [auth]);

  /**
   * Sends a friend request to another player.
   * @param username - username of the player to add
   */
  const handleSend = async (username: string) => {
    try {
      setInfo(await sendFriendRequest(auth, username));
      setErr(null);
    } catch (error) {
      setErr(`${error}`);
    }
  };

  /**
   * Accepts a friend request the user received.
   * @param requestID - id of the request
   */
  const handleAccept = async (requestID: string) => {
    try {
      setInfo(await acceptFriendRequest(auth, requestID));
      setErr(null);
    } catch (error) {
      setErr(`${error}`);
    }
  };

  /**
   * Declines a friend request the user received.
   * @param requestID - id of the request
   */
  const handleDecline = async (requestID: string) => {
    try {
      setInfo(await declineFriendRequest(auth, requestID));
      setErr(null);
    } catch (error) {
      setErr(`${error}`);
    }
  };

  /**
   * Cancels a friend request the user sent.
   * @param requestID - id of the request
   */
  const handleRevoke = async (requestID: string) => {
    try {
      setInfo(await revokeFriendRequest(auth, requestID));
      setErr(null);
    } catch (error) {
      setErr(`${error}`);
    }
  };

  /**
   * Removes a friend.
   * @param username - username of the friend to remove
   */
  const handleRemove = async (username: string) => {
    try {
      setInfo(await removeFriend(auth, username));
      setErr(null);
    } catch (error) {
      setErr(`${error}`);
    }
  };

  return {
    info,
    err,
    setInfo,
    setErr,
    handleSend,
    handleAccept,
    handleDecline,
    handleRevoke,
    handleRemove,
  };
}
