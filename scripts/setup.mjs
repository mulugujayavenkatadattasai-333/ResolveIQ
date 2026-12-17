import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync, execSync } from 'child_process';
import {
  ROOT_DIR,
  BACKEND_DIR,
  FRONTEND_DIR,
  BACKEND_ENV_PATH,
  BACKEND_ENV_EXAMPLE_PATH,
  appendLog,
  logInfo,
  logWarn,
  logError,
  findPostgresInstallations,
  getPostgresServices,
  parseEnvFile,
  writeEnvMap,
  isPlaceholderValue,
  askQuestion,
  askSecret,
  openUrlInBrowser,
  isPortOpen,
} from './utils.mjs';

const LOG_FILE = 'setup.log';

function runCmd(command, args, cwd = ROOT_DIR) {
  return spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: false,
  });
}

async function stepCheckSystem() {
  logInfo(LOG_FILE, '\n=== [1/7] System & Runtime Verification ===');
  logInfo(LOG_FILE, `OS: ${os.type()} ${os.release()} (${os.arch()})`);
  logInfo(LOG_FILE, `Node.js: ${process.version}`);

  const npmCheck = spawnSync('cmd.exe', ['/c', 'npm.cmd', '-v'], { encoding: 'utf8' });
  if (npmCheck.status !== 0) {
    logError(LOG_FILE, 'npm is not available. Install Node.js LTS from https://nodejs.org/');
    process.exit(1);
  }
  logInfo(LOG_FILE, `npm: ${npmCheck.stdout.trim()}`);
}

async function stepDependencies() {
  logInfo(LOG_FILE, '\n=== [2/7] Project Dependencies ===');

  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    logInfo(LOG_FILE, 'Installing backend npm dependencies...');
    const res = runCmd('cmd.exe', ['/c', 'npm.cmd', 'install'], BACKEND_DIR);
    if (res.status !== 0) {
      logError(LOG_FILE, 'Backend npm install failed.');
      process.exit(1);
    }
  } else {
    logInfo(LOG_FILE, 'Backend dependencies already installed.');
  }

  if (!fs.existsSync(path.join(FRONTEND_DIR, 'node_modules'))) {
    logInfo(LOG_FILE, 'Installing frontend npm dependencies...');
    const res = runCmd('cmd.exe', ['/c', 'npm.cmd', 'install'], FRONTEND_DIR);
    if (res.status !== 0) {
      logError(LOG_FILE, 'Frontend npm install failed.');
      process.exit(1);
    }
  } else {
    logInfo(LOG_FILE, 'Frontend dependencies already installed.');
  }
}

async function stepPostgreSQL() {
  logInfo(LOG_FILE, '\n=== [3/7] PostgreSQL Installation & Service ===');
  let installs = findPostgresInstallations();
  let services = getPostgresServices();

  if (installs.length === 0 && services.length === 0) {
    logWarn(LOG_FILE, 'PostgreSQL is not installed on this machine.');
    console.log('');
    console.log('ResolveIQ can install official PostgreSQL 17 (x64) via Windows winget.');
    console.log('Windows will prompt for Administrator approval (UAC) during installation.');
    const answer = await askQuestion('Install PostgreSQL 17 now via winget? (Y/n): ');

    if (answer.toLowerCase() === 'n') {
      logWarn(LOG_FILE, 'PostgreSQL installation skipped by user.');
      return { installed: false, psqlPath: null };
    }

    const wingetRes = runCmd('winget', [
      'install',
      '--id',
      'PostgreSQL.PostgreSQL.17',
      '--exact',
      '--accept-source-agreements',
      '--accept-package-agreements',
    ]);

    if (wingetRes.status !== 0) {
      logError(
        LOG_FILE,
        'PostgreSQL installation did not complete. You can also install from https://www.postgresql.org/download/windows/ and re-run SETUP_RESOLVEIQ.bat.'
      );
      return { installed: false, psqlPath: null };
    }

    installs = findPostgresInstallations();
    services = getPostgresServices();
  }

  const psqlPath = installs[0]?.psqlPath || null;
  if (installs.length > 0) {
    logInfo(LOG_FILE, `PostgreSQL found: version ${installs[0].version} (${installs[0].binDir})`);
  }

  if (services.length > 0) {
    const svc = services[0];
    logInfo(LOG_FILE, `Windows Service: ${svc.Name} (Status: ${svc.Status})`);
    if (String(svc.Status).toLowerCase() !== 'running') {
      logInfo(LOG_FILE, `Starting PostgreSQL service "${svc.Name}"...`);
      const startRes = spawnSync('net', ['start', svc.Name], { stdio: 'inherit' });
      if (startRes.status !== 0) {
        logWarn(
          LOG_FILE,
          `Could not start "${svc.Name}" without Administrator privileges. Re-run SETUP_RESOLVEIQ.bat as Administrator or start "${svc.Name}" in Services.`
        );
      }
    }
  }

  const pgListening = await isPortOpen(5432);
  logInfo(LOG_FILE, `PostgreSQL port 5432 listening: ${pgListening ? 'Yes' : 'No'}`);

  return { installed: installs.length > 0 || pgListening, psqlPath, pgListening };
}

