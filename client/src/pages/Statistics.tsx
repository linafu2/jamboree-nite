import { NavLink, useParams } from "react-router-dom";
import useProfile from "../hooks/useProfile.ts";
import TrendChart from "../components/TrendChart.tsx";
import PeriodComparison from "../components/PeriodComparison.tsx";
import ActivityResults from "../components/ActivityResults.tsx";

/**
 * A user's statistics page: how their statistics changed over time, a
 * comparison of two time periods, and the detailed results of any one activity.
 */
export default function Statistics() {
  const { username } = useParams();

  // non-nullish assertion is okay here given that Statistics is only called in a
  // route with `:username` on the path
  const profile = useProfile(username!);
  if ("message" in profile) return <div className="content">{profile.message}</div>;

  return (
    <div className="content" data-profile-theme={profile.details.customization.theme}>
      <section className="spacedSection">
        <h2>Statistics for {profile.user.display}</h2>
        <NavLink to={`/profile/${profile.user.username}`}>Back to profile</NavLink>
      </section>
      <TrendChart username={profile.user.username} />
      <hr />
      <PeriodComparison username={profile.user.username} />
      <hr />
      <ActivityResults username={profile.user.username} />
    </div>
  );
}
