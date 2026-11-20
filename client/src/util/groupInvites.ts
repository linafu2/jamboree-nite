import type { ConversationSummary, TournamentInfo } from "@gamenite/shared";

/** What to tell a host who tries to invite a group whose members are all invited already */
export const ALL_MEMBERS_INVITED = "All members of this group have been invited.";

/**
 * Everyone a tournament already covers, by username: its host and cohost,
 * and every participant (invited, contestant, waitlisted, asking to join, or
 * banned). Inviting a group sends its members a link, so the server lists them
 * here too.
 *
 * @param tournament - The tournament
 * @returns the usernames
 */
export function tournamentInvitees(tournament: TournamentInfo): string[] {
  return [
    tournament.host.username,
    ...(tournament.coHost ? [tournament.coHost.username] : []),
    ...tournament.participants.map(({ user }) => user.username),
  ];
}

/**
 * Whether inviting a group would reach nobody new: every member of the group
 * (other than the user, who isn't listed in `members`) is already covered,
 * for example because they were invited on their own, or another group with
 * the same members was invited.
 *
 * @param group - The group chat
 * @param covered - Usernames that are already invited or hosting
 * @returns true if every member is covered
 */
export function allMembersInvited(
  group: Pick<ConversationSummary, "members">,
  covered: Iterable<string>,
): boolean {
  const coveredSet = new Set(covered);
  return group.members.every(({ username }) => coveredSet.has(username));
}
