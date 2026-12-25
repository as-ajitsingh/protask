// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginView } from '@/components/LoginView';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('LoginView', () => {
  it('hides Google sign-in and env hint when Google OAuth is not configured', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_WEB', '');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_DESKTOP', '');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_ANDROID', '');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_IOS', '');

    const onLocalContinue = vi.fn();
    render(<LoginView onGoogleLogin={vi.fn(async () => {})} onLocalContinue={onLocalContinue} />);

    expect(screen.queryByRole('button', { name: /Continue with Google/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/VITE_GOOGLE_CLIENT_ID/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue locally/i }));
    expect(onLocalContinue).toHaveBeenCalledTimes(1);
  });

  it('shows Google sign-in when Google OAuth is configured', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_WEB', 'test-client.apps.googleusercontent.com');

    render(<LoginView onGoogleLogin={vi.fn(async () => {})} onLocalContinue={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Use locally without account/i })).toBeInTheDocument();
  });
});
