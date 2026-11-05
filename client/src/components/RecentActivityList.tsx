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
 * The profile's recent activity section: the most recently completed games,
 * with the outcome, opponents, and how long ago each finished.
 */
export default function RecentActivityList({ activities }: { activities: ActivityInfo[] }) {
  const timeSince = useTimeSince();
  return (
    <section aria-labelledby="activity-heading" className="spacedSection">
      <h3 id="activity-heading">Recent activity</h3>
      {activities.length === 0 ? (
        <p>No activity yet.</p>
      ) : (
        <ul className="plainList">
          {activities.map((activity) => (
            <li className="activityItem" key={activity.activityId}>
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
              <span className="smallAndGray">{timeSince(activity.completedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
