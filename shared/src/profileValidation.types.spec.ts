import { describe, expect, it } from "vitest";
import {
  MAX_AVATAR_URL_LENGTH,
  MAX_BIO_LENGTH,
  bioLength,
  describeProfileUpdateError,
  normalizeBio,
  withAuth,
  zProfileUpdateRequest,
} from "./index.ts";

const FAMILY = "👨\u200D👩\u200D👧";

describe("normalizeBio", () => {
  it("drops whitespace at either end and keeps the rest", () => {
    expect(normalizeBio("  Nim fan \n")).toBe("Nim fan");
    expect(normalizeBio("two  words, café")).toBe("two  words, café");
  });

  it("turns a bio of only whitespace into the empty bio", () => {
    expect(normalizeBio("   \n\t  ")).toBe("");
  });

  it("uses plain line breaks, turns tabs into spaces, and limits blank lines", () => {
    expect(normalizeBio("a\r\nb\rc")).toBe("a\nb\nc");
    expect(normalizeBio("a\tb")).toBe("a b");
    expect(normalizeBio("a\n\n\n\n\nb")).toBe("a\n\nb");
  });

  it("removes characters that cannot be seen or that reverse the text around them", () => {
    expect(normalizeBio("hi\u0000there")).toBe("hithere");
    expect(normalizeBio("hi\u202Eevil\u202C")).toBe("hievil");
    expect(normalizeBio("a\u2066b\u2069")).toBe("ab");
    expect(normalizeBio("a\u200Bb\u2060c\uFEFFd")).toBe("abcd");
    expect(normalizeBio("\u200B\u200B")).toBe("");
  });

  it("keeps the joiner that holds emoji together", () => {
    expect(normalizeBio(`my family ${FAMILY}`)).toBe(`my family ${FAMILY}`);
  });

  it("changes nothing that is already clean", () => {
    const clean = "Line one\n\nLine two 😀";
    expect(normalizeBio(clean)).toBe(clean);
    expect(normalizeBio(normalizeBio("  messy\u202E\n\n\n text "))).toBe(
      normalizeBio("  messy\u202E\n\n\n text "),
    );
  });
});

describe("bioLength", () => {
  it("counts an emoji as one character, unlike string length", () => {
    expect(bioLength("abc")).toBe(3);
    expect(bioLength("😀")).toBe(1);
    expect("😀".length).toBe(2);
    expect(bioLength("")).toBe(0);
  });
});

describe("a profile update's bio", () => {
  const bio = (text: string) => zProfileUpdateRequest.safeParse({ bio: text });

  it("is cleaned up in the result", () => {
    expect(bio("  hi\u0000 ")).toStrictEqual({ success: true, data: { bio: "hi" } });
  });

  it("allows the empty bio, and whitespace becomes the empty bio", () => {
    expect(bio("")).toStrictEqual({ success: true, data: { bio: "" } });
    expect(bio("   ")).toStrictEqual({ success: true, data: { bio: "" } });
  });

  it("is limited by characters a person sees, not by string length", () => {
    expect(bio("😀".repeat(MAX_BIO_LENGTH))).toMatchObject({ success: true });
    expect(bio("😀".repeat(MAX_BIO_LENGTH + 1))).toMatchObject({ success: false });
  });

  it("does not count whitespace or hidden characters that get removed", () => {
    const full = "x".repeat(MAX_BIO_LENGTH);
    expect(bio(`  ${full}\n\u200B`)).toMatchObject({ success: true });
    expect(bio(`${full}y`)).toMatchObject({ success: false });
  });
});

describe("a profile update's avatar", () => {
  const avatar = (link: unknown) => zProfileUpdateRequest.safeParse({ avatar: link });

  it("has whitespace around the link removed", () => {
    expect(avatar("  https://example.com/a.png \n")).toStrictEqual({
      success: true,
      data: { avatar: "https://example.com/a.png" },
    });
  });

  it("cannot contain a username or password", () => {
    for (const link of [
      "https://user:secret@example.com/a.png",
      "http://user@example.com/a.png",
      "HTTPS://me:pw@example.com",
    ]) {
      expect(avatar(link), link).toMatchObject({ success: false });
    }
  });

  it("can contain an @ anywhere after the host", () => {
    for (const link of [
      "https://example.com/a@2x.png",
      "https://example.com/?email=a@b.c",
      "https://example.com/#@top",
    ]) {
      expect(avatar(link), link).toMatchObject({ success: true });
    }
  });

  it("can be at most the maximum length", () => {
    const start = "https://example.com/";
    const longest = start + "a".repeat(MAX_AVATAR_URL_LENGTH - start.length);
    expect(avatar(longest)).toMatchObject({ success: true });
    expect(avatar(longest + "a")).toMatchObject({ success: false });
  });
});

describe("a profile update's other fields", () => {
  it("cannot include fields that are not part of a profile", () => {
    for (const extra of [{ username: "evil" }, { display: "Boss" }, { bioo: "typo" }]) {
      expect(
        zProfileUpdateRequest.safeParse({ bio: "ok", ...extra }),
        JSON.stringify(extra),
      ).toMatchObject({ success: false });
    }
  });
});

describe("describeProfileUpdateError", () => {
  /** The message for an update, with or without credentials around it */
  const message = (payload: unknown) => {
    const result = zProfileUpdateRequest.safeParse(payload);
    if (result.success) throw new Error("expected the update to be rejected");
    return describeProfileUpdateError(result.error);
  };

  it("names the rule that was broken", () => {
    expect(message({ bio: "x".repeat(MAX_BIO_LENGTH + 1) })).toBe(
      `Bios can be at most ${MAX_BIO_LENGTH} characters`,
    );
    expect(message({ avatar: "javascript:alert(1)" })).toBe(
      "The avatar must be a link starting with http:// or https://",
    );
    expect(message({ avatar: "not a link" })).toBe(
      "The avatar must be a link starting with http:// or https://",
    );
    expect(message({ avatar: "https://me:pw@example.com/a.png" })).toBe(
      "The avatar link can't contain a username or password",
    );
    expect(message({ avatar: `https://example.com/${"a".repeat(MAX_AVATAR_URL_LENGTH)}` })).toBe(
      "The avatar link is too long",
    );
    expect(message({ theme: "plaid" })).toBe("Unknown theme");
  });

  it("names a field that should not be there", () => {
    expect(message({ username: "evil" })).toContain("username");
  });

  it("gives a general message when the request has the wrong shape", () => {
    expect(message({ bio: 5 })).toBe("Poorly-formed request");
    expect(message({ avatar: 3 })).toBe("Poorly-formed request");
    expect(message(4)).toBe("Poorly-formed request");
  });

  it("works for an update that comes with credentials, and ignores problems with them", () => {
    const withCredentials = withAuth(zProfileUpdateRequest);
    const auth = { username: "user0", password: "pwd0000" };

    const longBio = withCredentials.safeParse({
      auth,
      payload: { bio: "x".repeat(MAX_BIO_LENGTH + 1) },
    });
    if (longBio.success) throw new Error("expected a rejection");
    expect(describeProfileUpdateError(longBio.error)).toBe(
      `Bios can be at most ${MAX_BIO_LENGTH} characters`,
    );

    const noAuth = withCredentials.safeParse({ payload: { bio: "hi" } });
    if (noAuth.success) throw new Error("expected a rejection");
    expect(describeProfileUpdateError(noAuth.error)).toBe("Poorly-formed request");
  });
});
