import { afterEach, describe, expect, test } from "bun:test";
import { checkLatest, isNewer } from "../../src/utils/version";

const realFetch = globalThis.fetch;
const asked: string[] = [];

const releases = (stable: string, beta: string | null): void => {
  globalThis.fetch = (async (url: string) => {
    asked.push(url.split("/releases/")[1]!);
    if (url.endsWith("/latest")) return Response.json({ tag_name: stable });
    return beta
      ? Response.json({ tag_name: "beta", name: beta })
      : new Response("", { status: 404 });
  }) as unknown as typeof fetch;
};

afterEach(() => {
  globalThis.fetch = realFetch;
  asked.length = 0;
});

describe("isNewer", () => {
  test.each([
    ["0.12.0", "0.11.0", true],
    ["0.11.0", "0.11.0", false],
    ["0.12.0", "0.12.0-beta.9", true],
    ["0.12.0-beta.10", "0.12.0-beta.9", true],
    ["0.12.0-beta.9", "0.12.0-beta.10", false],
    ["0.12.0-beta.9", "0.12.0", false],
    ["0.12.0-beta.1", "0.11.0", true],
    ["0.11.0", "0.12.0-beta.1", false],
  ])("%s over %s is %p", (latest, current, newer) => {
    expect(isNewer(latest, current)).toBe(newer);
  });
});

describe("checkLatest", () => {
  test("a stable version never asks about the beta", async () => {
    releases("0.11.0", "0.12.0-beta.5");

    expect(await checkLatest("0.11.0")).toBeNull();
    expect(asked).toEqual(["latest"]);
  });

  test("a stable version is not offered a release that calls itself a beta", async () => {
    releases("0.12.0-beta.5", null);

    expect(await checkLatest("0.11.0")).toBeNull();
  });

  test("a beta hears about a newer beta", async () => {
    releases("0.11.0", "0.12.0-beta.6");

    expect(await checkLatest("0.12.0-beta.5")).toBe("0.12.0-beta.6");
  });

  test("a beta hears about a newer stable release before the beta", async () => {
    releases("0.12.0", "0.12.0-beta.6");

    expect(await checkLatest("0.12.0-beta.5")).toBe("0.12.0");
  });

  test("a beta ahead of everything hears nothing", async () => {
    releases("0.11.0", "0.12.0-beta.5");

    expect(await checkLatest("0.12.0-beta.5")).toBeNull();
  });

  test("a beta still hears about stable when there is no beta release", async () => {
    releases("0.13.0", null);

    expect(await checkLatest("0.12.0-beta.5")).toBe("0.13.0");
  });
});
