import { describe, expect, it } from "vitest";
import { getTutorialCardPosition } from "./TutorialRunner";

function overlapsTarget(
  position: { left: number; top: number },
  cardWidth: number,
  cardHeight: number,
  target: { x: number; y: number; w: number; h: number },
) {
  const gap = 12;
  return (
    position.left < target.x + target.w + gap &&
    position.left + cardWidth > target.x - gap &&
    position.top < target.y + target.h + gap &&
    position.top + cardHeight > target.y - gap
  );
}

describe("tutorial instruction-card placement", () => {
  it("chooses a free corner instead of covering the highlighted control", () => {
    const target = { x: 18, y: 20, w: 64, h: 32 };
    const position = getTutorialCardPosition(1024, 768, 300, 120, target);

    expect(overlapsTarget(position, 300, 120, target)).toBe(false);
  });

  it("keeps the compact card within a small viewport", () => {
    const position = getTutorialCardPosition(360, 640, 300, 150, { x: 18, y: 20, w: 64, h: 32 });

    expect(position.left).toBeGreaterThanOrEqual(12);
    expect(position.top).toBeGreaterThanOrEqual(12);
    expect(position.left + 300).toBeLessThanOrEqual(348);
    expect(position.top + 150).toBeLessThanOrEqual(628);
  });
});
