/**
 * Storage adapter: /storage/v1/users/:userId/objects/games/:objectId
 *
 * objectId forms (matched by suffix, so game ids may contain dots):
 *   {gameId}.meta.json      GET  → game metadata (catalog cache; ?fresh=1 bypasses it for Play)
 *   {gameId}.comments.json  GET  → latest comments (Neon GameComment)
 *                           PUT  → add NEW comments authored by the caller
 *   {gameId}.reviews.json   GET  → like/unlike tally + the CALLER's own vote
 *                           PUT  → set/clear the CALLER's own vote
 *   {gameId}.aegame.zip     GET  → game package, proxied from the backend
 *
 * SECURITY (laporan semakan: "Sistem komen dan undian"):
 *   - Lama: caller dikenali pasti melalui header `X-Voter-Id` yang DIHANTAR
 *     client → boleh ditukar → sesiapa boleh mengundi/komen menyamar orang lain.
 *   - Baru: server terbitkan kuki HttpOnly `sf_voter`; setiap WRITE diikat
 *     pada identityHash = HMAC(secret, token). Client tak boleh memilih.
 *     X-Voter-Id masih diterima untuk GET (papar "undi saya" — display sahaja)
 *     supaya GameHub bundle sedia ada kekal berfungsi.
 *   - Kiraan sentiasa dihitung semula di server; rate limit kini per
 *     identityHash (per browser) + per IP — bukan ID client yang boleh di-rotate.
 *   - Baris undi milik token lain → 403.
 */

import {
  BACKEND_URL,
  findGame,
  getSql,
  socialUnavailable,
  pickOwnerId,
} from "@/lib/server/gameHubBackend";
import {
  buildReviewSummary,
  COMMENT_RATE_LIMIT,
  COMMENT_RATE_WINDOW_MS,
  COMMENTS_RETURNED,
  isValidGameId,
  isValidVoterId,
  isVoteType,
  MAX_COMMENTS_PER_REQUEST,
  sanitizeIncomingComment,
  type VoteType,
} from "@/lib/gameSocialCore";
import {
  identityFromRequest,
  newVoterCookie,
  clientIp,
  safeEqual,
} from "@/lib/server/socialIdentity";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string; objectId: string }> };

const SUFFIXES = ["meta.json", "comments.json", "reviews.json", "aegame.zip"] as const;
type Suffix = (typeof SUFFIXES)[number];

// Rate limit per-IP (elak satu IP banjir dengan banyak kuki berbeza)
const IP_RATE_LIMIT = 60;
const ipRateBuckets = new Map<string, { count: number; resetAt: number }>();

function ipRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = ipRateBuckets.get(ip);
  if (!bucket || bucket.resetAt < now) {
    ipRateBuckets.set(ip, { count: 1, resetAt: now + COMMENT_RATE_WINDOW_MS });
    // housekeeping
    if (ipRateBuckets.size > 10_000) {
      for (const [k, v] of ipRateBuckets) if (v.resetAt < now) ipRateBuckets.delete(k);
    }
    return false;
  }
  bucket.count++;
  return bucket.count > IP_RATE_LIMIT;
}

function parseObjectId(objectId: string): { gameId: string; suffix: Suffix } | null {
  for (const s of SUFFIXES) {
    const tail = "." + s;
    if (objectId.endsWith(tail)) {
      const gameId = objectId.slice(0, -tail.length);
      if (isValidGameId(gameId)) return { gameId, suffix: s };
      return null;
    }
  }
  return null;
}

function voterFrom(req: Request): string | null {
  const v = req.headers.get("x-voter-id");
  return isValidVoterId(v) ? v : null;
}

