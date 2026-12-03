import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { clearAllActivityLogs, getPaginatedActivityLogs } from '@/lib/logs';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const category = req.nextUrl.searchParams.get('category') || 'ALL';
  const page = Number(req.nextUrl.searchParams.get('page') || 1);
  const pageSize = Number(
    req.nextUrl.searchParams.get('pageSize') || req.nextUrl.searchParams.get('limit') || 10
  );

  const { logs, pagination } = await getPaginatedActivityLogs({ category, page, pageSize });
  return NextResponse.json({ ok: true, logs, pagination });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const category = req.nextUrl.searchParams.get('category') || 'ALL';
  const deletedCount = await clearAllActivityLogs(category);
  return NextResponse.json({ ok: true, deletedCount });
}
