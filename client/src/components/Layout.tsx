import "./Layout.css";
import "./ProfileThemes.css";
import "./AppThemes.css";
import { useMemo } from "react";
import { Outlet } from "react-router-dom";
import Header from "./Header.tsx";
import SideBarNav from "./SideBarNav.tsx";
import NotificationCenter from "./NotificationCenter.tsx";
import usePresenceActive from "../hooks/usePresenceActive.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import { useLoadedViewerTheme } from "../hooks/useViewerTheme.ts";
import { ViewerThemeContext } from "../contexts/ViewerThemeContext.ts";

/**
 * Main component represents the layout of the main page, including a sidebar
 * and the main content area. All of it takes the look of the theme the logged-in
 * user chose for their profile, so that every page of the app matches.
 */
export default function Layout() {
  const { user } = useLoginContext();
  const { theme, setTheme } = useLoadedViewerTheme(user.username);
  const viewerTheme = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  usePresenceActive();

  return (
    <ViewerThemeContext.Provider value={viewerTheme}>
      <div id="main" className="main" data-profile-theme={theme}>
        <Header />
        <SideBarNav />
        <div id="right_main" className="right_main">
          <Outlet />
        </div>
      </div>
      <NotificationCenter />
    </ViewerThemeContext.Provider>
  );
}
