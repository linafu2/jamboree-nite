import "./Profile.css";
import type { ActivityInfo } from "@gamenite/shared";
import { NavLink } from "react-router-dom";
import ActivityItem from "./ActivityItem.tsx";

/**
 * The profile's recent activity section: the most recently completed games,
 * with the outcome, opponents, and how long ago each finished, and a link to
 * the full history, which can be filtered and sorted.
 */
export default function RecentActivityList({
  username,
  activities,
}: {
  username: string;
  activities: ActivityInfo[];
}) {
  return (
    <section aria-labelledby="activity-heading" className="spacedSection">
      <h3 id="activity-heading">Recent activity</h3>
      {activities.length === 0 ? (
        <p>No activity yet.</p>
      ) : (
        <ul className="plainList">
          {activities.map((activity) => (
            <ActivityItem key={activity.activityId} username={username} activity={activity} />
          ))}
        </ul>
      )}
      <NavLink to={`/profile/${username}/history`}>View full activity history</NavLink>
    </section>
  );
}
