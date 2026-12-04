import "./NotificationCenter.css";
import { type MouseEvent, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { NotificationInfo } from "@gamenite/shared";
import useNotifications from "../hooks/useNotifications.ts";

/** At most this many toasts are shown at once; the rest are still in the panel */
const MAX_TOASTS = 3;

/**
 * What a notification says.
 */
export function notificationText({ kind, sentBy, tournamentName }: NotificationInfo): string {
  switch (kind) {
    case "tournamentInvite":
      return `${sentBy.username} has sent you a tournament invite`;
    case "tournamentAccepted":
      return `${sentBy.username} added you to ${tournamentName}`;
    case "tournamentWaitlisted":
      return `${sentBy.username} put you on the waitlist for ${tournamentName}`;
    case "tournamentRemoved":
      return `${sentBy.username} removed you from the waitlist for ${tournamentName}`;
    case "tournamentRequestDeclined":
      return `${sentBy.username} declined your request to join ${tournamentName}`;
    case "tournamentLeaveRequested":
      return `${sentBy.username} asked to leave ${tournamentName}`;
    case "tournamentReplaced":
      return `${sentBy.username} found a replacement for you in ${tournamentName}, so you've left`;
    case "tournamentReplacementElected":
      return `${sentBy.username} picked you to take an open spot in ${tournamentName}`;
    case "tournamentReplacedByBot":
      return `An AI bot took your spot in ${tournamentName}, so you've left`;
    case "tournamentMuted":
      return `${sentBy.username} has muted you in ${tournamentName}`;
    case "tournamentGameReady":
      return `Your next game in ${tournamentName} is ready to play`;
  }
}

/**
 * One notification: clicking it opens its chat or tournament, and its "x" deletes it.
 */
function NotificationItem({
  notification,
  className,
  onOpen,
  onDismiss,
}: {
  notification: NotificationInfo;
  className: string;
  onOpen: (notification: NotificationInfo) => void;
  onDismiss: (notificationId: string) => void;
}) {
  return (
    <div className={`notificationItem ${className}`}>
      <button type="button" className="notificationOpen" onClick={() => onOpen(notification)}>
        <span aria-hidden="true">🏆 </span>
        {notificationText(notification)}
      </button>
      <button
        type="button"
        className="notificationDismiss"
        aria-label="Dismiss notification"
        onClick={(e: MouseEvent) => {
          // Dismissing must never also open the chat
          e.stopPropagation();
          onDismiss(notification.notificationId);
        }}
      >
        ✕
      </button>
    </div>
  );
}

/**
 * The notifications in the bottom-left corner: new notifications pop up as
 * toasts, and the bell opens a panel listing all of them.
 */
export default function NotificationCenter() {
  const navigate = useNavigate();
  const { notifications, toasts, dismiss, clearAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const centerRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Close the panel when the user clicks outside it or presses Escape
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: globalThis.MouseEvent) => {
      if (!centerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        bellRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  /**
   * Goes to where a notification points (a chat or a tournament lobby). The
   * notification has been seen, so delete it.
   */
  const openNotification = (notification: NotificationInfo) => {
    dismiss(notification.notificationId);
    setOpen(false);
    void navigate(notification.link);
  };

  const count = notifications.length;

  return (
    <div className="notificationCenter" ref={centerRef}>
      {open ? (
        <section id={panelId} className="notificationPanel" aria-label="Notifications">
          <h2 className="notificationPanelTitle">Notifications</h2>
          {count === 0 ? (
            <p className="notificationEmpty smallAndGray">No notifications</p>
          ) : (
            <>
              <ul className="notificationList">
                {notifications.map((notification) => (
                  <li key={notification.notificationId}>
                    <NotificationItem
                      notification={notification}
                      className="notificationRow"
                      onOpen={openNotification}
                      onDismiss={dismiss}
                    />
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="notificationClearAll"
                aria-label="Clear all notifications"
                onClick={clearAll}
              >
                Clear all
              </button>
            </>
          )}
        </section>
      ) : (
        // A labelled live region rather than role="status", so it doesn't compete
        // with a page's own status messages
        <div
          className="notificationToasts"
          role="region"
          aria-label="New notifications"
          aria-live="polite"
        >
          {toasts.slice(0, MAX_TOASTS).map((notification) => (
            <NotificationItem
              key={notification.notificationId}
              notification={notification}
              className="notificationToast"
              onOpen={openNotification}
              onDismiss={dismiss}
            />
          ))}
        </div>
      )}

      <button
        type="button"
        ref={bellRef}
        className={`notificationBell ${open ? "notificationBellOpen" : ""}`}
        aria-label={count > 0 ? `Open notifications (${count})` : "Open notifications"}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">🔔</span>
        {count > 0 && (
          <span className="notificationBadge" aria-hidden="true">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
    </div>
  );
}
