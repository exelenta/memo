import { neon } from '@neondatabase/serverless';
import { AppError, capacity } from './core.js';

let ready;
export async function database() {
  if (!process.env.DATABASE_URL) throw new AppError(503, 'DATABASE_URL이 설정되지 않았습니다. Vercel에서 Neon DB를 연결해 주세요.');
  const sql = neon(process.env.DATABASE_URL);
  if (!ready) {
    ready = sql.transaction([
      sql.query(`CREATE TABLE IF NOT EXISTS memos (
        id uuid PRIMARY KEY, title text NOT NULL, content text NOT NULL,
        bytes integer NOT NULL CHECK(bytes > 0), views bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now())`),
      sql.query(`CREATE TABLE IF NOT EXISTS memo_storage (
        id integer PRIMARY KEY CHECK(id = 1), used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes >= 0))`),
      sql.query('INSERT INTO memo_storage(id) VALUES(1) ON CONFLICT DO NOTHING'),
      sql.query('CREATE INDEX IF NOT EXISTS memos_latest ON memos(created_at DESC, id DESC)'),
      sql.query('CREATE INDEX IF NOT EXISTS memos_popular ON memos(views DESC, created_at DESC, id DESC)')
    ]).catch(error => { ready = undefined; throw error; });
  }
  await ready;
  return sql;
}

export async function storage(sql) {
  const [row] = await sql`SELECT used_bytes, (SELECT count(*) FROM memos) AS count FROM memo_storage WHERE id = 1`;
  const totalBytes = capacity();
  const usedBytes = Number(row.used_bytes);
  return { totalBytes, usedBytes, remainingBytes: Math.max(0, totalBytes - usedBytes), count: Number(row.count) };
}
