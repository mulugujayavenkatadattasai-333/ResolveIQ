import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { env } from '../config/env.js';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const isEmbeddedDatabase = !env.databaseUrl && !process.env.RENDER;

let pgliteInstance = null;
let pgliteQueue = Promise.resolve();

function getEmbeddedDb() {
  if (!isEmbeddedDatabase) {
    const err = new Error(
      'DATABASE_URL is not configured. Attach a PostgreSQL database and set DATABASE_URL in Render Environment Variables.'
    );
    err.code = 'DB_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }
  if (!pgliteInstance) {
    const dataDir = path.resolve(__dirname, '../../data/pglite');
    fs.mkdirSync(dataDir, { recursive: true });
    pgliteInstance = new PGlite(dataDir);
  }
  return pgliteInstance;
}

function enqueueEmbedded(fn) {
  const run = pgliteQueue.then(() => fn());
  pgliteQueue = run.catch(() => {});
  return run;
}

function normalizeParams(params = []) {
  return params.map((value) => (value === undefined ? null : value));
}

export const pool = env.databaseUrl
  ? new Pool({
      connectionString: env.databaseUrl,
      ssl: env.pgSsl ? { rejectUnauthorized: false } : false,
      max: 15,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 4000,
    })
  : null;

if (pool) {
  pool.on('error', (err) => {
    console.error('[PostgreSQL] Unexpected idle client error:', err.message);
  });
}

export async function execScript(sql) {
  if (pool) {
    return pool.query(sql);
  }
  const db = getEmbeddedDb();
  const sanitized = sql.replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;\s*/gi, '');
  return enqueueEmbedded(() => db.exec(sanitized));
}

export async function query(text, params = []) {
  const safeParams = normalizeParams(params);
  if (pool) {
    return pool.query(text, safeParams);
  }
  const db = getEmbeddedDb();
  return enqueueEmbedded(() => db.query(text, safeParams));
}

export async function withTransaction(callback) {
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const db = getEmbeddedDb();
  return enqueueEmbedded(() =>
    db.transaction(async (tx) => {
      const txClient = {
        query: (text, params = []) => tx.query(text, normalizeParams(params)),
      };
      return callback(txClient);
    })
  );
}

export async function checkDbHealth() {
  if (!pool && !isEmbeddedDatabase) {
    return {
      connected: false,
      configured: false,
      embedded: false,
      error: 'DATABASE_URL is not configured in Render Environment Variables.',
      code: 'DB_NOT_CONFIGURED',
    };
  }
  try {
    const start = Date.now();
    const res = await query('SELECT NOW() AS server_time, current_database() AS database_name');
    return {
      connected: true,
      configured: true,
      embedded: isEmbeddedDatabase,
      latencyMs: Date.now() - start,
      database: isEmbeddedDatabase
        ? 'resolveiq (embedded PostgreSQL)'
        : res.rows[0]?.database_name,
      serverTime: res.rows[0]?.server_time,
    };
  } catch (err) {
    return {
      connected: false,
      configured: true,
      embedded: isEmbeddedDatabase,
      error: err.message || 'Unable to connect to PostgreSQL',
      code: err.code || 'DB_UNAVAILABLE',
    };
  }
}

export async function waitForDatabase(retries = 5, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const health = await checkDbHealth();
    if (health.connected) return health;
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return checkDbHealth();
}
