import { join } from "node:path";
import { readdir, readFile } from "node:fs/promises";
import { type LocalDatabase, openD1 } from "./local-d1";
import { createDb, type DbType } from "./index";

/** Isolated, ephemeral D1 with the real migration history. Never touches Wrangler state. */
export async function createTestDatabase(): Promise<
  Pick<LocalDatabase, "database" | "dispose"> & { db: DbType }
> {
  const { database, dispose } = await openD1("DB", crypto.randomUUID());
  try {
    const dir = join(import.meta.dirname, "migrations");
    for (const file of (await readdir(dir)).sort()) {
      if (!file.endsWith(".sql")) continue;
      const sql = await readFile(join(dir, file), "utf8");
      const statements = sql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);
      await database.batch(statements.map((s) => database.prepare(s)));
    }
    return { db: createDb(database), database, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}
