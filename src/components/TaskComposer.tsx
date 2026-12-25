import type React from 'react';
import { useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Clock,
  Flag,
  FolderKanban,
  LayoutGrid,
  Plus,
  Repeat,
  Tag as TagIcon,
  Maximize2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Popover, PopoverContent, PopoverTrigger, Checkbox } from '@/components/ui/Controls';
import { PRIORITY_META, SIZE_LABELS, SIZE_ORDER } from '@/lib/defaults';
import { formatBucketSummary, resolveByIds } from '@/lib/filters';
import { createEmptyTaskDraft, normalizeTaskDraft, toggleDraftId, type TaskDraft } from '@/lib/taskDraft';
import { cn, formatDisplayDate, formatDisplayTime, formatDuration, todayDateString } from '@/lib/utils';
import type {
  AppSettings,
  CalendarBucket,
  Project,
  RecurrenceFrequency,
  Tag,
  TaskPriority,
} from '@/types/domain';
import type { NewTaskInput } from '@/db/repository';

interface TaskComposerProps {
  calendars: CalendarBucket[];
  tags: Tag[];
  projects?: Project[];
  settings: AppSettings;
  onAddTask: (input: NewTaskInput) => Promise<void>;
  onCreateTag: (name: string) => Promise<Tag>;
  titleInputRef?: React.RefObject<HTMLInputElement | null>;
  initialDate?: string | null;
  initialTime?: string | null;
  initialProjectId?: string | null;
  compact?: boolean;
  onSubmitted?: () => void;
}

