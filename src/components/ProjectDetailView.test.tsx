// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectDetailView } from '@/components/ProjectDetailView';
import { createDefaultSettings } from '@/lib/defaults';
import type { Project, Task } from '@/types/domain';

afterEach(cleanup);

const sampleProject: Project = {
  id: 'p1',
  name: 'Shopping',
  description: 'Groceries',
  color: '#10b981',
  icon: '🛒',
  archivedAt: null,
  order: 1,
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-21T00:00:00.000Z',
  deletedAt: null,
};

function makeTask(id: string, title: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title,
    description: '',
    calendarIds: [],
    tagIds: [],
    projectId: 'p1',
    date: null,
    time: null,
    size: 'M',
    durationMinutes: null,
    priority: 'none',
    subtasks: [],
    recurrence: { frequency: 'none', interval: 1, endDate: null },
    completed: false,
    completedAt: null,
    archivedAt: null,
    order: 1,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('ProjectDetailView', () => {
  it('quick-adds an undated task into the project', async () => {
    const onAddTask = vi.fn().mockResolvedValue(undefined);
    render(
      <ProjectDetailView
        project={sampleProject}
        tasks={[]}
        calendars={[]}
        tags={[]}
        settings={createDefaultSettings()}
        onBack={vi.fn()}
        onAddTask={onAddTask}
        onToggleComplete={vi.fn()}
        onEditTask={vi.fn()}
        onDeleteTask={vi.fn()}
        onEditProject={vi.fn()}
        onArchiveProject={vi.fn()}
        onDeleteProject={vi.fn()}
        onUncheckAll={vi.fn()}
        onClearCompleted={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Add item to Shopping…');
    fireEvent.change(input, { target: { value: 'Avocados' } });
    const form = input.closest('form');
    expect(form).not.toBeNull();
    if (form) fireEvent.submit(form);

    await waitFor(() => {
      expect(onAddTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Avocados',
          projectId: 'p1',
          date: null,
        })
      );
    });
  });

  it('filters Undated vs Dated items and toggles collapsible Completed section', () => {
    const tasks = [
      makeTask('t1', 'Milk', { date: null }),
      makeTask('t2', 'Order cake', { date: '2026-12-26' }),
      makeTask('t3', 'Bread', { completed: true }),
    ];

    render(
      <ProjectDetailView
        project={sampleProject}
        tasks={tasks}
        calendars={[]}
        tags={[]}
        settings={createDefaultSettings()}
        onBack={vi.fn()}
        onAddTask={vi.fn()}
        onToggleComplete={vi.fn()}
        onEditTask={vi.fn()}
        onDeleteTask={vi.fn()}
        onEditProject={vi.fn()}
        onArchiveProject={vi.fn()}
        onDeleteProject={vi.fn()}
        onUncheckAll={vi.fn()}
        onClearCompleted={vi.fn()}
      />
    );

    // Completed section starts collapsed
    expect(screen.queryByText('Bread')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Completed \(1\)/ }));
    expect(screen.getByText('Bread')).toBeInTheDocument();

    // Filter to Dated only
    fireEvent.click(screen.getByRole('button', { name: 'Dated (1)' }));
    expect(screen.getByText('Order cake')).toBeInTheDocument();
    expect(screen.queryByText('Milk')).not.toBeInTheDocument();

    // Filter to Undated only
    fireEvent.click(screen.getByRole('button', { name: 'Undated (2)' }));
    expect(screen.getByText('Milk')).toBeInTheDocument();
    expect(screen.queryByText('Order cake')).not.toBeInTheDocument();
  });
});
