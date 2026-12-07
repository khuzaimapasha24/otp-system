import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

/**
 * Permanent stable download link (/api/worker-update/download) that always
 * redirects to the latest published Android Worker APK on Vercel CDN.
 */
export async function GET(req: NextRequest) {
  const manifestPath = path.join(process.cwd(), 'public', 'updates', 'manifest.json');
  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(raw);
    const apkPath = typeof manifest.apkUrl === 'string' ? manifest.apkUrl.trim() : '';
    if (!apkPath) {
      return NextResponse.json({ ok: false, error: 'No APK release published yet.' }, { status: 404 });
    }
    const targetUrl = apkPath.startsWith('http')
      ? apkPath
      : new URL(apkPath, req.nextUrl.origin).toString();
    return NextResponse.redirect(targetUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'APK release manifest not found.' }, { status: 404 });
  }
}
