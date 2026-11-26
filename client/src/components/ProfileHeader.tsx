import "./Profile.css";
import "./Appearance.css";
import { useState, type CSSProperties, type ReactNode } from "react";
import { ACHIEVEMENT_CATALOG, PROFILE_BANNERS, PROFILE_DECORATIONS } from "@gamenite/shared";
import useTimeSince from "../hooks/useTimeSince.ts";

interface ProfileHeaderProps {
  display: string;
  username: string;
  bio: string;
  avatar?: string | null;
  createdAt: Date | string;
  /** The chosen banner, if any. One this version does not know is not shown. */
  banner?: string | null;
  /** The chosen decorations. Ones this version does not know are not shown. */
  decorations?: string[];
  title?: string;
  badges?: string[];
  children?: ReactNode;
}

/** How many pieces one decoration is made of (flakes, bubbles, pieces of confetti, ...) */
const PIECES_PER_DECORATION = 14;

/**
 * Where piece `i` of a decoration sits, as percentages of the header. The pieces are
 * spread out in a fixed pattern, so a profile looks the same every time it is shown.
 */
function piecePosition(i: number): CSSProperties {
  return {
    "--i": i,
    "--x": (i * 37 + 11) % 97,
    "--y": (i * 53 + 7) % 89,
  } as CSSProperties;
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
 * The top of a profile: banner, avatar, names, and bio, with the chosen decorations
 * drawn over it. Used both for the profile page and for the edit page's preview of
 * unsaved changes. Anything passed as children (like an Edit Profile button) is shown
 * under the bio.
 */
export default function ProfileHeader({
  display,
  username,
  bio,
  avatar,
  createdAt,
  banner,
  decorations = [],
  title,
  badges = [],
  children,
}: ProfileHeaderProps) {
  const timeSince = useTimeSince();
  const shownBanner = PROFILE_BANNERS.find((known) => known === banner);
  const shownDecorations = PROFILE_DECORATIONS.filter((known) => decorations.includes(known));
  // Each badge looks like the icon of the achievement that rewards it
  const shownBadges = ACHIEVEMENT_CATALOG.flatMap(({ name, icon, reward }) =>
    reward?.badge && badges.includes(reward.badge) ? [{ id: reward.badge, name, icon }] : [],
  );
  return (
    <header className="profileHeader">
      {shownBanner && (
        <div className="profileBanner" data-profile-banner={shownBanner} aria-hidden="true" />
      )}
      <div className="profileHeaderBody">
        <Avatar display={display} avatar={avatar} />
        <div className="spacedSection">
          <div className="profileNameRow">
            <h2>{display}</h2>
            {shownBadges.length > 0 && (
              <span className="profileBadges">
                {shownBadges.map(({ id, name, icon }) => (
                  <span key={id} role="img" aria-label={`${name} badge`} title={`${name} badge`}>
                    {icon}
                  </span>
                ))}
              </span>
            )}
            {title && <span className="profileTitle">{title}</span>}
          </div>
          <div className="smallAndGray">
            @{username} · Account created {timeSince(createdAt)}
          </div>
          {bio ? <p>{bio}</p> : <p className="smallAndGray">No bio yet.</p>}
          {children}
        </div>
      </div>
      {shownDecorations.length > 0 && (
        <div className="profileDecorations" aria-hidden="true">
          {shownDecorations.map((decoration) => (
            <div key={decoration} className={`decorationLayer decoration-${decoration}`}>
              {Array.from({ length: PIECES_PER_DECORATION }, (_, i) => (
                <span key={i} style={piecePosition(i)} />
              ))}
            </div>
          ))}
        </div>
      )}
    </header>
  );
}
