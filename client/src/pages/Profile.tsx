import { useNavigate, useParams } from "react-router-dom";
import useLoginContext from "../hooks/useLoginContext.ts";
import useProfile from "../hooks/useProfile.ts";
import ProfileHeader from "../components/ProfileHeader.tsx";
import LevelSummary from "../components/LevelSummary.tsx";
import StatisticsSummary from "../components/StatisticsSummary.tsx";
import AchievementSummary from "../components/AchievementSummary.tsx";
import AchievementShowcase from "../components/AchievementShowcase.tsx";
import TournamentBadges from "../components/TournamentBadges.tsx";
import { useProfileTournamentBadges } from "../hooks/useAwardCeremony.ts";
import RecentActivityList from "../components/RecentActivityList.tsx";

/**
 * A user's profile page: who they are, their level and XP, their statistics, their achievements,
 * and their recent activity. The logged-in user also gets a button to edit
 * their own profile.
 */
export default function Profile() {
  const { username } = useParams();
  const { user } = useLoginContext();
  const navigate = useNavigate();

  // non-nullish assertion is okay here given that Profile is only called in a
  // route with `:username` on the path
  const profile = useProfile(username!);
  const tournamentBadges = useProfileTournamentBadges(username!);
  if ("message" in profile) return <div className="content">{profile.message}</div>;

  return (
    <div className="content" data-profile-theme={profile.details.customization.theme}>
      <ProfileHeader
        display={profile.user.display}
        username={profile.user.username}
        bio={profile.details.bio}
        avatar={profile.details.avatar}
        createdAt={profile.user.createdAt}
        banner={profile.details.customization.banner}
        decorations={profile.details.customization.decorations}
        title={profile.details.customization.title}
        badges={profile.details.customization.badges}
      >
        {user.username === profile.user.username && (
          <div>
            <button
              className="primary narrow"
              onClick={() => navigate(`/profile/${user.username}/edit`)}
            >
              Edit Profile
            </button>
          </div>
        )}
      </ProfileHeader>
      <AchievementShowcase
        achievements={profile.achievements}
        chosen={profile.details.customization.showcase}
      />
      <LevelSummary level={profile.level} />
      <hr />
      <StatisticsSummary username={profile.user.username} statistics={profile.statistics} />
      <hr />
      <AchievementSummary achievements={profile.achievements} username={profile.user.username}>
        <TournamentBadges badges={tournamentBadges} />
      </AchievementSummary>
      <hr />
      <RecentActivityList username={profile.user.username} activities={profile.recentActivity} />
    </div>
  );
}
