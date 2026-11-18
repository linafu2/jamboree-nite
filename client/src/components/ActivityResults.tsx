import "./Charts.css";
import { useState } from "react";
import { type ActivityOutcome } from "@gamenite/shared";
import useAsyncData from "../hooks/useAsyncData.ts";
import { getActivityList, getActivityMetrics } from "../services/profileService.ts";
import { gameNames } from "../util/consts.ts";
import { formatDay, formatMetric, metricLabel } from "../util/chartFormat.ts";
import { PairedBars } from "./Charts.tsx";
import ActivityHeader from "./ActivityHeader.tsx";
import { NavLink } from "react-router-dom";
import ActivityContribution from "./ActivityContribution.tsx";

const outcomeLabels: { [key in ActivityOutcome]: string } = {
  win: "Win",
  loss: "Loss",
  draw: "Draw",
};

/**
 * Lets the player pick one of their activities and see its detailed results
 * (like moves and duration) charted against their averages for that game.
 */
export default function ActivityResults({ username }: { username: string }) {
  const activities = useAsyncData(username, () => getActivityList(username));
  const [selected, setSelected] = useState("");

  return (
    <section aria-labelledby="results-heading" className="spacedSection">
      <h3 id="results-heading">Activity results</h3>
      {"message" in activities ? (
        <p>{activities.message}</p>
      ) : activities.length === 0 ? (
        <p>No activity yet.</p>
      ) : (
        <>
          <div className="chartControls">
            <label>
              Activity
              <select
                aria-label="Activity"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                {activities.map(({ activityId, completedAt, type, outcome, opponents }) => (
                  <option key={activityId} value={activityId}>
                    {formatDay(completedAt)} · {gameNames[type]} · {outcomeLabels[outcome]}
                    {opponents.length > 0 &&
                      ` vs ${opponents.map(({ display }) => display).join(", ")}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ActivityMetricsChart
            username={username}
            activityId={selected || activities[0].activityId}
          />
        </>
      )}
    </section>
  );
}

/**
 * Loads and charts one activity's metrics against the player's averages
 */
export function ActivityMetricsChart({
  username,
  activityId,
  standalone = false,
}: {
  username: string;
  activityId: string;
  standalone?: boolean;
}) {
  const info = useAsyncData(`${username}/${activityId}`, () =>
    getActivityMetrics(username, activityId),
  );
  if ("message" in info) return <p>{info.message}</p>;
  if (info.metrics.length === 0) return <p>This activity has no detailed results.</p>;

  return (
    <div className="activityDetails">
      {standalone && <ActivityHeader activity={info.activity} contribution={info.contribution} />}

      <section className="detailCard" aria-labelledby={`results-${activityId}`}>
        <h4 id={`results-${activityId}`}>Results</h4>
        {info.metrics.length === 0 ? (
          <p className="smallAndGray">This game has no detailed results.</p>
        ) : (
          <PairedBars
            title="This game's results and your averages"
            firstName="This game"
            secondName={`Your average over ${info.sampleSize} ${gameNames[info.activity.type]} ${info.sampleSize === 1 ? "game" : "games"}`}
            rows={info.metrics.map(({ name, value, average }) => ({
              label: metricLabel(name),
              first: value,
              second: average,
              format: formatMetric,
            }))}
          />
        )}
      </section>

      <section className="detailCard" aria-labelledby={`impact-${activityId}`}>
        <h4 id={`impact-${activityId}`}>How this game changed your statistics</h4>
        <ActivityContribution
          contribution={info.contribution}
          game={info.activity.type}
          outcome={info.activity.outcome}
        />
      </section>

      {!standalone && (
        <NavLink
          className="detailLink"
          to={`/profile/${username}/activity/${encodeURIComponent(activityId)}`}
        >
          Open this game's page →
        </NavLink>
      )}
    </div>
  );
}
