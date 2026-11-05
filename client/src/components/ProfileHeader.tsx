import "./Profile.css";
import { useState, type ReactNode } from "react";
import useTimeSince from "../hooks/useTimeSince.ts";

interface ProfileHeaderProps {
  display: string;
  username: string;
  bio: string;
  avatar?: string | null;
  createdAt: Date | string;
  children?: ReactNode;
}

/**
 * The avatar image, or the first letter of the display name if there is no
 * avatar or the avatar fails to load.
 */
function Avatar({ display, avatar }: { display: string; avatar?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const label = `${display}'s avatar`;
  if (avatar && failed !== avatar) {
    return <img className="avatar" src={avatar} alt={label} onError={() => setFailed(avatar)} />;
  }
  return (
    <div className="avatar avatarFallback" role="img" aria-label={label}>
      {[...display][0]?.toUpperCase() ?? "?"}
    </div>
  );
}

/**
 * The top of a profile: avatar, names, and bio. Used both for the profile
 * page and for the edit page's preview of unsaved changes. Anything passed as
 * children (like an Edit Profile button) is shown under the bio.
 */
export default function ProfileHeader({
  display,
  username,
  bio,
  avatar,
  createdAt,
  children,
}: ProfileHeaderProps) {
  const timeSince = useTimeSince();
  return (
    <header className="profileHeader">
      <Avatar display={display} avatar={avatar} />
      <div className="spacedSection">
        <h2>{display}</h2>
        <div className="smallAndGray">
          @{username} · Account created {timeSince(createdAt)}
        </div>
        {bio ? <p>{bio}</p> : <p className="smallAndGray">No bio yet.</p>}
        {children}
      </div>
    </header>
  );
}
