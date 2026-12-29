import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

import { initSchema, triggerAutomatedBackup, closeDbPersistence } from '../db/database.js';
import { logger } from '../utils/logger.js';

async function main() {
  initSchema();
  const result = await triggerAutomatedBackup('cli');
  logger.info('Backup completed', result);
  await closeDbPersistence();
}

main().catch((err) => {
  console.error('Backup script failed:', err);
  process.exit(1);
});
