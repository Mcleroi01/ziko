import { loadConfig } from '../config';
import { createPgDatabase } from './pg-database';
import { migrate } from './schema';
import { seedDemoProducts } from './seed-products';

async function seed(): Promise<void> {
  const config = loadConfig();
  const db = createPgDatabase(config.databaseUrl, config.databaseSsl);
  try {
    await migrate(db);
    await seedDemoProducts(db);
  } finally {
    await db.close();
  }
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
