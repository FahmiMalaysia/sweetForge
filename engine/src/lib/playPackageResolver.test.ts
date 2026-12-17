import { describe, expect, it, vi } from "vitest";
import { resolvePlayPackage } from "./playPackageResolver";

const blob = (text: string) => new Blob([text], { type: "application/zip" });

const baseDependencies = () => ({
  fetchVersion: vi.fn(async (): Promise<string | null> => "1700000000000-1.0.1"),
  readVersionedCache: vi.fn(async (_version: string): Promise<Blob | null> => null),
  readAnyCache: vi.fn(async () => null as Blob | null),
  readInstalled: vi.fn(async () => null as Blob | null),
  downloadLatest: vi.fn(async () => blob("published")),
});

describe("published Play package selection", () => {
  it("downloads the current publish before using an older installed package", async () => {
    const deps = baseDependencies();
    deps.readInstalled.mockResolvedValue(blob("installed-old"));

    const resolved = await resolvePlayPackage(deps);

    expect(resolved.source).toBe("network");
    expect(await resolved.blob.text()).toBe("published");
    expect(deps.downloadLatest).toHaveBeenCalledWith("1700000000000-1.0.1");
  });

  it("uses a cache entry only when its key matches the fresh publish token", async () => {
    const deps = baseDependencies();
    deps.readVersionedCache.mockImplementation(async (version) =>
      version === "1700000000000-1.0.1" ? blob("current-cache") : null,
    );

    const resolved = await resolvePlayPackage(deps);

    expect(resolved.source).toBe("versioned-cache");
    expect(await resolved.blob.text()).toBe("current-cache");
    expect(deps.downloadLatest).not.toHaveBeenCalled();
  });

  it("falls back to cached or installed packages only after the fresh download fails", async () => {
    const deps = baseDependencies();
    deps.downloadLatest.mockRejectedValue(new Error("offline"));
    deps.readAnyCache.mockResolvedValue(blob("last-played"));
    deps.readInstalled.mockResolvedValue(blob("installed"));

    const resolved = await resolvePlayPackage(deps);

    expect(resolved.source).toBe("offline-cache");
    expect(await resolved.blob.text()).toBe("last-played");
  });

  it("uses the installed copy if offline and no play cache exists", async () => {
    const deps = baseDependencies();
    deps.fetchVersion.mockResolvedValue(null);
    deps.downloadLatest.mockRejectedValue(new Error("offline"));
    deps.readInstalled.mockResolvedValue(blob("installed"));

    const resolved = await resolvePlayPackage(deps);

    expect(resolved.source).toBe("installed");
    expect(await resolved.blob.text()).toBe("installed");
  });

  it("surfaces an error when the game is neither online nor available locally", async () => {
    const deps = baseDependencies();
    const error = new Error("not found");
    deps.downloadLatest.mockRejectedValue(error);

    await expect(resolvePlayPackage(deps)).rejects.toBe(error);
  });
});
