import { randomUUID } from 'node:crypto';
import { endpoint, readBody, validateMemo, capacity, AppError } from '../lib/core.js';
import { database } from '../lib/db.js';
export default endpoint(['GET', 'POST'], async (req, res) => {
  const sql = await database();
  if (req.method === 'POST') {
    const { title, content, bytes } = validateMemo(await readBody(req));
    const id = randomUUID();
    // 단일 SQL에서 저장 한도를 잠그고 예약한 다음 글을 추가합니다.
    const rows = await sql`WITH reserved AS (
      UPDATE memo_storage SET used_bytes = used_bytes + ${bytes}
      WHERE id = 1 AND used_bytes + ${bytes} <= ${capacity()} RETURNING id
    ) INSERT INTO memos(id, title, content, bytes)
      SELECT ${id}::uuid, ${title}, ${content}, ${bytes} FROM reserved RETURNING id`;
    if (!rows.length) throw new AppError(507, '저장공간이 부족합니다. 메모를 삭제한 뒤 다시 시도해 주세요.');
    res.statusCode = 201;
    return rows[0];
  }
  const params = new URL(req.url, 'http://localhost').searchParams;
  const offset = Number(params.get('offset') || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new AppError(400, '잘못된 페이지입니다.');
  const popular = params.get('sort') === 'views';
  const rows = popular
    ? await sql`SELECT id, title, left(content, 180) AS preview, views, created_at FROM memos ORDER BY views DESC, created_at DESC, id DESC LIMIT 31 OFFSET ${offset}`
    : await sql`SELECT id, title, left(content, 180) AS preview, views, created_at FROM memos ORDER BY created_at DESC, id DESC LIMIT 31 OFFSET ${offset}`;
  return { memos: rows.slice(0, 30), hasMore: rows.length > 30 };
});
