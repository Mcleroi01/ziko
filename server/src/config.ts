import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

/** Configuration lue une seule fois au démarrage, depuis les variables d'environnement. */
export interface Config {
  port: number;
  databaseUrl: string;
  databaseSsl: boolean;
  enableFailureSimulation: boolean;
  seedOnStartup: boolean;
  paymentProcessingDelayMs: number;
  adminToken?: string;
}

function readLocalEnv(): NodeJS.ProcessEnv {
  try {
    return parseEnv(readFileSync(resolve(__dirname, '../.env'), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return process.env;
    }
    throw error;
  }
}

function databaseUrlFromFields(env: NodeJS.ProcessEnv): string | undefined {
  const { DB_HOST, DB_PORT = '5432', DB_USERNAME, DB_PASSWORD = '', DB_DATABASE } = env;
  if (!DB_HOST || !DB_USERNAME || !DB_DATABASE) {
    return undefined;
  }

  const host = DB_HOST.includes(':') && !DB_HOST.startsWith('[') ? `[${DB_HOST}]` : DB_HOST;
  const user = encodeURIComponent(DB_USERNAME);
  const password = encodeURIComponent(DB_PASSWORD);
  const database = encodeURIComponent(DB_DATABASE);
  return `postgresql://${user}:${password}@${host}:${DB_PORT}/${database}`;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.argv.includes('--local') ? readLocalEnv() : process.env,
): Config {
  const databaseUrl = env.DATABASE_URL || databaseUrlFromFields(env);
  if (!databaseUrl) {
    throw new Error('Renseigner DATABASE_URL ou DB_HOST, DB_USERNAME et DB_DATABASE (voir server/.env.example)');
  }
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl,
    databaseSsl: env.DATABASE_SSL === 'true',
    enableFailureSimulation: env.ENABLE_FAILURE_SIMULATION === 'true',
    seedOnStartup: env.SEED_PRODUCTS === 'true',
    paymentProcessingDelayMs: Math.max(0, Number(env.PAYMENT_PROCESSING_DELAY_MS ?? 0) || 0),
    adminToken: env.ADMIN_TOKEN?.trim() || undefined,
  };
}
