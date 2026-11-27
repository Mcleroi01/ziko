import { once } from 'node:events';
import { createApp } from './app';
import { loadConfig } from './config';
import { createPgDatabase } from './db/pg-database';
import { migrate } from './db/schema';
import { seedDemoProducts } from './db/seed-products';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createPgDatabase(config.databaseUrl, config.databaseSsl);

  try {
    await migrate(db);
    if (config.seedOnStartup) await seedDemoProducts(db);
    const app = createApp(db, {
      enableFailureSimulation: config.enableFailureSimulation,
      paymentProcessingDelayMs: config.paymentProcessingDelayMs,
      adminToken: config.adminToken,
      allowLocalAdmin: process.argv.includes('--local'),
    });
    const server = app.listen(config.port);
    await once(server, 'listening');
    console.log(`API prête sur le port ${config.port}`);

    const shutdown = (): void => {
      server.close(() => {
        void db.close().then(() => process.exit(0));
      });
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (error) {
    await db.close();
    if (error instanceof Error && 'code' in error && error.code === 'EADDRINUSE') {
      throw new Error(`Le port ${config.port} est déjà utilisé. Si Boutique Kin est déjà en cours, ouvrez http://localhost:${config.port}/health.`);
    }
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error('Démarrage impossible :', error);
  process.exit(1);
});
