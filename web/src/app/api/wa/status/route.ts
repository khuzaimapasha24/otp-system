import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserById } from '@/lib/users';
import { callWorker } from '@/lib/workerClient';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const requestedSessionId = req.nextUrl.searchParams.get('sessionId')?.trim();
  let targetSessionId = user.id;

  if (requestedSessionId && requestedSessionId !== user.id) {
    const dbUser = await getUserById(user.id);
    if (dbUser?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
    targetSessionId = requestedSessionId;
  }

  const res = await callWorker(`/status?sessionId=${encodeURIComponent(targetSessionId)}`, {
    method: 'GET',
  });
  if (!res.ok) {
    return NextResponse.json(
      {
        sessionId: targetSessionId,
        status: 'WORKER_OFFLINE',
        connected: false,
        qrDataUrl: null,
        user: null,
        lastError: res.data.error || 'Worker unavailable.',
      },
      { status: 200 }
    );
  }

  return NextResponse.json(res.data);
}
