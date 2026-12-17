import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendEnvPath = path.resolve(__dirname, '../.env');
const rootEnvPath = path.resolve(__dirname, '../../.env');

if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
}
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

function isPlaceholder(value) {
  if (!value) return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('your_') ||
    trimmed.includes('<DB_USER>') ||
    trimmed.includes('<DB_PASSWORD>')
  );
}

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  adminKey: process.env.RESOLVEIQ_ADMIN_KEY || '',

  databaseUrl: isPlaceholder(process.env.DATABASE_URL) ? '' : process.env.DATABASE_URL,
  pgSsl: process.env.PG_SSL === 'true',

  groqApiKey: isPlaceholder(process.env.GROQ_API_KEY) ? '' : process.env.GROQ_API_KEY,
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',

  hindsightApiUrl: process.env.HINDSIGHT_API_URL || 'https://api.hindsight.vectorize.io',
  hindsightApiKey: isPlaceholder(process.env.HINDSIGHT_API_KEY)
    ? ''
    : process.env.HINDSIGHT_API_KEY,
  hindsightBankPrefix: process.env.HINDSIGHT_BANK_PREFIX || 'resolveiq-customer',
};

export function validateStartupConfig() {
  const warnings = [];
  const envFilePresent = fs.existsSync(backendEnvPath) || fs.existsSync(rootEnvPath);

  if (!envFilePresent) {
    warnings.push(
      'No backend/.env file detected. Run SETUP_RESOLVEIQ.bat or copy backend/.env.example to backend/.env.'
    );
  }
  if (!env.databaseUrl) {
    warnings.push(
      'DATABASE_URL is not set in backend/.env; using embedded local PostgreSQL (data/pglite).'
    );
  }
  if (!env.groqApiKey) {
    warnings.push(
      'GROQ_API_KEY is missing in backend/.env. Create a key at https://console.groq.com/keys.'
    );
  }
  if (
    env.hindsightApiUrl.includes('api.hindsight.vectorize.io') &&
    !env.hindsightApiKey
  ) {
    warnings.push(
      'HINDSIGHT_API_KEY is missing for Hindsight Cloud (https://ui.hindsight.vectorize.io).'
    );
  }

  return {
    envFilePresent,
    warnings,
    status: {
      databaseConfigured: true,
      groqConfigured: Boolean(env.groqApiKey),
      hindsightConfigured:
        Boolean(env.hindsightApiUrl) &&
        (!env.hindsightApiUrl.includes('api.hindsight.vectorize.io') ||
          Boolean(env.hindsightApiKey)),
    },
  };
}

export function getPublicIntegrationConfig() {
  return {
    groq: {
      configured: Boolean(env.groqApiKey),
      model: env.groqModel,
    },
    hindsight: {
      baseUrl: env.hindsightApiUrl,
      apiKeyConfigured: Boolean(env.hindsightApiKey),
      bankPrefix: env.hindsightBankPrefix,
    },
    database: {
      configured: true,
      mode: env.databaseUrl ? 'external' : 'embedded',
      ssl: env.pgSsl,
    },
    security: {
      adminKeyEnabled: Boolean(env.adminKey),
    },
  };
}
