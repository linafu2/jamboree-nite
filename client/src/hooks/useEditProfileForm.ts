import { useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router-dom";
import useLoginContext from "./useLoginContext.ts";
import useAuth from "./useAuth.ts";
import useViewerTheme from "./useViewerTheme.ts";
import { updateUser } from "../services/userService.ts";
import { updateProfile } from "../services/profileService.ts";
import {
  ACHIEVEMENT_CATALOG,
  PROFILE_BANNERS,
  PROFILE_DECORATIONS,
  describeProfileUpdateError,
  normalizeBio,
  zProfileUpdateRequest,
  type ProfileBanner,
  type ProfileDecoration,
  type ProfileDetails,
  type ProfileTheme,
  type ProfileUpdateRequest,
  type UserUpdateRequest,
} from "@gamenite/shared";

/** Every badge an achievement rewards, in the order the achievements are listed */
const BADGE_IDS = ACHIEVEMENT_CATALOG.flatMap(({ reward }) => reward?.badge ?? []);

/**
 * Keeps the decorations that exist, once each, in the order they are listed in the picker.
 * What is saved on a profile is not trusted to only hold decorations this version knows.
 */
function knownDecorations(ids: string[]): ProfileDecoration[] {
  return PROFILE_DECORATIONS.filter((decoration) => ids.includes(decoration));
}

/** Keeps the badges that exist, once each, in the order they are listed in the picker */
function knownBadges(ids: string[]): string[] {
  return BADGE_IDS.filter((badge) => ids.includes(badge));
}

/** The banner if it is one this version knows, and "" (no banner) otherwise */
function knownBanner(id: string | undefined): ProfileBanner | "" {
  return PROFILE_BANNERS.find((banner) => banner === id) ?? "";
}

/**
 * Custom hook to manage profile form logic. The form edits a draft.
 * Nothing is saved until the form is submitted, and `discard` throws the draft away.
 * @param saved - the profile details as they are currently saved
 * @returns an object containing
 *  - Draft values `display`, `bio`, `avatar`, `theme`, `banner`, `decorations`, `title`,
 *    `badges`, `showcase`, `password`, and `confirm` (`theme` is "" for the default theme,
 *    `banner` is "" for no banner, `title` is "" for no title, and `showcase` is the ids of
 *    the featured achievements, in order)
 *  - Setters `setDisplay`, `setBio`, `setAvatar`, `setTheme`, `setBanner`, `setDecorations`,
 *    `setTitle`, `setBadges`, `setShowcase`, `setPassword`, and `setConfirm`
 *  - `changes`, the names of the fields that differ from what is saved
 *  - Possibly-null error message `err`
 *  - `discard`, which resets the draft to what is saved
 *  - Submission handler `handleSubmit`
 */
export default function useEditProfileForm(saved: ProfileDetails) {
  const { user, reset } = useLoginContext();
  const auth = useAuth();
  const navigate = useNavigate();
  const viewerTheme = useViewerTheme();
  const savedAvatar = saved.avatar ?? "";
  const savedTheme = saved.customization.theme ?? "";
  const savedBanner = knownBanner(saved.customization.banner);
  const savedDecorations = knownDecorations(saved.customization.decorations);
  const savedTitle = saved.customization.title ?? "";
  const savedBadges = knownBadges(saved.customization.badges);
  const savedShowcase = saved.customization.showcase;
  const [display, setDisplay] = useState(user.display);
  const [bio, setBio] = useState(saved.bio);
  const [avatar, setAvatar] = useState(savedAvatar);
  const [theme, setTheme] = useState(savedTheme);
  const [banner, setBanner] = useState<ProfileBanner | "">(savedBanner);
  const [decorations, setDecorations] = useState<ProfileDecoration[]>(savedDecorations);
  const [title, setTitle] = useState(savedTitle);
  const [badges, setBadges] = useState<string[]>(savedBadges);
  const [showcase, setShowcase] = useState<string[]>(savedShowcase);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<null | string>(null);

  const displayChanged = display !== user.display;
  const bioChanged = normalizeBio(bio) !== saved.bio;
  const avatarChanged = avatar.trim() !== savedAvatar;
  const themeChanged = theme !== savedTheme;
  const bannerChanged = banner !== savedBanner;
  const decorationsChanged =
    decorations.length !== savedDecorations.length ||
    decorations.some((decoration) => !savedDecorations.includes(decoration));
  const titleChanged = title !== savedTitle;
  const badgesChanged =
    badges.length !== savedBadges.length || badges.some((badge) => !savedBadges.includes(badge));
  // The order of the showcase is part of what is saved, so a different order is a change
  const showcaseChanged =
    showcase.length !== savedShowcase.length ||
    showcase.some((id, index) => id !== savedShowcase[index]);
  const passwordChanged = password !== "" || confirm !== "";
  const changes = [
    ...(displayChanged ? ["Display name"] : []),
    ...(bioChanged ? ["Bio"] : []),
    ...(avatarChanged ? ["Avatar"] : []),
    ...(themeChanged ? ["Theme"] : []),
    ...(bannerChanged ? ["Banner"] : []),
    ...(decorationsChanged ? ["Decorations"] : []),
    ...(titleChanged ? ["Title"] : []),
    ...(badgesChanged ? ["Badges"] : []),
    ...(showcaseChanged ? ["Showcase"] : []),
    ...(passwordChanged ? ["Password"] : []),
  ];

  /**
   * Resets the draft to the saved values
   */
  const discard = () => {
    setDisplay(user.display);
    setBio(saved.bio);
    setAvatar(savedAvatar);
    setTheme(savedTheme);
    setBanner(savedBanner);
    setDecorations(savedDecorations);
    setTitle(savedTitle);
    setBadges(savedBadges);
    setShowcase(savedShowcase);
    setPassword("");
    setConfirm("");
    setErr(null);
  };

  /**
   * Handles submission of the form
   */
  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (changes.length === 0) {
      setErr("No changes to submit");
      return;
    }

    if (display.trim() !== display) {
      setErr("Display names can't begin or end with whitespace");
      return;
    }

    if (display.trim() === "") {
      setErr("Please enter a display name");
      return;
    }

    const profileUpdates: ProfileUpdateRequest = {};
    if (bioChanged) profileUpdates.bio = bio;
    if (avatarChanged) profileUpdates.avatar = avatar.trim() === "" ? null : avatar.trim();
    if (themeChanged) profileUpdates.theme = theme === "" ? null : (theme as ProfileTheme);
    if (bannerChanged) profileUpdates.banner = banner === "" ? null : banner;
    if (decorationsChanged) profileUpdates.decorations = knownDecorations(decorations);
    if (titleChanged) profileUpdates.title = title === "" ? null : title;
    if (badgesChanged) profileUpdates.badges = knownBadges(badges);
    if (showcaseChanged) profileUpdates.showcase = showcase;

    const checked = zProfileUpdateRequest.safeParse(profileUpdates);
    if (!checked.success) {
      setErr(describeProfileUpdateError(checked.error));
      return;
    }

    if (password.trim() !== password) {
      setErr("Passwords can't begin or end with whitespace");
      return;
    }

    if (password !== confirm) {
      setErr("Passwords don't match");
      return;
    }

    const userUpdates: UserUpdateRequest = {};
    if (displayChanged) userUpdates.display = display;
    if (password !== "") userUpdates.password = password;

    try {
      // The profile is saved first because changing the password would make `auth` out of date
      if (Object.keys(profileUpdates).length > 0) await updateProfile(auth, profileUpdates);
      // The pages around the profile take its theme, so they change as soon as it is saved
      if (themeChanged) viewerTheme.setTheme(theme === "" ? undefined : (theme as ProfileTheme));
      if (Object.keys(userUpdates).length > 0) await updateUser(auth, userUpdates);
    } catch (err) {
      setErr(`${err}`);
      return;
    }

    if (Object.keys(userUpdates).length > 0) {
      // The display name and password live in the login context, so we need to do this
      // or do something else that resets the login context
      reset();
    } else {
      await navigate(`/profile/${user.username}`);
    }
  };

  return {
    display,
    setDisplay,
    bio,
    setBio,
    avatar,
    setAvatar,
    theme,
    setTheme,
    banner,
    setBanner,
    decorations,
    setDecorations,
    title,
    setTitle,
    badges,
    setBadges,
    showcase,
    setShowcase,
    password,
    setPassword,
    confirm,
    setConfirm,
    err,
    changes,
    discard,
    handleSubmit,
  };
}
