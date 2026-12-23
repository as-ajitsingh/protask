// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskComposer } from '@/components/TaskComposer';
import { createDefaultCalendars, createDefaultSettings, createDefaultTags } from '@/lib/defaults';

afterEach(cleanup);

describe('TaskComposer', () => {
  it('submits a trimmed task draft and resets the title field', async () => {
    const onAddTask = vi.fn(async () => {});
    const onCreateTag = vi.fn(async (name: string) => ({
      id: 'tag-new',
      name,
      color: '#000000',
      createdAt: '2026-12-24T00:00:00.000Z',
      updatedAt: '2026-12-24T00:00:00.000Z',
      deletedAt: null,
    }));

    render(
      <TaskComposer
        calendars={createDefaultCalendars()}
        tags={createDefaultTags()}
        settings={createDefaultSettings()}
        onAddTask={onAddTask}
        onCreateTag={onCreateTag}
      />
    );

    const titleInput = screen.getByPlaceholderText('Title') as HTMLInputElement;
    const descInput = screen.getByPlaceholderText('Description') as HTMLTextAreaElement;

    fireEvent.change(titleInput, { target: { value: '  Ship CI workflow  ' } });
    fireEvent.change(descInput, { target: { value: '  Verify tests on PRs  ' } });
    fireEvent.submit(titleInput.closest('form') as HTMLFormElement);

    await waitFor(() => {
      expect(onAddTask).toHaveBeenCalledTimes(1);
    });

    expect(onAddTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ship CI workflow',
        description: 'Verify tests on PRs',
      })
    );
    expect(titleInput.value).toBe('');
  });

  it('does not submit when title is blank', async () => {
    const onAddTask = vi.fn(async () => {});

    render(
      <TaskComposer
        calendars={createDefaultCalendars()}
        tags={createDefaultTags()}
        settings={createDefaultSettings()}
        onAddTask={onAddTask}
        onCreateTag={vi.fn()}
      />
    );

    const titleInput = screen.getByPlaceholderText('Title');
    fireEvent.change(titleInput, { target: { value: '   ' } });
    fireEvent.submit(titleInput.closest('form') as HTMLFormElement);

    expect(onAddTask).not.toHaveBeenCalled();
  });
});
