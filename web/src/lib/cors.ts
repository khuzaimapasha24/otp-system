import { NextRequest, NextResponse } from 'next/server';

export function buildCorsHeaders(req: NextRequest, allowedOrigins?: string[]): Record<string, string> {
  const origin = req.headers.get('origin')?.trim() || '';
  const globalOrigins = (process.env.CORS_ALLOWED_ORIGINS || '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const list = allowedOrigins && allowedOrigins.length > 0 ? allowedOrigins : globalOrigins;

  let allowOrigin = '*';
  if (!list.includes('*')) {
    if (origin && list.includes(origin)) {
      allowOrigin = origin;
    } else {
      allowOrigin = list[0] || '';
    }
  } else if (origin) {
    allowOrigin = origin;
  }

  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-api-key, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };

  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
  }

  return headers;
}

export function isOriginAllowed(req: NextRequest, allowedOrigins?: string[]): boolean {
  if (!allowedOrigins || allowedOrigins.length === 0 || allowedOrigins.includes('*')) {
    return true;
  }
  const origin = req.headers.get('origin')?.trim().replace(/\/+$/, '');
  // Server-to-server calls (Node/PHP/Python/cURL) have no Origin header -> allowed
  if (!origin) return true;
  return allowedOrigins.includes(origin);
}

export function corsPreflightResponse(req: NextRequest): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req),
  });
}

export function jsonWithCors(
  req: NextRequest,
  body: Record<string, unknown>,
  status = 200,
  allowedOrigins?: string[]
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: buildCorsHeaders(req, allowedOrigins),
  });
}
