import { afterEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ getOwner: vi.fn(), enabled: false }));
vi.mock('@/lib/supabase/server', () => ({ getOwner: mock.getOwner }));
vi.mock('@/server/farm/account-mode', () => ({ isAccountDataEnabled: () => mock.enabled }));
import { readNavigationIdentity } from './navigation-actions';

afterEach(() => { mock.enabled = false; mock.getOwner.mockReset(); });

it('treats an existing browser session as signed out when account mode is paused', async () => {
  expect(await readNavigationIdentity()).toEqual({ status: 'signedOut' });
  expect(mock.getOwner).not.toHaveBeenCalled();
});

it('validates identity only while both account flags enable account mode', async () => {
  mock.enabled = true;
  mock.getOwner.mockResolvedValue({ user: { id: 'owner-1', email: 'private@example.test' }, unavailable: false });
  expect(await readNavigationIdentity()).toEqual({ status: 'signedIn', ownerId: 'owner-1' });
  expect(mock.getOwner).toHaveBeenCalledOnce();
});
