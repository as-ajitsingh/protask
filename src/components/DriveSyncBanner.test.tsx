// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DriveSyncBanner } from '@/components/DriveSyncBanner';
import { GOOGLE_DRIVE_SETUP_URL } from '@/lib/defaults';

afterEach(cleanup);

describe('DriveSyncBanner', () => {
  it('links to the Google Drive setup guide and fires both actions', () => {
    const onAddTaskForLater = vi.fn(async () => {});
    const onDismiss = vi.fn();

    render(<DriveSyncBanner onAddTaskForLater={onAddTaskForLater} onDismiss={onDismiss} />);

    const link = screen.getByRole('link', { name: /Read the setup guide/i });
    expect(link).toHaveAttribute('href', GOOGLE_DRIVE_SETUP_URL);
    expect(link).toHaveAttribute('target', '_blank');

    fireEvent.click(screen.getByRole('button', { name: /Add task for later/i }));
    expect(onAddTaskForLater).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Dismiss/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
