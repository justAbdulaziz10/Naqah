'use server';

import { getOwner } from '@/lib/supabase/server';
import { navigationIdentity, type NavigationIdentity } from './navigation-state';
import { isAccountDataEnabled } from '@/server/farm/account-mode';

/** Read-only identity validation; no user profile, token or cookie is returned. */
export async function readNavigationIdentity(): Promise<NavigationIdentity> {
  if (!isAccountDataEnabled()) return { status: 'signedOut' };
  return navigationIdentity(await getOwner());
}
