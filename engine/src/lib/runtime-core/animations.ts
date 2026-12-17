/**
 * Shared per-frame animation step.
 *
 * SINGLE SOURCE for both shells (editor `GameEngineApp` + standalone web
 * export `entry.ts`) — extracted from `entry.ts::advanceAnimations` (which
 * already mirrored `GameEngineApp.tsx`) so an update lands once and both
 * surfaces get it. The host only supplies the clip/asset tables and a
 * `fireFinish` callback (its own event dispatcher).
 *
 * Behavior notes (do not lose when editing):
 *   - `autoplay` clips start playing on the first tick.
 *   - `_lastTime` gate prevents a burst of frames on the first tick.
 *   - Non-looping clips stop at the last frame, set `playing = false`,
 *     and fire `event_animation_finish` EXACTLY once (`_finishEventSent`).
 *   - `_animationName` / `_animationId` globals are set BEFORE the finish
 *     event fires so handlers read correct values.
 */
import { walk } from "./helpers";
import type { RuntimeState } from "./types";

export interface AnimationFinishInfo {
  objId: string;
  clipId: string;
  clipName: string;
}

export function advanceAnimationsInState(
  state: RuntimeState,
  clips: any[],
  assets: any[],
  timeMs: number,
  fireFinish: (info: AnimationFinishInfo) => void,
): void {
  const finished: AnimationFinishInfo[] = [];
  walk(state.objects, (object) => {
    const sprite = (object.components || []).find(
      (component: any) => component.type === "sprite"
    );
    if (!sprite) return;
    for (const animation of (object.components || []).filter(
      (component: any) => component.type === "animation"
    )) {
      const clip = clips.find(
        (entry: any) =>
          entry.id === animation.clipId ||
          entry.name === animation.clipId ||
          entry.name === animation.clipName
      );
      // Sprite-sheet mode: frames "dipotong" dari SATU image (sub-rect
      // rujukan, bukan crop). Semua frame kongsi url sheet yang sama —
      // yang bertukar tiap step ialah sprite.frameRect sahaja, jadi
      // memori tak berganda walau beratus-ratus frame.
      const sheetAsset = clip?.sheetAssetId
        ? assets.find((asset: any) => asset.id === clip.sheetAssetId)
        : null;
      const sheetRects: any[] =
        sheetAsset?.url && Array.isArray(clip?.sheetFrames)
          ? clip.sheetFrames.filter(Boolean)
          : [];
      const clipFrames = (clip?.frameAssetIds || [])
        .map((id: string) => assets.find((asset: any) => asset.id === id)?.url)
        .filter(Boolean);
      let frames: string[] = [];
      let rects: any[] | null = null;
      if (sheetAsset?.url && sheetRects.length) {
        frames = sheetRects.map(() => sheetAsset.url);
        rects = sheetRects;
      } else {
        frames = clipFrames.length ? clipFrames : animation.frames || [];
      }
      if (!frames.length) continue;
      const setFrame = (index: number) => {
        const safe = ((index % frames.length) + frames.length) % frames.length;
        sprite.assetUrl = frames[safe];
        sprite.frameRect = rects ? rects[safe] || null : null;
      };
      if (animation.autoplay && animation.playing === false) animation.playing = true;
      if (!animation.playing) continue;
      const fps =
        Math.max(1, Number(clip?.fps || animation.fps || 12)) *
        Math.max(0.01, Number(animation.speed || 1));
      const delay = 1000 / fps;
      if (!animation._lastTime) {
        animation._lastTime = timeMs;
        animation._idx = Number(animation._idx || 0);
        setFrame(animation._idx);
        continue;
      }
      if (timeMs - animation._lastTime < delay) continue;
      const steps = Math.max(1, Math.floor((timeMs - animation._lastTime) / delay));
      let next = Number(animation._idx || 0) + steps;
      if (next >= frames.length) {
        if (animation.loop !== false) {
          next %= frames.length;
        } else {
          next = frames.length - 1;
          animation.playing = false;
          if (!animation._finishEventSent) {
            animation._finishEventSent = true;
            finished.push({
              objId: object.id,
              clipId: clip?.id || animation.clipId || "",
              clipName: clip?.name || animation.clipName || animation.clipId || "",
            });
          }
        }
      }
      animation._idx = next;
      animation._lastTime = timeMs;
      setFrame(next);
    }
  });
  for (const fin of finished) {
    const g: any = state.globals;
    g._animationName = fin.clipName || "";
    g._animationId = fin.clipId || "";
    fireFinish(fin);
  }
}
