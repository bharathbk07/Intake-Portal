import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import { metricsRegistry } from '../../packages/telemetry/index.mjs';
import { PYTHON_SERVICE_PATH, ROOT_DIR } from '../config/constants.mjs';

const DEFAULT_TIMEOUT_MS = 30000;
const MAX_BUFFER_BYTES = 10 * 1024 * 1024; // 10 MB bounded stdout/stderr cap

export function callPythonDb(action, payload = {}, options = {}) {
  const startMs = performance.now();
  const timeoutMs = Math.min(
    60000,
    Math.max(2000, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS),
  );

  return new Promise((resolve, reject) => {
    const child = spawn('python3', [PYTHON_SERVICE_PATH], {
      cwd: ROOT_DIR,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let settled = false;

    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const durationMs = Math.round((performance.now() - startMs) * 100) / 100;
      metricsRegistry.recordDbBridgeCall(action, durationMs, fn === resolve);
      fn(arg);
    };

    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore kill error
      }
      finish(reject, new Error(`Python DB action '${action}' timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_BUFFER_BYTES) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        finish(reject, new Error(`Python DB action '${action}' exceeded output size limit.`));
        return;
      }
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 16384) {
        stderr += chunk.toString();
      }
    });

    child.on('error', (err) => {
      finish(reject, err);
    });

    child.on('close', (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(reject, new Error(stderr || `Python service exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        if (!parsed.ok) {
          const dbErr = new Error(parsed.error || 'Database operation failed');
          if (parsed.statusCode) {
            dbErr.statusCode = Number(parsed.statusCode);
          }
          finish(reject, dbErr);
          return;
        }
        finish(resolve, parsed);
      } catch (err) {
        finish(reject, new Error(`Invalid JSON from Python service: ${err.message}`));
      }
    });

    child.stdin.write(JSON.stringify({ action, payload }));
    child.stdin.end();
  });
}

export function stateScope(user) {
  return {
    demoMode: isDemoMode(),
    viewerId: user?.id || null,
    viewerRole: user?.role || null,
  };
}
