import fs from 'fs';
import path from 'path';
import net from 'net';
import readline from 'readline';
import { spawnSync, execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
export const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
export const LOGS_DIR = path.join(ROOT_DIR, 'logs');
export const BACKEND_ENV_PATH = path.join(BACKEND_DIR, '.env');
export const BACKEND_ENV_EXAMPLE_PATH = path.join(BACKEND_DIR, '.env.example');

export function ensureLogsDir() {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

export function appendLog(filename, message) {
  ensureLogsDir();
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(path.join(LOGS_DIR, filename), line, 'utf8');
}

export function logInfo(logFile, message) {
  console.log(message);
  appendLog(logFile, message);
}

export function logWarn(logFile, message) {
  console.warn(`[WARN] ${message}`);
  appendLog(logFile, `WARN: ${message}`);
}

export function logError(logFile, message) {
  console.error(`[ERROR] ${message}`);
  appendLog(logFile, `ERROR: ${message}`);
}

function checkSingleHostPort(port, host, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (result) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(result);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

export async function isPortOpen(port, host = null, timeoutMs = 1000) {
  if (host) {
    return checkSingleHostPort(port, host, timeoutMs);
  }
  const [v4, v6] = await Promise.all([
    checkSingleHostPort(port, '127.0.0.1', timeoutMs),
    checkSingleHostPort(port, '::1', timeoutMs),
  ]);
  return v4 || v6;
}

export function findPortOwnerPid(port) {
  try {
    const out = execSync(
      `powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess)"`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    const pid = Number(out);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

export function isPidAlive(pid) {
  if (!pid || !Number.isInteger(Number(pid))) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

export function findPostgresInstallations() {
  const baseDir = 'C:\\Program Files\\PostgreSQL';
  if (!fs.existsSync(baseDir)) return [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  return entries
    .filter((d) => d.isDirectory())
    .map((d) => ({
      version: d.name,
      binDir: path.join(baseDir, d.name, 'bin'),
      psqlPath: path.join(baseDir, d.name, 'bin', 'psql.exe'),
    }))
    .filter((item) => fs.existsSync(item.psqlPath))
    .sort((a, b) => Number(b.version) - Number(a.version));
}

export function getPostgresServices() {
  try {
    const out = execSync(
      `powershell -NoProfile -Command "Get-Service -Name '*postgres*' -ErrorAction SilentlyContinue | Select-Object Name, Status | ConvertTo-Json -Compress"`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    if (!out) return [];
    const parsed = JSON.parse(out);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export function parseEnvFile(filePath) {
  const map = new Map();
  if (!fs.existsSync(filePath)) return map;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    map.set(key, val);
  }
  return map;
}

export function writeEnvMap(filePath, values) {
  if (fs.existsSync(filePath)) {
    const backupPath = `${filePath}.backup.${Date.now()}`;
    fs.copyFileSync(filePath, backupPath);
  }

  const lines = [
    '# ResolveIQ Backend Configuration (auto-managed by SETUP_RESOLVEIQ.bat)',
    '# NEVER commit this file to source control.',
    '',
    `PORT=${values.PORT || '5000'}`,
    `NODE_ENV=${values.NODE_ENV || 'development'}`,
    `FRONTEND_URL=${values.FRONTEND_URL || 'http://localhost:5173'}`,
    '',
    '# PostgreSQL',
    `DATABASE_URL=${values.DATABASE_URL || ''}`,
    `PG_SSL=${values.PG_SSL || 'false'}`,
    '',
    '# Groq AI',
    `GROQ_API_KEY=${values.GROQ_API_KEY || ''}`,
    `GROQ_MODEL=${values.GROQ_MODEL || 'llama-3.3-70b-versatile'}`,
    '',
    '# Hindsight Cloud / Server',
    `HINDSIGHT_API_URL=${values.HINDSIGHT_API_URL || 'https://api.hindsight.vectorize.io'}`,
    `HINDSIGHT_API_KEY=${values.HINDSIGHT_API_KEY || ''}`,
    `HINDSIGHT_BANK_PREFIX=${values.HINDSIGHT_BANK_PREFIX || 'resolveiq-customer'}`,
    '',
  ];

  fs.writeFileSync(filePath, lines.join('\r\n'), 'utf8');
}

export function isPlaceholderValue(val) {
  if (!val) return true;
  const s = String(val).trim();
  return !s || s.startsWith('your_') || s.includes('<DB_USER>') || s.includes('<DB_PASSWORD>');
}

export function askQuestion(promptText) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(promptText, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

export function askSecret(promptText) {
  // Uses PowerShell Read-Host -AsSecureString so keys/passwords are masked in terminal
  process.stdout.write(promptText);
  const res = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      '$s = Read-Host -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))',
    ],
    { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' }
  );
  return (res.stdout || '').trim();
}

export function openUrlInBrowser(url) {
  spawnSync('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore' });
}

export async function waitForHttp(url, { timeoutMs = 45000, intervalMs = 1000, acceptStatuses = [200, 503] } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (acceptStatuses.includes(res.status)) {
        const body = await res.text().catch(() => '');
        return { ok: true, status: res.status, body };
      }
    } catch {
      // Retry until deadline
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return { ok: false };
}
