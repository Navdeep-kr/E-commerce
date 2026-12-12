#!/usr/bin/env node

/**
 * Storefront Ops - Database Migration Runner
 * Usage:
 *   DATABASE_URL=postgres://... node packages/db/scripts/migrate.js   (Executes SQL against PostgreSQL)
 *   node packages/db/scripts/migrate.js                               (Offline verification mode)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, "../migrations");
const lockFile = path.resolve(__dirname, "../.migrations-lock.json");

async function executePostgresMigrations(migrationFiles) {
  const connectionString = process.env.DATABASE_URL;
  const pool = new Pool({
    connectionString,
    ssl: connectionString?.includes("localhost") ? false : { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
    // Ensure schema_migrations exists even before 00001 runs
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // Provide fallback auth.uid() helper if deploying onto plain Postgres (Neon/RDS/Railway) instead of Supabase
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
          CREATE SCHEMA auth;
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID AS 'SELECT NULL::UUID;' LANGUAGE SQL STABLE;
        END IF;
      END $$;
    `);

    const appliedRows = await client.query(`SELECT version FROM schema_migrations`);
    const appliedSet = new Set(appliedRows.rows.map((r) => r.version));

    for (const file of migrationFiles) {
      const version = file.replace(".sql", "");
      if (appliedSet.has(version)) {
        console.log(`⏩ [db:migrate] Already applied in PostgreSQL: ${file}`);
        continue;
      }

      const filePath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(filePath, "utf8");
      console.log(
        `⚡ [db:migrate] Executing PostgreSQL migration: ${file} (${sql.length} bytes)...`
      );

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
          [version]
        );
        await client.query("COMMIT");
        appliedSet.add(version);
        console.log(`✅ [db:migrate] Applied ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }

    fs.writeFileSync(lockFile, JSON.stringify([...appliedSet].sort(), null, 2));
    console.log(
      `✅ [db:migrate] PostgreSQL is up-to-date (${appliedSet.size} migrations applied).`
    );
  } finally {
    client.release();
    await pool.end();
  }
}

async function verifyOfflineMigrations(migrationFiles) {
  let appliedMigrations = [];
  if (fs.existsSync(lockFile)) {
    try {
      appliedMigrations = JSON.parse(fs.readFileSync(lockFile, "utf8"));
    } catch {
      appliedMigrations = [];
    }
  }

  for (const file of migrationFiles) {
    const version = file.replace(".sql", "");
    if (appliedMigrations.includes(version)) {
      console.log(`⏩ [db:migrate] Already recorded: ${file}`);
      continue;
    }

    const filePath = path.join(migrationsDir, file);
    const sql = fs.readFileSync(filePath, "utf8");
    console.log(`⚡ [db:migrate] Verifying: ${file} (${sql.length} bytes)...`);

    const hasDdl =
      sql.includes("CREATE TABLE") ||
      sql.includes("ALTER TABLE") ||
      sql.includes("INSERT INTO") ||
      sql.includes("CREATE POLICY") ||
      sql.includes("CREATE INDEX") ||
      sql.includes("CREATE FUNCTION") ||
      sql.includes("CREATE OR REPLACE FUNCTION");

    if (!hasDdl) {
      console.warn(`⚠️ [db:migrate] Warning: ${file} contains no recognized DDL/DML statements.`);
    }

    appliedMigrations.push(version);
  }

  fs.writeFileSync(lockFile, JSON.stringify([...new Set(appliedMigrations)].sort(), null, 2));
  console.log(`✅ [db:migrate] All ${appliedMigrations.length} migration(s) verified locally.`);
}

async function runMigrations() {
  console.log("🔄 [db:migrate] Scanning migrations in:", migrationsDir);

  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  if (migrationFiles.length === 0) {
    console.log("ℹ️ [db:migrate] No migration files found.");
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  console.log(
    `📡 [db:migrate] Target: ${databaseUrl ? "PostgreSQL Connection" : "Offline / Verification Mode"}`
  );

  if (databaseUrl) {
    await executePostgresMigrations(migrationFiles);
  } else {
    await verifyOfflineMigrations(migrationFiles);
  }
}

runMigrations().catch((err) => {
  console.error("❌ [db:migrate] Migration error:", err);
  process.exit(1);
});
