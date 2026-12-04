import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { deleteActivityLog } from '@/lib/logs';
import { getUserById } from '@/lib/users';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const dbUser = await getUserById(user.id);
  if (dbUser?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin privileges required.' }, { status: 403 });
  }

  const { id } = await context.params;
  const deleted = await deleteActivityLog(id);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: 'Log entry not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
