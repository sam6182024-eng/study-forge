/**
 * Creates or updates the accounts database tables: Better Auth's (user, session, account,
 * verification, rateLimit) and StudyForge's own (study_kit, admin_log). Safe to run again: it
 * only adds what's missing.
 *
 *   npm run db:migrate            apply
 *   npm run db:migrate -- --dry   show what would change
 */
import { getMigrations } from "better-auth/db/migration";
import { authOptions } from "../lib/auth.ts";
import { getDb } from "../lib/db.ts";
import { TABLES_SQL } from "../lib/kit-cloud.ts";

const dry = process.argv.includes("--dry");
const db = getDb();
if (!db) {
  console.error("DATABASE_URL isn't set (see .env.local).");
  process.exit(1);
}

// Table planning only needs the shape of the settings, not real keys.
const options = authOptions(db, { secret: "x".repeat(32), googleId: "plan", googleSecret: "plan" });
const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(options);

for (const t of toBeCreated) console.log(`create table ${t.table} (${Object.keys(t.fields).join(", ")})`);
for (const t of toBeAdded) console.log(`add to ${t.table}: ${Object.keys(t.fields).join(", ")}`);
if (!toBeCreated.length && !toBeAdded.length) console.log("Better Auth tables are up to date.");

if (dry) {
  console.log("(dry run: nothing changed)");
} else {
  await runMigrations();
  await db.query(TABLES_SQL);
  console.log("Done: study_kit and admin_log are in place.");
}
await db.end();
