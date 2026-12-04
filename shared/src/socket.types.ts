import {
  type ChatInfo,
  type ChatMessageUpdatedPayload,
  type ChatNewMessagePayload,
  type ChatUserJoinedPayload,
  type ChatUserLeftPayload,
  type ChatReadUpdatePayload,
} from "./chat.types.ts";
import { type NewMessagePayload, type ReactionPayload } from "./message.types.ts";
import { type WithAuth } from "./auth.types.ts";
import {
  type GameMakeMovePayload,
  type GamePlayInfo,
  type GameSelectCharacterPayload,
  type TaggedGameView,
} from "./game.types.ts";
import type { BoardGameLobbyConfig } from "./games/boardGame.types.ts";
import { type SafeUserInfo } from "./user.types.ts";
import { type NotificationInfo } from "./notification.types.ts";
import {
  type TournamentGamePreview,
  type TournamentChatInfo,
  type TournamentInfo,
  type TournamentLeaderboard,
} from "./tournament.types.ts";

/**
 * The Socket.io interface for client to server communication
 */
export interface ClientToServerEvents {
  chatJoin: (payload: WithAuth<string>) => void;
  chatLeave: (payload: WithAuth<string>) => void;
  chatSendMessage: (payload: WithAuth<NewMessagePayload>) => void;
  chatRead: (payload: WithAuth<string>) => void;
  chatReact: (payload: WithAuth<ReactionPayload>) => void;
  gameJoinAsPlayer: (payload: WithAuth<string>) => void;
  gameSelectCharacter: (
    payload: WithAuth<GameSelectCharacterPayload>,
    acknowledge: (accepted: boolean) => void,
  ) => void;
  gameMakeMove: (
    payload: WithAuth<GameMakeMovePayload>,
    acknowledge: (accepted: boolean) => void,
  ) => void;
  gameStart: (payload: WithAuth<string>) => void;
  gameWatch: (payload: WithAuth<string>) => void;
  userSubscribe: (payload: WithAuth<null>) => void;
  tournamentWatch: (payload: WithAuth<string>) => void;
  tournamentUnwatch: (payload: WithAuth<string>) => void;
  presenceActive: (payload: WithAuth<null>) => void;
  presenceLeave: (payload: WithAuth<null>) => void;
}

/**
 * The Socket.io interface for server to client information
 */
export interface ServerToClientEvents {
  chatJoined: (payload: ChatInfo) => void;
  chatNewMessage: (payload: ChatNewMessagePayload) => void;
  chatReadUpdate: (payload: ChatReadUpdatePayload) => void;
  chatMessageUpdated: (payload: ChatMessageUpdatedPayload) => void;
  chatUserJoined: (payload: ChatUserJoinedPayload) => void;
  chatUserLeft: (payload: ChatUserLeftPayload) => void;
  gamePlayersUpdated: (payload: SafeUserInfo[]) => void;
  gameLobbyUpdated: (payload: { gameId: string; lobby: BoardGameLobbyConfig }) => void;
  gameStateUpdated: (payload: TaggedGameView & { forPlayer: boolean }) => void;
  gameWatched: (payload: GamePlayInfo) => void;
  conversationUpdated: (payload: { chatId: string }) => void;
  notificationNew: (payload: NotificationInfo) => void;
  tournamentUpdated: (payload: TournamentInfo) => void;
  tournamentGameUpdated: (payload: { tournamentId: string; game: TournamentGamePreview }) => void;
  tournamentLeaderboardUpdated: (payload: TournamentLeaderboard) => void;
  /** Sent to a user when their standing in a tournament's live lobby chat changes */
  tournamentChatUpdated: (payload: TournamentChatInfo) => void;
}
