import { getLogicalSizeForMode, resolveProjectResolutionMode } from "../../src/lib/gameResolution";
import {
  DEFAULT_TILE_SIZE,
  getSpriteTintColorMatrix,
  normalizeTileOffset,
  normalizeTileScale,
} from "../../src/lib/spriteRender";
import { StandaloneCppBridge, type CppRuntimeSnapshot } from "./bridge";

const SVG_NS = "http://www.w3.org/2000/svg";

function cssUrl(value: string): string {
  return `url(${JSON.stringify(value)})`;
}

export type StandaloneCppDomHostOptions = {
  baseUrl?: string;
  onError?: (message: string) => void;
  onBack?: () => void;
};

/**
 * Shared DOM/input host used by editor Play and the exported web build.
 * The C++/WASM module owns game state and tick decisions; this host only
 * translates device events, requests snapshots, and paints those snapshots.
 */
export function mountStandaloneCppDomHost(
  root: HTMLElement,
  packageObject: any,
  options: StandaloneCppDomHostOptions = {},
): () => void {
  const project = packageObject?.project || packageObject;
  const logical = getLogicalSizeForMode(resolveProjectResolutionMode(project));
  const fit = project?.gameSettings?.displayMode === "fit";
  const baseUrl = options.baseUrl ?? "/standalone-cpp/";
  let runtime: StandaloneCppBridge | null = null;
  let raf = 0;
  let disposed = false;
  let scale = 1;

  Object.assign(root.style, {
    position: "fixed",
    inset: "0",
    overflow: "hidden",
    touchAction: "none",
    background: project?.gameSettings?.themeColor || "#000",
  });
  const stage = document.createElement("div");
  Object.assign(stage.style, {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: `${logical.w}px`,
    height: `${logical.h}px`,
    transformOrigin: "center center",
    overflow: "hidden",
    background: project?.gameSettings?.themeColor || "#000",
  });
  root.replaceChildren(stage);

  const resize = () => {
    const width = window.visualViewport?.width || window.innerWidth || 1;
    const height = window.visualViewport?.height || window.innerHeight || 1;
    scale = fit ? Math.min(width / logical.w, height / logical.h) : Math.max(width / logical.w, height / logical.h);
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  };
  const keyDown = (event: KeyboardEvent) => {
    if (!event.repeat) runtime?.keyEvent(event.key, true);
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
  };
  const keyUp = (event: KeyboardEvent) => runtime?.keyEvent(event.key, false);
  const keyEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && options.onBack) {
      event.preventDefault();
      options.onBack();
    }
  };
  const pointer = (kind: "down" | "move" | "up" | "cancel") => (event: PointerEvent) => {
    if (!runtime) return;
    const bounds = root.getBoundingClientRect();
    if (!Number.isFinite(scale) || scale <= 0) return;
    const x = (event.clientX - bounds.left - bounds.width / 2) / scale;
    const y = (event.clientY - bounds.top - bounds.height / 2) / scale;
    runtime.pointerEvent(kind, x, y, event.pointerId);
    if (kind === "down") {
      try { root.setPointerCapture(event.pointerId); } catch {}
      event.preventDefault();
    }
    if (kind === "up" || kind === "cancel") {
      try { if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId); } catch {}
    }
  };
  const pointerDown = pointer("down");
  const pointerMove = pointer("move");
  const pointerUp = pointer("up");
  const pointerCancel = pointer("cancel");

  const tintSvg = document.createElementNS(SVG_NS, "svg");
  tintSvg.setAttribute("aria-hidden", "true");
  tintSvg.setAttribute("focusable", "false");
  tintSvg.setAttribute("width", "0");
  tintSvg.setAttribute("height", "0");
  Object.assign(tintSvg.style, { position: "absolute", width: "0", height: "0", overflow: "hidden", pointerEvents: "none" });
  const tintDefs = document.createElementNS(SVG_NS, "defs");
  tintSvg.appendChild(tintDefs);

  const imageSizes = new Map<string, { width: number; height: number }>();
  const pendingImageSizes = new Set<string>();
  let latestSnapshot: CppRuntimeSnapshot | null = null;
  let renderLatestSnapshot: ((snapshot: CppRuntimeSnapshot) => void) | null = null;

  const requestImageSize = (url: string) => {
    if (!url || imageSizes.has(url) || pendingImageSizes.has(url)) return;
    pendingImageSizes.add(url);
    const image = new Image();
    image.onload = () => {
      pendingImageSizes.delete(url);
      if (!image.naturalWidth || !image.naturalHeight) return;
      imageSizes.set(url, { width: image.naturalWidth, height: image.naturalHeight });
      if (!disposed && latestSnapshot) renderLatestSnapshot?.(latestSnapshot);
    };
    image.onerror = () => pendingImageSizes.delete(url);
    image.src = url;
  };

  const render = (snapshot: CppRuntimeSnapshot) => {
    latestSnapshot = snapshot;
    tintDefs.replaceChildren();
    const nodes = snapshot.objects.filter((object) => object.visible).sort((a, b) => a.z - b.z).map((object, index) => {
      const element = document.createElement("div");
      element.dataset.cppObjectId = object.id;
      Object.assign(element.style, {
        position: "absolute",
        left: `${logical.w / 2 + object.x - object.sX / 2}px`,
        top: `${logical.h / 2 + object.y - object.sY / 2}px`,
        width: `${Math.max(0, object.sX)}px`,
        height: `${Math.max(0, object.sY)}px`,
        zIndex: String(Math.trunc(object.z)),
        opacity: String(Math.max(0, Math.min(1, object.opacity))),
        transform: `rotate(${object.rot}deg)`,
        transformOrigin: "center center",
        // The source bitmap is responsible for its alpha; never fill its
        // transparent pixels with a tint-colored layer.
        backgroundColor: object.assetUrl ? "transparent" : object.color || "transparent",
        color: object.color || "#fff",
        overflow: "hidden",
        pointerEvents: "auto",
      });

      if (object.assetUrl) {
        requestImageSize(object.assetUrl);
        const imageLayer = document.createElement("div");
        const tileScale = normalizeTileScale(object.tileScale);
        const size = imageSizes.get(object.assetUrl);
        const tileWidth = Math.max(1, (size?.width || DEFAULT_TILE_SIZE) * tileScale);
        const tileHeight = Math.max(1, (size?.height || DEFAULT_TILE_SIZE) * tileScale);
        const tintMatrix = object.tint ? getSpriteTintColorMatrix(object.color || "") : null;
        Object.assign(imageLayer.style, {
          position: "absolute",
          inset: "0",
          pointerEvents: "none",
          backgroundImage: cssUrl(object.assetUrl),
          backgroundRepeat: object.tile ? "repeat" : "no-repeat",
          backgroundSize: object.tile ? `${tileWidth}px ${tileHeight}px` : object.stretch ? "100% 100%" : "contain",
          backgroundPosition: object.tile
            ? `${normalizeTileOffset(object.tileOffsetX)}px ${normalizeTileOffset(object.tileOffsetY)}px`
            : "center",
          filter: tintMatrix ? `url(#cpp-sprite-tint-${index})` : "",
        });
        if (tintMatrix) {
          const filter = document.createElementNS(SVG_NS, "filter");
          filter.setAttribute("id", `cpp-sprite-tint-${index}`);
          filter.setAttribute("color-interpolation-filters", "sRGB");
          const matrix = document.createElementNS(SVG_NS, "feColorMatrix");
          matrix.setAttribute("in", "SourceGraphic");
          matrix.setAttribute("type", "matrix");
          matrix.setAttribute("values", tintMatrix);
          filter.appendChild(matrix);
          tintDefs.appendChild(filter);
        }
        element.appendChild(imageLayer);
      }

      if (object.text) {
        const textLayer = document.createElement("div");
        Object.assign(textLayer.style, {
          position: "absolute",
          inset: "0",
          color: object.color || "#fff",
          whiteSpace: "pre-wrap",
          pointerEvents: "none",
        });
        textLayer.textContent = object.text;
        element.appendChild(textLayer);
      }
      return element;
    });
    stage.replaceChildren(tintSvg, ...nodes);
  };
  renderLatestSnapshot = render;

  window.addEventListener("resize", resize);
  window.visualViewport?.addEventListener("resize", resize);
  window.addEventListener("keydown", keyDown, { capture: true });
  window.addEventListener("keyup", keyUp, { capture: true });
  window.addEventListener("keydown", keyEscape);
  root.addEventListener("pointerdown", pointerDown, { passive: false });
  root.addEventListener("pointermove", pointerMove, { passive: false });
  root.addEventListener("pointerup", pointerUp, { passive: false });
  root.addEventListener("pointercancel", pointerCancel, { passive: false });
  resize();

  StandaloneCppBridge.create(JSON.stringify(packageObject), baseUrl)
    .then((created) => {
      if (disposed) { created.close(); return; }
      runtime = created;
      render(runtime.snapshot());
      const frame = (time: number) => {
        if (disposed || !runtime) return;
        if (runtime.frame(time)) render(runtime.snapshot());
        const runtimeError = runtime.lastError();
        if (runtimeError) {
          options.onError?.(runtimeError);
          runtime.close();
          runtime = null;
          return;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    })
    .catch((error) => {
      if (!disposed) options.onError?.(error instanceof Error ? error.message : String(error));
    });

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    window.visualViewport?.removeEventListener("resize", resize);
    window.removeEventListener("keydown", keyDown, { capture: true });
    window.removeEventListener("keyup", keyUp, { capture: true });
    window.removeEventListener("keydown", keyEscape);
    root.removeEventListener("pointerdown", pointerDown);
    root.removeEventListener("pointermove", pointerMove);
    root.removeEventListener("pointerup", pointerUp);
    root.removeEventListener("pointercancel", pointerCancel);
    runtime?.close();
    runtime = null;
    root.replaceChildren();
  };
}
