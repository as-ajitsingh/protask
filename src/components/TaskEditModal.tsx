import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Controls';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input, Textarea } from '@/components/ui/Input';
import { PRIORITY_META, SIZE_LABELS, SIZE_ORDER } from '@/lib/defaults';
import { cn, formatDuration, uid } from '@/lib/utils';
import type {
  AppSettings,
  CalendarBucket,
  RecurrenceFrequency,
  Subtask,
  Tag,
  Task,
  TaskPriority,
  TaskSize,
} from '@/types/domain';

interface TaskEditModalProps {
  task: Task | null;
  calendars: CalendarBucket[];
  tags: Tag[];
  settings: AppSettings;
  onClose: () => void;
  onSave: (id: string, patch: Partial<Task>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCreateTag: (name: string) => Promise<Tag>;
}

export const TaskEditModal: React.FC<TaskEditModalProps> = ({
  task,
  calendars,
  tags,
  settings,
  onClose,
  onSave,
  onDelete,
  onCreateTag,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [calendarIds, setCalendarIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [date, setDate] = useState<string>('');
  const [time, setTime] = useState<string>('');
  const [size, setSize] = useState<TaskSize>('M');
  const [durationOverride, setDurationOverride] = useState<string>('');
  const [priority, setPriority] = useState<TaskPriority>('none');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [newTag, setNewTag] = useState('');
  const [freq, setFreq] = useState<RecurrenceFrequency>('none');
  const [interval, setInterval] = useState(1);
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description);
    setCalendarIds(task.calendarIds);
    setTagIds(task.tagIds);
    setDate(task.date ?? '');
    setTime(task.time ?? '');
    setSize(task.size);
    setDurationOverride(task.durationMinutes ? String(task.durationMinutes) : '');
    setPriority(task.priority);
    setSubtasks(task.subtasks ?? []);
    setFreq(task.recurrence?.frequency ?? 'none');
    setInterval(task.recurrence?.interval ?? 1);
    setEndDate(task.recurrence?.endDate ?? '');
    setNewSubtask('');
    setNewTag('');
  }, [task]);

  if (!task) return null;

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [...prev, { id: uid(), title: trimmed, completed: false }]);
    setNewSubtask('');
  };

  const handleAddTag = async () => {
    const trimmed = newTag.trim();
    if (!trimmed) return;
    const created = await onCreateTag(trimmed);
    setTagIds((prev) => [...prev, created.id]);
    setNewTag('');
  };

  const handleSave = async () => {
    if (!title.trim()) return;
    const parsedOverride = durationOverride.trim() ? Math.max(5, Number(durationOverride) || 0) : null;
    await onSave(task.id, {
      title: title.trim(),
      description: description.trim(),
      calendarIds,
      tagIds,
      date: date || null,
      time: time || null,
      size,
      durationMinutes: parsedOverride,
      priority,
      subtasks,
      recurrence: {
        frequency: freq,
        interval: Math.max(1, interval || 1),
        endDate: freq === 'none' ? null : endDate || null,
      },
    });
    onClose();
  };

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit Task</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="space-y-2.5">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
              className="text-sm font-medium"
            />
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Add notes or description…"
            />
          </div>

          {/* Schedule row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Date</span>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Time</span>
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-8 text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Size</span>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value as TaskSize)}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink"
              >
                {SIZE_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SIZE_LABELS[s]} ({formatDuration(settings.sizeDurations[s])})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Override (min)</span>
              <Input
                type="number"
                min={5}
                step={5}
                placeholder={String(settings.sizeDurations[size])}
                value={durationOverride}
                onChange={(e) => setDurationOverride(e.target.value)}
                className="h-8 text-xs"
              />
            </label>
          </div>

          {/* Priority & Recurrence */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Priority</span>
              <div className="flex flex-wrap gap-1">
                {(['none', 'low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer',
                      priority === p
                        ? 'border-accent bg-accent text-accent-foreground'
                        : 'border-line bg-surface text-ink-muted hover:bg-surface-hover'
                    )}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: priority === p ? 'currentColor' : PRIORITY_META[p].color }}
                    />
                    {PRIORITY_META[p].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Recurrence</span>
              <div className="flex items-center gap-1.5">
                <select
                  value={freq}
                  onChange={(e) => setFreq(e.target.value as RecurrenceFrequency)}
                  className="h-8 flex-1 rounded-lg border border-line bg-surface px-2 text-xs text-ink"
                >
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
                {freq !== 'none' && (
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={interval}
                    onChange={(e) => setInterval(Math.max(1, Number(e.target.value) || 1))}
                    className="h-8 w-16 text-xs"
                    title="Repeat interval"
                  />
                )}
              </div>
              {freq !== 'none' && (
                <div className="pt-1">
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    placeholder="End date (optional)"
                    className="h-7 text-[11px]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Calendars */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-ink-muted">Calendars</span>
            <div className="flex flex-wrap gap-1.5">
              {calendars.map((cal) => {
                const active = calendarIds.includes(cal.id);
                return (
                  <button
                    key={cal.id}
                    type="button"
                    onClick={() => setCalendarIds((prev) => toggleId(prev, cal.id))}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-accent bg-accent text-accent-foreground'
                        : 'border-line bg-surface text-ink-muted hover:bg-surface-hover'
                    )}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cal.color }} />
                    {cal.name}
                    {active && <Check className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tags */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-ink-muted">Tags</span>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const active = tagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setTagIds((prev) => toggleId(prev, tag.id))}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-accent bg-accent text-accent-foreground'
                        : 'border-line bg-surface text-ink-muted hover:bg-surface-hover'
                    )}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
                    {tag.name}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              <Input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddTag();
                  }
                }}
                placeholder="Create new tag…"
                className="h-8 max-w-[200px] text-xs"
              />
              <Button type="button" variant="secondary" size="sm" onClick={handleAddTag}>
                <Plus className="h-3.5 w-3.5" /> Add tag
              </Button>
            </div>
          </div>

          {/* Subtasks / Checklist */}
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-ink-muted">
              Subtasks ({subtasks.filter((s) => s.completed).length}/{subtasks.length})
            </span>
            <div className="space-y-1.5">
              {subtasks.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center gap-2 rounded-lg border border-line/70 bg-surface-muted/40 px-2.5 py-1.5"
                >
                  <Checkbox
                    checked={st.completed}
                    onCheckedChange={() =>
                      setSubtasks((prev) =>
                        prev.map((item) => (item.id === st.id ? { ...item, completed: !item.completed } : item))
                      )
                    }
                  />
                  <span
                    className={cn(
                      'flex-1 text-xs text-ink',
                      st.completed && 'line-through text-ink-subtle'
                    )}
                  >
                    {st.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                    className="rounded p-1 text-ink-subtle hover:text-danger cursor-pointer"
                    aria-label="Remove subtask"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="Add a subtask…"
                className="h-8 text-xs"
              />
              <Button type="button" variant="secondary" size="sm" onClick={handleAddSubtask}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line bg-surface-muted/40 px-6 py-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-danger hover:bg-danger/10 hover:text-danger"
            onClick={async () => {
              await onDelete(task.id);
              onClose();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={!title.trim()}>
              Save changes
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
