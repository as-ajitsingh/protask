import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import { parseSnapshotJson, validateSnapshot } from '@/lib/snapshotIo';

function makeValidSnapshot() {
  return {
    schemaVersion: 2,
    exportedAt: '2026-12-25T00:00:00.000Z',
    deviceId: 'dev-1',
    tasks: [{ id: 't1', title: 'Task 1' }],
    calendars: [{ id: 'c1', name: 'Work' }],
    tags: [{ id: 'g1', name: 'focus' }],
    settings: createDefaultSettings(),
  };
}

describe('snapshotIo validation', () => {
  it('accepts valid v1 snapshots without projects and defaults projects to []', () => {
    const parsed = parseSnapshotJson(JSON.stringify(makeValidSnapshot()));
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.calendars).toHaveLength(1);
    expect(parsed.tags).toHaveLength(1);
    expect(parsed.projects).toEqual([]);
  });

  it('rejects snapshots missing tags array so db.tags cannot be wiped', () => {
    const broken = makeValidSnapshot() as Record<string, unknown>;
    delete broken.tags;
    expect(() => validateSnapshot(broken)).toThrow(/tags/i);
  });

  it('rejects malformed records without string id', () => {
    const broken = makeValidSnapshot();
    broken.tasks = [{ id: '', title: 'Bad' }];
    expect(() => validateSnapshot(broken)).toThrow(/tasks\[0\]/i);
  });

  it('rejects prototype pollution keys and non-object settings', () => {
    const withProto = JSON.parse('{"tasks":[],"calendars":[],"tags":[],"__proto__":{"polluted":true}}');
    expect(() => validateSnapshot(withProto)).toThrow();

    const badSettings = { ...makeValidSnapshot(), settings: 'not-an-object' };
    expect(() => validateSnapshot(badSettings)).toThrow(/settings/i);
  });
});