function fmtDate(d: Date | string): string {
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toISOString().slice(0, 16).replace("T", " ");
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------
export async function GET(req: Request, ctx: Ctx) {
  const { userId, objectId } = await ctx.params;
  const parsed = parseObjectId(objectId);
  if (!parsed) return Response.json({ error: "invalid-object-id", objectId }, { status: 400 });
  const { gameId, suffix } = parsed;

  if (suffix === "meta.json") {
    const forceFresh = new URL(req.url).searchParams.get("fresh") === "1";
    const game = await findGame(gameId, { fresh: forceFresh });
    if (!game) return Response.json({ error: "game-not-found", gameId }, { status: 404 });
    return Response.json(
      {
        gameId: game.gameId,
        title: game.title || "",
        tagline: game.tagline || "",
        description: game.description || "",
        developer: game.developer || "Anonymous",
        version: game.version || "1.0.0",
        headerImage: game.headerImage || "",
        heroImage: game.heroImage || game.headerImage || "",
        screenshots: game.screenshots || [],
        tags: game.tags || [],
        publishedAt: game.publishedAt ?? Date.now(),
      },
      {
        headers: {
          "Cache-Control": forceFresh
            ? "no-store"
            : "public, max-age=60, stale-while-revalidate=300",
        },
      },
    );
  }

  if (suffix === "aegame.zip") {
    // Resolve the owner against the latest catalog too; a fresh metadata lookup
    // may have been served by a different serverless instance than this request.
    const game = (await findGame(gameId, { fresh: true })) || (await findGame(gameId));
    const owner = (game && pickOwnerId(game as Record<string, unknown>)) || userId;
    const upstream = `${BACKEND_URL}/api/games/${encodeURIComponent(owner)}/${encodeURIComponent(gameId)}/download`;
    const up = await fetch(upstream, { cache: "no-store" });
    if (!up.ok || !up.body) {
      return Response.json(
        { error: "package-unavailable", status: up.status },
        { status: up.status === 404 ? 404 : 502 },
      );
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/zip",
      // Play uses the publish token in its URL/Cache API key; do not let a
      // stable package path keep returning a previous upload after Update.
      "Cache-Control": "private, no-store",
    };
    const len = up.headers.get("content-length");
    if (len) headers["Content-Length"] = len;
    return new Response(up.body, { headers });
  }

  const sql = getSql();
  if (!sql) return socialUnavailable();

  if (suffix === "comments.json") {
    const rows = (await sql`
      SELECT "id", "displayName", "avatar", "voteType", "text", "voterId", "createdAt"
      FROM "GameComment"
      WHERE "gameId" = ${gameId}
      ORDER BY "createdAt" DESC
      LIMIT ${COMMENTS_RETURNED}
    `) as Array<Record<string, unknown>>;
    // NOTA: voterId kekal dihantar untuk keserasian GameHub bundle sedia ada
    // (detect "komen saya"). Setelah bundle dibina semula, buang medan ini.
    return Response.json(
      rows.map((r) => ({
        id: r.id,
        user: r.displayName,
        avatar: r.avatar,
        voteType: r.voteType,
        text: r.text,
        date: fmtDate(r.createdAt as string),
        voterId: r.voterId,
      })),
      { headers: withVoterProvisioning(req) },
    );
  }

  // reviews.json
  const counts = (await sql`
    SELECT "voteType", COUNT(*)::int AS n
    FROM "GameVote"
    WHERE "gameId" = ${gameId}
    GROUP BY "voteType"
  `) as Array<{ voteType: string; n: number }>;
  const likes = counts.find((c) => c.voteType === "like")?.n ?? 0;
  const unlikes = counts.find((c) => c.voteType === "unlike")?.n ?? 0;

  const voter = voterFrom(req);
  let callerVote: VoteType | null = null;
  if (voter) {
    const mine = (await sql`
      SELECT "voteType" FROM "GameVote" WHERE "gameId" = ${gameId} AND "voterId" = ${voter}
    `) as Array<{ voteType: string }>;
    if (mine[0] && isVoteType(mine[0].voteType)) callerVote = mine[0].voteType;
  }
  return Response.json(buildReviewSummary(likes, unlikes, callerVote, voter), {
    headers: withVoterProvisioning(req),
  });
}

/** Provision kuki pengundi pada GET (supaya PUT seterusnya dah ada identiti). */
function withVoterProvisioning(req: Request): Record<string, string> {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (!identityFromRequest(req)) {
    const { setCookie } = newVoterCookie();
    headers["Set-Cookie"] = setCookie;
  }
  return headers;
}

// ---------------------------------------------------------------------------
// PUT — writes are scoped to the SERVER-ISSUED voter identity (cookie).
// ---------------------------------------------------------------------------
export async function PUT(req: Request, ctx: Ctx) {
  const { objectId } = await ctx.params;
  const parsed = parseObjectId(objectId);
  if (!parsed) return Response.json({ error: "invalid-object-id" }, { status: 400 });
  const { gameId, suffix } = parsed;

  // SECURITY: identiti mesti datang daripada kuki yang diterbitkan server.
  const session = identityFromRequest(req);
  if (!session) {
    const { setCookie } = newVoterCookie();
    return Response.json(
      { error: "voter-cookie-required", hint: "GET this object first to receive a voter cookie" },
      { status: 403, headers: { "Set-Cookie": setCookie } },
    );
  }
  const identity = session.identity;

  // Rate limit per IP (guard tambahan melawan banjir multi-kuki)
  const ip = clientIp(req);
  if (ipRateLimited(ip)) {
    return Response.json({ error: "rate-limited" }, { status: 429 });
  }

  const sql = getSql();
  if (!sql) return socialUnavailable();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid-json" }, { status: 400 });
  }

  // ---- own vote -----------------------------------------------------------
  if (suffix === "reviews.json") {
    if (!body || typeof body !== "object") return Response.json({ error: "invalid-body" }, { status: 400 });
    const voters = (body as { voters?: Record<string, unknown> }).voters;
    if (voters && typeof voters === "object") {
      // Only the caller's own entry is honoured. Absent entry = "I removed my vote".
      const claimedVoter = voterFrom(req);
      if (!claimedVoter) {
        return Response.json({ error: "voter-id-required" }, { status: 400 });
      }

      // Ownership check: undi sedia ada yang diikat pada identiti lain → 403.
      const existing = (await sql`
        SELECT "identityHash" FROM "GameVote"
        WHERE "gameId" = ${gameId} AND "voterId" = ${claimedVoter}
      `) as Array<{ identityHash: string | null }>;
      const ownerHash = existing[0]?.identityHash;
      if (ownerHash && !safeEqual(ownerHash, identity)) {
        return Response.json({ error: "vote-owned-by-other-session" }, { status: 403 });
      }

      const mine = voters[claimedVoter];
      if (isVoteType(mine)) {
        await sql`
          INSERT INTO "GameVote" ("gameId", "voterId", "voteType", "identityHash", "updatedAt")
          VALUES (${gameId}, ${claimedVoter}, ${mine}, ${identity}, CURRENT_TIMESTAMP)
          ON CONFLICT ("gameId", "voterId")
          DO UPDATE SET "voteType" = EXCLUDED."voteType",
                        "identityHash" = ${identity},
                        "updatedAt" = CURRENT_TIMESTAMP
        `;
      } else {
        await sql`DELETE FROM "GameVote" WHERE "gameId" = ${gameId} AND "voterId" = ${claimedVoter}`;
      }
    }
    return Response.json({ ok: true });
  }

  // ---- comments -----------------------------------------------------------
  if (suffix === "comments.json") {
    if (!Array.isArray(body)) return Response.json({ error: "expected-array" }, { status: 400 });

    const claimedVoter = voterFrom(req);
    if (!claimedVoter) {
      return Response.json({ error: "voter-id-required" }, { status: 400 });
    }

    // The bundle re-sends the whole list. Only NEW ids authored by the caller
    // are inserted; existing rows are never touched, so nobody can rewrite history.
    const candidates = body
      .map((raw) => sanitizeIncomingComment(raw, claimedVoter))
      .filter((c): c is NonNullable<typeof c> => c !== null);
    if (candidates.length === 0) return Response.json({ ok: true, inserted: 0 });

    const ids = candidates.map((c) => c.id);
    const existing = (await sql`
      SELECT "id" FROM "GameComment" WHERE "id" = ANY(${ids}::text[])
    `) as Array<{ id: string }>;
    const known = new Set(existing.map((e) => e.id));
    const fresh = candidates.filter((c) => !known.has(c.id)).slice(0, MAX_COMMENTS_PER_REQUEST);
    if (fresh.length === 0) return Response.json({ ok: true, inserted: 0 });

    // Rate limit per SERVER identity (kuki) — bukan X-Voter-Id yang boleh
    // di-rotate. Satu browser = satu kuota.
    const since = new Date(Date.now() - COMMENT_RATE_WINDOW_MS).toISOString();
    const recent = (await sql`
      SELECT COUNT(*)::int AS n FROM "GameComment"
      WHERE "identityHash" = ${identity} AND "createdAt" > ${since}::timestamptz
    `) as Array<{ n: number }>;
    if ((recent[0]?.n ?? 0) + fresh.length > COMMENT_RATE_LIMIT) {
      return Response.json({ error: "rate-limited" }, { status: 429 });
    }

    for (const c of fresh) {
      await sql`
        INSERT INTO "GameComment" ("id", "gameId", "voterId", "displayName", "avatar", "voteType", "text", "identityHash")
        VALUES (${c.id}, ${gameId}, ${claimedVoter}, ${c.displayName}, ${c.avatar}, ${c.voteType}, ${c.text}, ${identity})
        ON CONFLICT ("id") DO NOTHING
      `;
    }
    return Response.json({ ok: true, inserted: fresh.length });
  }

  return Response.json({ error: "method-not-supported-for-object" }, { status: 405 });
}
