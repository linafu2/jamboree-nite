import "./AchievementIcons.css";
import { useEffect, useId, useRef, useState } from "react";
import { LEADERBOARD_ACHIEVEMENT_ICONS, type LeaderboardAchievement } from "@gamenite/shared";

/**
 * One achievement icon. Hovering over it, focusing it with the keyboard, or
 * tapping it shows a tooltip with the achievement's name and description;
 * clicking it opens the list of all the player's achievements.
 */
function AchievementIcon({
  achievement,
  onOpen,
}: {
  achievement: LeaderboardAchievement;
  onOpen: () => void;
}) {
  const [showTip, setShowTip] = useState(false);
  const tipId = useId();
  return (
    <span
      className="achievementIcon"
      onMouseEnter={() => setShowTip(true)}
      onMouseLeave={() => setShowTip(false)}
    >
      <button
        type="button"
        className="achievementIconButton"
        aria-label={achievement.name}
        aria-describedby={tipId}
        onFocus={() => setShowTip(true)}
        onBlur={() => setShowTip(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setShowTip(false);
        }}
        onClick={onOpen}
      >
        <span aria-hidden="true">{achievement.icon}</span>
      </button>
      {/* Always rendered, so screen readers can read it as the description */}
      <span id={tipId} role="tooltip" className="achievementTip" hidden={!showTip}>
        <strong>{achievement.name}</strong>
        <span>{achievement.description}</span>
      </span>
    </span>
  );
}

/**
 * A pop-up listing every achievement a player has unlocked. Pressing Escape
 * or the Close button closes it.
 */
function AchievementsDialog({
  open,
  playerName,
  achievements,
  onClose,
}: {
  open: boolean;
  playerName: string;
  achievements: LeaderboardAchievement[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="achievementsDialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id={titleId}>{playerName}'s achievements</h2>
      <ul className="achievementsDialogList">
        {achievements.map((achievement) => (
          <li key={achievement.achievementId}>
            <span className="achievementsDialogIcon" aria-hidden="true">
              {achievement.icon}
            </span>
            <span>
              <strong>{achievement.name}</strong>
              <span className="smallAndGray"> {achievement.description}</span>
              <span className="smallAndGray achievementsDialogMeta">
                Unlocked {new Date(achievement.unlockedAt).toLocaleDateString()} ·{" "}
                {achievement.unlockedBy === 1
                  ? "1 player has it"
                  : `${achievement.unlockedBy} players have it`}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="achievementsDialogButtons">
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}

/**
 * A player's achievements on a leaderboard row: the rarest few as icons (the
 * list arrives rarest first), then "+N" for the rest. Clicking an icon or
 * "+N" opens the list of all of them.
 *
 * @param playerName - Whose achievements these are, for labels
 * @param achievements - Every achievement the player has unlocked, rarest first
 */
export default function AchievementIcons({
  playerName,
  achievements,
}: {
  playerName: string;
  achievements: LeaderboardAchievement[];
}) {
  const [open, setOpen] = useState(false);
  if (achievements.length === 0) {
    return <span className="smallAndGray">No achievements yet</span>;
  }
  const shown = achievements.slice(0, LEADERBOARD_ACHIEVEMENT_ICONS);
  const more = achievements.length - shown.length;
  return (
    <span className="achievementIcons" role="group" aria-label={`${playerName}'s achievements`}>
      {shown.map((achievement) => (
        <AchievementIcon
          key={achievement.achievementId}
          achievement={achievement}
          onOpen={() => setOpen(true)}
        />
      ))}
      {more > 0 && (
        <button
          type="button"
          className="achievementMore"
          aria-label={`Show all ${achievements.length} of ${playerName}'s achievements`}
          onClick={() => setOpen(true)}
        >
          +{more}
        </button>
      )}
      <AchievementsDialog
        open={open}
        playerName={playerName}
        achievements={achievements}
        onClose={() => setOpen(false)}
      />
    </span>
  );
}
