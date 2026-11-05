import { useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router-dom";
import useLoginContext from "./useLoginContext.ts";
import useAuth from "./useAuth.ts";
import { updateUser } from "../services/userService.ts";
import { updateProfile } from "../services/profileService.ts";
import {
  MAX_BIO_LENGTH,
  zProfileUpdateRequest,
  type ProfileDetails,
  type ProfileTheme,
  type ProfileUpdateRequest,
  type UserUpdateRequest,
} from "@gamenite/shared";

/**
 * Custom hook to manage profile form logic. The form edits a draft.
 * Nothing is saved until the form is submitted, and `discard` throws the draft away.
 * @param saved - the profile details as they are currently saved
 * @returns an object containing
 *  - Draft values `display`, `bio`, `avatar`, `theme`, `password`, and `confirm`
 *    (`theme` is "" for the default theme)
 *  - Setters `setDisplay`, `setBio`, `setAvatar`, `setTheme`, `setPassword`, and `setConfirm`
 *  - `changes`, the names of the fields that differ from what is saved
 *  - Possibly-null error message `err`
 *  - `discard`, which resets the draft to what is saved
 *  - Submission handler `handleSubmit`
 */
export default function useEditProfileForm(saved: ProfileDetails) {
  const { user, reset } = useLoginContext();
  const auth = useAuth();
  const navigate = useNavigate();
  const savedAvatar = saved.avatar ?? "";
  const savedTheme = saved.customization.theme ?? "";
  const [display, setDisplay] = useState(user.display);
  const [bio, setBio] = useState(saved.bio);
  const [avatar, setAvatar] = useState(savedAvatar);
  const [theme, setTheme] = useState(savedTheme);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<null | string>(null);

  const displayChanged = display !== user.display;
  const bioChanged = bio !== saved.bio;
  const avatarChanged = avatar.trim() !== savedAvatar;
  const themeChanged = theme !== savedTheme;
  const passwordChanged = password !== "" || confirm !== "";
  const changes = [
    ...(displayChanged ? ["Display name"] : []),
    ...(bioChanged ? ["Bio"] : []),
    ...(avatarChanged ? ["Avatar"] : []),
    ...(themeChanged ? ["Theme"] : []),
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

    if (bio.length > MAX_BIO_LENGTH) {
      setErr(`Bios can be at most ${MAX_BIO_LENGTH} characters`);
      return;
    }

    const profileUpdates: ProfileUpdateRequest = {};
    if (bioChanged) profileUpdates.bio = bio;
    if (avatarChanged) profileUpdates.avatar = avatar.trim() === "" ? null : avatar.trim();
    if (themeChanged) profileUpdates.theme = theme === "" ? null : (theme as ProfileTheme);
    if (!zProfileUpdateRequest.safeParse(profileUpdates).success) {
      setErr("The avatar must be a link starting with http:// or https://");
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
