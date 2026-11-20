import type { SafeUserInfo } from "@gamenite/shared";

/**
 * A list of players found by a search, each with a button to pick them.
 */
export default function PlayerResults({
  users,
  action,
  onPick,
  isPicked = () => false,
}: {
  users: SafeUserInfo[];
  action: string;
  onPick: (user: SafeUserInfo) => void;
  isPicked?: (user: SafeUserInfo) => boolean;
}) {
  return (
    <ul className="playerResults">
      {users.map((user) => {
        const picked = isPicked(user);
        return (
          <li key={user.username}>
            <span>
              {user.display} <span className="smallAndGray">@{user.username}</span>
            </span>
            <button
              type="button"
              className="pillButton"
              disabled={picked}
              onClick={() => onPick(user)}
            >
              {picked ? "Invited ✓" : action}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
