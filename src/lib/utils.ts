import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { addDays, format, isSameDay, parseISO } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatDisplayDate(
  dateStr: string | null,
  dateFormat: 'MMM d' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd' = 'MMM d',
  referenceDate?: Date
): string {
  if (!dateStr) return '';
  try {
    const parsed = parseISO(dateStr);
    const ref = referenceDate ?? new Date();
    if (isSameDay(parsed, ref)) return 'Today';
    if (isSameDay(parsed, addDays(ref, 1))) return 'Tomorrow';
    return format(parsed, dateFormat);
  } catch {
    return dateStr;
  }
}

export function formatDisplayTime(timeStr: string | null, timeFormat: '12h' | '24h' = '12h'): string {
  if (!timeStr) return '';
  const [hRaw, mRaw] = timeStr.split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  if (timeFormat === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function formatShortcutLabel(combo: string): string {
  const mac = isMacPlatform();
  return combo
    .replace(/Mod\+/g, mac ? '⌘' : 'Ctrl+')
    .replace(/Shift\+/g, mac ? '⇧' : 'Shift+')
    .replace(/Alt\+/g, mac ? '⌥' : 'Alt+');
}
