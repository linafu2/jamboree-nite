import "./Charts.css";
import type { ActivityContribution, ActivityInfo, ActivityOutcome } from "@gamenite/shared";
import { NavLink } from "react-router-dom";
import { gameNames } from "../util/consts.ts";
import { formatMetric } from "../util/chartFormat.ts";
import { ordinal } from "./ActivityContribution.tsx";

const outcomeLabels: { [key in ActivityOutcome]: string } = {
  win: "Win",
  loss: "Loss",
  draw: "Draw",
};

/**
 * The top of an activity's page: its result, the game and opponents, when it
 * was played, how long it took, and where it falls in the player's history.
 */
export default function ActivityHeader({
  activity,
  contribution,
}: {
  activity: ActivityInfo;
  contribution: ActivityContribution;
}) {
  const completed = new Date(activity.completedAt);
  const duration = activity.metrics.durationSeconds;

  return (
    <div className={`activityHeader outcomeBorder-${activity.outcome}`}>
      <span className={`resultBadge result-${activity.outcome}`}>
        {outcomeLabels[activity.outcome]}
      </span>
      <div className="activityHeaderText">
        <div className="activityHeaderTitle">
          {gameNames[activity.type]}
          {activity.opponents.length > 0 && (
            <>
              {" vs "}
              {activity.opponents.map((opponent, i) => (
                <span key={opponent.username}>
                  {i > 0 && ", "}
                  <NavLink to={`/profile/${opponent.username}`}>{opponent.display}</NavLink>
                </span>
              ))}
            </>
          )}
        </div>
        <div className="smallAndGray">
          {completed.toLocaleDateString(undefined, { dateStyle: "medium" })} at{" "}
          {completed.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          {duration !== undefined && ` · ${formatMetric(duration)} seconds`}
        </div>
      </div>
      <div className="activityPosition">
        <span className="positionChip">{ordinal(contribution.position)} game</span>
        <span className="positionChip">
          {ordinal(contribution.gamePosition)} {gameNames[activity.type]} game
        </span>
      </div>
    </div>
  );
}
