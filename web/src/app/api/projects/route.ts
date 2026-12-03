import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { createProjectApiKey, listProjectApiKeys } from '@/lib/projects';
import { getUserById } from '@/lib/users';

export const dynamic = 'force-dynamic';

export async function GET() {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const dbUser = await getUserById(sessionUser.id);
  const isAdmin = dbUser?.role === 'admin';
  const projects = await listProjectApiKeys(isAdmin ? undefined : { ownerId: sessionUser.id });
  return NextResponse.json({ ok: true, projects });
}

export async function POST(req: NextRequest) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const actor = `${sessionUser.name} (${sessionUser.email})`;
  try {
    const body = await req.json();
    const origins = Array.isArray(body.allowedOrigins)
      ? body.allowedOrigins
      : String(body.allowedOrigins || '')
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);

    const created = await createProjectApiKey({
      ownerId: sessionUser.id,
      name: String(body.name || ''),
      brandName: body.brandName ? String(body.brandName) : undefined,
      otpLength: Number(body.otpLength || 6),
      expiryMinutes: Number(body.expiryMinutes || 5),
      messageTemplate: body.messageTemplate ? String(body.messageTemplate) : '',
      allowedOrigins: origins,
    });

    await addActivityLog({
      category: 'API_KEY',
      actor,
      target: created.project.name,
      action: 'KEY_CREATED',
      status: 'SUCCESS',
      code: 'KEY_CREATED',
      detail: `${created.project.keyPrefix} · ${created.project.otpLength}-digit · ${created.project.expiryMinutes}m expiry`,
      req,
    });

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Failed to create API key.';
    await addActivityLog({
      category: 'API_KEY',
      actor,
      target: 'New API Key',
      action: 'KEY_CREATED',
      status: 'FAILED',
      code: 'KEY_CREATE_FAILED',
      detail: errorMsg,
      req,
    });
    return NextResponse.json({ ok: false, error: errorMsg }, { status: 400 });
  }
}
