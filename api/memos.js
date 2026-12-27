import { randomUUID } from 'node:crypto';
import { readBody, capacity, AppError } from '../lib/core.js';
import { endpoint } from '../lib/auth.js';
import { validatePost } from '../lib/posts.js';
import { database } from '../lib/db.js';
export default endpoint(['GET', 'POST'], async (req, res) => {
  const sql = await database();
  if (req.method === 'POST') {
    const { title, content, bytes, category, format } = validatePost(await readBody(req));
    const id = randomUUID();
    const rows = await sql`WITH reserved AS (
      UPDATE memo_storage SET used_bytes = used_bytes + ${bytes}
      WHERE id = 1 AND used_bytes + ${bytes} <= ${capacity()} RETURNING id
    ) INSERT INTO memos(id, title, content, bytes, category, format)
      SELECT ${id}::uuid, ${title}, ${content}, ${bytes}, ${category}, ${format} FROM reserved RETURNING id,updated_at`;
    if (!rows.length) throw new AppError(507, '저장공간이 부족합니다.');
    res.statusCode = 201; return rows[0];
  }
  const params = new URL(req.url, 'http://localhost').searchParams;
  const offset = Number(params.get('offset') || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new AppError(400, '잘못된 페이지입니다.');
  const q = (params.get('q') || '').slice(0, 200);
  const category = (params.get('category') || '').slice(0, 40);
  const popular = params.get('sort') === 'views';
  const rows = await sql`SELECT id, title, left(content, 220) AS preview, views, created_at, updated_at, category, format,
    (SELECT count(*) FROM memo_files WHERE memo_id = memos.id) AS file_count
    FROM memos WHERE (${q} = '' OR title ILIKE ${'%' + q + '%'} OR content ILIKE ${'%' + q + '%'})
    AND (${category} = '' OR category = ${category})
    ORDER BY CASE WHEN ${popular} THEN views ELSE 0 END DESC, created_at DESC, id DESC LIMIT 31 OFFSET ${offset}`;
  const categories = await sql`SELECT category, count(*) AS count FROM memos WHERE category <> '' GROUP BY category ORDER BY category`;
  return { memos: rows.slice(0, 30), hasMore: rows.length > 30, categories };
});