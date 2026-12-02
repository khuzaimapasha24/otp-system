import { NextRequest, NextResponse } from 'next/server';
import { createSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth';
import { createUserAccount } from '@/lib/users';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await createUserAccount({
      name: String(body?.name || ''),
      email: String(body?.email || ''),
      password: String(body?.password || ''),
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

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
