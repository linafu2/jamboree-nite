import { useContext, useEffect, useState } from "react";
import { PROFILE_THEMES, type ProfileTheme } from "@gamenite/shared";
import { ViewerThemeContext, type ViewerTheme } from "../contexts/ViewerThemeContext.ts";
import { getProfile } from "../services/profileService.ts";

/**
 * Custom hook to load the theme the given user chose for their profile, which also
 * gives the pages of the app around it their look. It starts with the default look
 * and switches once the theme is loaded. Having no theme, a theme this version does
 * not know, or failing to load the profile all leave the default look.
 *
 * @param username - the logged-in user
 * @returns the theme and a function to change it once the user has saved a new one
 */
export function useLoadedViewerTheme(username: string): ViewerTheme {
  const [theme, setTheme] = useState<ProfileTheme | undefined>(undefined);

  useEffect(() => {
    let stale = false;
    getProfile(username)
      .then((profile) => {
        const saved = profile.details.customization.theme;
        if (!stale) setTheme(PROFILE_THEMES.find((known) => known === saved));
      })
      .catch(() => {
        // The default look is a fine look to keep
      });
    return () => {
      stale = true;
    };
  }, [username]);

  return { theme, setTheme };
}

/**
 * Custom hook to access the theme of the logged-in user
 * @returns the theme, and a function to tell the app when the user saved a different one
 */
export default function useViewerTheme(): ViewerTheme {
  return useContext(ViewerThemeContext);
}
