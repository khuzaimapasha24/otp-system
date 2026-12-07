import { NextRequest, NextResponse } from 'next/server';
import { createMobileToken } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { authenticateUser } from '@/lib/users';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const identifier = String(body?.identifier ?? body?.email ?? body?.phone ?? '').trim();
    const password = String(body?.password || '');
    const deviceName = String(body?.deviceName || 'Android Phone').trim().slice(0, 64);

    const result = await authenticateUser({ identifier, password });
    if (!result.ok) {
      await addActivityLog({
        category: 'AUTH',
        actor: identifier || 'Unknown',
        target: `Mobile App (${deviceName})`,
        action: 'MOBILE_SIGN_IN',
        status: 'FAILED',
        code: 'LOGIN_FAILED',
        detail: result.error,
        req,
      });
      return NextResponse.json({ ok: false, error: result.error }, { status: 401 });
    }

    await addActivityLog({
      ownerId: result.user.id,
      category: 'AUTH',
      actor: `${result.user.name} (${result.user.email})`,
      target: `Mobile App (${deviceName})`,
      action: 'MOBILE_SIGN_IN',
      status: 'SUCCESS',
      code: 'MOBILE_SIGNED_IN',
      detail: `Role: ${result.user.role}`,
      req,
    });

    const token = createMobileToken(result.user);
    return NextResponse.json({
      ok: true,
      token,
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        role: result.user.role,
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid login request.' }, { status: 400 });
  }
}
