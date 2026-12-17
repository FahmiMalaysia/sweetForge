import { describe, expect, it } from "vitest";
import {
  createEditorHistory,
  recordHistory,
  undoHistory,
  redoHistory,
  beginHistoryBatch,
  endHistoryBatch,
  clearHistory,
} from "./editorHistory";

describe("editorHistory — Undo / Redo", () => {
  it("undo & redo mengembalikan keadaan tepat dan membuang future bila ada suntingan baharu", () => {
    const h = createEditorHistory<string>();
    let cur = "v0";
    recordHistory(h, cur, 1000); cur = "v1";
    recordHistory(h, cur, 2000); cur = "v2";
    expect(h.past).toEqual(["v0", "v1"]);

    cur = undoHistory(h, cur)!;
    expect(cur).toBe("v1");
    expect(h.future).toEqual(["v2"]);

    cur = redoHistory(h, cur)!;
    expect(cur).toBe("v2");
    expect(h.future).toEqual([]);

    cur = undoHistory(h, cur)!;
    expect(cur).toBe("v1");
    // suntingan baharu memadam cabang redo
    recordHistory(h, cur, 3000); cur = "v3";
    expect(h.future).toEqual([]);
    expect(redoHistory(h, cur)).toBeNull();
  });

  it("menggabungkan suntingan pantas (seret/slider) dalam tetingkap coalesce jadi 1 langkah Undo", () => {
    const h = createEditorHistory<number>();
    let cur = 0;
    recordHistory(h, cur, 1000); cur = 1;
    recordHistory(h, cur, 1050); cur = 2;
    recordHistory(h, cur, 1100); cur = 3;
    expect(h.past).toEqual([0]);
    expect(undoHistory(h, cur)).toBe(0);
  });

  it("batch sapuan berus menggabung seluruh sapuan (walau > 350ms) jadi 1 langkah Undo", () => {
    const h = createEditorHistory<string>();
    let cur = "empty";
    beginHistoryBatch(h);
    recordHistory(h, cur, 1000); cur = "tile1";
    recordHistory(h, cur, 1600); cur = "tile2";
    recordHistory(h, cur, 2500); cur = "tile3";
    endHistoryBatch(h);
    expect(h.past).toEqual(["empty"]);
    // sapuan berikutnya jadi langkah baharu
    beginHistoryBatch(h);
    recordHistory(h, cur, 2550); cur = "tile4";
    endHistoryBatch(h);
    expect(h.past).toEqual(["empty", "tile3"]);
  });

  it("menghormati had maksimum langkah & clearHistory mengosongkan semua", () => {
    const h = createEditorHistory<number>();
    for (let i = 0; i < 10; i++) recordHistory(h, i, i * 1000, 5);
    expect(h.past).toEqual([5, 6, 7, 8, 9]);
    clearHistory(h);
    expect(h.past).toEqual([]);
    expect(undoHistory(h, 10)).toBeNull();
  });
});
