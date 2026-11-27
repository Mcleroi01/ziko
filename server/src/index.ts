import { createApp } from './app';
import { loadConfig } from './config';
import { createPgDatabase } from './db/pg-database';
import { migrate } from './db/schema';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createPgDatabase(config.databaseUrl, config.databaseSsl);
  await migrate(db);

  const app = createApp(db, { enableFailureSimulation: config.enableFailureSimulation });
  const server = app.listen(config.port, () => {
    console.log(`API prête sur le port ${config.port}`);
  });

  const shutdown = (): void => {
    server.close(() => {
      void db.close().then(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error: unknown) => {
  console.error('Démarrage impossible :', error);
  process.exit(1);
});
