import { useCallback, useContext } from "react";
import { TimeContext } from "../contexts/TimeContext";
import { formatTime } from "../util/formatTime";

export default function useMessageTime() {
  const now = useContext(TimeContext);

  return useCallback((date: string | Date) => formatTime(date, now ?? new Date()), [now]);
}
