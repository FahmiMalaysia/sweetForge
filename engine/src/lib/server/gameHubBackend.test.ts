import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalog } from "./gameHubBackend";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GameHub catalog cache", () => {
  it("bypasses the in-process TTL for fresh published-play lookups", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ games: [{ gameId: "game-1", version: "1.0.0" }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ games: [{ gameId: "game-1", version: "1.0.1" }] })));
    vi.stubGlobal("fetch", fetchMock);

    const cached = await getCatalog();
    expect(cached?.[0]?.version).toBe("1.0.0");
    expect((await getCatalog())?.[0]?.version).toBe("1.0.0");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const fresh = await getCatalog({ fresh: true });
    expect(fresh?.[0]?.version).toBe("1.0.1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await getCatalog())?.[0]?.version).toBe("1.0.1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
