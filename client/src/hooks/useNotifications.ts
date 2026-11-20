import { useCallback, useEffect, useRef, useState } from "react";
import type { NotificationInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useLoginContext from "./useLoginContext.ts";
import {
  clearNotifications,
  deleteNotification,
  getNotifications,
} from "../services/notificationService.ts";

/** How long a new notification pops up as a toast, in milliseconds */
export const TOAST_DURATION_MS = 8000;

/**
 * Custom hook to keep the logged-in user's notifications: loads them from
 * the server, adds new ones as they arrive over the socket, and deletes them.
 * @throws if outside a LoginContext
 * @returns
 * - `notifications`: the user's notifications, newest first
 * - `toasts`: the notifications that just arrived and should pop up, newest first
 * - `hideToast`: stops showing a notification as a toast, without deleting it
 * - `dismiss`: deletes a notification
 * - `clearAll`: deletes all of the user's notifications
 */
export default function useNotifications() {
  const auth = useAuth();
  const { socket } = useLoginContext();
  const [notifications, setNotifications] = useState<NotificationInfo[]>([]);
  const [toastIds, setToastIds] = useState<string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const hideToast = useCallback((notificationId: string) => {
    clearTimeout(timers.current.get(notificationId));
    timers.current.delete(notificationId);
    setToastIds((ids) => ids.filter((id) => id !== notificationId));
  }, []);

  /** Loads the user's notifications from the server */
  const reload = useCallback(
    () =>
      getNotifications(auth)
        .then(setNotifications)
        .catch(() => {
          // Keep what we have; the next reload or new notification will catch up
        }),
    [auth],
  );

  useEffect(() => {
    const handleNew = (notification: NotificationInfo) => {
      setNotifications((list) => [
        notification,
        ...list.filter(({ notificationId }) => notificationId !== notification.notificationId),
      ]);
      setToastIds((ids) => [notification.notificationId, ...ids]);
      timers.current.set(
        notification.notificationId,
        setTimeout(() => hideToast(notification.notificationId), TOAST_DURATION_MS),
      );
    };
    // Joining the user's room is harmless if another hook already did
    const subscribe = () => {
      socket.emit("userSubscribe", { auth, payload: null });
      void reload(); // catch up on anything sent while disconnected
    };

    socket.on("notificationNew", handleNew);
    socket.on("connect", subscribe);
    subscribe();

    return () => {
      socket.off("notificationNew", handleNew);
      socket.off("connect", subscribe);
    };
  }, [auth, socket, reload, hideToast]);

  // Stop any pending toast timers when the user logs out
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  /** Deletes a notification, here and on the server */
  const dismiss = useCallback(
    (notificationId: string) => {
      hideToast(notificationId);
      setNotifications((list) => list.filter((n) => n.notificationId !== notificationId));
      void deleteNotification(auth, notificationId).catch(() => void reload());
    },
    [auth, hideToast, reload],
  );

  /** Deletes all of the user's notifications, here and on the server */
  const clearAll = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    setToastIds([]);
    setNotifications([]);
    void clearNotifications(auth).catch(() => void reload());
  }, [auth, reload]);

  const toasts = toastIds
    .map((id) => notifications.find(({ notificationId }) => notificationId === id))
    .filter((n): n is NotificationInfo => n !== undefined);

  return { notifications, toasts, hideToast, dismiss, clearAll };
}
