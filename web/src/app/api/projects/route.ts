import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { createProjectApiKey, listProjectApiKeys } from '@/lib/projects';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const projects = await listProjectApiKeys();
  return NextResponse.json({ ok: true, projects });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const actor = `${user.name} (${user.email})`;
  try {
    const body = await req.json();
    const origins = Array.isArray(body.allowedOrigins)
      ? body.allowedOrigins
      : String(body.allowedOrigins || '')
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);

    const created = await createProjectApiKey({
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
