import type { DriveSnapshot } from '@/types/domain';

export function parseSnapshotJson(rawText: string): DriveSnapshot {
  const parsed = JSON.parse(rawText) as DriveSnapshot;
  if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.calendars)) {
    throw new Error('Invalid Protask JSON structure.');
  }
  return {
    ...parsed,
    projects: Array.isArray(parsed.projects) ? parsed.projects : [],
  };
}

export function downloadSnapshotFile(snapshot: DriveSnapshot): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `protask-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
