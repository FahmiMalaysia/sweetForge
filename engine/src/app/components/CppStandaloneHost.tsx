"use client";

import React, { useEffect, useRef, useState } from "react";
import { mountStandaloneCppDomHost } from "../../../standalone-cpp/web/dom-host";

export default function CppStandaloneHost({
  project,
  onBack,
  onFallback,
}: {
  project: any;
  onBack: () => void;
  onFallback: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onBack, onFallback });
  const [runtimeError, setRuntimeError] = useState("");

  useEffect(() => {
    callbacksRef.current = { onBack, onFallback };
  }, [onBack, onFallback]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setRuntimeError("");
    return mountStandaloneCppDomHost(host, project, {
      baseUrl: "/standalone-cpp/",
      onBack: () => callbacksRef.current.onBack(),
      onError: (message) => setRuntimeError(message),
    });
  }, [project]);

  return (
    <div data-cpp-runtime="true" style={{ position: "fixed", inset: 0, overflow: "hidden", background: project?.gameSettings?.themeColor || "#000" }}>
      <div ref={hostRef} data-cpp-stage-host="true" />
      {runtimeError && (
        <div style={{ position: "fixed", inset: 0, zIndex: 10000, display: "grid", placeItems: "center", padding: 24, background: "rgba(0,0,0,.88)", color: "#fff", font: "14px system-ui" }}>
          <div style={{ maxWidth: 560, padding: 20, border: "1px solid #444", borderRadius: 12, background: "#171717" }}>
            <strong style={{ color: "#fca5a5" }}>C++ runtime stopped on an error.</strong>
            <p style={{ opacity: 0.8, lineHeight: 1.5 }}>{runtimeError}</p>
            <p style={{ opacity: 0.65, fontSize: 12 }}>C++ runner sedang dipindahkan berperingkat. Tiada fallback automatik yang akan menjalankan semula game dalam JS.</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => callbacksRef.current.onFallback()} style={{ padding: "8px 12px", borderRadius: 8, background: "#333", color: "#fff", border: "1px solid #555" }}>Buka runner TS lama</button>
              <button onClick={() => callbacksRef.current.onBack()} style={{ padding: "8px 12px", borderRadius: 8, background: "#111", color: "#ccc", border: "1px solid #444" }}>Keluar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
