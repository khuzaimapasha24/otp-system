import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WORKER_DIR = path.join(ROOT, 'whatsapp-worker');
const WEB_DIR = path.join(ROOT, 'web');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

let shuttingDown = false;
const children = [];

function startProcess(label, command, args, cwd) {
  const proc = spawn(command, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin && command.endsWith('.cmd'),
  });

  const prefix = `[${label}]`;
  const pipeLines = (stream, target) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        target.write(`${prefix} ${line}\n`);
      }
    });
    stream.on('end', () => {
      if (buffer) target.write(`${prefix} ${buffer}\n`);
    });
  };

  pipeLines(proc.stdout, process.stdout);
  pipeLines(proc.stderr, process.stderr);

  proc.on('exit', (code) => {
    if (!shuttingDown) {
      console.log(`${prefix} exited with code ${code ?? 0}`);
    }
  });

  children.push(proc);
  return proc;
}

console.log('Starting WhatsApp OTP System...');
console.log('  - WhatsApp Worker: http://localhost:4000');
console.log('  - Web Dashboard:   http://localhost:3000\n');

startProcess('WORKER', 'node', ['src/index.js'], WORKER_DIR);
startProcess('WEB', npmCmd, ['run', 'dev'], WEB_DIR);

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\nShutting down WhatsApp Worker and Web Dashboard...');
  for (const proc of children) {
    if (proc.pid && !proc.killed) {
      if (isWin) {
        spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        proc.kill('SIGTERM');
      }
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
