import type { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "smol-toml";

const APPS_WEB_DIR = resolve(import.meta.dirname, "../../../apps/web");
const WRANGLER_CONFIG_PATH = resolve(APPS_WEB_DIR, "wrangler.toml");
const WRANGLER_STATE_DIR = resolve(APPS_WEB_DIR, ".wrangler/state/v3");

type WranglerD1Database = {
  binding: string;
  database_id: string;
};

type WranglerConfig = {
  d1_databases?: WranglerD1Database[];
  env?: Record<
    string,
    {
      d1_databases?: WranglerD1Database[];
    }
  >;
};

async function readWranglerConfig() {
  const content = await readFile(WRANGLER_CONFIG_PATH, "utf8");
  return parse(content) as WranglerConfig;
}

export async function getLocalD1BindingConfig() {
  const config = await readWranglerConfig();
  const envName = process.env.CLOUDFLARE_ENV ?? "development";
  const scopedConfig = config.env?.[envName];
  const database =
    scopedConfig?.d1_databases?.find((entry) => entry.binding === "DB") ??
    config.d1_databases?.find((entry) => entry.binding === "DB");

  if (!database) {
    throw new Error(`DB binding is not configured in ${WRANGLER_CONFIG_PATH}`);
  }

  return {
    binding: database.binding,
    databaseId: database.database_id,
    persistRoot: WRANGLER_STATE_DIR,
  };
}

// Miniflare 5 models a D1 binding on a Worker, just as Wrangler does.
export type LocalDatabase = {
  binding: string;
  database: Awaited<ReturnType<Miniflare["getD1Database"]>>;
  dispose: () => Promise<void>;
};

export async function openD1(
  binding: string,
  databaseId: string,
  persistRoot?: string
): Promise<LocalDatabase> {
  const { Miniflare } = await import("miniflare");
  const mf = new Miniflare({
    resourcePersistencePath: persistRoot,
    cf: false,
    workers: [
      {
        config: {
          name: "actnow-local",
          compatibilityDate: "2026-04-10",
          manifest: {
            mainModule: "worker.mjs",
            modulesRoot: import.meta.dirname,
            modules: {
              "worker.mjs": { type: "esm", contents: "export default {};" },
            },
          },
          env: { [binding]: { type: "d1", id: databaseId } },
          exports: {},
        },
      },
    ],
  });
  try {
    return {
      binding,
      database: await mf.getD1Database(binding),
      dispose: () => mf.dispose(),
    };
  } catch (error) {
    await mf.dispose();
    throw error;
  }
}

export async function createLocalD1Database() {
  const { binding, databaseId, persistRoot } = await getLocalD1BindingConfig();
  return openD1(binding, databaseId, persistRoot);
}
