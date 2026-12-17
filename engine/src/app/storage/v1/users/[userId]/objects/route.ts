/**
 * Storage adapter: GET /storage/v1/users/:userId/objects?prefix=games/
 *
 * Lists published games for the explorer. Uses the shared catalog cache, so
 * opening the explorer (or it refreshing every few seconds) costs at most ONE
 * upstream request per minute across all viewers of this server instance.
 */

import { getCatalog } from "@/lib/server/gameHubBackend";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const { userId } = await ctx.params;
  const prefix = new URL(req.url).searchParams.get("prefix") || "";

  if (!prefix.startsWith("games/")) {
    return Response.json({ items: [], objects: [], userId });
  }

  const games = await getCatalog();
  if (games === null) {
    return Response.json(
      { error: "backend-unavailable", items: [], objects: [] },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const items = games.map((g) => ({
    key: `games/${g.gameId}.meta.json`,
    size: 0,
    lastModified: g.publishedAt ? new Date(g.publishedAt).toISOString() : undefined,
  }));

  return Response.json(
    { items, objects: items, userId },
    { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } },
  );
}
