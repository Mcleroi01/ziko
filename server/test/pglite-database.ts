import { PGlite } from '@electric-sql/pglite';
import type { Database, Queryable, QueryResult } from '../src/db/database';
import { migrate } from '../src/db/schema';

/** Vrai PostgreSQL (WebAssembly, en mémoire) pour les tests : aucun serveur à installer. */
export async function createTestDatabase(): Promise<Database> {
  const pg = await PGlite.create();

  const wrap = (q: { query: PGlite['query'] }): Queryable => ({
    async query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
      const result = await q.query<T>(sql, params as unknown[] | undefined);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
  });

  const db: Database = {
    ...wrap(pg),
    async exec(sql) {
      await pg.exec(sql);
    },
    async transaction(fn) {
      return pg.transaction((tx) => fn(wrap(tx)));
    },
    async close() {
      await pg.close();
    },
  };
  await migrate(db);
  return db;
}
