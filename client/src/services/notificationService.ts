import type { ErrorMsg, NotificationInfo, UserAuth } from "@gamenite/shared";
import { api } from "./api.ts";

const NOTIFICATION_API_URL = `/api/notification`;

/**
 * Sends a POST request to a notification route. Every notification route
 * returns the user's notifications, newest first.
 *
 * @param path - The notification route: "list", "delete", or "clear"
 * @param auth - The logged-in user's credentials
 * @param payload - The data for the route
 * @returns The user's notifications, newest first
 */
const postNotification = async (
  path: string,
  auth: UserAuth,
  payload: object,
): Promise<NotificationInfo[]> => {
  // Accept 4xx responses so the server's error message reaches the page
  const res = await api.post<NotificationInfo[] | ErrorMsg>(
    `${NOTIFICATION_API_URL}/${path}`,
    { auth, payload },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Gets the logged-in user's notifications, newest first.
 */
export const getNotifications = (auth: UserAuth) => postNotification("list", auth, {});

/**
 * Deletes one of the logged-in user's notifications.
 * @returns the user's remaining notifications
 */
export const deleteNotification = (auth: UserAuth, notificationId: string) =>
  postNotification("delete", auth, { notificationId });

/**
 * Deletes all of the logged-in user's notifications.
 * @returns the user's (now empty) notifications
 */
export const clearNotifications = (auth: UserAuth) => postNotification("clear", auth, {});
