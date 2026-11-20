import "./SideBarNav.css";
import { useState } from "react";
import { NavLink, type NavLinkRenderProps } from "react-router-dom";
import useAuth from "../hooks/useAuth.ts";
import useConversations from "../hooks/useConversations.ts";

/**
 * The SideBarNav component contains the primary naviagation menu. It
 * highlights the currently selected page and triggers navigation when the
 * menu items are clicked.
 */
export default function SideBarNav() {
  const [showOptions, setShowOptions] = useState<boolean>(false);
  const { username } = useAuth();
  const { conversations } = useConversations();
  const unreadTotal =
    conversations?.reduce((sum, conversation) => sum + conversation.unread, 0) ?? 0;

  const toggleOptions = () => {
    setShowOptions(!showOptions);
  };

  const navClass = ({ isActive }: NavLinkRenderProps) =>
    `menu_button ${isActive ? "menu_selected" : ""}`;

  return (
    <div className="sideBarNav">
      <NavLink to="/" className={navClass}>
        Home
      </NavLink>
      <NavLink to="/games" className={navClass}>
        Games
      </NavLink>
      <NavLink to="/tournaments" className={navClass}>
        Tournaments
      </NavLink>
      <NavLink to="/forum" className={navClass}>
        Forum
      </NavLink>
      <NavLink
        to={`/profile/${username}`}
        id="menu_user"
        className={navClass}
        onClick={toggleOptions}
      >
        Profile
      </NavLink>
      <NavLink to="/friends" className={navClass}>
        Friends
      </NavLink>
      <NavLink to="/chats" className={navClass}>
        Chats
        {unreadTotal > 0 && (
          <span className="unreadBadge" aria-label={`${unreadTotal} unread messages`}>
            {unreadTotal > 99 ? "99+" : unreadTotal}
          </span>
        )}
      </NavLink>
    </div>
  );
}
