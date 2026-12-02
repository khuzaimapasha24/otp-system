import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getRecentOtpLogs } from '@/lib/logs';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin login required.' }, { status: 401 });
  }

  const logs = await getRecentOtpLogs(30);
  return NextResponse.json({ ok: true, logs });
}
