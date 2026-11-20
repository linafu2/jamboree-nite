import { type NotificationInfo, withAuth, zNotificationAction } from "@gamenite/shared";
import { z } from "zod";
import { checkAuth } from "../services/auth.service.ts";
import {
  clearNotifications,
  deleteNotification,
  getNotifications,
} from "../services/notification.service.ts";
import { type RestAPI } from "../types.ts";

/**
 * Handle POST requests to `/api/notification/list` by returning the
 * logged-in user's notifications, newest first.
 */
export const postList: RestAPI<NotificationInfo[]> = async (req, res) => {
  const body = withAuth(z.object({})).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  res.send(await getNotifications(user.userId));
};

/**
 * Handle POST requests to `/api/notification/delete` by deleting one of the
 * logged-in user's notifications. Returns their remaining notifications.
 */
export const postDelete: RestAPI<NotificationInfo[]> = async (req, res) => {
  const body = withAuth(zNotificationAction).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    res.send(await deleteNotification(user, body.data.payload.notificationId));
  } catch (error) {
    res.status(404).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Handle POST requests to `/api/notification/clear` by deleting all of the
 * logged-in user's notifications. Returns their (now empty) notifications.
 */
export const postClear: RestAPI<NotificationInfo[]> = async (req, res) => {
  const body = withAuth(z.object({})).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  await clearNotifications(user);
  res.send(await getNotifications(user.userId));
};
