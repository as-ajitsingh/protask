import { describe, expect, it } from 'vitest';
import { formatRecurrenceLabel, getNextOccurrenceDate } from '@/lib/recurrence';

describe('recurrence helpers', () => {
  it('returns null when frequency is none', () => {
    expect(getNextOccurrenceDate('2026-12-21', { frequency: 'none', interval: 1, endDate: null })).toBeNull();
  });

  it('computes daily, weekly, and monthly next dates with interval', () => {
    expect(getNextOccurrenceDate('2026-12-21', { frequency: 'daily', interval: 3, endDate: null })).toBe('2026-12-24');
    expect(getNextOccurrenceDate('2026-12-21', { frequency: 'weekly', interval: 2, endDate: null })).toBe('2027-01-04');
    expect(getNextOccurrenceDate('2026-12-21', { frequency: 'monthly', interval: 1, endDate: null })).toBe('2027-01-21');
  });

  it('respects endDate cutoff', () => {
    expect(getNextOccurrenceDate('2026-12-21', { frequency: 'weekly', interval: 1, endDate: '2026-12-25' })).toBeNull();
  });

  it('returns null safely on invalid dates instead of throwing RangeError', () => {
    expect(getNextOccurrenceDate('not-a-date', { frequency: 'daily', interval: 1, endDate: null })).toBeNull();
    expect(getNextOccurrenceDate('2026-12-21', { frequency: 'daily', interval: 1, endDate: 'bad-end' })).toBe(
      '2026-12-22'
    );
  });

  it('formats labels readably', () => {
    expect(formatRecurrenceLabel({ frequency: 'daily', interval: 1, endDate: null })).toBe('Daily');
    expect(formatRecurrenceLabel({ frequency: 'weekly', interval: 2, endDate: null })).toBe('Every 2 weeks');
  });
});
