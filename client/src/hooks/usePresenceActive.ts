import { useEffect } from "react";
import useAuth from "./useAuth.ts";
import useLoginContext from "./useLoginContext.ts";

/** The most often this page tells the server the player is active, in milliseconds */
const ACTIVE_MS = 60 * 1000;

/** Events that mean the player is using the page */
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];

/**
 * Custom hook that tells the server the logged-in player is active: when the
 * page opens or reconnects, when they come back to the tab, and while they
 * use the page. When the player logs out, it tells the server this page has
 * left.
 * @throws if outside a LoginContext
 */
export default function usePresenceActive() {
  const auth = useAuth();
  const { socket } = useLoginContext();

  useEffect(() => {
    let lastSent = 0;
    const send = () => {
      lastSent = Date.now();
      socket.emit("presenceActive", { auth, payload: null });
    };
    const handleActivity = () => {
      if (document.visibilityState === "visible" && Date.now() - lastSent >= ACTIVE_MS) {
        send();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") send();
    };

    socket.on("connect", send);
    ACTIVITY_EVENTS.forEach((name) =>
      window.addEventListener(name, handleActivity, { passive: true }),
    );
    document.addEventListener("visibilitychange", handleVisibility);
    send();

    return () => {
      socket.off("connect", send);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, handleActivity));
      document.removeEventListener("visibilitychange", handleVisibility);
      socket.emit("presenceLeave", { auth, payload: null });
    };
  }, [auth, socket]);
}
