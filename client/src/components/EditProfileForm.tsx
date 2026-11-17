import "./Profile.css";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  MAX_BIO_LENGTH,
  PROFILE_THEMES,
  bioLength,
  normalizeBio,
  type ProfileDetails,
} from "@gamenite/shared";
import useEditProfileForm from "../hooks/useEditProfileForm.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import ProfileHeader from "./ProfileHeader.tsx";

/**
 * A form for editing the logged-in user's display name, bio, avatar, and
 * password. Next to the form is a preview of the profile header as it will
 * look after saving, and a list of the fields that have been changed.
 */
export default function EditProfileForm({ details }: { details: ProfileDetails }) {
  const { user } = useLoginContext();
  const navigate = useNavigate();
  const [showPass, setShowPass] = useState(false);
  const form = useEditProfileForm(details);
  const hasChanges = form.changes.length > 0;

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
          <label htmlFor="edit-theme">Profile theme</label>
          <select
            id="edit-theme"
            className="notTooWide"
            value={form.theme}
            onChange={(e) => form.setTheme(e.target.value)}
          >
            <option value="">Default</option>
            {PROFILE_THEMES.map((theme) => (
              <option key={theme} value={theme}>
                {theme[0].toUpperCase() + theme.slice(1)}
              </option>
            ))}
          </select>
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
          />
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
