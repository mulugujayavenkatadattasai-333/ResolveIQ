import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { execScript } from './pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function ensureSchema() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');
  await execScript(sql);
}

// Run standalone if invoked via `npm run db:init`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  ensureSchema()
    .then(() => {
      console.log('[DB Init] ResolveIQ PostgreSQL schema applied successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[DB Init] Failed to apply schema:', err.message);
      process.exit(1);
    });
}
