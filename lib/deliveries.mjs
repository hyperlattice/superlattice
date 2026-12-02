import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

export class DeliveryStore {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS deliveries (
        id TEXT PRIMARY KEY, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, completed_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS notification_recipients (
        item_key TEXT NOT NULL, user_id TEXT NOT NULL,
        PRIMARY KEY (item_key, user_id)
      );`);
  }

  enqueue(id, { itemKey, url, label }, userIds) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const claim = this.db.prepare('INSERT OR IGNORE INTO notification_recipients VALUES (?, ?)');
      const users = userIds.filter(userId => claim.run(itemKey, userId).changes > 0);
      if (!users.length) {
        this.db.exec('COMMIT');
        return false;
      }
      const mentions = users.map(userId => `<@${userId}>`).join(' ');
      const nonce = createHash('sha256').update(id).digest('hex').slice(0, 24);
      const message = { content: `${mentions} ${label} · <${url}>`, users, nonce };
      const queued = this.db.prepare('INSERT OR IGNORE INTO deliveries (id, message, created_at) VALUES (?, ?, ?)')
        .run(id, JSON.stringify(message), Date.now()).changes > 0;
      this.db.exec(queued ? 'COMMIT' : 'ROLLBACK');
      return queued;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async deliverOne(send, now = Date.now()) {
    const row = this.db.prepare(`SELECT * FROM deliveries WHERE status = 'pending' AND next_at <= ?
      ORDER BY created_at, id LIMIT 1`).get(now);
    if (!row) return false;
    try {
      await send(JSON.parse(row.message));
      this.db.prepare(`UPDATE deliveries SET status = 'sent', completed_at = ?, message = '{}' WHERE id = ?`).run(Math.max(now, Date.now()), row.id);
    } catch (error) {
      const attempts = row.attempts + 1;
      const status = attempts >= 8 ? 'failed' : 'pending';
      const backoff = Math.min(3600, 30 * 2 ** (attempts - 1)) * 1000;
      const cooldown = Number.isFinite(error?.retryAfterMs) ? Math.max(0, error.retryAfterMs) : 0;
      this.db.prepare(`UPDATE deliveries SET status = ?, attempts = ?, next_at = ? WHERE id = ?`)
        .run(status, attempts, Math.max(now, Date.now()) + Math.max(backoff, cooldown), row.id);
      console.error(`Discord delivery ${row.id} failed; ${status === 'failed' ? 'manual retry required' : 'retry scheduled'}.`);
    }
    return true;
  }

  retryFailed() {
    return this.db.prepare(`UPDATE deliveries SET status = 'pending', attempts = 0, next_at = 0
      WHERE status = 'failed'`).run().changes;
  }

  prune(now = Date.now()) {
    this.db.prepare(`DELETE FROM deliveries WHERE status = 'sent' AND completed_at < ?`)
      .run(now - 30 * 86400_000);
  }

  close() { this.db.close(); }
}
