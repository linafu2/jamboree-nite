import { NavLink, useParams } from "react-router-dom";

import useProfile from "../hooks/useProfile";
import { ActivityMetricsChart } from "../components/ActivityResults";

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
      <section className="spacedSection">
        <h2>Game details for {profile.user.display}</h2>
        <NavLink to={`/profile/${profile.user.username}/history`}>Back to activity history</NavLink>
      </section>
      <ActivityMetricsChart username={profile.user.username} activityId={activityId!} standalone />
    </div>
  );
}