export const TaskComposer: React.FC<TaskComposerProps> = ({
  calendars,
  tags,
  projects = [],
  settings,
  onAddTask,
  onCreateTag,
  titleInputRef,
  initialDate = null,
  initialTime = null,
  initialProjectId = null,
  compact = false,
  onSubmitted,
}) => {
  const [draft, setDraft] = useState<TaskDraft>(() =>
    createEmptyTaskDraft(settings, calendars, {
      date: initialProjectId && initialDate === null ? null : initialDate ?? undefined,
      time: initialTime,
      projectId: initialProjectId,
    })
  );
  const [newTagName, setNewTagName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const patchDraft = (patch: Partial<TaskDraft>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const handleCreateQuickTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    const created = await onCreateTag(trimmed);
    setDraft((prev) => ({ ...prev, tagIds: [...prev.tagIds, created.id] }));
    setNewTagName('');
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const normalized = normalizeTaskDraft(draft);
    if (!normalized || submitting) return;
    setSubmitting(true);
    try {
      await onAddTask(normalized);
      setDraft((prev) => ({
        ...createEmptyTaskDraft(settings, calendars, {
          date: prev.date,
          time: null,
          projectId: initialProjectId ?? null,
        }),
        calendarIds: prev.calendarIds,
        size: prev.size,
      }));
      onSubmitted?.();
    } finally {
      setSubmitting(false);
    }
  };

  const { title, description, calendarIds, tagIds, projectId, date, time, size, priority, recurrenceFreq, recurrenceInterval } = draft;
  const activeProjects = projects.filter((p) => !p.deletedAt && !p.archivedAt);
  const selectedProject = activeProjects.find((p) => p.id === projectId);
  const calSummary = formatBucketSummary(resolveByIds(calendarIds, calendars), 'Calendar');
  const tagSummary = formatBucketSummary(resolveByIds(tagIds, tags), 'Tags');

  const pillClass = compact
    ? 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line/70 bg-surface-muted/60 px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer'
    : 'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer';

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        compact ? 'p-0' : 'card-elevated rounded-xl p-4 sm:p-5'
      )}
    >
      <div className="space-y-2.5">
        <input
          ref={titleInputRef}
          value={title}
          onChange={(e) => patchDraft({ title: e.target.value })}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              void handleSubmit();
            }
          }}
          placeholder="Title"
          className="h-10 w-full rounded-lg border border-line bg-surface px-3.5 text-sm font-medium text-ink placeholder:font-normal placeholder:text-ink-subtle focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
        <textarea
          value={description}
          onChange={(e) => patchDraft({ description: e.target.value })}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              void handleSubmit();
            }
          }}
          rows={compact ? 2 : 3}
          placeholder="Description"
          className="w-full resize-none rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
      </div>

      <div className={cn('mt-3 flex flex-wrap items-center justify-between gap-2 pt-0.5', compact && 'flex-col items-stretch gap-3')}>
        <div className={cn('flex flex-wrap items-center', compact ? 'gap-1.5' : 'gap-1')}>
          {/* Calendar multi-select */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, calendarIds.length > 0 && 'text-ink')}>
                <LayoutGrid className="h-3.5 w-3.5 text-ink-subtle" />
                <span>{calSummary}</span>
                <ChevronDown className="h-3 w-3 text-ink-subtle" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-56">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                Calendars
              </p>
              <div className="mt-1 space-y-0.5">
                {calendars.map((cal) => (
                  <label
                    key={cal.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    <Checkbox
                      checked={calendarIds.includes(cal.id)}
                      onCheckedChange={() =>
                        setDraft((prev) => ({ ...prev, calendarIds: toggleDraftId(prev.calendarIds, cal.id) }))
                      }
                    />
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: cal.color }} />
                    <span className="truncate text-ink">{cal.name}</span>
                  </label>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          {/* Tags multi-select */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, tagIds.length > 0 && 'text-ink')}>
                <TagIcon className="h-3.5 w-3.5 text-ink-subtle" />
                <span>{tagSummary}</span>
                <ChevronDown className="h-3 w-3 text-ink-subtle" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-60">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                Tags
              </p>
              <div className="mt-1 max-h-44 space-y-0.5 overflow-y-auto">
                {tags.map((tag) => (
                  <label
                    key={tag.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    <Checkbox
                      checked={tagIds.includes(tag.id)}
                      onCheckedChange={() =>
                        setDraft((prev) => ({ ...prev, tagIds: toggleDraftId(prev.tagIds, tag.id) }))
                      }
                    />
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
                    <span className="truncate text-ink">{tag.name}</span>
                  </label>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-1 border-t border-line pt-2">
                <input
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateQuickTag();
                    }
                  }}
                  placeholder="New tag…"
                  className="h-7 flex-1 rounded-md border border-line bg-surface-muted px-2 text-xs text-ink focus:outline-none"
                />
                <Button type="button" size="sm" variant="secondary" className="h-7 px-2" onClick={handleCreateQuickTag}>
                  <Plus className="h-3 w-3" />
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {/* Project single-select */}
          {activeProjects.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn(pillClass, selectedProject && 'text-ink')}>
                  {selectedProject?.icon ? (
                    <span className="text-[11px] leading-none" aria-hidden="true">
                      {selectedProject.icon}
                    </span>
                  ) : selectedProject ? (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: selectedProject.color }}
                    />
                  ) : (
                    <FolderKanban className="h-3.5 w-3.5 text-ink-subtle" />
                  )}
                  <span>{selectedProject ? selectedProject.name : 'Project'}</span>
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-52 p-1.5">
                <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                  Project
                </p>
                <button
                  type="button"
                  onClick={() => patchDraft({ projectId: null })}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover',
                    !projectId && 'bg-surface-muted font-semibold text-ink'
                  )}
                >
                  <span>No project</span>
                </button>
                {activeProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => patchDraft({ projectId: p.id })}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover',
                      projectId === p.id && 'bg-surface-muted font-semibold text-ink'
                    )}
                  >
                    {p.icon ? (
                      <span className="text-xs leading-none" aria-hidden="true">
                        {p.icon}
                      </span>
                    ) : (
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                    )}
                    <span className="truncate">{p.name}</span>
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          )}

          {/* Date */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, date && 'text-ink')}>
                <Calendar className="h-3.5 w-3.5 text-ink-subtle" />
                <span>{date ? formatDisplayDate(date, settings.dateFormat) : 'Date'}</span>
                <ChevronDown className="h-3 w-3 text-ink-subtle" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-3 space-y-2">
              <input
                type="date"
                value={date ?? ''}
                onChange={(e) => patchDraft({ date: e.target.value || null })}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink focus:outline-none"
              />
              <div className="flex gap-1.5">
                <Button type="button" variant="secondary" size="sm" className="flex-1" onClick={() => patchDraft({ date: todayDateString() })}>
                  Today
                </Button>
                <Button type="button" variant="ghost" size="sm" className="flex-1" onClick={() => patchDraft({ date: null })}>
                  Clear
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {/* Time */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, time && 'text-ink')}>
                <Clock className="h-3.5 w-3.5 text-ink-subtle" />
                <span>{time ? formatDisplayTime(time, settings.timeFormat) : 'Time'}</span>
                <ChevronDown className="h-3 w-3 text-ink-subtle" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-52 p-3 space-y-2">
              <input
                type="time"
                value={time ?? ''}
                onChange={(e) => patchDraft({ time: e.target.value || null })}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink focus:outline-none"
              />
              <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => patchDraft({ time: null })}>
                Clear time
              </Button>
            </PopoverContent>
          </Popover>

          {/* Size */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, 'text-ink')}>
                <Maximize2 className="h-3.5 w-3.5 text-ink-subtle" />
                <span>{SIZE_LABELS[size]}</span>
                <ChevronDown className="h-3 w-3 text-ink-subtle" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-48 p-1.5">
              {SIZE_ORDER.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => patchDraft({ size: s })}
                  className={cn(
                    'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface-hover cursor-pointer',
                    size === s && 'bg-surface-muted font-semibold text-ink'
                  )}
                >
                  <span>{SIZE_LABELS[s]}</span>
                  <span className="text-ink-subtle">{formatDuration(settings.sizeDurations[s])}</span>
                </button>
              ))}
            </PopoverContent>
          </Popover>

          {/* Priority */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, priority !== 'none' && 'text-ink')}>
                <Flag
                  className="h-3.5 w-3.5"
                  style={{ color: priority === 'none' ? undefined : PRIORITY_META[priority].color }}
                />
                <span>{priority === 'none' ? 'Priority' : PRIORITY_META[priority].label}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-40 p-1.5">
              {(['none', 'low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => patchDraft({ priority: p })}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface-hover cursor-pointer',
                    priority === p && 'bg-surface-muted font-semibold'
                  )}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRIORITY_META[p].color }} />
                  <span>{PRIORITY_META[p].label}</span>
                </button>
              ))}
            </PopoverContent>
          </Popover>

          {/* Recurrence */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className={cn(pillClass, recurrenceFreq !== 'none' && 'text-ink')}>
                <Repeat className="h-3.5 w-3.5 text-ink-subtle" />
                <span>{recurrenceFreq === 'none' ? 'Repeat' : recurrenceFreq}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-52 p-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-1">
                {(['none', 'daily', 'weekly', 'monthly'] as RecurrenceFrequency[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => patchDraft({ recurrenceFreq: f })}
                    className={cn(
                      'rounded-md px-2 py-1 text-xs capitalize hover:bg-surface-hover cursor-pointer',
                      recurrenceFreq === f ? 'bg-accent text-accent-foreground' : 'bg-surface-muted text-ink'
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {recurrenceFreq !== 'none' && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-ink-muted">Every</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={recurrenceInterval}
                    onChange={(e) => patchDraft({ recurrenceInterval: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-xs text-ink"
                  />
                  <span className="text-xs text-ink-muted">
                    {recurrenceFreq === 'daily' ? 'd' : recurrenceFreq === 'weekly' ? 'w' : 'mo'}
                  </span>
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>

        <Button
          type="submit"
          size={compact ? 'lg' : 'md'}
          className={cn(compact ? 'w-full font-semibold' : 'min-w-[74px]')}
          disabled={!title.trim() || submitting}
        >
          {compact ? 'Add Task' : 'Add'}
        </Button>
      </div>
    </form>
  );
};
