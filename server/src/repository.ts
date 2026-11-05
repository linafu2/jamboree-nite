import { createRepo } from "./keyv.ts";
import {
  type FriendRequestRecord,
  type AchievementProgressRecord,
  type ActivityRecord,
  type AuthRecord,
  type ChatRecord,
  type CommentRecord,
  type GameRecord,
  type MessageRecord,
  type ProfileRecord,
  type ThreadRecord,
  type UserRecord,
} from "./models.ts";

export const AchievementProgressRepo = createRepo<AchievementProgressRecord>("achievementProgress");
export const ActivityRepo = createRepo<ActivityRecord>("activity");
export const AuthRepo = createRepo<AuthRecord>("auth");
export const ChatRepo = createRepo<ChatRecord>("chat");
export const CommentRepo = createRepo<CommentRecord>("comment");
export const FriendRequestRepo = createRepo<FriendRequestRecord>("friend");
export const GameRepo = createRepo<GameRecord>("game");
export const MessageRepo = createRepo<MessageRecord>("message");
export const ProfileRepo = createRepo<ProfileRecord>("profile");
export const ThreadRepo = createRepo<ThreadRecord>("thread");
export const UserRepo = createRepo<UserRecord>("user");
