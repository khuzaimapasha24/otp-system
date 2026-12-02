import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser, SESSION_COOKIE_NAME } from '@/lib/auth';
import { addActivityLog, formatDuration } from '@/lib/logs';

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (user) {
    const durationText = user.loginAt
      ? `Session duration: ${formatDuration(Date.now() - user.loginAt)} (signed in at ${new Date(user.loginAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })})`
      : 'Session ended';

    await addActivityLog({
      category: 'AUTH',
      actor: `${user.name} (${user.email})`,
      target: 'Dashboard',
      action: 'SIGN_OUT',
      status: 'SUCCESS',
      code: 'SIGNED_OUT',
      detail: durationText,
      req,
    });
  }

  const res = NextResponse.json({ ok: true });
  const clearOpts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  };
  res.cookies.set(SESSION_COOKIE_NAME, '', clearOpts);
  res.cookies.set('otp_admin_session', '', clearOpts);
  return res;
}
