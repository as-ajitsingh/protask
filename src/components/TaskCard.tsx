import type React from 'react';
import {
  Check,
  CheckSquare,
  Clock,
  Layers,
  Pencil,
  Repeat,
  Tag as TagIcon,
  Trash2,
} from 'lucide-react';
import { PRIORITY_META, SIZE_LABELS } from '@/lib/defaults';
import {
  formatBucketSummary,
  getTaskDurationMinutes,
  resolveTaskCalendars,
  resolveTaskTags,
} from '@/lib/filters';
import { formatRecurrenceLabel } from '@/lib/recurrence';
import { cn, formatDisplayDate, formatDisplayTime, formatDuration } from '@/lib/utils';
import type { AppSettings, CalendarBucket, Project, Tag, Task } from '@/types/domain';

interface TaskCardProps {
  task: Task;
  calendars: CalendarBucket[];
  tags: Tag[];
  project?: Project | null;
  settings: AppSettings;
  layout: 'list' | 'grid';
  onToggleComplete: (id: string) => void;
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
  onOpenProject?: (projectId: string) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  calendars,
  tags,
  project = null,
  settings,
  layout,
  onToggleComplete,
  onEdit,
  onDelete,
  onOpenProject,
}) => {
  const matchedCalendars = resolveTaskCalendars(task, calendars);
  const matchedTags = resolveTaskTags(task, tags);

  const doneSubtasks = task.subtasks.filter((s) => s.completed).length;
  const duration = getTaskDurationMinutes(task, settings);
  const compact = settings.density === 'compact';

  const calLabel = formatBucketSummary(matchedCalendars);
  const tagLabel = formatBucketSummary(matchedTags);

  return (
    <article
      className={cn(
        'group transition-colors',
        layout === 'grid'
          ? 'flex flex-col justify-between rounded-xl border border-line bg-surface-muted/40 p-4 hover:border-line-strong hover:bg-surface'
          : cn(
              'flex items-start justify-between gap-4 border-b border-line/70 last:border-b-0 hover:bg-surface-muted/40 -mx-2 px-2 rounded-lg',
              compact ? 'py-2.5' : 'py-3.5'
            )
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {task.priority !== 'none' && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: PRIORITY_META[task.priority].color }}
              title={`Priority: ${PRIORITY_META[task.priority].label}`}
            />
          )}
          <h3 className="min-w-0 truncate text-[14px] font-semibold">
            <button
              type="button"
              onClick={() => onEdit(task)}
              className={cn(
                'max-w-full cursor-pointer truncate text-left text-ink transition-colors hover:underline',
                task.completed && 'line-through text-ink-subtle'
              )}
            >
              {task.title}
            </button>
          </h3>
        </div>

        {task.description && (
          <p
            className={cn(
              'mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-muted',
              task.completed && 'line-through opacity-60'
            )}
          >
            {task.description}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-ink-subtle">
          {project && (
            <button
              type="button"
              onClick={() => onOpenProject?.(project.id)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted/70 px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted',
                onOpenProject && 'cursor-pointer hover:border-line-strong hover:text-ink'
              )}
            >
              {project.icon ? (
                <span aria-hidden="true" className="text-[10px] leading-none">
                  {project.icon}
                </span>
              ) : (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: project.color }}
                />
              )}
              <span>{project.name}</span>
            </button>
          )}

          {calLabel && (
            <span className="inline-flex items-center gap-1">
              <span
                className="h-2 w-2 rounded-[3px]"
                style={{ backgroundColor: matchedCalendars[0].color }}
              />
              <span>{calLabel}</span>
            </span>
          )}

          {tagLabel && (
            <span className="inline-flex items-center gap-1">
              <TagIcon className="h-3 w-3" />
              <span>{tagLabel}</span>
            </span>
          )}

          <span className="inline-flex items-center gap-1" title={`Duration: ${formatDuration(duration)}`}>
            <Layers className="h-3 w-3" />
            <span>{SIZE_LABELS[task.size]}</span>
          </span>

          {(task.date || task.time) && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span>
                {[
                  task.date ? formatDisplayDate(task.date, settings.dateFormat) : '',
                  task.time ? formatDisplayTime(task.time, settings.timeFormat) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          )}

          {task.subtasks.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <CheckSquare className="h-3 w-3" />
              <span>
                {doneSubtasks}/{task.subtasks.length}
              </span>
            </span>
          )}

          {task.recurrence.frequency !== 'none' && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="h-3 w-3" />
              <span>{formatRecurrenceLabel(task.recurrence)}</span>
            </span>
          )}
        </div>
      </div>

      <div
        className={cn(
          'flex shrink-0 items-center gap-1',
          layout === 'grid' && 'mt-3 justify-end border-t border-line/60 pt-2'
        )}
      >
        <button
          type="button"
          onClick={() => onToggleComplete(task.id)}
          title={task.completed ? 'Mark incomplete' : 'Mark complete'}
          aria-label={task.completed ? 'Mark incomplete' : 'Mark complete'}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer',
            task.completed
              ? 'bg-success/15 text-success'
              : 'text-ink-subtle hover:bg-surface-hover hover:text-success'
          )}
        >
          <Check className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onEdit(task)}
          title="Edit task"
          aria-label="Edit task"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-subtle transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onDelete(task.id)}
          title="Delete task"
          aria-label="Delete task"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-subtle transition-colors hover:bg-danger/10 hover:text-danger cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </article>
  );
};
