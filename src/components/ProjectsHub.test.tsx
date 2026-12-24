// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectsHub } from '@/components/ProjectsHub';
import { createDefaultSettings } from '@/lib/defaults';
import type { Project, Task } from '@/types/domain';

afterEach(cleanup);

function makeProject(id: string, name: string, order: number, overrides: Partial<Project> = {}): Project {
  return {
    id,
    name,
    description: `${name} list`,
    color: '#10b981',
    icon: '🛒',
    archivedAt: null,
    order,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function makeTask(id: string, title: string, projectId: string, completed = false): Task {
  return {
    id,
    title,
    description: '',
    calendarIds: [],
    tagIds: [],
    projectId,
    date: null,
    time: null,
    size: 'M',
    durationMinutes: null,
    priority: 'none',
    subtasks: [],
    recurrence: { frequency: 'none', interval: 1, endDate: null },
    completed,
    completedAt: completed ? '2026-12-21T00:00:00.000Z' : null,
    archivedAt: null,
    order: 1,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    deletedAt: null,
  };
}

describe('ProjectsHub', () => {
  it('shows starter template buttons when empty', () => {
    const onCreate = vi.fn();
    render(
      <ProjectsHub
        projects={[]}
        tasks={[]}
        settings={createDefaultSettings()}
        onSelectProject={vi.fn()}
        onCreateProject={onCreate}
        onToggleTaskComplete={vi.fn()}
      />
    );

    expect(screen.getByText('Create your first project')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Shopping/ }));
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Shopping' }));
  });

  it('toggles preview item checkbox without opening project detail', () => {
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    render(
      <ProjectsHub
        projects={[makeProject('p1', 'Shopping', 1)]}
        tasks={[makeTask('t1', 'Oat milk', 'p1')]}
        settings={createDefaultSettings()}
        onSelectProject={onSelect}
        onCreateProject={vi.fn()}
        onToggleTaskComplete={onToggle}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mark "Oat milk" complete' }));
    expect(onToggle).toHaveBeenCalledWith('t1');
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Shopping'));
    expect(onSelect).toHaveBeenCalledWith('p1');
  });

  it('loads projects progressively in batches of 8 with Load more button', () => {
    const projects = Array.from({ length: 10 }, (_, idx) =>
      makeProject(`p${idx + 1}`, `Project ${idx + 1}`, idx + 1)
    );
    render(
      <ProjectsHub
        projects={projects}
        tasks={[]}
        settings={createDefaultSettings()}
        onSelectProject={vi.fn()}
        onCreateProject={vi.fn()}
        onToggleTaskComplete={vi.fn()}
      />
    );

    expect(screen.getByText('Project 8')).toBeInTheDocument();
    expect(screen.queryByText('Project 9')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Load more \(2 remaining\)/ }));
    expect(screen.getByText('Project 9')).toBeInTheDocument();
    expect(screen.getByText('Project 10')).toBeInTheDocument();
  });

  it('switches between grid and list views', () => {
    render(
      <ProjectsHub
        projects={[makeProject('p1', 'Shopping', 1), makeProject('p2', 'Travel', 2)]}
        tasks={[makeTask('t1', 'Oat milk', 'p1')]}
        settings={createDefaultSettings()}
        onSelectProject={vi.fn()}
        onCreateProject={vi.fn()}
        onToggleTaskComplete={vi.fn()}
      />
    );

    // Grid view shows preview tasks
    expect(screen.getByText('Oat milk')).toBeInTheDocument();

    // Switch to list view — compact rows hide preview tasks
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.queryByText('Oat milk')).not.toBeInTheDocument();
    expect(screen.getByText('Shopping')).toBeInTheDocument();
    expect(screen.getByText('Travel')).toBeInTheDocument();

    // Switch back to grid view
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));
    expect(screen.getByText('Oat milk')).toBeInTheDocument();
  });
});
