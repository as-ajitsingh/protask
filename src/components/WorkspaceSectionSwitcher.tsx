import type React from 'react';
import { cn } from '@/lib/utils';

interface WorkspaceSectionSwitcherProps {
  activeSection: 'tasks' | 'projects';
  taskCount?: number;
  projectCount: number;
  onSelect: (section: 'tasks' | 'projects') => void;
}

export const WorkspaceSectionSwitcher: React.FC<WorkspaceSectionSwitcherProps> = ({
  activeSection,
  taskCount,
  projectCount,
  onSelect,
}) => {
  const isTasks = activeSection === 'tasks';
  return (
    <nav
      aria-label="Workspace sections"
      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted p-0.5"
    >
      <button
        type="button"
        onClick={() => onSelect('tasks')}
        className={cn(
          'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors',
          isTasks
            ? 'bg-surface font-semibold text-ink shadow-xs'
            : 'font-medium text-ink-muted hover:text-ink'
        )}
      >
        <span>Tasks</span>
        {taskCount !== undefined && (
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none text-ink-subtle',
              isTasks ? 'bg-surface-muted' : 'bg-surface'
            )}
          >
            {taskCount}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => onSelect('projects')}
        className={cn(
          'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors',
          !isTasks
            ? 'bg-surface font-semibold text-ink shadow-xs'
            : 'font-medium text-ink-muted hover:text-ink'
        )}
      >
        <span>Projects</span>
        <span
          className={cn(
            'rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none text-ink-subtle',
            !isTasks ? 'bg-surface-muted' : 'bg-surface'
          )}
        >
          {projectCount}
        </span>
      </button>
    </nav>
  );
};
