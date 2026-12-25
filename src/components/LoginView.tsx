import type React from 'react';
import { useState } from 'react';
import { HardDrive, Loader2 } from 'lucide-react';
import { BearMascot } from '@/components/BearMascot';
import { Button } from '@/components/ui/Button';
import { getGoogleClientIdEnvHint, isGoogleOAuthConfigured } from '@/lib/auth/googleAuth';

interface LoginViewProps {
  onGoogleLogin: () => Promise<void>;
  onLocalContinue: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onGoogleLogin, onLocalContinue }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = isGoogleOAuthConfigured();

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-between bg-canvas px-4 py-10">
      <div />

      <div className="card-elevated w-full max-w-[390px] rounded-xl px-8 py-11 text-center animate-zoom-in">
        <div className="mx-auto mb-3 flex justify-center">
          <BearMascot className="h-9 w-9" />
        </div>
        <h1 className="text-[28px] font-medium tracking-[0.26em] text-ink pl-[0.26em]">
          PROTASK
        </h1>
        <p className="mx-auto mt-4 max-w-[290px] text-[13px] leading-relaxed text-ink-muted">
          A smart, lighthearted task manager that helps you plan your to-dos, block time on your
          calendar, and actually get things done—even if it&apos;s eventually.
        </p>

        <div className="mt-8 flex flex-col gap-2.5">
          <Button
            size="lg"
            className="w-full font-medium"
            onClick={handleGoogle}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-1 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.4Z"
                />
                <path
                  fill="currentColor"
                  d="M12 22c2.8 0 5.1-.9 6.8-2.4l-3.2-2.5c-.9.6-2.1 1-3.6 1-2.7 0-5.1-1.8-5.9-4.3H2.8v2.6C4.5 19.7 8 22 12 22Z"
                  opacity=".8"
                />
                <path
                  fill="currentColor"
                  d="M6.1 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.6H2.8C2.1 9 1.7 10.4 1.7 12s.4 3 1.1 4.4l3.3-2.6Z"
                  opacity=".6"
                />
                <path
                  fill="currentColor"
                  d="M12 5.9c1.5 0 2.9.5 3.9 1.5l2.9-2.9C17.1 2.9 14.8 2 12 2 8 2 4.5 4.3 2.8 7.6l3.3 2.6C6.9 7.7 9.3 5.9 12 5.9Z"
                  opacity=".9"
                />
              </svg>
            )}
            Continue with Google
          </Button>

          <Button
            variant="outline"
            size="lg"
            className="w-full"
            onClick={onLocalContinue}
          >
            <HardDrive className="h-4 w-4 text-ink-muted" />
            Use locally without account
          </Button>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-left text-xs text-danger">
            {error}
          </p>
        )}

        {!configured && !error && (
          <p className="mt-4 text-[11px] leading-relaxed text-ink-subtle">
            Zero-backend Google Drive sync activates once{' '}
            <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[10px] text-ink-muted">
              {getGoogleClientIdEnvHint()}
            </code>{' '}
            is added to <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[10px] text-ink-muted">.env</code>.
            Local mode works offline right away.
          </p>
        )}
      </div>

      <footer className="text-[11px] font-medium tracking-wide text-ink-subtle">
        PROTASK ©2026 | MIT License
      </footer>
    </div>
  );
};