async function stepDatabaseProvisioning(envObj, pgInfo) {
  logInfo(LOG_FILE, '\n=== [4/7] Database & Role Configuration ===');

  if (!pgInfo.installed || !pgInfo.pgListening) {
    logWarn(LOG_FILE, 'PostgreSQL is not running on port 5432 yet; skipping DB provisioning.');
    return false;
  }

  // Check if existing DATABASE_URL already works
  if (!isPlaceholderValue(envObj.DATABASE_URL)) {
    const testCheck = spawnSync(
      'node',
      ['-e', "import('./backend/database/pool.js').then(async m => { const h = await m.checkDbHealth(); process.exit(h.connected ? 0 : 1); })"],
      { cwd: ROOT_DIR, env: { ...process.env, DATABASE_URL: envObj.DATABASE_URL } }
    );
    if (testCheck.status === 0) {
      logInfo(LOG_FILE, 'Existing DATABASE_URL verified and connected to PostgreSQL.');
      return true;
    }
  }

  if (!pgInfo.psqlPath) {
    logWarn(LOG_FILE, 'psql.exe not found in C:\\Program Files\\PostgreSQL\\*. Cannot auto-create resolveiq database.');
    return false;
  }

  console.log('To create the "resolveiq" database and application role, enter your PostgreSQL');
  console.log('superuser ("postgres") password that was set during PostgreSQL installation:');
  const pgSuperPass = askSecret('PostgreSQL superuser (postgres) password: ');
  if (!pgSuperPass) {
    logWarn(LOG_FILE, 'No PostgreSQL superuser password provided; skipping auto-provisioning.');
    return false;
  }

  const appPassword = crypto.randomBytes(16).toString('hex');
  const appUser = 'resolveiq';
  const appDb = 'resolveiq';

  const roleSql = `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${appUser}') THEN CREATE ROLE ${appUser} WITH LOGIN PASSWORD '${appPassword}'; ELSE ALTER ROLE ${appUser} WITH LOGIN PASSWORD '${appPassword}'; END IF; END $$;`;
  const roleRes = spawnSync(
    pgInfo.psqlPath,
    ['-U', 'postgres', '-h', 'localhost', '-p', '5432', '-c', roleSql],
    { env: { ...process.env, PGPASSWORD: pgSuperPass }, encoding: 'utf8' }
  );

  if (roleRes.status !== 0) {
    logError(LOG_FILE, `Failed to configure database role: ${(roleRes.stderr || '').trim()}`);
    return false;
  }

  const dbCheckRes = spawnSync(
    pgInfo.psqlPath,
    ['-U', 'postgres', '-h', 'localhost', '-p', '5432', '-tAc', `SELECT 1 FROM pg_database WHERE datname='${appDb}'`],
    { env: { ...process.env, PGPASSWORD: pgSuperPass }, encoding: 'utf8' }
  );

  if ((dbCheckRes.stdout || '').trim() !== '1') {
    const createDbRes = spawnSync(
      pgInfo.psqlPath,
      ['-U', 'postgres', '-h', 'localhost', '-p', '5432', '-c', `CREATE DATABASE ${appDb} OWNER ${appUser};`],
      { env: { ...process.env, PGPASSWORD: pgSuperPass }, encoding: 'utf8' }
    );
    if (createDbRes.status !== 0) {
      logError(LOG_FILE, `Failed to create database: ${(createDbRes.stderr || '').trim()}`);
      return false;
    }
  }

  spawnSync(
    pgInfo.psqlPath,
    ['-U', 'postgres', '-h', 'localhost', '-p', '5432', '-d', appDb, '-c', `GRANT ALL PRIVILEGES ON DATABASE ${appDb} TO ${appUser};`],
    { env: { ...process.env, PGPASSWORD: pgSuperPass }, encoding: 'utf8' }
  );

  envObj.DATABASE_URL = `postgresql://${appUser}:${appPassword}@localhost:5432/${appDb}`;
  logInfo(LOG_FILE, 'Created PostgreSQL role "resolveiq" and database "resolveiq" securely.');
  return true;
}

