import path from "path";
import { Pool } from "pg";

export type Row = Record<string, any>;

export interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(action: (tx: Pick<Db, "query">) => Promise<T>): Promise<T>;
}

/** Safe to run at every start. Tokens are only ever stored hashed. */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    display_name text NOT NULL,
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  )`,
  // Browsers that have signed in to an account before; see sessions.ts
  `CREATE TABLE IF NOT EXISTS devices (
    token_hash text NOT NULL,
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (token_hash, user_id)
  )`,
  // The world is kept as the JSON text it arrived as; the server never looks inside it
  `CREATE TABLE IF NOT EXISTS worlds (
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    id uuid NOT NULL,
    name text NOT NULL,
    updated_at text NOT NULL,
    data text NOT NULL,
    PRIMARY KEY (user_id, id)
  )`,
];

export async function migrate(db: Db): Promise<void> {
  for (const statement of SCHEMA) await db.query(statement);
}

/** Postgres if it's configured, a local file in development, or null for no accounts. */
export async function openDatabase(env = process.env): Promise<Db | null> {
  if (env.DB_HOST) return postgres(env);
  if (env.DEV_DATABASE_DIR) return devDatabase(path.resolve(env.DEV_DATABASE_DIR));
  return null;
}

function postgres(env: NodeJS.ProcessEnv): Db {
  const pool = new Pool({
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 5432),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    // The in-cluster Postgres serves a self-signed certificate
    ssl: env.DB_SSL_REJECT_UNAUTHORIZED === "false" ? { rejectUnauthorized: false } : true,
    max: 10,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  });
  // Without a listener, losing an idle connection would stop the server
  pool.on("error", (error) => console.error("Database connection lost:", error.message));

  return {
    query: (sql, params) => pool.query(sql, params),
    async transaction(action) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query("BEGIN");
        const result = await action({ query: (sql, params) => client.query(sql, params) });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch((e: Error) => (broken = e));
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
}

/** Postgres running inside this process. Kept in memory without a folder, as tests do. */
export async function devDatabase(folder?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = await PGlite.create(folder);
  return {
    query: (sql, params) => lite.query<Row>(sql, params),
    transaction: (action) =>
      lite.transaction((tx) =>
        action({ query: (sql, params) => tx.query<Row>(sql, params) })
      ),
  };
}
