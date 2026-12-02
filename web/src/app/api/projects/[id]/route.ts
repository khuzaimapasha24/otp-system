import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { deleteProjectApiKey, toggleProjectApiKey } from '@/lib/projects';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const updated = await toggleProjectApiKey(id, Boolean(body.active));

  if (!updated) {
    return NextResponse.json({ ok: false, error: 'API key not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteProjectApiKey(id);

  if (!deleted) {
    return NextResponse.json({ ok: false, error: 'API key not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
