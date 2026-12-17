import { describe, expect, it } from "vitest";
import {
  buildClipPathForChild,
  createDefaultClipPoints,
  getClipPolygonCenter,
  getClipPolygonPoints,
  insertClipPolygonVertex,
  removeClipPolygonVertex,
} from "./clipGeometry";

describe("clip polygon editing helpers", () => {
  it("creates a default polygon from the clip object's actual bounds", () => {
    expect(createDefaultClipPoints(200, 100)).toEqual([
      { x: -100, y: -50 },
      { x: 100, y: -50 },
      { x: 100, y: 50 },
      { x: -100, y: 50 },
    ]);
  });

  it("repairs missing or invalid stored points with a usable default", () => {
    expect(getClipPolygonPoints([], 80, 40)).toEqual([
      { x: -40, y: -20 },
      { x: 40, y: -20 },
      { x: 40, y: 20 },
      { x: -40, y: 20 },
    ]);
    expect(getClipPolygonPoints([{ x: 1, y: Number.NaN }], 80, 40)).toHaveLength(4);
  });

  it("adds an inspector vertex on the longest edge, not at the origin", () => {
    const points = createDefaultClipPoints(200, 100);
    expect(insertClipPolygonVertex(points, 200, 100)).toEqual([
      { x: -100, y: -50 },
      { x: 0, y: -50 },
      { x: 100, y: -50 },
      { x: 100, y: 50 },
      { x: -100, y: 50 },
    ]);
  });

  it("inserts at a requested edge midpoint and prevents deleting below three vertices", () => {
    const points = createDefaultClipPoints(100, 100);
    expect(insertClipPolygonVertex(points, 100, 100, 1)[2]).toEqual({ x: 50, y: 0 });
    expect(removeClipPolygonVertex(points, 0, 100, 100)).toHaveLength(3);
    expect(removeClipPolygonVertex(points.slice(0, 3), 0, 100, 100)).toHaveLength(3);
  });

  it("places the polygon move handle at the average vertex position", () => {
    expect(getClipPolygonCenter([
      { x: -10, y: -4 },
      { x: 20, y: -4 },
      { x: 20, y: 8 },
      { x: -10, y: 8 },
    ])).toEqual({ x: 5, y: 2 });
  });
});

describe("buildClipPathForChild", () => {
  const child = { x: 0, y: 0, rotation: 0, width: 100, height: 80 };

  it("keeps a fully contained child free of an unnecessary clip-path", () => {
    expect(buildClipPathForChild(
      { shape: "rect", width: 200, height: 200, inset: 0 },
      { x: 0, y: 0, rotation: 0, width: 200, height: 200 },
      child,
    )).toBeUndefined();
  });

  it("clips an axis-aligned inset rectangle in the child's local coordinates", () => {
    expect(buildClipPathForChild(
      { shape: "rect", width: 100, height: 80, inset: 10 },
      { x: 0, y: 0, rotation: 0, width: 100, height: 80 },
      child,
    )).toBe("polygon(10px 10px, 90px 10px, 90px 70px, 10px 70px)");
  });

  it("accounts for the clip object's rotation", () => {
    expect(buildClipPathForChild(
      { shape: "rect", width: 100, height: 50, inset: 0 },
      { x: 0, y: 0, rotation: 90, width: 100, height: 50 },
      { ...child, width: 100, height: 100 },
    )).toBe("polygon(75px 0px, 75px 100px, 25px 100px, 25px 0px)");
  });

  it("accounts for child rotation by expressing the clip in its unrotated box", () => {
    expect(buildClipPathForChild(
      { shape: "rect", width: 100, height: 50, inset: 0 },
      { x: 0, y: 0, rotation: 0, width: 100, height: 50 },
      { x: 0, y: 0, rotation: 90, width: 100, height: 50 },
    )).toBe("polygon(25px 75px, 25px -25px, 75px -25px, 75px 75px)");
  });

  it("uses a size-aware default polygon when legacy points are missing", () => {
    const result = buildClipPathForChild(
      { shape: "polygon", points: [], width: 100, height: 50 },
      { x: 0, y: 0, rotation: 0, width: 100, height: 50 },
      { x: 70, y: 0, rotation: 0, width: 50, height: 50 },
    );
    expect(result).toBe("polygon(-95px 0px, 5px 0px, 5px 50px, -95px 50px)");
  });

  it("clips all pixels for a rectangle inset that collapses the area", () => {
    expect(buildClipPathForChild(
      { shape: "rect", width: 100, height: 80, inset: 40 },
      { x: 0, y: 0, rotation: 0, width: 100, height: 80 },
      child,
    )).toBe("polygon(0px 0px, 0px 0px, 0px 0px, 0px 0px)");
  });
});
