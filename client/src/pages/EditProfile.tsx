import { useParams } from "react-router-dom";
import useLoginContext from "../hooks/useLoginContext.ts";
import useProfile from "../hooks/useProfile.ts";
import EditProfileForm from "../components/EditProfileForm.tsx";

/**
 * The page for editing the logged-in user's own profile. It loads the saved
 * profile, then hands it to the form.
 */
export default function EditProfile() {
  const { username } = useParams();
  const { user } = useLoginContext();
  const profile = useProfile(user.username);

  if (username !== user.username) {
    return <div className="content">You can only edit your own profile.</div>;
  }
  if ("message" in profile) return <div className="content">{profile.message}</div>;
  return (
    <EditProfileForm
      details={profile.details}
      eligible={profile.eligible}
      achievements={profile.achievements}
    />
  );
}
