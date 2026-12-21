import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const devEnvPath = path.join(rootDir, 'server', '.env.development.local');

if (!fs.existsSync(devEnvPath)) {
  console.error('[dev:local] Missing required file: server/.env.development.local');
  process.exit(1);
}

console.log('[dev:local] Starting Bosque Inn local development stack...');
console.log('[dev:local] Frontend: http://localhost:5173 (VITE_USE_MOCK_API=false)');
console.log('[dev:local] Backend:  http://localhost:3001 (NODE_ENV=development)');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const children = [];
let shuttingDown = false;

function startProcess(name, args, extraEnv) {
  const child = spawn(npmCmd, args, {
    cwd: rootDir,
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
  });

  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      console.log(`[${name}] ${line}`);
    }
  });

  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      console.error(`[${name}] ${line}`);
    }
  });

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`[dev:local] ${name} exited unexpectedly (code=${code}, signal=${signal})`);
      shutdown(code || 1);
    }
  });

  children.push(child);
  return child;
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n[dev:local] Shutting down services...');
  for (const child of children) {
    if (!child.killed && child.pid) {
      if (isWin) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }
  }
  setTimeout(() => process.exit(exitCode), 500);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

startProcess('backend', ['--prefix', 'server', 'run', 'dev'], {
  NODE_ENV: 'development',
  NODE_OPTIONS: [process.env.NODE_OPTIONS, '--use-system-ca'].filter(Boolean).join(' '),
});

startProcess('frontend', ['run', 'dev', '--', '--port', '5173', '--strictPort'], {
  VITE_USE_MOCK_API: 'false',
  VITE_API_BASE_URL: 'http://localhost:3001',
});
