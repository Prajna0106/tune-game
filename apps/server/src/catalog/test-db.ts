import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { createPool } from './postgres';

export const testDatabaseUrl = process.env.TEST_DATABASE_URL || undefined;
if (!testDatabaseUrl) console.warn('skipping Postgres tests: TEST_DATABASE_URL is not set');

/** An empty schema of its own, so test files that run at the same time do not meet. */
export async function createTestSchema(): Promise<{ pool: pg.Pool; drop(): Promise<void> }> {
  if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is not set');
  const schema = `test_${randomBytes(6).toString('hex')}`;
  const pool = createPool(testDatabaseUrl, `-c search_path=${schema}`);
  await pool.query(`CREATE SCHEMA ${schema}`);
  return {
    pool,
    async drop() {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    },
  };
}
