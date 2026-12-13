import { readFile } from "node:fs/promises";
import pg from "pg";
import "dotenv/config";

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  options: "-c timezone=UTC",
});

pool.on("error", (error) => {
  console.error("Erreur PostgreSQL sur une connexion inactive", error);
});

export async function checkDatabaseConnection(): Promise<boolean> {
  await pool.query("SELECT 1");
  return true;
}

export async function initializeDatabase(): Promise<void> {
  const sql = await readFile(new URL("../../sql/init.sql", import.meta.url), "utf8");
  await transaction(async (client) => {
    // Serialize schema creation when multiple backend instances start together.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('m1inrc1:init.sql'))");
    await client.query(sql);
  });
}

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discard = true;
      console.error("Échec du rollback PostgreSQL", rollbackError);
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
