import * as esbuild from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(OUT_DIR, 'worker.cjs');

await fs.mkdir(OUT_DIR, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(ROOT, 'src', 'index.js')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: OUT_FILE,
  minify: true,
  sourcemap: false,
  external: ['pg-native', 'bufferutil', 'utf-8-validate', 'sharp', 'jimp', 'audio-decode', 'link-preview-js'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  banner: {
    js: '// Bundled WhatsApp OTP Worker for Android Mobile APK\n',
  },
});

const stat = await fs.stat(OUT_FILE);
console.log(`Bundled ${OUT_FILE} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
