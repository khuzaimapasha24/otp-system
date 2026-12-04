import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { createUserAccount, getUserById, listUsers, PublicUser, UserRole } from '@/lib/users';

export const dynamic = 'force-dynamic';

async function requireAdmin(): Promise<
  { ok: true; admin: PublicUser } | { ok: false; response: NextResponse }
> {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 }),
    };
  }

  const dbUser = await getUserById(sessionUser.id);
  if (!dbUser || dbUser.role !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Admin privileges required.' },
        { status: 403 }
      ),
    };
  }

  return { ok: true, admin: dbUser };
}

export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const users = await listUsers();
  return NextResponse.json({ ok: true, users });
}

export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const actor = `${gate.admin.name} (${gate.admin.email})`;
  try {
    const body = await req.json();
    const role: UserRole = body?.role === 'admin' ? 'admin' : 'user';

    const result = await createUserAccount({
      name: String(body?.name || ''),
      email: String(body?.email || ''),
      password: String(body?.password || ''),
      role,
    });

    if (!result.ok) {
      await addActivityLog({
        category: 'AUTH',
        actor,
        target: String(body?.email || 'New User'),
        action: 'USER_CREATED',
        status: 'FAILED',
        code: 'USER_CREATE_FAILED',
        detail: result.error,
        req,
      });
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    await addActivityLog({
      category: 'AUTH',
      actor,
      target: `${result.user.name} (${result.user.email})`,
      action: 'USER_CREATED',
      status: 'SUCCESS',
      code: 'USER_CREATED',
      detail: `Role: ${result.user.role}`,
      req,
    });

    return NextResponse.json({ ok: true, user: result.user }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }
}
