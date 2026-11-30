import { describe, expect, it } from "vitest";
import { withLock } from "../src/lock.ts";

/** A task that records when it starts and ends, and takes `ms` to run */
function task(order: string[], name: string, ms: number) {
  return async () => {
    order.push(`${name} start`);
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
    order.push(`${name} end`);
    return name;
  };
}

describe("withLock", () => {
  it("runs tasks with the same key one at a time, in the order they started", async () => {
    const order: string[] = [];
    const results = await Promise.all([
      withLock("same", task(order, "a", 30)),
      withLock("same", task(order, "b", 0)),
      withLock("same", task(order, "c", 0)),
    ]);
    expect(results).toStrictEqual(["a", "b", "c"]);
    expect(order).toStrictEqual(["a start", "a end", "b start", "b end", "c start", "c end"]);
  });

  it("runs tasks with different keys at the same time", async () => {
    const order: string[] = [];
    await Promise.all([withLock("x", task(order, "a", 30)), withLock("y", task(order, "b", 0))]);
    expect(order).toStrictEqual(["a start", "b start", "b end", "a end"]);
  });

  it("passes a failure to its caller, and still runs the next task", async () => {
    const failing = withLock("fails", () => Promise.reject(new Error("boom")));
    const after = withLock("fails", () => Promise.resolve("still runs"));
    await expect(failing).rejects.toThrow("boom");
    await expect(after).resolves.toBe("still runs");
  });
});
