import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { createDefaultClipPoints } from "@/lib/clipGeometry";
import {
  POLYGON_OUTLINE_STROKE_PX,
  POLYGON_VERTEX_DOT_PX,
  POLYGON_VERTEX_DOT_RING_PX,
  PolygonEditHandles,
  PolygonEditOutline,
  PolygonVertexColorDot,
  type PolygonOverlayVariant,
} from "./PolygonEditHandles";

const variants: PolygonOverlayVariant[] = [
  "root-collision",
  "child-collision",
  "root-clip",
  "child-clip",
];

function renderMarkup(element: React.ReactElement) {
  const window = new Window();
  window.document.body.innerHTML = renderToStaticMarkup(element);
  return { document: window.document, close: () => window.happyDOM.abort() };
}

describe("polygon editor affordance dimensions", () => {
  it("renders line-scale colored dots and compact edge plus marks in every root/child variant", () => {
    for (const variant of variants) {
      const points = createDefaultClipPoints(80, 60);
      const rendered = renderMarkup(
        <>
          <PolygonEditOutline
            points={points}
            variant={variant}
            fillColor="none"
            strokeColor="#4ac5e2"
          />
          <PolygonEditHandles
            points={points}
            variant={variant}
            vertexColor={(index) => `hsl(${index * 60} 70% 60%)`}
            accentColor="#4ac5e2"
            onVertexPointerDown={() => {}}
            onEdgePointerDown={() => {}}
            moveCenter={{ x: 0, y: 0 }}
            onMovePointerDown={() => {}}
          />
        </>,
      );
      const { document } = rendered;
      const doc: any = document;
      const dots: any[] = Array.from(doc.querySelectorAll(`[data-polygon-vertex-dot="${variant}"]`));
      const vertexTargets: any[] = Array.from(doc.querySelectorAll(`[data-polygon-vertex-hit-area="${variant}"]`));
      const edgeTargets: any[] = Array.from(doc.querySelectorAll(`[data-polygon-edge-hit-area="${variant}"]`));
      const edgeGlyphs: any[] = Array.from(doc.querySelectorAll(`[data-polygon-edge-glyph="${variant}"]`));
      const moveMarkers: any[] = Array.from(doc.querySelectorAll(`[data-polygon-move-marker="${variant}"]`));
      const outline: any = doc.querySelector(`[data-polygon-outline="${variant}"] polygon`);

      expect(outline).not.toBeNull();
      expect(Number(outline.getAttribute("stroke-width"))).toBe(POLYGON_OUTLINE_STROKE_PX);
      expect(dots).toHaveLength(4);
      expect(vertexTargets).toHaveLength(4);
      expect(edgeTargets).toHaveLength(4);
      expect(edgeGlyphs).toHaveLength(8);
      expect(moveMarkers).toHaveLength(1);
      for (const dot of dots) {
        // FIX (DOT UPGRADE): vertex dots were upgraded from 2px (line-scale)
        // to 5px color chips with a 1px white ring so users can actually see
        // and tell apart the vertex colors on canvas (user request: "tak
        // nampak pon titik warna"). They are intentionally LARGER than the
        // 2px outline now.
        expect(dot.style.width).toBe(`${POLYGON_VERTEX_DOT_PX}px`);
        expect(dot.style.height).toBe(`${POLYGON_VERTEX_DOT_PX}px`);
        expect(Number(dot.style.width.replace("px", ""))).toBeGreaterThan(POLYGON_OUTLINE_STROKE_PX);
        expect(dot.style.border).toContain(`${POLYGON_VERTEX_DOT_RING_PX}px solid #ffffff`);
      }
      for (const target of [...vertexTargets, ...edgeTargets]) {
        expect(target.style.width).toBe("10px");
        expect(target.style.height).toBe("10px");
        expect(target.style.background).toBe("transparent");
      }
      const glyphSizes = edgeGlyphs.map((glyph) => [glyph.style.width, glyph.style.height]);
      expect(glyphSizes).toContainEqual(["6px", "2px"]);
      expect(glyphSizes).toContainEqual(["2px", "6px"]);
      expect(edgeGlyphs.every((glyph) => glyph.style.background === "#4ac5e2")).toBe(true);
      expect(moveMarkers[0].style.width).toBe("4px");
      expect(moveMarkers[0].style.height).toBe("4px");
      rendered.close();
    }
  });

  it("keeps property-panel color indicators in sync with the canvas dot size", () => {
    const rendered = renderMarkup(<PolygonVertexColorDot index={2} color="#ffcc00" />);
    const dot: any = (rendered.document as any).querySelector("[data-polygon-property-dot]");
    expect(dot).not.toBeNull();
    // Same 5px color chip as the canvas dots (dot upgrade fix). The property
    // panel variant is a plain filled circle — no white ring (that's the
    // canvas dot's contrast affordance against the play-field).
    expect(dot!.style.width).toBe(`${POLYGON_VERTEX_DOT_PX}px`);
    expect(dot!.style.height).toBe(`${POLYGON_VERTEX_DOT_PX}px`);
    expect(dot!.style.background).toBe("#ffcc00");
    rendered.close();
  });
});
