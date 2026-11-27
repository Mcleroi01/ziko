/** Configuration lue une seule fois au démarrage, depuis les variables d'environnement. */
export interface Config {
  port: number;
  databaseUrl: string;
  databaseSsl: boolean;
  enableFailureSimulation: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL est obligatoire (voir server/.env.example)');
  }
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl,
    databaseSsl: env.DATABASE_SSL === 'true',
    enableFailureSimulation: env.ENABLE_FAILURE_SIMULATION === 'true',
  };
}
