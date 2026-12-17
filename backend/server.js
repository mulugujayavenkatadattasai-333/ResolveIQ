import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { env, validateStartupConfig } from './config/env.js';
import { ensureSchema } from './database/init.js';
import { query, waitForDatabase } from './database/pool.js';
import { seedSampleData } from './database/seed.js';
import apiRoutes from './routes/apiRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const logsDir = path.resolve(__dirname, '../logs');
const frontendDistDir = path.resolve(__dirname, '../frontend/dist');
const frontendIndexPath = path.join(frontendDistDir, 'index.html');

function appendRuntimeLog(line) {
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    const entry = `[${new Date().toISOString()}] ${line}\n`;
    fs.appendFileSync(path.join(logsDir, 'backend-runtime.log'), entry, 'utf8');
  } catch {
    // Non-fatal if log file cannot be written
  }
}

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);
const allowedOrigins = [
  env.frontendUrl,
  `http://localhost:${env.port}`,
  `http://127.0.0.1:${env.port}`,
  process.env.RENDER_EXTERNAL_URL,
].filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

// Backend REST API
app.use('/api', apiRoutes);
app.use('/api/*', notFoundHandler);

// Unified Frontend Serving (serves built React app on the exact same localhost port)
if (fs.existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res) => {
    res.sendFile(frontendIndexPath);
  });
} else {
  app.get('/', (req, res) => {
    res.json({
      service: 'ResolveIQ API',
      version: '1.0.0',
      health: '/api/health',
      note: 'Frontend build (frontend/dist) not found. Run npm run build in frontend/ or run START_RESOLVEIQ.bat.',
    });
  });
  app.use(notFoundHandler);
}

app.use(errorHandler);

async function bootstrap() {
  const configCheck = validateStartupConfig();
  for (const warn of configCheck.warnings) {
    console.warn(`[ResolveIQ Config] ${warn}`);
    appendRuntimeLog(`CONFIG WARNING: ${warn}`);
  }

  const dbHealth = await waitForDatabase(3, 1500);
  if (dbHealth.connected) {
    try {
      await ensureSchema();
      const msg = `PostgreSQL connected (${dbHealth.database}) & schema verified.`;
      console.log(`[ResolveIQ] ${msg}`);
      appendRuntimeLog(msg);

      const countRes = await query('SELECT COUNT(*)::int AS cnt FROM customers');
      if ((countRes.rows[0]?.cnt || 0) === 0) {
        const seedRes = await seedSampleData({ resetSample: false });
        if (seedRes.seeded) {
          const seedMsg = `Auto-seeded sample workspace (${seedRes.customersCreated} customers & demo tickets).`;
          console.log(`[ResolveIQ] ${seedMsg}`);
          appendRuntimeLog(seedMsg);
        }
      }
    } catch (err) {
      const msg = `Failed to verify PostgreSQL schema: ${err.message}`;
      console.error(`[ResolveIQ] ${msg}`);
      appendRuntimeLog(`ERROR: ${msg}`);
    }
  } else {
    const msg = `PostgreSQL not reachable yet (${dbHealth.error}). Server started in degraded mode (503 on DB routes).`;
    console.warn(`[ResolveIQ] ${msg}`);
    appendRuntimeLog(msg);
  }

  const server = app.listen(env.port, () => {
    const msg = `ResolveIQ unified server listening on http://localhost:${env.port}`;
    console.log(`[ResolveIQ] ${msg}`);
    appendRuntimeLog(msg);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      const msg = `Port ${env.port} is already in use. Run STOP_RESOLVEIQ.bat or update PORT in backend/.env.`;
      console.error(`[ResolveIQ] ${msg}`);
      appendRuntimeLog(`FATAL: ${msg}`);
      process.exit(1);
    }
    throw err;
  });
}

bootstrap();
