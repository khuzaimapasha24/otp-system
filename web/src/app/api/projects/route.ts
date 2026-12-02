import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { createProjectApiKey, listProjectApiKeys } from '@/lib/projects';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

  const projects = await listProjectApiKeys();
  return NextResponse.json({ ok: true, projects });
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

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

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to create API key.' },
      { status: 400 }
    );
  }
}
