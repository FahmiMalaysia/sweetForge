import { describe, expect, it } from "vitest";
import { repairObjectTreeIds } from "./projectRepair";

describe("repairObjectTreeIds", () => {
  it("keeps valid IDs, repairs duplicates and rebuilds parent IDs recursively", () => {
    const repaired = repairObjectTreeIds([
      {
        id: "o1",
        name: "root",
        transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
        color: "#fff",
        components: [{ id: "comp1", type: "sprite", color: "#fff" }],
        children: [
          {
            id: "o1",
            parentId: "wrong-parent",
            name: "child",
            transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
            color: "#fff",
            components: [{ id: "comp1", type: "sprite", color: "#fff" }],
            children: [],
          },
        ],
      },
    ] as any);

    expect(repaired).toHaveLength(1);
    expect(repaired[0].id).toBe("o1");
    expect(repaired[0].parentId).toBeNull();
    expect(repaired[0].children?.[0].id).not.toBe("o1");
    expect(repaired[0].children?.[0].parentId).toBe("o1");
    expect(repaired[0].children?.[0].components[0].id).not.toBe("comp1");
  });
});
