import { NextRequest } from 'next/server';
import { corsPreflightResponse, isOriginAllowed, jsonWithCors } from '@/lib/cors';
import { resolveOtpCaller } from '@/lib/otpHandlers';
import { callWorker } from '@/lib/workerClient';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req);
}

export async function GET(req: NextRequest) {
  const caller = await resolveOtpCaller(req);
  if (!caller.authorized || !caller.project) {
    return jsonWithCors(
      req,
      { ok: false, code: 'INVALID_API_KEY', error: 'Valid x-api-key header required.' },
      401
    );
  }

  if (!caller.isAdmin && !isOriginAllowed(req, caller.project.allowedOrigins)) {
    return jsonWithCors(
      req,
      { ok: false, code: 'ORIGIN_NOT_ALLOWED', error: 'Origin not allowed for this API key.' },
      403,
      caller.project.allowedOrigins
    );
  }

  const sessionId = caller.project.ownerId || caller.userId || 'default';
  const worker = await callWorker<{ connected?: boolean; status?: string }>(
    `/status?sessionId=${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
      timeoutMs: 10000,
    }
  );

  return jsonWithCors(
    req,
    {
      ok: true,
      ready: Boolean(worker.ok && worker.data.connected),
      whatsappStatus: worker.ok ? worker.data.status || 'UNKNOWN' : 'WORKER_OFFLINE',
      project: caller.project.name,
      otpLength: caller.project.otpLength,
      expiryMinutes: caller.project.expiryMinutes,
    },
    200,
    caller.project.allowedOrigins
  );
}
