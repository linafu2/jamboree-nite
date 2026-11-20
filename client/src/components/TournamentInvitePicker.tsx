import PlayerResults from "./PlayerResults.tsx";
import { onEnter } from "./TournamentFormFields.tsx";
import type { InvitePicker } from "../hooks/useInvitePicker.ts";
import { ALL_MEMBERS_INVITED } from "../util/groupInvites.ts";

/**
 * Choosing who to invite to a tournament: a username search, the user's
 * friends and group chats, and the lists of chosen players and groups. Used
 * by the host-a-tournament form and, for hosts, the tournament lobby. Styled
 * by `NewTournament.css`.
 */
export default function TournamentInvitePicker({ picker }: { picker: InvitePicker }) {
  const { search } = picker;
  return (
    <>
      <div className="tournamentField">
        <span>Invite players:</span>
        <div className="inviteRow">
          <input
            className="pillInput"
            value={search.query}
            onChange={(e) => search.setQuery(e.target.value)}
            onKeyDown={onEnter(() => void search.search())}
            placeholder="Invite by username"
            aria-label="Invite by username"
          />
          <button
            type="button"
            className={`pillButton ${picker.showFriends ? "selected" : ""}`}
            aria-pressed={picker.showFriends}
            onClick={() => void picker.toggleFriends()}
          >
            Friends
          </button>
          <button
            type="button"
            className={`pillButton ${picker.showGroups ? "selected" : ""}`}
            aria-pressed={picker.showGroups}
            onClick={() => void picker.toggleGroups()}
          >
            Groups
          </button>
          <button
            type="button"
            className="pillButton"
            onClick={() => void picker.inviteByUsername()}
          >
            Invite
          </button>
        </div>
      </div>
      {search.err && <p className="error-message">{search.err}</p>}
      {picker.err && <p className="error-message">{picker.err}</p>}
      <PlayerResults
        users={search.results}
        action="Invite"
        onPick={picker.invite}
        isPicked={picker.isInvited}
      />

      {picker.showFriends &&
        (picker.friends === null ? (
          <p className="smallAndGray">Loading friends…</p>
        ) : picker.friends.length === 0 ? (
          <p className="smallAndGray">You don't have any friends to invite yet.</p>
        ) : (
          <PlayerResults
            users={picker.friends}
            action="Invite"
            onPick={picker.invite}
            isPicked={picker.isInvited}
          />
        ))}

      {picker.showGroups &&
        (picker.groups === null ? (
          <p className="smallAndGray">Loading groups…</p>
        ) : picker.groups.length === 0 ? (
          <p className="smallAndGray">You aren't in any group chats yet.</p>
        ) : (
          <ul className="playerResults">
            {picker.groups.map((group) => {
              const picked = picker.invitedGroups.some(({ chatId }) => chatId === group.chatId);
              // Grey, but still clickable, so clicking can say why nothing happens
              const covered = !picked && picker.isGroupCovered(group);
              return (
                <li key={group.chatId}>
                  <span>
                    {group.title}{" "}
                    <span className="smallAndGray">{group.members.length + 1} members</span>
                  </span>
                  <span className="groupInviteAction">
                    <button
                      type="button"
                      className="pillButton"
                      disabled={picked}
                      aria-disabled={covered || undefined}
                      onClick={() => picker.inviteGroup(group)}
                    >
                      {picked ? "Invited ✓" : "Invite"}
                    </button>
                    {covered && picker.blockedGroup === group.chatId && (
                      <span className="smallAndGray" role="status">
                        {ALL_MEMBERS_INVITED}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ))}

      <div className="tournamentField">
        <span>Invited players:</span>
        {picker.invited.length === 0 ? (
          <p className="smallAndGray">No players invited yet.</p>
        ) : (
          <ul className="tournamentList">
            {picker.invited.map((user) => (
              <li key={user.username}>
                {user.display}
                <span className="invitedCheck" aria-label="invited">
                  ✓
                </span>
                <button
                  type="button"
                  className="removeButton"
                  aria-label={`Uninvite ${user.display}`}
                  onClick={() => picker.uninvite(user.username)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {picker.invitedGroups.length > 0 && (
        <div className="tournamentField">
          <span>Invited groups:</span>
          <ul className="tournamentList">
            {picker.invitedGroups.map((group) => (
              <li key={group.chatId}>
                {group.title}
                <span className="invitedCheck" aria-label="invited">
                  ✓
                </span>
                <button
                  type="button"
                  className="removeButton"
                  aria-label={`Uninvite ${group.title}`}
                  onClick={() => picker.uninviteGroup(group.chatId)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
