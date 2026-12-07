import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserById, listUsers } from '@/lib/users';
import { callWorker } from '@/lib/workerClient';

export const dynamic = 'force-dynamic';

interface WorkerSession {
  sessionId: string;
  status: string;
  connected: boolean;
  user: {
    id: string;
    phone: string;
    name: string;
    avatarUrl?: string | null;
    avatarDataUrl?: string | null;
  } | null;
  lastError?: string | null;
  queueLength?: number;
  timestamp?: string;
}

export async function GET() {
  const current = await getCurrentUser();
  if (!current) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const dbUser = await getUserById(current.id);
  if (dbUser?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin privileges required.' }, { status: 403 });
  }

  const [workerRes, allUsers] = await Promise.all([
    callWorker<{ ok?: boolean; sessions?: WorkerSession[] }>('/sessions', { method: 'GET' }),
    listUsers(),
  ]);

  if (!workerRes.ok) {
    return NextResponse.json(
      { ok: false, error: workerRes.data.error || 'Worker unavailable.', sessions: [] },
      { status: 200 }
    );
  }

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const rawSessions = Array.isArray(workerRes.data.sessions) ? workerRes.data.sessions : [];

  const sessions = rawSessions.map((s) => {
    const owner = userMap.get(s.sessionId);
    return {
      ...s,
      ownerName: owner?.name || (s.sessionId === 'default' ? 'Legacy Default Session' : 'Unknown User'),
      ownerEmail: owner?.email || null,
      ownerRole: owner?.role || null,
    };
  });

  return NextResponse.json({ ok: true, sessions });
}
