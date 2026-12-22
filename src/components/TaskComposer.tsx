import React, { useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Clock,
  Flag,
  LayoutGrid,
  Plus,
  Repeat,
  Tag as TagIcon,
  Maximize2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Popover, PopoverContent, PopoverTrigger, Checkbox } from '@/components/ui/Controls';
import { PRIORITY_META, SIZE_LABELS, SIZE_ORDER } from '@/lib/defaults';
import { cn, formatDisplayDate, formatDisplayTime, formatDuration, todayDateString } from '@/lib/utils';
import type {
  AppSettings,
  CalendarBucket,
  RecurrenceFrequency,
  Tag,
  TaskPriority,
  TaskSize,
} from '@/types/domain';
import type { NewTaskInput } from '@/db/repository';

interface TaskComposerProps {
  calendars: CalendarBucket[];
  tags: Tag[];
  settings: AppSettings;
  onAddTask: (input: NewTaskInput) => Promise<void>;
  onCreateTag: (name: string) => Promise<Tag>;
  titleInputRef?: React.RefObject<HTMLInputElement | null>;
  initialDate?: string | null;
  initialTime?: string | null;
  compact?: boolean;
  onSubmitted?: () => void;
}

export const TaskComposer: React.FC<TaskComposerProps> = ({
  calendars,
  tags,
  settings,
  onAddTask,
  onCreateTag,
  titleInputRef,
  initialDate = null,
  initialTime = null,
  compact = false,
  onSubmitted,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [calendarIds, setCalendarIds] = useState<string[]>(
    settings.defaultCalendarId && calendars.some((c) => c.id === settings.defaultCalendarId)
      ? [settings.defaultCalendarId]
      : calendars[0]
        ? [calendars[0].id]
        : []
  );
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [date, setDate] = useState<string | null>(initialDate ?? todayDateString());
  const [time, setTime] = useState<string | null>(initialTime);
  const [size, setSize] = useState<TaskSize>('M');
  const [priority, setPriority] = useState<TaskPriority>('none');
  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceFrequency>('none');
  const [recurrenceInterval, setRecurrenceInterval] = useState(1);
  const [newTagName, setNewTagName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleCreateQuickTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    const created = await onCreateTag(trimmed);
    setTagIds((prev) => [...prev, created.id]);
    setNewTagName('');
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAddTask({
        title: title.trim(),
        description: description.trim(),
        calendarIds,
        tagIds,
        date,
        time,
        size,
        priority,
        recurrence: {
          frequency: recurrenceFreq,
          interval: Math.max(1, recurrenceInterval),
          endDate: null,
        },
      });
      setTitle('');
      setDescription('');
      setTagIds([]);
      setTime(null);
      setPriority('none');
      setRecurrenceFreq('none');
      setRecurrenceInterval(1);
      onSubmitted?.();
    } finally {
      setSubmitting(false);
    }
  };

  const calSummary = (() => {
    if (calendarIds.length === 0) return 'Calendar';
    const first = calendars.find((c) => c.id === calendarIds[0]);
    if (!first) return 'Calendar';
    return calendarIds.length > 1 ? `${first.name} +${calendarIds.length - 1}` : first.name;
  })();

  const tagSummary = (() => {
    if (tagIds.length === 0) return 'Tags';
    const first = tags.find((t) => t.id === tagIds[0]);
    if (!first) return 'Tags';
    return tagIds.length > 1 ? `${first.name} +${tagIds.length - 1}` : first.name;
  })();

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
          onChange={(e) => setTitle(e.target.value)}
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
          onChange={(e) => setDescription(e.target.value)}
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
                      onCheckedChange={() => setCalendarIds((prev) => toggleId(prev, cal.id))}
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
                      onCheckedChange={() => setTagIds((prev) => toggleId(prev, tag.id))}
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
                onChange={(e) => setDate(e.target.value || null)}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink focus:outline-none"
              />
              <div className="flex gap-1.5">
                <Button type="button" variant="secondary" size="sm" className="flex-1" onClick={() => setDate(todayDateString())}>
                  Today
                </Button>
                <Button type="button" variant="ghost" size="sm" className="flex-1" onClick={() => setDate(null)}>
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
                onChange={(e) => setTime(e.target.value || null)}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink focus:outline-none"
              />
              <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => setTime(null)}>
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
                  onClick={() => setSize(s)}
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
                  onClick={() => setPriority(p)}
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
                    onClick={() => setRecurrenceFreq(f)}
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
                    onChange={(e) => setRecurrenceInterval(Math.max(1, Number(e.target.value) || 1))}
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
