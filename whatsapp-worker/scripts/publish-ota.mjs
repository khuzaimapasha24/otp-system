import * as esbuild from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(WORKER_ROOT, '..');
const DIST_FILE = path.join(WORKER_ROOT, 'dist', 'worker.cjs');
const WEB_UPDATES_DIR = path.join(REPO_ROOT, 'web', 'public', 'updates');
const APK_ASSETS_FILE = path.join(REPO_ROOT, 'mobile-worker-apk', 'app', 'src', 'main', 'assets', 'worker.cjs');

await fs.mkdir(path.dirname(DIST_FILE), { recursive: true });
await fs.mkdir(WEB_UPDATES_DIR, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(WORKER_ROOT, 'src', 'index.js')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: DIST_FILE,
  minify: true,
  sourcemap: false,
  external: ['pg-native', 'bufferutil', 'utf-8-validate', 'sharp', 'jimp', 'audio-decode', 'link-preview-js'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  banner: {
    js: '// Bundled WhatsApp OTP Worker (OTA-enabled)\n',
  },
});

const buf = await fs.readFile(DIST_FILE);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

// Copy to Vercel public/updates/worker.cjs AND APK assets/worker.cjs
await fs.copyFile(DIST_FILE, path.join(WEB_UPDATES_DIR, 'worker.cjs'));
await fs.mkdir(path.dirname(APK_ASSETS_FILE), { recursive: true });
await fs.copyFile(DIST_FILE, APK_ASSETS_FILE);

const manifestPath = path.join(WEB_UPDATES_DIR, 'manifest.json');
let prev = {};
try {
  prev = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
} catch {
  // first publish
}

const pkg = JSON.parse(await fs.readFile(path.join(WORKER_ROOT, 'package.json'), 'utf8'));
const workerVersion = `${pkg.version}-${sha256.slice(0, 8)}`;

const manifest = {
  workerVersion,
  workerSha256: sha256,
  workerPath: '/updates/worker.cjs',
  apkVersionCode: Number(process.env.APK_VERSION_CODE || prev.apkVersionCode || 2),
  apkVersionName: String(process.env.APK_VERSION_NAME || prev.apkVersionName || '1.1.0'),
  apkUrl: process.env.APK_DOWNLOAD_URL || prev.apkUrl || null,
  releaseNotes:
    process.env.RELEASE_NOTES ||
    'Background swipe-close survival + silent OTA worker auto-updates + persistent OTP stats.',
  updatedAt: new Date().toISOString(),
};

await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`Published OTA bundle (${(buf.length / (1024 * 1024)).toFixed(2)} MB)`);
console.log(`workerVersion: ${manifest.workerVersion}`);
console.log(`workerSha256:  ${manifest.workerSha256}`);
