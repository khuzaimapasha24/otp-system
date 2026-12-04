import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { deleteProjectApiKey, getProjectById, toggleProjectApiKey } from '@/lib/projects';
import { getUserById } from '@/lib/users';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await getProjectById(id);
  if (!existing) {
    return NextResponse.json({ ok: false, error: 'API key not found.' }, { status: 404 });
  }

  const dbUser = await getUserById(sessionUser.id);
  const isAdmin = dbUser?.role === 'admin';
  if (!isAdmin && existing.ownerId !== sessionUser.id) {
    return NextResponse.json({ ok: false, error: 'Forbidden.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const nextActive = Boolean(body.active);
  const updated = await toggleProjectApiKey(id, nextActive);

  if (!updated) {
    return NextResponse.json({ ok: false, error: 'API key not found.' }, { status: 404 });
  }

  await addActivityLog({
    category: 'API_KEY',
    actor: `${sessionUser.name} (${sessionUser.email})`,
    target: existing.name || id,
    action: nextActive ? 'KEY_RESUMED' : 'KEY_PAUSED',
    status: 'SUCCESS',
    code: nextActive ? 'KEY_RESUMED' : 'KEY_PAUSED',
    detail: existing.keyPrefix ? `Key ${existing.keyPrefix}` : undefined,
    req,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await getProjectById(id);
  if (!existing) {
    return NextResponse.json({ ok: false, error: 'API key not found.' }, { status: 404 });
  }

  const dbUser = await getUserById(sessionUser.id);
  const isAdmin = dbUser?.role === 'admin';
  if (!isAdmin && existing.ownerId !== sessionUser.id) {
    return NextResponse.json({ ok: false, error: 'Forbidden.' }, { status: 403 });
  }

  const deleted = await deleteProjectApiKey(id);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: 'API key not found.' }, { status: 404 });
  }

  await addActivityLog({
    category: 'API_KEY',
    actor: `${sessionUser.name} (${sessionUser.email})`,
    target: existing.name || id,
    action: 'KEY_DELETED',
    status: 'SUCCESS',
    code: 'KEY_DELETED',
    detail: existing.keyPrefix ? `Revoked ${existing.keyPrefix}` : 'API key permanently revoked',
    req,
  });

  return NextResponse.json({ ok: true });
}
