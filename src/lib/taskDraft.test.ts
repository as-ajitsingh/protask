import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import {
  appendSubtask,
  createEmptyTaskDraft,
  normalizeTaskDraft,
  toggleDraftId,
} from '@/lib/taskDraft';

describe('taskDraft helpers', () => {
  it('returns null when title is blank', () => {
    const draft = createEmptyTaskDraft(createDefaultSettings(), []);
    expect(normalizeTaskDraft({ ...draft, title: '   ' })).toBeNull();
  });

  it('trims text and clamps duration override and recurrence interval', () => {
    const draft = createEmptyTaskDraft(createDefaultSettings(), []);
    const result = normalizeTaskDraft({
      ...draft,
      title: '  Ship refactor  ',
      description: '  Keep it clean  ',
      durationOverride: '2',
      recurrenceFreq: 'weekly',
      recurrenceInterval: 0,
      recurrenceEndDate: '2027-01-31',
    });

    expect(result).toMatchObject({
      title: 'Ship refactor',
      description: 'Keep it clean',
      durationMinutes: 5,
      recurrence: { frequency: 'weekly', interval: 1, endDate: '2027-01-31' },
    });
  });

  it('clears recurrence endDate when frequency is none', () => {
    const draft = createEmptyTaskDraft(createDefaultSettings(), []);
    const result = normalizeTaskDraft({
      ...draft,
      title: 'One-off',
      recurrenceFreq: 'none',
      recurrenceEndDate: '2027-01-31',
    });

    expect(result?.recurrence?.endDate).toBeNull();
  });

  it('toggles ids and ignores empty subtask titles', () => {
    expect(toggleDraftId(['a', 'b'], 'a')).toEqual(['b']);
    expect(toggleDraftId(['a'], 'b')).toEqual(['a', 'b']);
    expect(appendSubtask([], '   ')).toEqual([]);
    expect(appendSubtask([], ' Check build ')).toHaveLength(1);
    expect(appendSubtask([], ' Check build ')[0].title).toBe('Check build');
  });

  it('preserves explicit null date and projectId for project tasks', () => {
    const draft = createEmptyTaskDraft(createDefaultSettings(), [], {
      date: null,
      projectId: 'proj-shop',
    });
    expect(draft.date).toBeNull();
    expect(draft.projectId).toBe('proj-shop');
    const normalized = normalizeTaskDraft({ ...draft, title: 'Milk' });
    expect(normalized?.date).toBeNull();
    expect(normalized?.projectId).toBe('proj-shop');
  });
});
