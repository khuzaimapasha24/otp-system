import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { getUserById } from '@/lib/users';
import { callWorker } from '@/lib/workerClient';

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const requestedSessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
  let targetSessionId = user.id;

  if (requestedSessionId && requestedSessionId !== user.id) {
    const dbUser = await getUserById(user.id);
    if (dbUser?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
    targetSessionId = requestedSessionId;
  }

  const res = await callWorker('/reconnect', {
    method: 'POST',
    body: { sessionId: targetSessionId },
  });

  await addActivityLog({
    category: 'WHATSAPP',
    actor: `${user.name} (${user.email})`,
    target: `WhatsApp Device (${targetSessionId})`,
    action: 'WA_RECONNECT',
    status: res.ok ? 'SUCCESS' : 'FAILED',
    code: res.ok ? 'WA_RECONNECTING' : 'WA_RECONNECT_FAILED',
    detail: res.ok ? 'Manual socket reconnect triggered' : res.data.error,
    req,
  });

  return NextResponse.json(res.data, { status: res.status });
}
