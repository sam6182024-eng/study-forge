/**
 * Synced kits in Postgres (server only): one row per account and kit. Deleted kits stay as a
 * row with deleted = true (no kit data) so other devices learn about the deletion.
 * `changed` is the server's clock when the row last changed; devices ask for rows changed since
 * their last sync.
 */
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import { changedAt, mergeKit } from "./kit-merge";
import { storedKitSchema } from "./schema";
import type { SavedKit } from "./store";

/** Kits an account can keep (deleted ones don't count). Each device shows its newest 30. */
export const MAX_ACCOUNT_KITS = 100;
/** One saved kit, with its progress and answers, as JSON. */
export const MAX_KIT_BYTES = 1_000_000;

export const TABLES_SQL = `
CREATE TABLE IF NOT EXISTS study_kit (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kit_id text NOT NULL,
  data jsonb,
  updated_at bigint NOT NULL,
  deleted boolean NOT NULL DEFAULT false,
  changed bigint NOT NULL,
  PRIMARY KEY (user_id, kit_id)
);
CREATE INDEX IF NOT EXISTS study_kit_changed ON study_kit (user_id, changed);
CREATE TABLE IF NOT EXISTS admin_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  admin_email text NOT NULL,
  action text NOT NULL,
  target text NOT NULL,
  detail text
);
`;

const savedKitSchema = z
  .object({
    id: z.string().min(1).max(64),
    createdAt: z.number().int().positive(),
    updatedAt: z.number().int().positive().optional(),
    sourceNames: z.array(z.string().max(300)).max(50),
    kit: storedKitSchema,
    review: z.array(z.string().max(64)).max(2000),
  })
  .passthrough();

export const syncRequestSchema = z.object({
  kits: z.array(z.unknown()).max(100).default([]),
  deleted: z
    .array(z.object({ id: z.string().min(1).max(64), at: z.number().int().positive() }))
    .max(200)
    .default([]),
});

/** A kit from the browser, if it's well-formed and not too big. */
export function parseSavedKit(value: unknown): SavedKit | null {
  const parsed = savedKitSchema.safeParse(value);
  if (!parsed.success) return null;
  if (JSON.stringify(value).length > MAX_KIT_BYTES) return null;
  // Store what the browser sent (the schema checks it; it may hold newer optional fields).
  return value as SavedKit;
}

export type CloudKit =
  | { id: string; deleted: false; updatedAt: number; kit: SavedKit }
  | { id: string; deleted: true; updatedAt: number };

type Row = { kit_id: string; data: SavedKit | null; updated_at: string; deleted: boolean };

function toCloud(row: Row): CloudKit {
  const updatedAt = Number(row.updated_at);
  return row.deleted || !row.data
    ? { id: row.kit_id, deleted: true, updatedAt }
    : { id: row.kit_id, deleted: false, updatedAt, kit: row.data };
}

/** Kits (and deletions) changed since `since` (server ms), plus the server time to ask from next. */
export async function listChanged(db: Pool, userId: string, since: number) {
  const now = Date.now();
  const { rows } = await db.query<Row>(
    "SELECT kit_id, data, updated_at, deleted FROM study_kit WHERE user_id = $1 AND changed > $2 ORDER BY changed",
    [userId, since],
  );
  return { now, kits: rows.map(toCloud) };
}

async function locked(client: PoolClient, userId: string, kitId: string) {
  const { rows } = await client.query<Row>(
    "SELECT kit_id, data, updated_at, deleted FROM study_kit WHERE user_id = $1 AND kit_id = $2 FOR UPDATE",
    [userId, kitId],
  );
  return rows[0] ?? null;
}

async function write(client: PoolClient, userId: string, kitId: string, data: SavedKit | null, updatedAt: number) {
  await client.query(
    `INSERT INTO study_kit (user_id, kit_id, data, updated_at, deleted, changed)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, kit_id) DO UPDATE
       SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, deleted = EXCLUDED.deleted, changed = EXCLUDED.changed`,
    [userId, kitId, data === null ? null : JSON.stringify(data), updatedAt, data === null, Date.now()],
  );
}

export type SaveOutcome = { results: CloudKit[]; full: string[] };

/**
 * Saves kits and deletions from a device, merging with what the account already has, and
 * returns the account's copy of each one. Kits that don't fit (account full) are listed in
 * `full` and not saved.
 */
export async function saveChanges(
  db: Pool,
  userId: string,
  kits: SavedKit[],
  deleted: { id: string; at: number }[],
): Promise<SaveOutcome> {
  const client = await db.connect();
  const results: CloudKit[] = [];
  const full: string[] = [];
  try {
    for (const { id, at } of deleted) {
      await client.query("BEGIN");
      const row = await locked(client, userId, id);
      // A deletion loses to a change made after it on another device.
      if (!row || row.deleted || Number(row.updated_at) <= at) {
        if (!row || !row.deleted) await write(client, userId, id, null, at);
        results.push({ id, deleted: true, updatedAt: at });
      } else {
        results.push(toCloud(row));
      }
      await client.query("COMMIT");
    }

    for (const kit of kits) {
      await client.query("BEGIN");
      const row = await locked(client, userId, kit.id);
      if (row && row.deleted && Number(row.updated_at) >= changedAt(kit)) {
        // Deleted on another device after this copy last changed: stays deleted.
        results.push(toCloud(row));
        await client.query("COMMIT");
        continue;
      }
      if (!row || row.deleted) {
        const { rows } = await client.query<{ n: string }>(
          "SELECT count(*) AS n FROM study_kit WHERE user_id = $1 AND NOT deleted",
          [userId],
        );
        if (Number(rows[0].n) >= MAX_ACCOUNT_KITS) {
          full.push(kit.id);
          await client.query("COMMIT");
          continue;
        }
      }
      const merged = row && row.data && !row.deleted ? mergeKit(row.data, kit) : kit;
      const updatedAt = changedAt(merged);
      await write(client, userId, kit.id, merged, updatedAt);
      results.push({ id: kit.id, deleted: false, updatedAt, kit: merged });
      await client.query("COMMIT");
    }
    return { results, full };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
