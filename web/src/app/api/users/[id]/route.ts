import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { deleteUserAccount, getUserById, PublicUser, updateUserAccount, UserRole } from '@/lib/users';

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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const actor = `${gate.admin.name} (${gate.admin.email})`;

  try {
    const body = await req.json();
    const role: UserRole | undefined =
      body?.role === 'admin' ? 'admin' : body?.role === 'user' ? 'user' : undefined;

    const result = await updateUserAccount(id, {
      name: body?.name !== undefined ? String(body.name) : undefined,
      email: body?.email !== undefined ? String(body.email) : undefined,
      role,
      password: body?.password !== undefined ? String(body.password) : undefined,
    });

    if (!result.ok) {
      await addActivityLog({
        category: 'AUTH',
        actor,
        target: id,
        action: 'USER_UPDATED',
        status: 'FAILED',
        code: 'USER_UPDATE_FAILED',
        detail: result.error,
        req,
      });
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    await addActivityLog({
      category: 'AUTH',
      actor,
      target: `${result.user.name} (${result.user.email})`,
      action: 'USER_UPDATED',
      status: 'SUCCESS',
      code: 'USER_UPDATED',
      detail: `Role: ${result.user.role}`,
      req,
    });

    return NextResponse.json({ ok: true, user: result.user });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const actor = `${gate.admin.name} (${gate.admin.email})`;
  const result = await deleteUserAccount(id, gate.admin.id);

  if (!result.ok) {
    await addActivityLog({
      category: 'AUTH',
      actor,
      target: id,
      action: 'USER_DELETED',
      status: 'FAILED',
      code: 'USER_DELETE_FAILED',
      detail: result.error,
      req,
    });
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  await addActivityLog({
    category: 'AUTH',
    actor,
    target: `${result.deletedUser.name} (${result.deletedUser.email})`,
    action: 'USER_DELETED',
    status: 'SUCCESS',
    code: 'USER_DELETED',
    detail: `Removed ${result.deletedUser.role} account`,
    req,
  });

  return NextResponse.json({ ok: true });
}
