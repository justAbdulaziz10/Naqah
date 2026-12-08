import { afterEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ redirect: vi.fn(), user: null as { id: string } | null }));
vi.mock('next/navigation', () => ({ redirect: mock.redirect }));
vi.mock('next/server', () => ({ connection: async () => undefined }));
vi.mock('@/lib/supabase/server', () => ({ getOwner: async () => ({ user: mock.user, unavailable: false }) }));
vi.mock('./OwnerAuth', () => ({ OwnerAuth: () => null }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/auth-methods', () => ({ getAuthMethods: async () => ({ phone: false, email: true, google: false }) }));

afterEach(() => { vi.unstubAllEnvs(); mock.user = null; mock.redirect.mockReset(); });
async function load(flags: { data?: string; open?: string } = {}) {
  vi.stubEnv('NEXT_PUBLIC_NAQAH_ACCOUNT_DATA', flags.data);
  vi.stubEnv('NEXT_PUBLIC_NAQAH_ACCOUNTS_OPEN', flags.open);
  vi.resetModules();
  return (await import('./AuthEntry')).AuthEntry;
}

describe('auth entry while accounts are paused', () => {
  it.each(['login', 'signup'] as const)('redirects %s to the demo with a note', async (mode) => {
    const AuthEntry = await load({ data: '1', open: '0' });
    mock.redirect.mockImplementation((path) => { throw new Error(path); });
    await expect(AuthEntry({ mode, params: Promise.resolve({ locale: 'ar' }), searchParams: Promise.resolve({}) })).rejects.toThrow('/ar?notice=accounts-paused');
    expect(mock.user).toBeNull();
  });

  it.each(['login', 'signup'] as const)('routes a %s PKCE code to server exchange when both flags are on', async (mode) => {
    const AuthEntry = await load({ data: '1', open: '1' });
    mock.redirect.mockImplementation((path) => { throw new Error(path); });
    await expect(AuthEntry({ mode, params: Promise.resolve({ locale: 'ar' }), searchParams: Promise.resolve({ code: 'test-code', error_description: 'PRIVATE', sb_flow_id: 'test-flow' }) })).rejects.toThrow('/ar/login/callback?code=test-code&sb_flow_id=test-flow');
  });

  it('does not loop on the fixed callback failure UI when enabled', async () => {
    const AuthEntry = await load({ data: '1', open: '1' });
    await AuthEntry({ mode: 'login', params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({ error: 'callbackFailed' }) });
    expect(mock.redirect).not.toHaveBeenCalled();
  });

  it('sends a signed-in owner straight to the ranch when both flags are on', async () => {
    const AuthEntry = await load({ data: '1', open: '1' });
    mock.user = { id: 'owner' };
    mock.redirect.mockImplementation((path) => { throw new Error(path); });
    await expect(AuthEntry({ mode: 'signup', params: Promise.resolve({ locale: 'ar' }), searchParams: Promise.resolve({}) })).rejects.toThrow('/ar/app');
  });
});
