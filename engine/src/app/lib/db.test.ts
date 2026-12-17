import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  deleteProjectDB,
  getProjectBackupsDB,
  getProjectDB,
  saveProjectBackupDB,
  saveProjectDB,
} from "./db";

describe("project backup storage", () => {
  it("retains ten backups and deletes them with the project", async () => {
    const project = {
      id: `backup-test-${Date.now()}`,
      name: "Backup Test",
      scenes: [{ id: "scene", name: "Scene", objects: [], variables: [] }],
    };
    await saveProjectDB(project);
    for (let index = 0; index < 12; index++) {
      await saveProjectBackupDB({ ...project, marker: index }, `migration ${index}`);
    }

    const backups = await getProjectBackupsDB(project.id);
    expect(backups).toHaveLength(10);
    expect(backups[0].projectId).toBe(project.id);

    await deleteProjectDB(project.id);
    expect(await getProjectDB(project.id)).toBeUndefined();
    expect(await getProjectBackupsDB(project.id)).toEqual([]);
  });
});
