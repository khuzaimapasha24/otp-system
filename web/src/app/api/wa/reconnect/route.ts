import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { addActivityLog } from '@/lib/logs';
import { callWorker } from '@/lib/workerClient';

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const res = await callWorker('/reconnect', { method: 'POST' });

  await addActivityLog({
    category: 'WHATSAPP',
    actor: `${user.name} (${user.email})`,
    target: 'WhatsApp Device',
    action: 'WA_RECONNECT',
    status: res.ok ? 'SUCCESS' : 'FAILED',
    code: res.ok ? 'WA_RECONNECTING' : 'WA_RECONNECT_FAILED',
    detail: res.ok ? 'Manual socket reconnect triggered' : res.data.error,
    req,
  });

  return NextResponse.json(res.data, { status: res.status });
}
