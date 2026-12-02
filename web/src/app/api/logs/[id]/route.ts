import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { deleteActivityLog } from '@/lib/logs';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteActivityLog(id);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: 'Log entry not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
