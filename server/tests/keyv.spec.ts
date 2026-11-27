import { describe, expect, it, vi } from "vitest";
import type { Keyv } from "keyv";

/** A fresh copy of keyv.ts, which has no database set up yet */
async function freshKeyv() {
  vi.resetModules();
  return await import("../src/keyv.ts");
}

/** A database where every write fails and nothing is ever found */
function brokenStore<T>(): Keyv<T> {
  return {
    set: () => Promise.resolve(false),
    get: () => Promise.resolve(undefined),
    getMany: (keys: string[]) => Promise.resolve(keys.map(() => undefined)),
  } as unknown as Keyv<T>;
}

describe("setDbInitializer", () => {
  it("is used for new repositories, and can only be set once", async () => {
    const { createRepo, setDbInitializer } = await freshKeyv();
    const names: string[] = [];
    setDbInitializer(<T>(name: string) => {
      names.push(name);
      return brokenStore<T>();
    });
    expect(() => setDbInitializer(<T>() => brokenStore<T>())).toThrow(
      "Database initializer cannot be set a second time",
    );

    const repo = createRepo<number>("numbers");
    await expect(repo.add(1)).rejects.toThrow("Failed to set new key");
    expect(names).toStrictEqual(["numbers"]);
  });
});

describe("A repository whose database fails", () => {
  it("reports writes and reads that fail", async () => {
    const { createRepo, setDbInitializer } = await freshKeyv();
    setDbInitializer(<T>() => brokenStore<T>());
    const repo = createRepo<number>("numbers");

    await expect(repo.set("k", 1)).rejects.toThrow("Failed to set key k in repository numbers");
    await expect(repo.get("k")).rejects.toThrow("Failed to find key k in repository numbers");
    await expect(repo.getMany(["k"])).rejects.toThrow(
      "getMany in repository numbers had undefined keys",
    );
  });
});
