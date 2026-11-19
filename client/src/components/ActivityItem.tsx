import "./Profile.css";
import type { ActivityInfo, ActivityOutcome } from "@gamenite/shared";
import { NavLink } from "react-router-dom";
import useTimeSince from "../hooks/useTimeSince.ts";
import { gameNames } from "../util/consts.ts";

const outcomeLabels: { [key in ActivityOutcome]: string } = {
  win: "Win",
  loss: "Loss",
  draw: "Draw",
};

/**
 * One line of an activity list: the outcome, the game and its opponents, and
 * how long ago it finished. Hover over the time to see the exact date.
 */
export default function ActivityItem({ activity }: { activity: ActivityInfo }) {
  const timeSince = useTimeSince();
  return (
    <li className="activityItem">
      <span className={`outcome outcome-${activity.outcome}`}>
        {outcomeLabels[activity.outcome]}
      </span>
      <span>
        {gameNames[activity.type]} vs{" "}
        {activity.opponents.map((opponent, i) => (
          <span key={opponent.username}>
            {i > 0 && ", "}
            <NavLink to={`/profile/${opponent.username}`}>{opponent.display}</NavLink>
          </span>
        ))}
      </span>
      <span className="smallAndGray" title={new Date(activity.completedAt).toLocaleString()}>
        {timeSince(activity.completedAt)}
      </span>
    </li>
  );
}
