import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type { ProfileDetails, ProfileInfo } from "@gamenite/shared";
import { app } from "../src/app.ts";
import { ProfileRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";

let response: Response;
const auth3 = { username: "user3", password: "pwd3333" };

/** Saves a profile update as user3 */
async function save(payload: unknown): Promise<Response> {
  return supertest(app).post("/api/profile/user3").send({ auth: auth3, payload });
}

/** Reads user3's profile page */
async function profile(): Promise<ProfileInfo> {
  response = await supertest(app).get("/api/profile/user3");
  expect(response.status).toBe(200);
  return response.body as ProfileInfo;
}

describe("POST /api/profile/:username validation", () => {
  it("saves the bio cleaned up", async () => {
    response = await save({ bio: "  hello\u202E there \u0000\n\n\n\nbye  " });
    expect(response.status).toBe(200);
    expect((response.body as ProfileDetails).bio).toBe("hello there \n\nbye");
    expect((await profile()).details.bio).toBe("hello there \n\nbye");
  });

  it("treats a bio of only whitespace as clearing the bio", async () => {
    await save({ bio: "something" });
    response = await save({ bio: "  \n\t  " });
    expect(response.status).toBe(200);
    expect((await profile()).details.bio).toBe("");
  });

  it("counts emoji as one character each", async () => {
    response = await save({ bio: "😀".repeat(300) });
    expect(response.status).toBe(200);
    expect(Array.from((await profile()).details.bio)).toHaveLength(300);

    response = await save({ bio: "😀".repeat(301) });
    expect(response.status).toBe(400);
  });

  it("says which rule a rejected update broke", async () => {
    const cases: [unknown, string][] = [
      [{ bio: "x".repeat(301) }, "Bios can be at most 300 characters"],
      [
        { avatar: "javascript:alert(1)" },
        "The avatar must be a link starting with http:// or https://",
      ],
      [{ avatar: "" }, "The avatar must be a link starting with http:// or https://"],
      [
        { avatar: "https://me:pw@example.com/a.png" },
        "The avatar link can't contain a username or password",
      ],
      [{ theme: "plaid" }, "Unknown theme"],
      [{ bio: 5 }, "Poorly-formed request"],
      [4, "Poorly-formed request"],
    ];
    for (const [payload, error] of cases) {
      response = await save(payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
      expect(response.body, JSON.stringify(payload)).toStrictEqual({ error });
    }
  });

  it("gives a general message when the credentials are missing", async () => {
    response = await supertest(app)
      .post("/api/profile/user3")
      .send({ payload: { bio: "hi" } });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
  });

  it("rejects fields that are not part of a profile, and saves nothing", async () => {
    await save({ bio: "before" });
    response = await save({ bio: "after", username: "evil" });
    expect(response.status).toBe(400);
    expect((response.body as { error: string }).error).toContain("username");
    expect((await profile()).details.bio).toBe("before");
  });

  it("saves nothing when any part of an update is rejected", async () => {
    await save({ bio: "before", theme: "neon" });
    response = await save({ bio: "after", theme: "plaid" });
    expect(response.status).toBe(400);

    const { details } = await profile();
    expect(details.bio).toBe("before");
    expect(details.customization.theme).toBe("neon");
  });

  it("removes whitespace around an avatar link", async () => {
    response = await save({ avatar: "  https://example.com/a.png  " });
    expect(response.status).toBe(200);
    expect((await profile()).details.avatar).toBe("https://example.com/a.png");
  });
});

describe("POST /api/profile/:username saved at the same time", () => {
  it("keeps every change when requests arrive together", async () => {
    const responses = await Promise.all([
      save({ bio: "new bio" }),
      save({ avatar: "https://example.com/a.png" }),
      save({ theme: "sketchbook" }),
    ]);
    expect(responses.map(({ status }) => status)).toStrictEqual([200, 200, 200]);

    const { details } = await profile();
    expect(details.bio).toBe("new bio");
    expect(details.avatar).toBe("https://example.com/a.png");
    expect(details.customization.theme).toBe("sketchbook");
  });
});

describe("GET /api/profile/:username with a damaged stored profile", () => {
  /** Stores something other than a proper profile for user3 */
  async function store(record: unknown) {
    const user = await getUserByUsername("user3");
    await ProfileRepo.set(user!.userId, record as never);
  }

  it("still shows the page, with defaults for what is missing", async () => {
    await store({ bio: "legacy" });
    const { details } = await profile();
    expect(details).toStrictEqual({
      bio: "legacy",
      customization: { badges: [], showcase: [], decorations: [] },
    });
  });

  it("does not hand out an avatar that is not a web link", async () => {
    await store({
      bio: "hi",
      avatar: "javascript:alert(1)",
      customization: { badges: [], showcase: [], decorations: [] },
    });
    expect((await profile()).details.avatar).toBeUndefined();
  });

  it("can be repaired by saving again", async () => {
    await store({ bio: 7 });
    response = await save({ bio: "fixed" });
    expect(response.status).toBe(200);
    expect(await profile()).toMatchObject({ details: { bio: "fixed" } });
  });
});
