// =============================================================================
// Delete B2 objects for messages that are being removed from D1.
//
// Mail deletes rows in several places (batch delete, empty Trash, retention).
// Every one of them must drop the attachment objects too, or the shared bucket
// fills with files nobody can reach. Call this BEFORE the rows are deleted: the
// keys live in the row's `attachments` JSON.
// =============================================================================

import type { Env } from './config';
import type { Db, DbParam } from './db';
import { b2Configured, b2DeleteObject } from './b2';
import { parseAttachmentList } from './attachments';

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Remove the stored files for these message ids. Returns how many objects went. */
export async function deleteObjectsForMessages(
  env: Env,
  db: Db,
  username: string,
  ids: string[],
): Promise<number> {
  if (!b2Configured(env) || ids.length === 0) return 0;

  const keys: string[] = [];
  for (const part of chunk(ids, 90)) {
    const placeholders = part.map(() => '?').join(',');
    const rows = await db.all<{ attachments: string }>(
      `SELECT attachments FROM mail_messages WHERE to_username = ? AND id IN (${placeholders})`,
      username,
      ...part,
    );
    for (const row of rows) {
      for (const attachment of parseAttachmentList(row.attachments)) {
        if (attachment.key) keys.push(attachment.key);
      }
    }
  }

  let removed = 0;
  for (const key of keys) {
    try {
      await b2DeleteObject(env, key);
      removed += 1;
    } catch {
      // Status only: the key holds the username.
      console.error('attachment_delete_failed');
    }
  }
  return removed;
}

/**
 * Same, for a SQL predicate instead of an explicit id list (retention trims by
 * age and count). `where` must only reference `mail_messages`.
 */
export async function deleteObjectsForWhere(
  env: Env,
  db: Db,
  username: string,
  where: string,
  params: DbParam[],
): Promise<number> {
  if (!b2Configured(env)) return 0;
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM mail_messages WHERE to_username = ? AND (${where}) LIMIT 500`,
    username,
    ...params,
  );
  if (rows.length === 0) return 0;
  return deleteObjectsForMessages(
    env,
    db,
    username,
    rows.map((row) => row.id),
  );
}
