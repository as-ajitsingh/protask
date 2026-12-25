import type React from 'react';
import { useEffect, useState } from 'react';
import { Plus, Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { isGoogleOAuthConfigured } from '@/lib/auth/googleAuth';
import { PALETTE_COLORS } from '@/lib/defaults';
import { cn } from '@/lib/utils';
import type { AppSettings, CalendarBucket, Tag } from '@/types/domain';

interface ManageCalendarsModalProps {
  open: boolean;
  onClose: () => void;
  calendars: CalendarBucket[];
  tags: Tag[];
  settings: AppSettings;
  onCreateCalendar: (name: string, color: string) => Promise<void>;
  onUpdateCalendar: (id: string, patch: Partial<CalendarBucket>) => Promise<void>;
  onDeleteCalendar: (id: string) => Promise<void>;
  onSetDefaultCalendar: (id: string) => Promise<void>;
  onCreateTag: (name: string, color: string) => Promise<void>;
  onUpdateTag: (id: string, patch: Partial<Tag>) => Promise<void>;
  onDeleteTag: (id: string) => Promise<void>;
}

const InlineNameInput: React.FC<{
  value: string;
  onCommit: (nextName: string) => void;
}> = ({ value, onCommit }) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(value);
      return;
    }
    if (trimmed !== value) {
      onCommit(trimmed);
    }
  };

  return (
    <input
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className="flex-1 bg-transparent text-sm font-medium text-ink focus:outline-none"
    />
  );
};

export const ManageCalendarsModal: React.FC<ManageCalendarsModalProps> = ({
  open,
  onClose,
  calendars,
  tags,
  settings,
  onCreateCalendar,
  onUpdateCalendar,
  onDeleteCalendar,
  onSetDefaultCalendar,
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
}) => {
  const [tab, setTab] = useState<'calendars' | 'tags'>('calendars');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PALETTE_COLORS[0]);
  const googleConfigured = isGoogleOAuthConfigured();

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    if (tab === 'calendars') {
      await onCreateCalendar(newName.trim(), newColor);
    } else {
      await onCreateTag(newName.trim(), newColor);
    }
    setNewName('');
    setNewColor(PALETTE_COLORS[(PALETTE_COLORS.indexOf(newColor) + 1) % PALETTE_COLORS.length]);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Manage Calendars &amp; Tags</DialogTitle>
          <DialogDescription>
            {googleConfigured
              ? 'Color-coded Protask buckets stored in your Google Drive. Optional Google Calendar sync is planned for v2.'
              : 'Color-coded Protask buckets stored locally on this device.'}
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 pt-4">
          <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
            {(['calendars', 'tags'] as const).map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setTab(t)}
                className={cn(
                  'rounded-md px-3.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer',
                  tab === t ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-6 py-4">
          <form onSubmit={handleAdd} className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-3">
            <div className="flex gap-2">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={tab === 'calendars' ? 'New calendar name (e.g. Side Project)' : 'New tag name (e.g. Errand)'}
                className="h-8 text-xs"
              />
              <Button type="submit" size="sm" disabled={!newName.trim()}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              {PALETTE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className={cn(
                    'h-5 w-5 rounded-full transition-transform cursor-pointer',
                    newColor === c && 'scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface'
                  )}
                  style={{ backgroundColor: c }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
          </form>

          {tab === 'calendars' ? (
            <div className="space-y-1.5">
              {calendars.map((cal) => {
                const isDef = settings.defaultCalendarId === cal.id;
                return (
                  <div
                    key={cal.id}
                    className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2"
                  >
                    <input
                      type="color"
                      value={cal.color}
                      onChange={(e) => void onUpdateCalendar(cal.id, { color: e.target.value })}
                      className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                      aria-label={`Change color for ${cal.name}`}
                    />
                    <InlineNameInput
                      value={cal.name}
                      onCommit={(name) => void onUpdateCalendar(cal.id, { name })}
                    />
                    <button
                      type="button"
                      onClick={() => void onSetDefaultCalendar(cal.id)}
                      title={isDef ? 'Default calendar' : 'Set as default'}
                      className={cn(
                        'rounded p-1 transition-colors cursor-pointer',
                        isDef ? 'text-warning' : 'text-ink-subtle hover:text-ink'
                      )}
                    >
                      <Star className={cn('h-3.5 w-3.5', isDef && 'fill-current')} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteCalendar(cal.id)}
                      disabled={calendars.length <= 1}
                      title="Delete calendar"
                      className="rounded p-1 text-ink-subtle hover:text-danger disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {tags.map((tag) => (
                <div
                  key={tag.id}
                  className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2"
                >
                  <input
                    type="color"
                    value={tag.color}
                    onChange={(e) => void onUpdateTag(tag.id, { color: e.target.value })}
                    className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                    aria-label={`Change color for ${tag.name}`}
                  />
                  <InlineNameInput
                    value={tag.name}
                    onCommit={(name) => void onUpdateTag(tag.id, { name })}
                  />
                  <button
                    type="button"
                    onClick={() => void onDeleteTag(tag.id)}
                    title="Delete tag"
                    className="rounded p-1 text-ink-subtle hover:text-danger cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
