import { NavLink, useParams } from "react-router-dom";
import ActivityContribution from "../components/ActivityContribution";
import { PairedBars } from "../components/Charts";
import useAsyncData from "../hooks/useAsyncData";
import { getActivityMetrics } from "../services/profileService";
import { metricLabel, formatMetric } from "../util/chartFormat";
import { gameNames } from "../util/consts";
import useProfile from "../hooks/useProfile";

/**
 * Loads one activity's metrics and charts them against the player's
 * averages, followed by how the activity changed the player's statistics
 */
export function ActivityMetricsChart({
  username,
  activityId,
  showLink = true,
}: {
  username: string;
  activityId: string;
  showLink?: boolean;
}) {
  const info = useAsyncData(`${username}/${activityId}`, () =>
    getActivityMetrics(username, activityId),
  );
  if ("message" in info) return <p>{info.message}</p>;

  return (
    <>
      {info.metrics.length === 0 ? (
        <p>This activity has no detailed results.</p>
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
      <h4>How this game changed your statistics</h4>
      <ActivityContribution contribution={info.contribution} game={info.activity.type} />
      {showLink && (
        <NavLink to={`/profile/${username}/activity/${encodeURIComponent(activityId)}`}>
          Open this game's page
        </NavLink>
      )}
    </>
  );
}

/**
 * One activity's page: its detailed results compared with the player's
 * averages, and how it changed their overall statistics.
 */
export default function ActivityDetail() {
  const { username, activityId } = useParams();

  // non-nullish assertions are okay here given that ActivityDetail is only called
  // in a route with `:username` and `:activityId` on the path
  const profile = useProfile(username!);
  if ("message" in profile) return <div className="content">{profile.message}</div>;

  return (
    <div className="content" data-profile-theme={profile.details.customization.theme}>
      <div className="spacedSection">
        <h2>Game details for {profile.user.display}</h2>
        <NavLink to={`/profile/${profile.user.username}/history`}>Back to activity history</NavLink>
      </div>
      <ActivityMetricsChart
        username={profile.user.username}
        activityId={activityId!}
        showLink={false}
      />
    </div>
  );
}