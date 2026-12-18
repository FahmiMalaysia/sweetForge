/** Camera follow must track the same interpolated world frame as the renderer. */
import { describe, expect, it } from "vitest";
import { flattenForCollision, updateCamera } from "./physicsTick";

function makeCameraState(targetId: string) {
  return {
    camera: {
      x: 0, y: 0, targetId, smooth: 0,
      offsetX: 0, offsetY: 0,
      limitXMin: null, limitXMax: null, limitYMin: null, limitYMax: null,
    },
    cameraShake: null,
  };
}

describe("camera_follow world target", () => {
  it("uses post-step parent transforms rather than stale pre-step _pwx stamps", () => {
    const child: any = {
      id: "car", name: "car", components: [],
      transform: { x: 20, y: 0, sX: 80, sY: 30, rot: 0 },
      children: [],
    };
    const parent: any = {
      id: "root", name: "root", components: [],
      transform: { x: 100, y: 0, sX: 1, sY: 1, rot: 0 },
      children: [child],
    };
    const objects = [parent];

    // Collision flatten stamps the parent position before the physics step.
    flattenForCollision(objects);
    expect(child._pwx).toBe(100);

    // Physics moves parent and child before updateCamera runs. Renderer uses
    // the post-step parent plus interpolation delta (198 + 22 = 220).
    parent.transform.x = 200;
    parent._renderT = { x: 198, y: 0, rot: 0 };
    child.transform.x = 22;
    child._renderT = { x: 22, y: 0, rot: 0 };

    const state = makeCameraState("car");
    updateCamera(state, objects, 1 / 60, 0);

    expect(state.camera.x).toBe(220);
    expect(state.camera.y).toBe(0);
  });

  it("keeps the configured screen-space offset while following a root target", () => {
    const target = {
      id: "car", name: "car", components: [],
      transform: { x: 340, y: -90, sX: 80, sY: 30, rot: 0 },
      children: [],
      _renderT: { x: 338, y: -92, rot: 0 },
    };
    const state = makeCameraState("car");
    state.camera.offsetX = -40;
    state.camera.offsetY = 25;

    updateCamera(state, [target], 1 / 60, 0);

    // With camera position target - offset, the target's rendered screen-space
    // displacement is exactly (offsetX, offsetY), preserving the public API.
    expect(338 - state.camera.x).toBe(-40);
    expect(-92 - state.camera.y).toBe(25);
  });
});
