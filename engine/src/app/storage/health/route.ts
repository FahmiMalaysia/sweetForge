/**
 * Storage adapter: /storage/health
 *
 * The GameHub explorer pings this on mount to decide "online" vs "offline".
 * We always return 200 OK with a small JSON body so the explorer treats the
 * server as reachable. The actual games come from /storage/v1/users/.../objects
 * below, which in turn fetches them from the SweetForge backend /api/games.
 *
 * If you ever want to point the explorer at a real cloud-storage server
 * instead, set NEXT_PUBLIC_STORAGE_URL and re-add the /storage/* rewrite
 * in next.config.ts — these App Router routes will be bypassed.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ status: "ok", service: "sweetforge-storage-adapter" });
}
