import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { clearAllActivityLogs, getPaginatedActivityLogs } from '@/lib/logs';
import { getUserById } from '@/lib/users';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const dbUser = await getUserById(user.id);
  if (dbUser?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin privileges required.' }, { status: 403 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const category = req.nextUrl.searchParams.get('category') || 'ALL';
  const page = Number(req.nextUrl.searchParams.get('page') || 1);
  const pageSize = Number(
    req.nextUrl.searchParams.get('pageSize') || req.nextUrl.searchParams.get('limit') || 10
  );

  const { logs, pagination } = await getPaginatedActivityLogs({ category, page, pageSize });
  return NextResponse.json({ ok: true, logs, pagination });
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const category = req.nextUrl.searchParams.get('category') || 'ALL';
  const deletedCount = await clearAllActivityLogs(category);
  return NextResponse.json({ ok: true, deletedCount });
}
