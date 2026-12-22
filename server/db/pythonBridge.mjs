import { spawn } from 'node:child_process';
import { isDemoMode } from '../../backend/auth/authService.mjs';
import { PYTHON_SERVICE_PATH, ROOT_DIR } from '../config/constants.mjs';

export function callPythonDb(action, payload = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [PYTHON_SERVICE_PATH], {
      cwd: ROOT_DIR,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      reject(err);
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `Python service exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        if (!parsed.ok) {
          const dbErr = new Error(parsed.error || 'Database operation failed');
          if (parsed.statusCode) {
            dbErr.statusCode = Number(parsed.statusCode);
          }
          reject(dbErr);
          return;
        }
        resolve(parsed);
      } catch (err) {
        reject(new Error(`Invalid JSON from Python service: ${err.message}`));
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
