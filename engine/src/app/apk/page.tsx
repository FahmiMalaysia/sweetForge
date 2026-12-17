"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "working" | "done" | "error";

interface ApkResult {
  url: string;
  name: string;
  size: number;
  appName: string;
  packageName: string;
  orientation: string;
  version: string;
  runtimeZip: string | null;
  runtimeEngine: string | null;
  runtimeMatch: boolean | null;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ApkConverterPage() {
  const [file, setFile] = useState<File | null>(null);
  const [appName, setAppName] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<ApkResult | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [detail, setDetail] = useState("");
  const resultUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  function resetResult() {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || phase === "working") return;
    setPhase("working");
    setErrorMsg("");
    setDetail("");
    resetResult();
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (appName.trim()) fd.append("appName", appName.trim());

      const res = await fetch("/api/apk/convert", {
        method: "POST",
        body: fd,
      });

      if (!res.ok) {
        let msg = `Gagal (HTTP ${res.status})`;
        let det = "";
        try {
          const j = await res.json();
          if (j && typeof j.error === "string") msg = j.error;
          if (j && typeof j.detail === "string") det = j.detail;
        } catch {
          // bukan JSON - guna mesej lalai
        }
        const err = new Error(msg) as Error & { detail?: string };
        err.detail = det;
        throw err;
      }

      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const m = cd.match(/filename\*=UTF-8''([^;]+)/i);
      const name = m
        ? decodeURIComponent(m[1])
        : "sweetforge-game.apk";

      let info: Record<string, unknown> = {};
      const infoHeader = res.headers.get("X-Apk-Info");
      if (infoHeader) {
        try {
          info = JSON.parse(decodeURIComponent(infoHeader));
        } catch {
          info = {};
        }
      }

      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setResult({
        url,
        name,
        size: blob.size,
        appName: typeof info.app_name === "string" ? info.app_name : "",
        packageName: typeof info.package === "string" ? info.package : "",
        orientation: typeof info.orientation === "string" ? info.orientation : "",
        version: typeof info.version === "string" ? info.version : "",
        runtimeZip: typeof info.runtime_zip === "string" ? info.runtime_zip : null,
        runtimeEngine: typeof info.runtime_engine === "string" ? info.runtime_engine : null,
        runtimeMatch:
          typeof info.runtime_match === "boolean" ? info.runtime_match : null,
      });
      setPhase("done");
    } catch (err) {
      const e2 = err as Error & { detail?: string };
      setErrorMsg(e2.message || "Penukaran gagal.");
      setDetail(e2.detail || "");
      setPhase("error");
    }
  }

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 flex items-start justify-center p-6">
      <div className="w-full max-w-md">
        <div className="bg-white border border-neutral-200 rounded-lg p-6">
          <h1 className="text-lg font-semibold">Penukar APK</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Muat naik fail ZIP hasil export dari game engine. Data game dalam
            ZIP akan dibungkus menjadi aplikasi Android (APK) yang boleh
            dipasang terus.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="apk-zip"
                className="block text-sm font-medium mb-1"
              >
                Fail ZIP
              </label>
              <input
                id="apk-zip"
                type="file"
                accept=".zip,application/zip"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  resetResult();
                  setPhase("idle");
                }}
                className="block w-full text-sm border border-neutral-300 rounded px-3 py-2 bg-white cursor-pointer file:mr-3 file:border-0 file:bg-neutral-900 file:text-white file:rounded file:px-3 file:py-1 file:text-sm file:cursor-pointer"
              />
              {file && (
                <p className="mt-1 text-xs text-neutral-500">
                  {file.name} ({formatSize(file.size)})
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="apk-appname"
                className="block text-sm font-medium mb-1"
              >
                Nama aplikasi{" "}
                <span className="font-normal text-neutral-500">
                  (pilihan)
                </span>
              </label>
              <input
                id="apk-appname"
                type="text"
                value={appName}
                maxLength={60}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="Auto dari ZIP (manifest web)"
                className="block w-full text-sm border border-neutral-300 rounded px-3 py-2 bg-white placeholder:text-neutral-400"
              />
            </div>

            <button
              type="submit"
              disabled={!file || phase === "working"}
              className="w-full bg-neutral-900 text-white text-sm font-medium rounded px-4 py-2.5 hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {phase === "working" ? "Memproses…" : "Tukar ke APK"}
            </button>

            <p className="text-xs text-neutral-500">
              Nama, orientation dan version dibaca secara automatik dari
              manifest ZIP (jika ada). Penukaran mengambil masa 5–30 saat.
            </p>
          </form>

          {phase === "done" && result && (
            <div className="mt-5 border border-neutral-300 rounded p-4 text-sm">
              <p className="font-medium">APK siap.</p>
              {result.appName && (
                <p className="mt-1 text-neutral-600">
                  Nama: {result.appName}
                </p>
              )}
              {result.packageName && (
                <p className="text-neutral-600 break-all">
                  Package: {result.packageName}
                </p>
              )}
              <p className="text-neutral-500 text-xs mt-1">
                {formatSize(result.size)}
                {result.orientation ? ` · ${result.orientation}` : ""}
                {result.version ? ` · v${result.version}` : ""}
              </p>
              {result.runtimeZip && (
                <p className="text-neutral-500 text-xs mt-1 break-all">
                  Runtime dalam APK: {result.runtimeZip}
                </p>
              )}
              {result.runtimeMatch === false && (
                <p className="mt-2 text-xs text-amber-700 border border-amber-300 bg-amber-50 rounded px-2 py-1.5">
                  AMARAN: runtime dalam ZIP ({result.runtimeZip || "tanpa cap"})
                  {result.runtimeEngine
                    ? ` berbeza daripada runtime engine semasa (${result.runtimeEngine})`
                    : " lebih tua daripada engine semasa"}
                  . APK ini membawa kernel/parser lama — bug boleh muncul di
                  APK tapi tidak di engine. Export semula ZIP daripada engine
                  terkini, kemudian tukar semula.
                </p>
              )}
              <a
                href={result.url}
                download={result.name}
                className="mt-3 inline-block bg-neutral-900 text-white text-sm font-medium rounded px-4 py-2 hover:bg-neutral-700"
              >
                Muat turun APK
              </a>
            </div>
          )}

          {phase === "error" && (
            <div className="mt-5 border border-red-300 rounded p-4 text-sm">
              <p className="font-medium text-red-700">{errorMsg}</p>
              {detail && (
                <pre className="mt-2 text-xs text-neutral-600 whitespace-pre-wrap max-h-48 overflow-auto">
                  {detail}
                </pre>
              )}
            </div>
          )}
        </div>

        <p className="mt-3 text-xs text-neutral-500">
          APK ditandatangani dengan keystore tempatan SweetForge. Minimum
          Android 5.0 (API 21).
        </p>
      </div>
    </div>
  );
}
