import { validateSnapshot } from '@/lib/snapshotIo';
import type { DriveBackupItem, DriveSnapshot } from '@/types/domain';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const PROTASK_FOLDER = 'Protask';
const BACKUPS_FOLDER = 'backups';
const DATA_FILE_NAME = 'protask-data.json';
const MAX_BACKUPS = 10;

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveFileMeta {
  id: string;
  modifiedTime: string | null;
  trashed: boolean;
}

export interface UploadResult {
  id: string;
  modifiedTime: string | null;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(token: string, url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  return res;
}

async function findFolder(token: string, name: string, parentId?: string): Promise<string | null> {
  const safeName = escapeDriveQueryLiteral(name);
  const parentClause = parentId
    ? ` and '${escapeDriveQueryLiteral(parentId)}' in parents`
    : ` and 'root' in parents`;
  const q = `mimeType='application/vnd.google-apps.folder' and name='${safeName}' and trashed=false${parentClause}`;
  const res = await driveFetch(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`
  );
  if (!res.ok) throw new Error(`Drive search failed (${res.status})`);
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

async function createFolder(token: string, name: string, parentId?: string): Promise<string> {
  const body: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) body.parents = [parentId];

  const res = await driveFetch(token, `${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Failed to create Drive folder (${res.status})`);
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function getFileMetadata(token: string, fileId: string): Promise<DriveFileMeta | null> {
  const res = await driveFetch(
    token,
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,modifiedTime,trashed`
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Drive metadata check failed (${res.status})`);
  const data = (await res.json()) as { id: string; modifiedTime?: string; trashed?: boolean };
  return {
    id: data.id,
    modifiedTime: data.modifiedTime ?? null,
    trashed: Boolean(data.trashed),
  };
}

export async function ensureProtaskFolders(
  token: string,
  cachedFolderId?: string | null,
  cachedBackupsFolderId?: string | null
): Promise<{
  folderId: string;
  backupsFolderId: string;
}> {
  let folderId = cachedFolderId ?? null;
  if (folderId) {
    const meta = await getFileMetadata(token, folderId);
    if (!meta || meta.trashed) {
      folderId = null;
      cachedBackupsFolderId = null;
    }
  }
  if (!folderId) {
    folderId = (await findFolder(token, PROTASK_FOLDER)) ?? (await createFolder(token, PROTASK_FOLDER));
  }
  let backupsFolderId = cachedBackupsFolderId ?? null;
  if (backupsFolderId) {
    const meta = await getFileMetadata(token, backupsFolderId);
    if (!meta || meta.trashed) {
      backupsFolderId = null;
    }
  }
  if (!backupsFolderId) {
    backupsFolderId =
      (await findFolder(token, BACKUPS_FOLDER, folderId)) ??
      (await createFolder(token, BACKUPS_FOLDER, folderId));
  }
  return { folderId, backupsFolderId };
}

export async function findDataFile(token: string, folderId: string): Promise<{
  id: string;
  modifiedTime: string | null;
} | null> {
  const q = `name='${escapeDriveQueryLiteral(DATA_FILE_NAME)}' and '${escapeDriveQueryLiteral(folderId)}' in parents and trashed=false`;
  const res = await driveFetch(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&pageSize=1`
  );
  if (!res.ok) throw new Error(`Drive file lookup failed (${res.status})`);
  const data = (await res.json()) as { files?: { id: string; modifiedTime?: string }[] };
  const file = data.files?.[0];
  if (!file) return null;
  return { id: file.id, modifiedTime: file.modifiedTime ?? null };
}

export async function downloadSnapshot(token: string, fileId: string): Promise<DriveSnapshot> {
  const res = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`);
  if (!res.ok) throw new Error(`Drive download failed (${res.status})`);
  const raw: unknown = await res.json();
  return validateSnapshot(raw);
}

function buildMultipartBody(metadata: Record<string, unknown>, jsonContent: string): {
  body: string;
  contentType: string;
} {
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const boundary = `protask_${rand}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;
  return {
    body,
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

export async function uploadSnapshot(
  token: string,
  folderId: string | null,
  fileId: string | null,
  snapshot: DriveSnapshot
): Promise<UploadResult> {
  // Minified JSON cuts payload size by ~40-60% compared to pretty-printed JSON
  const jsonContent = JSON.stringify(snapshot);

  if (fileId) {
    const res = await driveFetch(
      token,
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: jsonContent,
      }
    );
    if (res.ok) {
      const data = (await res.json()) as { id: string; modifiedTime?: string };
      return { id: data.id, modifiedTime: data.modifiedTime ?? null };
    }
    if (res.status !== 404) {
      throw new Error(`Drive update failed (${res.status})`);
    }
  }

  let targetFolderId = folderId || null;
  if (!targetFolderId) {
    const ensured = await ensureProtaskFolders(token);
    targetFolderId = ensured.folderId;
  }

  const { body, contentType } = buildMultipartBody(
    { name: DATA_FILE_NAME, parents: [targetFolderId], mimeType: 'application/json' },
    jsonContent
  );
  const res = await driveFetch(
    token,
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,modifiedTime`,
    {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
    }
  );
  if (!res.ok) throw new Error(`Drive create failed (${res.status})`);
  const data = (await res.json()) as { id: string; modifiedTime?: string };
  return { id: data.id, modifiedTime: data.modifiedTime ?? null };
}

export async function listBackups(token: string, backupsFolderId: string): Promise<DriveBackupItem[]> {
  const q = `'${escapeDriveQueryLiteral(backupsFolderId)}' in parents and trashed=false and mimeType='application/json'`;
  const res = await driveFetch(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=createdTime desc&fields=files(id,name,createdTime,size)&pageSize=20`
  );
  if (!res.ok) throw new Error(`Failed to list backups (${res.status})`);
  const data = (await res.json()) as { files?: DriveBackupItem[] };
  return data.files ?? [];
}

export async function saveRollingBackup(
  token: string,
  backupsFolderId: string,
  snapshot: DriveSnapshot
): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const { body, contentType } = buildMultipartBody(
    {
      name: `protask-backup-${stamp}.json`,
      parents: [backupsFolderId],
      mimeType: 'application/json',
    },
    JSON.stringify(snapshot)
  );
  const res = await driveFetch(token, `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });
  if (!res.ok) {
    throw new Error(`Backup upload failed (${res.status})`);
  }

  // Prune old backups beyond MAX_BACKUPS in parallel
  const all = await listBackups(token, backupsFolderId);
  const stale = all.slice(MAX_BACKUPS);
  if (stale.length > 0) {
    await Promise.all(
      stale.map((item) =>
        driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(item.id)}`, {
          method: 'DELETE',
        }).catch(() => {})
      )
    );
  }
}
