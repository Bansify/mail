/**
 * =============================================================================
 * COMBINED DEV PREVIEW LAUNCHER (`npm run dev`)
 * =============================================================================
 * Starts the local D1 preview API (`tools/dev-server.mjs` on :8787) and the
 * Vite frontend (:3000) together, and shuts both down cleanly on exit.
 * =============================================================================
 */

import { spawn } from 'node:child_process';
import process from 'node:process';

const API_PORT = Number(process.env.PREVIEW_API_PORT || 8787);
const HEALTH_URL = `http://127.0.0.1:${API_PORT}/api/health`;

const api = spawn(process.execPath, ['--import', 'tsx', 'tools/dev-server.mjs'], {
  stdio: 'inherit',
  env: process.env,
});

let vite = null;
let exiting = false;

function shutdown(code = 0) {
  if (exiting) return;
  exiting = true;
  if (vite && !vite.killed) vite.kill('SIGTERM');
  if (!api.killed) api.kill('SIGTERM');
  setTimeout(() => process.exit(code), 150).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

api.on('exit', (code) => {
  if (!exiting) shutdown(code ?? 1);
});

async function waitForApi(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(HEALTH_URL);
      if (res.ok) return;
    } catch {
      // API is still booting.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}

await waitForApi();

if (!exiting) {
  const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  vite = spawn(viteBin, ['vite', '--port=3000', '--host=0.0.0.0'], {
    stdio: 'inherit',
    env: process.env,
  });
  vite.on('exit', (code) => shutdown(code ?? 0));
}
