import { createRepo } from "./keyv.ts";
import {
  type FriendRequestRecord,
  type AchievementProgressRecord,
  type ActivityRecord,
  type AuthRecord,
  type ChatRecord,
  type CommentRecord,
  type ConversationRecord,
  type GameRecord,
  type MessageRecord,
  type NotificationRecord,
  type ProfileRecord,
  type ThreadRecord,
  type TournamentInviteRecord,
  type TournamentChatRecord,
  type TournamentRecord,
  type TournamentWaitlistChatRecord,
  type UserRecord,
  type PresenceRecord,
  type XpAwardRecord,
} from "./models.ts";

export const AchievementProgressRepo = createRepo<AchievementProgressRecord>("achievementProgress");
export const ActivityRepo = createRepo<ActivityRecord>("activity");
export const AuthRepo = createRepo<AuthRecord>("auth");
export const ChatRepo = createRepo<ChatRecord>("chat");
export const CommentRepo = createRepo<CommentRecord>("comment");
export const ConversationRepo = createRepo<ConversationRecord>("conversation");
export const FriendRequestRepo = createRepo<FriendRequestRecord>("friend");
export const GameRepo = createRepo<GameRecord>("game");
export const MessageRepo = createRepo<MessageRecord>("message");
export const NotificationRepo = createRepo<NotificationRecord>("notification");
export const ProfileRepo = createRepo<ProfileRecord>("profile");
export const ThreadRepo = createRepo<ThreadRecord>("thread");
export const TournamentRepo = createRepo<TournamentRecord>("tournament");
export const TournamentChatRepo = createRepo<TournamentChatRecord>("tournamentChat");
export const TournamentInviteRepo = createRepo<TournamentInviteRecord>("tournamentInvite");
export const TournamentWaitlistChatRepo =
  createRepo<TournamentWaitlistChatRecord>("tournamentWaitlistChat");
export const UserRepo = createRepo<UserRecord>("user");
export const PresenceRepo = createRepo<PresenceRecord>("presence");
export const XpAwardRepo = createRepo<XpAwardRecord>("xpAward");
