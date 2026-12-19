import { afterEach, describe, it, expect, vi } from "vitest";
import { tweetToFeedItem, twitterCreatedAtToIso, twitterApiKey, twitterapiSearch } from "@/lib/integrations/twitterapi";

describe("twitterCreatedAtToIso", () => {
  it("normalizes Twitter-native createdAt to ISO", () => {
    const iso = twitterCreatedAtToIso("Wed Sep 09 20:21:43 +0000 2026");
    expect(iso).toBe("2026-09-09T20:21:43.000Z");
  });

  it("passes through already-ISO timestamps", () => {
    expect(twitterCreatedAtToIso("2026-09-09T20:21:43.000Z")).toBe("2026-09-09T20:21:43.000Z");
  });
});

describe("tweetToFeedItem", () => {
  it("maps a twitterapi.io tweet onto a feed item", () => {
    const item = tweetToFeedItem({
      id: "123",
      text: "shipped the X column",
      url: "https://x.com/aeonframework/status/123",
      createdAt: "Wed Sep 09 20:21:43 +0000 2026",
      likeCount: 4,
      retweetCount: 1,
      replyCount: 0,
      viewCount: 90,
      author: { userName: "aeonframework", name: "aeon" },
    });
    expect(item).toMatchObject({
      id: "123",
      content: "shipped the X column",
      url: "https://x.com/aeonframework/status/123",
      createdAt: "2026-09-09T20:21:43.000Z",
      author: { name: "aeon", handle: "aeonframework" },
      meta: { likes: 4, retweets: 1, replies: 0, views: 90 },
    });
  });

  it("drops empty tweets", () => {
    expect(tweetToFeedItem({ text: "  " })).toBeNull();
  });
});

describe("X column reader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("isolates the selected key and encodes the query", async () => {
    vi.stubEnv("BLIPBIRD_API_KEY", "new");
    vi.stubEnv("TWITTER_API_KEY", "old");
    const get = vi.fn().mockResolvedValue(Response.json({ tweets: [] }));
    vi.stubGlobal("fetch", get);
    expect(await twitterapiSearch("a & b")).toEqual([]);
    const [url, init] = get.mock.calls[0];
    expect(new URL(url).hostname).toBe("api.blipbird.com");
    expect(new URL(url).searchParams.get("query")).toBe("a & b");
    expect(new Headers(init.headers).get("x-api-key")).toBe("new");
    expect(init.redirect).toBe("error");
  });

  it("keeps placeholder keys out of the Grok selection check", () => {
    vi.stubEnv("BLIPBIRD_API_KEY", "...");
    vi.stubEnv("TWITTER_API_KEY", " ");
    expect(twitterApiKey()).toBeUndefined();
  });

  it("keeps a legacy key on the original host and reports 410", async () => {
    vi.stubEnv("BLIPBIRD_API_KEY", "");
    vi.stubEnv("TWITTER_API_KEY", "old");
    const get = vi.fn().mockResolvedValue(new Response(null, { status: 410 }));
    vi.stubGlobal("fetch", get);
    await expect(twitterapiSearch("abc")).rejects.toThrow("410");
    expect(new URL(get.mock.calls[0][0]).hostname).toBe("api.twitterapi.io");
  });
});
