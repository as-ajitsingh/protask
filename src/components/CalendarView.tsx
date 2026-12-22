import React, { useMemo, useState } from 'react';
import { addDays, format, isToday, parseISO, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getTaskDurationMinutes } from '@/lib/filters';
import { cn, formatDisplayTime, formatDuration, minutesToTime, timeToMinutes } from '@/lib/utils';
import type { AppSettings, CalendarBucket, Task } from '@/types/domain';

interface CalendarViewProps {
  tasks: Task[];
  calendars: CalendarBucket[];
  settings: AppSettings;
  onEditTask: (task: Task) => void;
  onQuickAddAtSlot: (date: string, time: string) => void;
}

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 54;

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  calendars,
  settings,
  onEditTask,
  onQuickAddAtSlot,
}) => {
  const [mode, setMode] = useState<'day' | 'week'>('week');
  const [anchor, setAnchor] = useState<Date>(() => new Date());

  const days = useMemo(() => {
    if (mode === 'day') return [anchor];
    const start = startOfWeek(anchor, { weekStartsOn: settings.startOfWeek });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchor, mode, settings.startOfWeek]);

  const hours = useMemo(
    () => Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i),
    []
  );

  const tasksByDate = useMemo(() => {
    const scheduled = new Map<string, Task[]>();
    const unscheduled: Task[] = [];
    for (const t of tasks) {
      if (t.date && t.time) {
        const list = scheduled.get(t.date) ?? [];
        list.push(t);
        scheduled.set(t.date, list);
      } else if (!t.completed) {
        unscheduled.push(t);
      }
    }
    return { scheduled, unscheduled };
  }, [tasks]);

  const getCalColor = (task: Task) => {
    const first = calendars.find((c) => task.calendarIds.includes(c.id));
    return first?.color ?? '#3b82f6';
  };

  const shiftAnchor = (dir: -1 | 1) => {
    setAnchor((prev) => addDays(prev, mode === 'day' ? dir : dir * 7));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" onClick={() => shiftAnchor(-1)} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAnchor(new Date())}>
            Today
          </Button>
          <Button variant="outline" size="icon" onClick={() => shiftAnchor(1)} aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <span className="ml-2 text-sm font-semibold text-ink">
            {mode === 'day'
              ? format(anchor, 'EEEE, MMM d, yyyy')
              : `${format(days[0], 'MMM d')} – ${format(days[days.length - 1], 'MMM d, yyyy')}`}
          </span>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
          {(['day', 'week'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer',
                mode === m ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Time-block grid */}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <div className={cn('min-w-[680px]', mode === 'day' && 'min-w-[320px]')}>
          {/* Day headers */}
          <div
            className="grid border-b border-line bg-surface-muted/50"
            style={{ gridTemplateColumns: `60px repeat(${days.length}, minmax(0, 1fr))` }}
          >
            <div className="h-12 border-r border-line/60" />
            {days.map((d) => {
              const today = isToday(d);
              return (
                <div
                  key={d.toISOString()}
                  className="flex h-12 flex-col items-center justify-center border-r border-line/60 last:border-r-0"
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                    {format(d, 'EEE')}
                  </span>
                  <span
                    className={cn(
                      'mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                      today ? 'bg-accent text-accent-foreground' : 'text-ink'
                    )}
                  >
                    {format(d, 'd')}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Hour body */}
          <div
            className="relative grid"
            style={{
              gridTemplateColumns: `60px repeat(${days.length}, minmax(0, 1fr))`,
              height: `${hours.length * HOUR_HEIGHT}px`,
            }}
          >
            {/* Hour labels */}
            <div className="relative border-r border-line/60">
              {hours.map((h, i) => (
                <div
                  key={h}
                  className="pr-2 text-right text-[10px] font-medium text-ink-subtle"
                  style={{ position: 'absolute', top: i * HOUR_HEIGHT - 6, left: 0, right: 0 }}
                >
                  {formatDisplayTime(`${String(h).padStart(2, '0')}:00`, settings.timeFormat)}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((d) => {
              const dateKey = format(d, 'yyyy-MM-dd');
              const dayTasks = tasksByDate.scheduled.get(dateKey) ?? [];
              return (
                <div key={dateKey} className="relative border-r border-line/60 last:border-r-0">
                  {hours.map((h, i) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => onQuickAddAtSlot(dateKey, `${String(h).padStart(2, '0')}:00`)}
                      className="group absolute left-0 right-0 border-b border-line/40 text-left transition-colors hover:bg-surface-hover/70 cursor-pointer"
                      style={{ top: i * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                      aria-label={`Add task on ${dateKey} at ${h}:00`}
                    >
                      <Plus className="ml-1.5 mt-1 h-3 w-3 text-ink-subtle opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  ))}

                  {dayTasks.map((task) => {
                    if (!task.time) return null;
                    const startMins = timeToMinutes(task.time);
                    const durationMins = getTaskDurationMinutes(task, settings);
                    const topPx = ((startMins - START_HOUR * 60) / 60) * HOUR_HEIGHT;
                    if (topPx < -HOUR_HEIGHT || topPx > hours.length * HOUR_HEIGHT) return null;
                    const heightPx = Math.max(24, (durationMins / 60) * HOUR_HEIGHT);
                    const color = getCalColor(task);
                    const endLabel = formatDisplayTime(minutesToTime(startMins + durationMins), settings.timeFormat);

                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditTask(task);
                        }}
                        className={cn(
                          'absolute left-1 right-1 overflow-hidden rounded-lg border px-2 py-1 text-left shadow-xs transition-transform hover:scale-[1.01] cursor-pointer',
                          task.completed && 'opacity-50 line-through'
                        )}
                        style={{
                          top: Math.max(0, topPx),
                          height: heightPx,
                          backgroundColor: `${color}1f`,
                          borderColor: `${color}66`,
                        }}
                      >
                        <div className="truncate text-[11px] font-semibold text-ink">{task.title}</div>
                        {heightPx >= 36 && (
                          <div className="truncate text-[10px] text-ink-muted">
                            {formatDisplayTime(task.time, settings.timeFormat)} – {endLabel} ({formatDuration(durationMins)})
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unscheduled strip */}
      {tasksByDate.unscheduled.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Unscheduled ({tasksByDate.unscheduled.length}) — click to assign a time slot
          </p>
          <div className="flex flex-wrap gap-1.5">
            {tasksByDate.unscheduled.slice(0, 12).map((t) => (
              <button
                key={t.id}
                onClick={() => onEditTask(t)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-hover cursor-pointer"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: getCalColor(t) }} />
                <span className="max-w-[180px] truncate">{t.title}</span>
                {t.date && (
                  <span className="text-[10px] text-ink-subtle">
                    {format(parseISO(t.date), 'MMM d')}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
