import postgres from "postgres";
import { databaseUrl } from "./db-url";

type Sql = ReturnType<typeof postgres>;

// Server-only. A tiny pool per server instance, through Supabase's transaction pooler
// (port 6543), which is why prepared statements are off.
const globalForDb = globalThis as unknown as { __plannerSql?: Sql };

export class NotConfiguredError extends Error {}

export function db(): Sql {
  if (globalForDb.__plannerSql) return globalForDb.__plannerSql;
  const url = databaseUrl();
  if (!url) throw new NotConfiguredError("DATABASE_URL (or POSTGRES_URL) is not set");
  globalForDb.__plannerSql = postgres(url, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10, onnotice: () => {} });
  return globalForDb.__plannerSql;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__plannerSql) {
    await globalForDb.__plannerSql.end({ timeout: 5 });
    globalForDb.__plannerSql = undefined;
  }
}
