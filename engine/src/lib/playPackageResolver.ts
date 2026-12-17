export type PlayPackageSource = "versioned-cache" | "network" | "offline-cache" | "installed";

export interface ResolvedPlayPackage {
  blob: Blob;
  source: PlayPackageSource;
  version: string | null;
}

export interface PlayPackageResolverDependencies {
  /** Latest server-side publish token (timestamp + version); null when offline/unpublished. */
  fetchVersion: () => Promise<string | null>;
  /** Cache entry keyed by the exact publish token. */
  readVersionedCache: (version: string) => Promise<Blob | null>;
  /** Most recent locally cached copy, used only as an offline fallback. */
  readAnyCache: () => Promise<Blob | null>;
  /** Installed copy, used only when fresh network play cannot complete. */
  readInstalled: () => Promise<Blob | null>;
  /** Download the current package. `version` is passed as a cache-busting token. */
  downloadLatest: (version: string | null) => Promise<Blob>;
}

/**
 * Online play must use the latest published package, not an older installed
 * copy. Local copies remain available as an offline/error fallback so existing
 * offline installs continue to work.
 */
export async function resolvePlayPackage(
  dependencies: PlayPackageResolverDependencies,
): Promise<ResolvedPlayPackage> {
  const installedPromise = Promise.resolve()
    .then(dependencies.readInstalled)
    .catch(() => null);
  const version = await Promise.resolve()
    .then(dependencies.fetchVersion)
    .catch(() => null);

  if (version) {
    const current = await Promise.resolve()
      .then(() => dependencies.readVersionedCache(version))
      .catch(() => null);
    if (current) return { blob: current, source: "versioned-cache", version };
  }

  try {
    const blob = await dependencies.downloadLatest(version);
    return { blob, source: "network", version };
  } catch (downloadError) {
    // On a failed download, prefer the most recently played package before
    // falling back to an independently installed copy.
    const cached = await Promise.resolve()
      .then(dependencies.readAnyCache)
      .catch(() => null);
    if (cached) return { blob: cached, source: "offline-cache", version };

    const installed = await installedPromise;
    if (installed) return { blob: installed, source: "installed", version };
    throw downloadError;
  }
}
