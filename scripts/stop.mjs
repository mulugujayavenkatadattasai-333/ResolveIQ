import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { LOGS_DIR, logInfo, logWarn, isPidAlive } from './utils.mjs';

const LOG_FILE = 'startup.log';

function stopTrackedProcess(label, pidFilename) {
  const pidPath = path.join(LOGS_DIR, pidFilename);
  if (!fs.existsSync(pidPath)) {
    return false;
  }

  const pid = Number(fs.readFileSync(pidPath, 'utf8').trim());
  if (!Number.isInteger(pid) || pid <= 0) {
    fs.unlinkSync(pidPath);
    return false;
  }

  if (!isPidAlive(pid)) {
    logInfo(LOG_FILE, `${label} (PID ${pid}) is already stopped.`);
    fs.unlinkSync(pidPath);
    return true;
  }

  const res = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
    encoding: 'utf8',
  });
  if (res.status === 0) {
    logInfo(LOG_FILE, `Stopped ResolveIQ ${label} (PID ${pid}).`);
  } else {
    logWarn(LOG_FILE, `Could not terminate ${label} (PID ${pid}): ${(res.stderr || '').trim()}`);
  }

  if (fs.existsSync(pidPath)) {
    fs.unlinkSync(pidPath);
  }
  return true;
}

const stoppedServer = stopTrackedProcess('Server', 'server.pid');
const stoppedFrontend = stopTrackedProcess('Frontend', 'frontend.pid');
const stoppedBackend = stopTrackedProcess('Backend', 'backend.pid');

if (!stoppedServer && !stoppedFrontend && !stoppedBackend) {
  logInfo(LOG_FILE, 'No active ResolveIQ PID files found.');
}
console.log('ResolveIQ stopped cleanly. (PostgreSQL service left running.)');
