import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const manifestPath = path.join(process.cwd(), 'public', 'updates', 'manifest.json');

  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(raw);

    const workerPath = manifest.workerPath || '/updates/worker.cjs';
    const rawWorkerUrl = workerPath.startsWith('http') ? workerPath : `${origin}${workerPath}`;
    const shaTag = String(manifest.workerSha256 || '').slice(0, 12);
    const workerUrl =
      shaTag && !rawWorkerUrl.includes('?') ? `${rawWorkerUrl}?v=${shaTag}` : rawWorkerUrl;
    const apkUrl = manifest.apkUrl
      ? manifest.apkUrl.startsWith('http')
        ? manifest.apkUrl
        : `${origin}${manifest.apkUrl}`
      : null;

    return NextResponse.json(
      {
        ok: true,
        workerVersion: String(manifest.workerVersion || '1.0.0'),
        workerSha256: String(manifest.workerSha256 || ''),
        workerUrl,
        apkVersionCode: Number(manifest.apkVersionCode || 1),
        apkVersionName: String(manifest.apkVersionName || '1.0.0'),
        apkUrl,
        releaseNotes: String(manifest.releaseNotes || ''),
        updatedAt: manifest.updatedAt || new Date().toISOString(),
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: 'No update manifest published yet.' },
      { status: 404 }
    );
  }
}
