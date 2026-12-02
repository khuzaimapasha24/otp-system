import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { clearAllActivityLogs, getRecentActivityLogs } from '@/lib/logs';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const category = req.nextUrl.searchParams.get('category') || 'ALL';
  const limit = Number(req.nextUrl.searchParams.get('limit') || 80);
  const logs = await getRecentActivityLogs({ category, limit });
  return NextResponse.json({ ok: true, logs });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const category = req.nextUrl.searchParams.get('category') || 'ALL';
  const deletedCount = await clearAllActivityLogs(category);
  return NextResponse.json({ ok: true, deletedCount });
}
