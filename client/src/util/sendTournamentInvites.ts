import type { ConversationSummary, SafeUserInfo, TournamentInfo, UserAuth } from "@gamenite/shared";
import { getDirectChat } from "../services/friendService.ts";
import { createTournamentInvite } from "../services/tournamentService.ts";
import { inviteLink } from "./inviteLinks.ts";
import type { GameSocket } from "./types.ts";

/**
 * Sends each player an invite link in a direct chat, and each group an invite
 * link in the group chat. Players the user can't message (because they aren't
 * friends) are skipped, as are groups whose invite couldn't be made.
 *
 * @param auth - The host's or cohost's credentials
 * @param socket - The host's socket, used to post the chat messages
 * @param tournament - The tournament to invite them to
 * @param players - The players to invite
 * @param groups - The group chats to invite
 * @returns the names of the players and groups that couldn't be sent an invite
 */
export async function sendTournamentInvites(
  auth: UserAuth,
  socket: GameSocket,
  tournament: TournamentInfo,
  players: SafeUserInfo[],
  groups: ConversationSummary[],
): Promise<{ skippedPlayers: string[]; skippedGroups: string[] }> {
  const skippedPlayers: string[] = [];
  const skippedGroups: string[] = [];
  const name = tournament.description || "my tournament";

  for (const user of players) {
    try {
      const { chatId } = await getDirectChat(auth, user.username);
      const invite = await createTournamentInvite(auth, tournament.tournamentId, {
        kind: "user",
        username: user.username,
      });
      socket.emit("chatSendMessage", {
        auth,
        payload: {
          chatId,
          text: `🏆 You're invited to ${name}! ${inviteLink(window.location.origin, invite.inviteId)}`,
        },
      });
    } catch {
      skippedPlayers.push(user.display);
    }
  }

  for (const group of groups) {
    try {
      const invite = await createTournamentInvite(auth, tournament.tournamentId, {
        kind: "group",
        chatId: group.chatId,
      });
      socket.emit("chatSendMessage", {
        auth,
        payload: {
          chatId: group.chatId,
          text: `🏆 Everyone's invited to ${name}! ${inviteLink(window.location.origin, invite.inviteId)}`,
        },
      });
    } catch {
      skippedGroups.push(group.title);
    }
  }

  return { skippedPlayers, skippedGroups };
}
