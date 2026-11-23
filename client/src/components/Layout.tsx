import "./Layout.css";
import { Outlet } from "react-router-dom";
import Header from "./Header.tsx";
import SideBarNav from "./SideBarNav.tsx";
import NotificationCenter from "./NotificationCenter.tsx";
import usePresenceActive from "../hooks/usePresenceActive.ts";

/**
 * Main component represents the layout of the main page, including a sidebar
 * and the main content area.
 */
export default function Layout() {
  usePresenceActive();
  return (
    <>
      <div id="main" className="main">
        <Header />
        <SideBarNav />
        <div id="right_main" className="right_main">
          <Outlet />
        </div>
      </div>
      <NotificationCenter />
    </>
  );
}
