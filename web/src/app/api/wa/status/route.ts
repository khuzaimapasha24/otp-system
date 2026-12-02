import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { callWorker } from '@/lib/workerClient';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

  const res = await callWorker('/status', { method: 'GET' });
  if (!res.ok) {
    return NextResponse.json(
      {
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
