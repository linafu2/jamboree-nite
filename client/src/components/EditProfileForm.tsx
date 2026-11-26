import "./Profile.css";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ACHIEVEMENT_CATALOG,
  MAX_BIO_LENGTH,
  MAX_PROFILE_BADGES,
  MAX_SHOWCASED_ACHIEVEMENTS,
  PROFILE_BANNER_OPTIONS,
  PROFILE_DECORATION_OPTIONS,
  PROFILE_THEME_OPTIONS,
  bioLength,
  normalizeBio,
  type AchievementStatus,
  type EligibleCustomization,
  type ProfileDetails,
  type ProfileTheme,
} from "@gamenite/shared";
import useEditProfileForm from "../hooks/useEditProfileForm.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import ProfileHeader from "./ProfileHeader.tsx";
import AchievementShowcase from "./AchievementShowcase.tsx";
import ShowcasePicker from "./ShowcasePicker.tsx";
import {
  ChoiceGroup,
  DecorationGroup,
  type DecorationChoice,
  type LockedChoice,
} from "./AppearancePicker.tsx";

/**
 * A form for editing the logged-in user's display name, bio, avatar, appearance (theme,
 * banner, and decorations), title, badges, showcase, and password. Next to the form is a
 * preview of the profile header as it will look after saving, and a list of the fields that
 * have been changed.
 */
