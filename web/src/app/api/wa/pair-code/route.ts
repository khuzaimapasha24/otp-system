import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { getUserById } from '@/lib/users';
import { callWorker } from '@/lib/workerClient';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const rawPhone = String(body?.phone || '').trim();
  if (!rawPhone) {
    return NextResponse.json(
      { ok: false, error: 'Please enter your WhatsApp phone number with country code.' },
      { status: 400 }
    );
  }

  const requestedSessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
  let targetSessionId = user.id;

  if (requestedSessionId && requestedSessionId !== user.id) {
    const dbUser = await getUserById(user.id);
    if (dbUser?.role !== 'admin') {
      return NextResponse.json({ ok: false, error: 'Forbidden.' }, { status: 403 });
    }
    targetSessionId = requestedSessionId;
  }

  const res = await callWorker<{
    ok?: boolean;
    code?: string;
    formattedCode?: string;
    phone?: string;
  }>('/pair-code', {
    method: 'POST',
    body: { sessionId: targetSessionId, phone: rawPhone },
    timeoutMs: 50000,
  });

  await addActivityLog({
    ownerId: targetSessionId,
    category: 'WHATSAPP',
    actor: `${user.name} (${user.email})`,
    target: res.data?.phone ? `+${res.data.phone}` : rawPhone,
    action: 'WA_PAIR_CODE',
    status: res.ok ? 'SUCCESS' : 'FAILED',
    code: res.ok ? 'PAIR_CODE_ISSUED' : 'PAIR_CODE_FAILED',
    detail: res.ok ? '8-character phone pairing code generated' : res.data?.error,
    req,
  });

  return NextResponse.json(res.data, { status: res.status });
}