async function stepCredentials(envObj) {
  logInfo(LOG_FILE, '\n=== [5/7] Groq & Hindsight Cloud Credentials ===');

  if (isPlaceholderValue(envObj.GROQ_API_KEY)) {
    console.log('');
    console.log('GROQ_API_KEY is not configured.');
    console.log('1. Opening https://console.groq.com/keys in your browser...');
    console.log('2. Sign in -> click "Create API Key" -> copy the key (starts with gsk_).');
    openUrlInBrowser('https://console.groq.com/keys');
    const groqKey = askSecret('Paste GROQ_API_KEY (or press Enter to configure later): ');
    if (groqKey) {
      envObj.GROQ_API_KEY = groqKey;
      logInfo(LOG_FILE, 'GROQ_API_KEY stored in backend/.env (value masked).');
    } else {
      logWarn(LOG_FILE, 'GROQ_API_KEY left blank; AI responses will remain disabled until configured.');
    }
  } else {
    logInfo(LOG_FILE, 'GROQ_API_KEY is already configured.');
  }

  if (isPlaceholderValue(envObj.HINDSIGHT_API_KEY)) {
    console.log('');
    console.log('HINDSIGHT_API_KEY is not configured.');
    console.log('1. Opening https://ui.hindsight.vectorize.io in your browser...');
    console.log('2. Sign in -> open API Keys -> generate/copy your key (starts with hsk_).');
    openUrlInBrowser('https://ui.hindsight.vectorize.io');
    const hsKey = askSecret('Paste HINDSIGHT_API_KEY (or press Enter to configure later): ');
    if (hsKey) {
      envObj.HINDSIGHT_API_KEY = hsKey;
      if (!envObj.HINDSIGHT_API_URL || envObj.HINDSIGHT_API_URL.includes('localhost')) {
        envObj.HINDSIGHT_API_URL = 'https://api.hindsight.vectorize.io';
      }
      logInfo(LOG_FILE, 'HINDSIGHT_API_KEY stored in backend/.env (value masked).');
    } else {
      logWarn(LOG_FILE, 'HINDSIGHT_API_KEY left blank.');
    }
  } else {
    logInfo(LOG_FILE, 'HINDSIGHT_API_KEY is already configured.');
  }
}

async function stepInitAndSeed(dbReady) {
  logInfo(LOG_FILE, '\n=== [6/7] Database Schema & Sample Data ===');
  if (!dbReady) {
    logWarn(LOG_FILE, 'Database is not ready; skipping schema initialization.');
    return false;
  }

  const initRes = runCmd('node', ['database/init.js'], BACKEND_DIR);
  if (initRes.status !== 0) {
    logError(LOG_FILE, 'Schema initialization failed.');
    return false;
  }

  const seedChoice = await askQuestion('Seed realistic sample data & Hackathon 3-step demo? (Y/n): ');
  if (seedChoice.toLowerCase() !== 'n') {
    runCmd('node', ['database/seed.js'], BACKEND_DIR);
  }
  return true;
}

async function stepVerifyConnections() {
  logInfo(LOG_FILE, '\n=== [7/7] Final Live Connection Verification ===');

  const verifyScript = `
    import('./backend/database/pool.js').then(async ({ checkDbHealth }) => {
      const { checkGroqHealth } = await import('./backend/services/ai/groqService.js');
      const { checkHindsightHealth } = await import('./backend/services/memory/hindsightService.js');
      const [db, groq, hs] = await Promise.all([
        checkDbHealth(),
        checkGroqHealth({ forceRefresh: true }),
        checkHindsightHealth(),
      ]);
      console.log('--- SETUP VERIFICATION REPORT ---');
      console.log('PostgreSQL : ' + (db.connected ? 'Online (' + db.database + ')' : 'Offline (' + db.error + ')'));
      console.log('Groq AI    : ' + (groq.connected ? 'Connected (' + groq.model + ')' : 'Disconnected (' + groq.error + ')'));
      console.log('Hindsight  : ' + (hs.connected ? 'Connected (v' + hs.apiVersion + ')' : 'Disconnected (' + hs.error + ')'));
      process.exit(0);
    });
  `;

  spawnSync('node', ['--input-type=module', '-e', verifyScript], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
}

async function main() {
  appendLog(LOG_FILE, '--- Starting ResolveIQ Automated Setup ---');
  await stepCheckSystem();
  await stepDependencies();

  // Load existing backend/.env or template
  const baseMap = fs.existsSync(BACKEND_ENV_PATH)
    ? parseEnvFile(BACKEND_ENV_PATH)
    : parseEnvFile(BACKEND_ENV_EXAMPLE_PATH);
  const envObj = Object.fromEntries(baseMap.entries());

  const pgInfo = await stepPostgreSQL();
  const dbReady = await stepDatabaseProvisioning(envObj, pgInfo);
  await stepCredentials(envObj);

  writeEnvMap(BACKEND_ENV_PATH, envObj);
  logInfo(LOG_FILE, `Saved configuration to backend/.env.`);

  await stepInitAndSeed(dbReady);
  await stepVerifyConnections();

  console.log('\nSetup finished. Double-click START_RESOLVEIQ.bat anytime to launch ResolveIQ.');
}

main().catch((err) => {
  logError(LOG_FILE, `Setup failed unexpectedly: ${err.message}`);
  process.exit(1);
});

