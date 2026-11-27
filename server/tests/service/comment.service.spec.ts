import { describe, expect, it } from "vitest";
import { CommentRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { populateCommentInfo } from "../../src/services/comment.service.ts";

/** Stores a comment by user1, with or without an edit time */
async function storeComment(editedAt?: string): Promise<string> {
  const user = (await getUserByUsername("user1"))!;
  return CommentRepo.add({
    text: "A comment",
    createdBy: user.userId,
    createdAt: "2026-11-01T12:00:00.000Z",
    ...(editedAt ? { editedAt } : {}),
  });
}

describe("populateCommentInfo", () => {
  it("includes when a comment was edited", async () => {
    const commentId = await storeComment("2026-11-02T12:00:00.000Z");
    const comment = await populateCommentInfo(commentId);
    expect(comment).toMatchObject({
      commentId,
      text: "A comment",
      createdBy: { username: "user1" },
    });
    expect(comment.createdAt).toStrictEqual(new Date("2026-11-01T12:00:00.000Z"));
    expect(comment.editedAt).toStrictEqual(new Date("2026-11-02T12:00:00.000Z"));
  });

  it("has no edit time for a comment that was never edited", async () => {
    const comment = await populateCommentInfo(await storeComment());
    expect(comment.editedAt).toBeUndefined();
  });
});
