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
      ,sql.query("ALTER TABLE memos ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'plain'")
      ,sql.query("ALTER TABLE memos ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'General'")
      ,sql.query('ALTER TABLE memos ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()')
      ,sql.query(`CREATE TABLE IF NOT EXISTS memo_files (
        id uuid PRIMARY KEY, memo_id uuid NOT NULL REFERENCES memos(id) ON DELETE CASCADE,
        name text NOT NULL, type text NOT NULL, bytes integer NOT NULL CHECK(bytes > 0),
        data text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`)
      ,sql.query('CREATE INDEX IF NOT EXISTS memo_files_parent ON memo_files(memo_id)')
      ,sql.query(`CREATE TABLE IF NOT EXISTS memo_sessions (
        id uuid PRIMARY KEY, token_hash text NOT NULL UNIQUE, name text NOT NULL DEFAULT '',
        registered boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
        last_seen_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL)`)
      ,sql.query('CREATE TABLE IF NOT EXISTS memo_login_attempts (key text PRIMARY KEY, count integer NOT NULL, reset_at timestamptz NOT NULL)')
      ,sql.query("ALTER TABLE memos ALTER COLUMN category SET DEFAULT 'General'")
      ,sql.query("UPDATE memos SET category = 'General' WHERE category NOT IN ('General','Academics','Research','Projects')")
      ,sql.query("UPDATE memos SET bytes = octet_length(title || content) WHERE bytes <> octet_length(title || content)")
      ,sql.query("UPDATE memo_storage SET used_bytes = COALESCE((SELECT sum(bytes) FROM memos),0) + COALESCE((SELECT sum(bytes) FROM memo_files),0) WHERE id = 1")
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
