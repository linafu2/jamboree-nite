import { createContext } from "react";
import type { ProfileTheme } from "@gamenite/shared";

/**
 * The profile theme of the logged-in user, which gives every page of the app their look
 *
 * - theme - the saved theme, or `undefined` for the default look
 * - setTheme - tells the app that the theme was changed, so that it does not need to load it again
 */
export interface ViewerTheme {
  theme: ProfileTheme | undefined;
  setTheme: (theme: ProfileTheme | undefined) => void;
}

/**
 * See useViewerTheme()
 */
export const ViewerThemeContext = createContext<ViewerTheme>({
  theme: undefined,
  setTheme: () => {},
});
