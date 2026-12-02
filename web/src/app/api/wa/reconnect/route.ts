import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { callWorker } from '@/lib/workerClient';

export async function POST() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

  const res = await callWorker('/reconnect', { method: 'POST' });
  return NextResponse.json(res.data, { status: res.status });
}