export default function EditProfileForm({
  details,
  eligible,
  achievements,
}: {
  details: ProfileDetails;
  eligible: EligibleCustomization;
  achievements: AchievementStatus[];
}) {
  const { user } = useLoginContext();
  const navigate = useNavigate();
  const [showPass, setShowPass] = useState(false);
  const form = useEditProfileForm(details);
  const hasChanges = form.changes.length > 0;

  // Each decoration is the reward of an achievement, so it says which one unlocks it
  const decorationChoices: DecorationChoice[] = PROFILE_DECORATION_OPTIONS.map((option) => {
    const achievement = ACHIEVEMENT_CATALOG.find(({ reward }) => reward?.decoration === option.id);
    return {
      ...option,
      unlocked: eligible.decorations.includes(option.id),
      unlockedBy: achievement && `${achievement.name}: ${achievement.description}`,
    };
  });

  // Titles are earned, so only unlocked ones can be picked; the rest are listed below them
  const titleOptions = eligible.titles.map((title) => {
    const achievement = ACHIEVEMENT_CATALOG.find(({ reward }) => reward?.title === title);
    return {
      id: title,
      name: title,
      description: achievement ? `From ${achievement.name}` : "Unlocked",
    };
  });
  const lockedTitles = ACHIEVEMENT_CATALOG.filter(
    ({ reward }) => reward?.title !== undefined && !eligible.titles.includes(reward.title),
  );

  // Each badge is the reward of an achievement, and looks like that achievement's icon
  const badgeChoices: LockedChoice<string>[] = ACHIEVEMENT_CATALOG.flatMap((achievement) => {
    const badge = achievement.reward?.badge;
    if (!badge) return [];
    return [
      {
        id: badge,
        name: achievement.name,
        description: "Shown next to your name",
        icon: achievement.icon,
        unlocked: eligible.badges.includes(badge),
        unlockedBy: `${achievement.name}: ${achievement.description}`,
      },
    ];
  });

  return (
    <form className="content spacedSection" onSubmit={form.handleSubmit}>
      <h2>Edit profile</h2>
      <div className="editProfileColumns">
        <div className="spacedSection">
          <label htmlFor="edit-display">Display name</label>
          <input
            id="edit-display"
            className="widefill notTooWide"
            value={form.display}
            onChange={(e) => form.setDisplay(e.target.value)}
          />
          <label htmlFor="edit-bio">Bio</label>
          <textarea
            id="edit-bio"
            className="notTooWide"
            rows={4}
            value={form.bio}
            onChange={(e) =>
              form.setBio(Array.from(e.target.value).slice(0, MAX_BIO_LENGTH).join(""))
            }
          />
          <div className="smallAndGray">
            {bioLength(normalizeBio(form.bio))}/{MAX_BIO_LENGTH} characters
          </div>
          <label htmlFor="edit-avatar">Avatar link</label>
          <input
            id="edit-avatar"
            className="widefill notTooWide"
            placeholder="https://example.com/me.png"
            value={form.avatar}
            onChange={(e) => form.setAvatar(e.target.value)}
          />
          <div className="smallAndGray">Leave blank to use your initial instead.</div>
          <hr />
          <h3>Appearance</h3>
          <div className="smallAndGray">
            Every option is shown here. Your choices appear in the preview as you pick them.
          </div>
          <ChoiceGroup
            legend="Profile theme"
            value={form.theme as ProfileTheme | ""}
            noneName="Default"
            noneDescription="The standard look"
            options={PROFILE_THEME_OPTIONS}
            onChange={form.setTheme}
            preview={(id) => (
              <span
                className="optionPreview themeSwatch"
                data-profile-theme={id || undefined}
                aria-hidden="true"
              >
                Aa
                <span className="swatchDot" />
                <span className="swatchDot" />
              </span>
            )}
          />
          <ChoiceGroup
            legend="Profile banner"
            value={form.banner}
            noneName="No banner"
            noneDescription="Just your name and bio"
            options={PROFILE_BANNER_OPTIONS}
            onChange={form.setBanner}
            preview={(id) =>
              id === "" ? (
                <span className="optionPreview noneSwatch" aria-hidden="true" />
              ) : (
                <span className="optionPreview" data-profile-banner={id} aria-hidden="true" />
              )
            }
          />
          <DecorationGroup
            legend="Decorations"
            chosen={form.decorations}
            options={decorationChoices}
            onChange={form.setDecorations}
          />
          <hr />
          <h3>Title and badges</h3>
          <div className="smallAndGray">
            Earn these by unlocking achievements. They're shown next to your name.
          </div>
          <ChoiceGroup
            legend="Title"
            value={form.title}
            noneName="No title"
            noneDescription="Just your name"
            options={titleOptions}
            onChange={form.setTitle}
            preview={(id) =>
              id === "" ? (
                <span className="optionPreview noneSwatch" aria-hidden="true" />
              ) : (
                <span className="optionPreview iconPreview" aria-hidden="true">
                  <span className="decorationIcon">🏷️</span>
                </span>
              )
            }
          />
          {lockedTitles.length > 0 && (
            <div className="smallAndGray">
              Still locked:{" "}
              {lockedTitles
                .map(
                  ({ reward, name, description }) => `${reward?.title} (${name}: ${description})`,
                )
                .join(", ")}
            </div>
          )}
          <DecorationGroup
            legend="Badges"
            chosen={form.badges}
            options={badgeChoices}
            onChange={form.setBadges}
            max={MAX_PROFILE_BADGES}
          />
          <hr />
          <h3>Showcase</h3>
          <div className="smallAndGray">
            Pick up to {MAX_SHOWCASED_ACHIEVEMENTS} unlocked achievements to feature at the top of
            your profile.
          </div>
          <ShowcasePicker
            achievements={achievements}
            chosen={form.showcase}
            onChange={form.setShowcase}
          />
          <hr />
          <label htmlFor="edit-password">New password</label>
          <div className="inlineRow">
            <input
              id="edit-password"
              type={showPass ? "text" : "password"}
              className="widefill notTooWide"
              placeholder="Leave blank to keep your password"
              value={form.password}
              onChange={(e) => form.setPassword(e.target.value)}
            />
            <button
              type="button"
              className="secondary narrow"
              aria-label="Toggle show password"
              onClick={() => setShowPass((v) => !v)}
            >
              {showPass ? "Hide" : "Reveal"}
            </button>
          </div>
          <label htmlFor="edit-confirm">Confirm new password</label>
          <input
            id="edit-confirm"
            type={showPass ? "text" : "password"}
            className="widefill notTooWide"
            value={form.confirm}
            onChange={(e) => form.setConfirm(e.target.value)}
          />
        </div>
        <aside
          className="previewPanel spacedSection"
          aria-labelledby="preview-heading"
          data-profile-theme={form.theme || undefined}
        >
          <h3 id="preview-heading">Preview</h3>
          <div className="smallAndGray">This is how your profile will look once you save.</div>
          <ProfileHeader
            display={form.display}
            username={user.username}
            bio={form.bio}
            avatar={form.avatar.trim() || null}
            createdAt={user.createdAt}
            banner={form.banner}
            decorations={form.decorations}
            title={form.title || undefined}
            badges={form.badges}
          />
          <AchievementShowcase achievements={achievements} chosen={form.showcase} />
          <h4>Unsaved changes</h4>
          {hasChanges ? (
            <ul>
              {form.changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          ) : (
            <p>No changes yet.</p>
          )}
        </aside>
      </div>
      {form.err && <p className="error-message">{form.err}</p>}
      <div className="buttonRow">
        <button className="primary narrow" disabled={!hasChanges}>
          Save changes
        </button>
        <button
          type="button"
          className="secondary narrow"
          disabled={!hasChanges}
          onClick={form.discard}
        >
          Discard changes
        </button>
        <button
          type="button"
          className="secondary narrow"
          onClick={() => navigate(`/profile/${user.username}`)}
        >
          Back to profile
        </button>
      </div>
      <div className="smallAndGray">
        After changing your display name or password, you will be logged out
      </div>
    </form>
  );
}
