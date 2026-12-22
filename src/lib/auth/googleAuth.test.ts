import { describe, expect, it } from 'vitest';
import { buildNativeAuthUrl, isTokenExpired, validateOAuthCallbackUrl } from '@/lib/auth/googleAuth';

describe('Google OAuth PKCE helpers', () => {
  it('builds a native S256 auth URL with matching challenge and state', async () => {
    const res = await buildNativeAuthUrl('http://127.0.0.1:4321', 'client-123', 'consent');
    const url = new URL(res.url);

    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe('client-123');
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:4321');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe(res.challenge);
    expect(url.searchParams.get('state')).toBe(res.state);
    expect(url.searchParams.get('prompt')).toBe('consent');
  });

  it('validates callback URLs in canonical order: error -> state -> code', () => {
    expect(() =>
      validateOAuthCallbackUrl('com.googleusercontent.apps.x:/oauth2redirect?error=access_denied', 's1')
    ).toThrow('access_denied');

    // State mismatch must be caught before missing code
    expect(() =>
      validateOAuthCallbackUrl('com.googleusercontent.apps.x:/oauth2redirect?state=wrong', 's1')
    ).toThrow('OAuth state mismatch');

    expect(() =>
      validateOAuthCallbackUrl('com.googleusercontent.apps.x:/oauth2redirect?state=s1', 's1')
    ).toThrow('No authorization code');

    expect(
      validateOAuthCallbackUrl('com.googleusercontent.apps.x:/oauth2redirect?state=s1&code=abc', 's1')
    ).toBe('abc');
  });

  it('treats missing tokens or tokens within 60s of expiry as expired', () => {
    expect(isTokenExpired(null)).toBe(true);
    expect(isTokenExpired({ mode: 'local' })).toBe(true);
    expect(isTokenExpired({ mode: 'google', accessToken: 'tok', expiresAt: Date.now() + 30_000 })).toBe(true);
    expect(isTokenExpired({ mode: 'google', accessToken: 'tok', expiresAt: Date.now() + 120_000 })).toBe(false);
  });
});
