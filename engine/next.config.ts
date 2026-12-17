import type { NextConfig } from "next";

// Backend server URL — set in .env (NEXT_PUBLIC_SERVER_URL).
// Falls back to the deployed SweetForge backend on Vercel (alias stabil
// projek sweetforge-backend-my — URL deployment lama 5k7jjgzd9 dah 410).
const BACKEND_URL = (
  process.env.NEXT_PUBLIC_SERVER_URL ||
  "https://sweetforge-backend-my.vercel.app"
).replace(/\/$/, "");

// Origin APK converter web (buka DALAM app melalui iframe sejak v2.0.1).
// CSP frame-src perlu benarkan origin ini supaya iframe in-app tidak disekat.
const APK_CONVERTER_ORIGIN = (() => {
  try {
    return new URL(
      process.env.NEXT_PUBLIC_APK_CONVERTER_URL ||
      "https://apk-converter.vercel.app/apk"
    ).origin;
  } catch {
    return "https://apk-converter.vercel.app";
  }
})();

const nextConfig: NextConfig = {
  // Output mode:
  //   - NEXT_OUTPUT_MODE=export → static APK bundle (tiada API routes)
  //   - Di Vercel (process.env.VERCEL) → biarkan default; "standalone" menyebabkan
  //     ralat build ENOENT .next/next-server.js.nft.json pada builder Vercel.
  //   - Lokal → "standalone" supaya `next start` guna API routes sepenuhnya.
  output: process.env.NEXT_OUTPUT_MODE === "export"
    ? "export"
    : process.env.VERCEL
      ? undefined
      : "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // ANTI-STALE KERNEL: /api/export-runtime.js mengimport esbuild semasa dev
  // untuk membina semula snapshot export-runtime yang lapuk. Tanpa baris ini
  // Next cuba bundle BINARI esbuild (@esbuild/linux-x64/bin/esbuild) →
  // "Unknown module type" / "invalid utf-8" semasa compile route.
  serverExternalPackages: ["esbuild"],
  images: {
    unoptimized: true,
  },
  // Proxy all /api/* calls from the local dev server to the deployed Vercel backend.
  // The client uses same-origin relative URLs (getServerBase() returns "" on http/https),
  // so when running locally these requests hit the Next.js dev server, which forwards
  // them to NEXT_PUBLIC_SERVER_URL (https://sweetforge-backend-5k7jjgzd9-fami7.vercel.app).
  //
  // NOTE: /storage/* and /health are NO LONGER proxied here. They are now handled by
  // App Router adapter routes (src/app/storage/...) that translate the GameHub
  // cloud-storage semantics into SweetForge backend /api/games calls. This lets the
  // iframe-loaded GameHub explorer pull real games from the SweetForge server without
  // needing a separate C++ cloud-storage server running.
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${BACKEND_URL}/api/:path*`,
      },
    ];
  },
  allowedDevOrigins: [
    "preview-chat-1d6d128a-9b96-433f-9daf-af16a3ee01f2.space-z.ai",
    "preview-9f68f73a-43d1-4500-bca6.space-z.ai",
    "*.space-z.ai",
    "*.e2b.app",
    "localhost",
    "127.0.0.1",
  ],
  // SECURITY (laporan semakan: "Tiada Security Headers"):
  //   - CSP membenarkan 'unsafe-inline'/'unsafe-eval' (Next.js dev HMR + inline
  //     boot script + Box2D WASM memerlukannya) TAPI tetap hadkan loading.
  //   - frame-ancestors 'self': app dimuatkan sendiri dalam iframe untuk Play,
  //     tapi luar tak boleh frame (clickjacking).
  //   - HSTS hanya berkuat kuasa atas https — dev http diabaikan browser.
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "font-src 'self' data:",
      // connect-src perlu blob: — halaman /play?local=blob fetch pakej game
      // daripada URL blob yang editor letak dalam sessionStorage.
      "connect-src 'self' https: wss: ws: blob:",
      "worker-src 'self' blob:",
      `frame-src 'self' blob: ${APK_CONVERTER_ORIGIN}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
