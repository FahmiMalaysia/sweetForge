export interface AssetUsageReport {
  usedAssetIds: Set<string>;
  usedUrls: Set<string>;
  unusedAssetIds: string[];
}

/** Traverse every scene/object/animation to identify actual asset references. */
export function collectAssetUsage(project: any): AssetUsageReport {
  const usedAssetIds = new Set<string>();
  const usedUrls = new Set<string>();
  const clips = project?.animationClips || [];

  const visit = (objects: any[]) => {
    for (const object of objects || []) {
      // Tileset tilemap ialah aset yang DIGUNAKAN (jangan lapor "unused").
      if (object.type === "tilemap" && object.tilemap?.assetUrl) usedUrls.add(String(object.tilemap.assetUrl));
      for (const component of object.components || []) {
        if (component.type === "sprite" && component.assetUrl) usedUrls.add(String(component.assetUrl));
        if (component.type === "animation") {
          for (const frame of component.frames || []) usedUrls.add(String(frame));
          const clip = clips.find((entry: any) => entry.id === component.clipId || entry.name === component.clipId || entry.name === component.clipName);
          // Sprite-sheet clip guna SATU image untuk semua frame.
          if (clip?.sheetAssetId) usedAssetIds.add(String(clip.sheetAssetId));
          for (const id of clip?.frameAssetIds || []) usedAssetIds.add(String(id));
        }
      }
      visit(object.children || []);
    }
  };

  for (const scene of project?.scenes || []) visit(scene.objects || []);
  const unusedAssetIds = (project?.assets || [])
    .filter((asset: any) => !usedAssetIds.has(String(asset.id)) && !usedUrls.has(String(asset.url || "")))
    .map((asset: any) => String(asset.id));
  return { usedAssetIds, usedUrls, unusedAssetIds };
}
