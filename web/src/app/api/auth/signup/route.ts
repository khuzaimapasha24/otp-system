import { NextRequest, NextResponse } from 'next/server';
import { createSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { createUserAccount } from '@/lib/users';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body?.name || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();

    const result = await createUserAccount({
      name,
      email,
      phone: String(body?.phone || '').trim(),
      password: String(body?.password || ''),
    });

    if (!result.ok) {
      await addActivityLog({
        category: 'AUTH',
        actor: email || name || 'Unknown',
        target: 'Account Registration',
        action: 'SIGN_UP',
        status: 'FAILED',
        code: 'SIGNUP_FAILED',
        detail: result.error,
        req,
      });
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

    await addActivityLog({
      ownerId: result.user.id,
      category: 'AUTH',
      actor: `${result.user.name} (${result.user.email})`,
      target: 'Account Registration',
      action: 'SIGN_UP',
      status: 'SUCCESS',
      code: 'ACCOUNT_CREATED',
      detail: 'New account registered and signed in',
      req,
    });

    const token = createSessionToken(result.user);
    const res = NextResponse.json({ ok: true, user: result.user }, { status: 201 });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }
}
