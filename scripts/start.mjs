import fs from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import {
  BACKEND_DIR,
  FRONTEND_DIR,
  LOGS_DIR,
  BACKEND_ENV_PATH,
  appendLog,
  ensureLogsDir,
  logInfo,
  logWarn,
  logError,
  isPortOpen,
  findPortOwnerPid,
  isPidAlive,
  getPostgresServices,
  parseEnvFile,
  isPlaceholderValue,
  waitForHttp,
  openUrlInBrowser,
} from './utils.mjs';

const LOG_FILE = 'startup.log';
const SERVER_PID_FILE = path.join(LOGS_DIR, 'server.pid');

function readPidFile(pidFile) {
  if (!fs.existsSync(pidFile)) return null;
  const val = Number(fs.readFileSync(pidFile, 'utf8').trim());
  return Number.isInteger(val) && val > 0 ? val : null;
}

async function ensureDependenciesAndBuild() {
  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    logInfo(LOG_FILE, 'Installing missing backend dependencies...');
    const res = spawnSync('cmd.exe', ['/c', 'npm.cmd', 'install'], {
      cwd: BACKEND_DIR,
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      throw new Error('Failed to install backend dependencies.');
    }
  }

  if (!fs.existsSync(path.join(FRONTEND_DIR, 'node_modules'))) {
    logInfo(LOG_FILE, 'Installing missing frontend dependencies...');
    const res = spawnSync('cmd.exe', ['/c', 'npm.cmd', 'install'], {
      cwd: FRONTEND_DIR,
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      throw new Error('Failed to install frontend dependencies.');
    }
  }

  const distIndex = path.join(FRONTEND_DIR, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    logInfo(LOG_FILE, 'Building ResolveIQ frontend bundle for unified localhost serving...');
    const buildRes = spawnSync('cmd.exe', ['/c', 'npm.cmd', 'run', 'build'], {
      cwd: FRONTEND_DIR,
      stdio: 'inherit',
    });
    if (buildRes.status !== 0) {
      throw new Error('Failed to build frontend bundle.');
    }
  }
}

async function ensurePostgreSQLRunning() {
  const services = getPostgresServices();
  if (services.length > 0) {
    const svc = services[0];
    if (String(svc.Status).toLowerCase() !== 'running') {
      logInfo(LOG_FILE, `Starting PostgreSQL service (${svc.Name})...`);
      const res = spawnSync('net', ['start', svc.Name], { stdio: 'inherit' });
      if (res.status !== 0) {
        logWarn(
          LOG_FILE,
          `Could not auto-start ${svc.Name} (Administrator permission may be required).`
        );
      }
    }
  }

  const pgUp = await isPortOpen(5432);
  const envMap = parseEnvFile(BACKEND_ENV_PATH);
  const hasExternalDbUrl = !isPlaceholderValue(envMap.get('DATABASE_URL'));

  if (pgUp && hasExternalDbUrl) {
    logInfo(LOG_FILE, 'PostgreSQL is listening on port 5432. Verifying schema...');
    const initRes = spawnSync('node', ['database/init.js'], {
      cwd: BACKEND_DIR,
      encoding: 'utf8',
    });
    if (initRes.status === 0) {
      logInfo(LOG_FILE, 'Database schema verified.');
    } else {
      logWarn(LOG_FILE, `Schema check warning: ${(initRes.stderr || '').trim()}`);
    }
  } else if (!hasExternalDbUrl) {
    logInfo(LOG_FILE, 'No external DATABASE_URL configured; using embedded local PostgreSQL (data/pglite).');
  } else {
    logWarn(
      LOG_FILE,
      'PostgreSQL is not reachable on port 5432. Server will start in degraded mode until PostgreSQL is started.'
    );
  }
}

async function startUnifiedServer(port) {
  const existingPid = readPidFile(SERVER_PID_FILE);
  const portBusy = await isPortOpen(port);

  if (portBusy) {
    if (existingPid && isPidAlive(existingPid)) {
      logInfo(LOG_FILE, `ResolveIQ is already running (PID ${existingPid}) at http://localhost:${port}.`);
      return;
    }
    const owner = findPortOwnerPid(port);
    throw new Error(
      `Port ${port} is already occupied by another process (PID ${owner ?? 'unknown'}). Run STOP_RESOLVEIQ.bat or free port ${port}.`
    );
  }

  const outFd = fs.openSync(path.join(LOGS_DIR, 'backend.log'), 'a');
  const child = spawn('node', ['server.js'], {
    cwd: BACKEND_DIR,
    detached: true,
    stdio: ['ignore', outFd, outFd],
    windowsHide: true,
  });
  child.unref();
  fs.writeFileSync(SERVER_PID_FILE, String(child.pid), 'utf8');
  logInfo(LOG_FILE, `Started ResolveIQ unified server (PID ${child.pid}) on http://localhost:${port}.`);

  const healthWait = await waitForHttp(`http://localhost:${port}/api/health`, {
    timeoutMs: 30000,
    intervalMs: 800,
    acceptStatuses: [200, 503],
  });

  if (!healthWait.ok) {
    throw new Error(
      `ResolveIQ server did not respond at http://localhost:${port}/api/health. Check logs/backend.log.`
    );
  }

  try {
    const parsed = JSON.parse(healthWait.body);
    logInfo(
      LOG_FILE,
      `Health Check -> PostgreSQL: ${parsed.services?.postgres?.connected ? 'Online' : 'Offline'} | Groq: ${parsed.services?.groq?.connected ? 'Connected' : 'Disconnected'} | Hindsight: ${parsed.services?.hindsight?.connected ? 'Connected' : 'Disconnected'}`
    );
  } catch {
    logInfo(LOG_FILE, `Server responded with HTTP ${healthWait.status}.`);
  }
}

async function main() {
  ensureLogsDir();
  appendLog(LOG_FILE, '--- START_RESOLVEIQ invoked ---');

  if (!fs.existsSync(BACKEND_ENV_PATH)) {
    logWarn(LOG_FILE, 'backend/.env not found. Run SETUP_RESOLVEIQ.bat to configure PostgreSQL, Groq, and Hindsight.');
  } else {
    const envMap = parseEnvFile(BACKEND_ENV_PATH);
    if (isPlaceholderValue(envMap.get('GROQ_API_KEY'))) {
      logWarn(LOG_FILE, 'GROQ_API_KEY is missing in backend/.env.');
    }
    if (isPlaceholderValue(envMap.get('HINDSIGHT_API_KEY'))) {
      logWarn(LOG_FILE, 'HINDSIGHT_API_KEY is missing in backend/.env.');
    }
  }

  const envMap = parseEnvFile(BACKEND_ENV_PATH);
  const port = Number(envMap.get('PORT') || 5000);
  const appUrl = `http://localhost:${port}`;

  await ensureDependenciesAndBuild();
  await ensurePostgreSQLRunning();
  await startUnifiedServer(port);

  if (process.env.RESOLVEIQ_NO_BROWSER !== '1') {
    logInfo(LOG_FILE, `Opening ResolveIQ at ${appUrl} ...`);
    openUrlInBrowser(appUrl);
  }
  logInfo(LOG_FILE, `ResolveIQ is ready at ${appUrl}`);
}

main().catch((err) => {
  logError(LOG_FILE, err.message);
  process.exit(1);
});
