import { checkDbHealth } from '../database/pool.js';
import { checkHindsightHealth } from '../services/memory/hindsightService.js';
import { checkGroqHealth } from '../services/ai/groqService.js';
import { getPublicIntegrationConfig, validateStartupConfig } from '../config/env.js';

export async function getHealth(req, res) {
  const forceRefresh = req.query.refresh === 'true';
  const [db, hindsight, groq] = await Promise.all([
    checkDbHealth(),
    checkHindsightHealth(),
    checkGroqHealth({ forceRefresh }),
  ]);
  const config = getPublicIntegrationConfig();
  const startupConfig = validateStartupConfig();

  const overallHealthy = db.connected;
  res.status(overallHealthy ? 200 : 503).json({
    status: overallHealthy ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    services: {
      postgres: db,
      hindsight,
      groq,
    },
    config,
    startupWarnings: startupConfig.warnings,
  });
}

export async function getDatabaseHealth(req, res) {
  const db = await checkDbHealth();
  res.status(db.connected ? 200 : 503).json({
    service: 'postgres',
    status: db.connected ? 'Online' : 'Offline',
    ...db,
  });
}

export async function getGroqHealth(req, res) {
  const forceRefresh = req.query.refresh === 'true';
  const groq = await checkGroqHealth({ forceRefresh });
  res.status(groq.connected ? 200 : 503).json({
    service: 'groq',
    status: groq.connected ? 'Connected' : 'Disconnected',
    ...groq,
  });
}

export async function getHindsightHealth(req, res) {
  const hindsight = await checkHindsightHealth();
  res.status(hindsight.connected ? 200 : 503).json({
    service: 'hindsight',
    status: hindsight.connected ? 'Connected' : 'Disconnected',
    ...hindsight,
  });
}
