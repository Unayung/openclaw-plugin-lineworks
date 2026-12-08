import { describe, expect, it } from "vitest";
import { bypassesSessionQueue, parseStickerAck, runSerializedPerSession } from "./inbound-turn.js";

describe("parseStickerAck", () => {
  it("parses a well-formed sticker ack", () => {
    expect(parseStickerAck("sticker:7482:13835641")).toEqual({
      packageId: "7482",
      stickerId: "13835641",
    });
  });

  it("returns null for plain text acks", () => {
    expect(parseStickerAck("⋯")).toBeNull();
    expect(parseStickerAck("thinking…")).toBeNull();
  });

  it("returns null when packageId or stickerId is missing", () => {
    expect(parseStickerAck("sticker:")).toBeNull();
    expect(parseStickerAck("sticker:7482")).toBeNull();
    expect(parseStickerAck("sticker:7482:")).toBeNull();
    expect(parseStickerAck("sticker::13835641")).toBeNull();
  });
});

describe("runSerializedPerSession", () => {
  const deferred = () => {
    let resolve!: () => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it("starts a session's second turn only after the first one finishes", async () => {
    const events: string[] = [];
    const first = deferred();
    const a = runSerializedPerSession("s1", async () => {
      events.push("a:start");
      await first.promise;
      events.push("a:end");
    });
    const b = runSerializedPerSession("s1", async () => {
      events.push("b:start");
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(events).toEqual(["a:start"]);
    first.resolve();
    await Promise.all([a, b]);
    expect(events).toEqual(["a:start", "a:end", "b:start"]);
  });

  it("does not hold other sessions", async () => {
    const first = deferred();
    const a = runSerializedPerSession("s2", () => first.promise);
    let otherRan = false;
    await runSerializedPerSession("s3", async () => {
      otherRan = true;
    });
    expect(otherRan).toBe(true);
    first.resolve();
    await a;
  });

  it("runs the next turn even when the previous one failed", async () => {
    const a = runSerializedPerSession("s4", async () => {
      throw new Error("boom");
    });
    const b = runSerializedPerSession("s4", async () => "ok");
    await expect(a).rejects.toThrow("boom");
    await expect(b).resolves.toBe("ok");
  });
});

describe("bypassesSessionQueue", () => {
  it("lets slash commands through and queues everything else", () => {
    expect(bypassesSessionQueue("/stop")).toBe(true);
    expect(bypassesSessionQueue("  /new")).toBe(true);
    expect(bypassesSessionQueue("幫我查新聞")).toBe(false);
    expect(bypassesSessionQueue(undefined)).toBe(false);
  });
});
