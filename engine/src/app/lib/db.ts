// FIX (L1): Cache the IDBDatabase instance in a module-level promise so we
// don't open a fresh connection on every call (the previous code called
// indexedDB.open() inside every getProjects/saveProjectDB/etc, which caused
// many simultaneous open connections during autosave bursts — browsers will
// eventually GC them, but only after hitting a per-origin connection cap).
let dbPromise: Promise<IDBDatabase> | null = null;

export const initDB = () => {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    // v2 adds bounded project-migration backups. Existing v1 databases upgrade
    // in-place without touching the projects store.
    const request = indexedDB.open('AppletEngineDB', 2);
    request.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('storage')) {
        db.createObjectStore('storage');
      }
      if (!db.objectStoreNames.contains('projectBackups')) {
        const backups = db.createObjectStore('projectBackups', { keyPath: 'id' });
        backups.createIndex('projectId', 'projectId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      // Reset cache so a subsequent call can retry.
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
};

export const getProjects = async (): Promise<any[]> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const store = tx.objectStore('projects');
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};

export const getProjectDB = async (id: string): Promise<any> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const store = tx.objectStore('projects');
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};

export const saveProjectDB = async (project: any) => {
  const db = await initDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    const store = tx.objectStore('projects');
    store.put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject();
  });
};

export interface ProjectBackup {
  id: string;
  projectId: string;
  createdAt: number;
  reason: string;
  project: any;
}

/** Save a pre-migration copy and retain the ten newest backups per project. */
export const saveProjectBackupDB = async (project: any, reason: string) => {
  const db = await initDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('projectBackups', 'readwrite');
    const store = tx.objectStore('projectBackups');
    const now = Date.now();
    const projectId = String(project?.id || 'unknown');
    const backup: ProjectBackup = {
      id: `${projectId}:${now}:${Math.random().toString(36).slice(2, 8)}`,
      projectId,
      createdAt: now,
      reason,
      // IndexedDB structured-clones, but JSON clone prevents later React state
      // mutation from changing an already-requested backup record.
      project: JSON.parse(JSON.stringify(project)),
    };
    store.put(backup);
    const index = store.index('projectId');
    const request = index.getAll(IDBKeyRange.only(projectId));
    request.onsuccess = () => {
      const old = (request.result as ProjectBackup[])
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(10);
      old.forEach((entry) => store.delete(entry.id));
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save project backup'));
    tx.onabort = () => reject(tx.error || new Error('Project backup transaction aborted'));
  });
};

export const getProjectBackupsDB = async (projectId: string): Promise<ProjectBackup[]> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projectBackups', 'readonly');
    const index = tx.objectStore('projectBackups').index('projectId');
    const request = index.getAll(IDBKeyRange.only(projectId));
    request.onsuccess = () => resolve((request.result as ProjectBackup[]).sort((a, b) => b.createdAt - a.createdAt));
    request.onerror = () => reject(request.error);
  });
};

export const deleteProjectDB = async (id: string) => {
  const db = await initDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['projects', 'projectBackups'], 'readwrite');
    tx.objectStore('projects').delete(id);
    const backups = tx.objectStore('projectBackups');
    const request = backups.index('projectId').getAll(IDBKeyRange.only(id));
    request.onsuccess = () => (request.result as ProjectBackup[]).forEach((backup) => backups.delete(backup.id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete project'));
    tx.onabort = () => reject(tx.error || new Error('Project delete transaction aborted'));
  });
};

export const saveStorageDB = async (key: string, value: any) => {
  const db = await initDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('storage', 'readwrite');
    const store = tx.objectStore('storage');
    store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject();
  });
};

export const loadStorageDB = async (key: string): Promise<any> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('storage', 'readonly');
    const store = tx.objectStore('storage');
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject();
  });
};
