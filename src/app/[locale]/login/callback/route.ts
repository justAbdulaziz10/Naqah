import type { NextRequest } from 'next/server';
import { completeAuthCallback } from '@/lib/supabase/callback';
import { isAccountDataEnabled } from '@/server/farm/account-mode';
import { isLocale } from '@/i18n/config';
import { NextResponse } from 'next/server';

export async function GET(request: NextRequest, context: { params: Promise<{ locale: string }> }) {
  const { locale } = await context.params;
  if (!isAccountDataEnabled()) {
    const target = new URL(`/${isLocale(locale) ? locale : 'ar'}`, request.url);
    target.searchParams.set('notice', 'accounts-paused');
    return NextResponse.redirect(target);
  }
  return completeAuthCallback(request, locale);
}
