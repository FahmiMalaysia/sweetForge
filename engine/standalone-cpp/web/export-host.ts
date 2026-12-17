import { mountStandaloneCppDomHost } from "./dom-host";

function start() {
  const root = document.getElementById("app");
  const packageObject = (window as any).__APPLET_GAME_PACKAGE__;
  if (!root || !packageObject) throw new Error("C++ export could not find #app or game-package.js");

  const showError = (value: string) => {
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed", inset: "0", zIndex: "10000", display: "grid", placeItems: "center",
      padding: "24px", color: "#fff", background: "rgba(0,0,0,.88)", font: "14px system-ui",
    });
    const panel = document.createElement("div");
    Object.assign(panel.style, { maxWidth: "560px", padding: "20px", border: "1px solid #444", borderRadius: "12px", background: "#171717" });
    panel.textContent = `C++ runtime stopped: ${value}`;
    box.appendChild(panel);
    document.body.appendChild(box);
  };

  const dispose = mountStandaloneCppDomHost(root, packageObject, {
    baseUrl: "./standalone-cpp/",
    onError: showError,
  });
  window.addEventListener("pagehide", dispose, { once: true });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
