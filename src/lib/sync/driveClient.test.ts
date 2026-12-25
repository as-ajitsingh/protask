import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import {
  ensureProtaskFolders,
  listBackups,
  saveRollingBackup,
  uploadSnapshot,
} from '@/lib/sync/driveClient';
import type { DriveSnapshot } from '@/types/domain';

const sampleSnapshot: DriveSnapshot = {
  schemaVersion: 2,
  exportedAt: '2026-12-25T00:00:00.000Z',
  deviceId: 'dev-1',
  tasks: [],
  calendars: [],
  tags: [],
  projects: [],
  settings: createDefaultSettings(),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('driveClient hardening', () => {
  it('throws and does not prune existing backups when backup upload fails', async () => {
    const fetchMock = vi.fn(async () => new Response('Server error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(saveRollingBackup('tok', 'backups-1', sampleSnapshot)).rejects.toThrow(/500/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('escapes quotes and backslashes in Drive query literals', async () => {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request) => new Response(JSON.stringify({ files: [] }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    await listBackups('tok', "abc'def\\ghi");
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] ?? '');
    const decodedQuery = decodeURIComponent(calledUrl.split('q=')[1]?.split('&')[0] ?? '');
    expect(decodedQuery).toContain("'abc\\'def\\\\ghi' in parents");
  });

  it('recovers stale/trashed cached folders inside ensureProtaskFolders', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = decodeURIComponent(String(url));
      if (u.includes('/files/stale-root?')) {
        return new Response(JSON.stringify({ id: 'stale-root', trashed: true }), { status: 200 });
      }
      if (u.includes('q=') && u.includes("name='Protask'")) {
        return new Response(JSON.stringify({ files: [{ id: 'new-root' }] }), { status: 200 });
      }
      if (u.includes('q=') && u.includes("name='backups'")) {
        return new Response(JSON.stringify({ files: [{ id: 'new-backups' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const folders = await ensureProtaskFolders('tok', 'stale-root', 'stale-backups');
    expect(folders).toEqual({ folderId: 'new-root', backupsFolderId: 'new-backups' });
  });

  it('resolves folders when uploadSnapshot hits 404 with null folderId', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = decodeURIComponent(String(url));
      if (init?.method === 'PATCH') {
        return new Response('Not found', { status: 404 });
      }
      if (u.includes("name='Protask'")) {
        return new Response(JSON.stringify({ files: [{ id: 'resolved-root' }] }), { status: 200 });
      }
      if (u.includes("name='backups'")) {
        return new Response(JSON.stringify({ files: [{ id: 'resolved-backups' }] }), { status: 200 });
      }
      if (init?.method === 'POST') {
        const bodyStr = String(init.body ?? '');
        expect(bodyStr).toContain('"parents":["resolved-root"]');
        return new Response(JSON.stringify({ id: 'created-file', modifiedTime: '2026-12-25T01:00:00Z' }), {
          status: 200,
        });
      }
      return new Response('{}', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await uploadSnapshot('tok', null, 'missing-file', sampleSnapshot);
    expect(result).toEqual({ id: 'created-file', modifiedTime: '2026-12-25T01:00:00Z' });
  });
});
