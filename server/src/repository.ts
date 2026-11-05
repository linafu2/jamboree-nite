import { createRepo } from "./keyv.ts";
import type {
  AchievementProgressRecord,
  ActivityRecord,
  AuthRecord,
  ChatRecord,
  CommentRecord,
  GameRecord,
  MessageRecord,
  ProfileRecord,
  ThreadRecord,
  UserRecord,
} from "./models.ts";

export const AchievementProgressRepo = createRepo<AchievementProgressRecord>("achievementProgress");
export const ActivityRepo = createRepo<ActivityRecord>("activity");
export const AuthRepo = createRepo<AuthRecord>("auth");
export const ChatRepo = createRepo<ChatRecord>("chat");
export const CommentRepo = createRepo<CommentRecord>("comment");
export const GameRepo = createRepo<GameRecord>("game");
export const MessageRepo = createRepo<MessageRecord>("message");
export const ProfileRepo = createRepo<ProfileRecord>("profile");
export const ThreadRepo = createRepo<ThreadRecord>("thread");
export const UserRepo = createRepo<UserRecord>("user");
