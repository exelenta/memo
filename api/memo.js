import { memoId, AppError, readBody, capacity } from '../lib/core.js';
import { endpoint } from '../lib/auth.js';
import { validatePost } from '../lib/posts.js';
import { database } from '../lib/db.js';
export default endpoint(['POST', 'PATCH', 'DELETE'], async req => {
  const id = memoId(new URL(req.url, 'http://localhost').searchParams.get('id'));
  const sql = await database();
  if (req.method === 'DELETE') {
    const results = await sql.transaction([
      sql`SELECT id FROM memo_storage WHERE id = 1 FOR UPDATE`,
      sql`WITH deleted AS (DELETE FROM memos WHERE id = ${id}::uuid
        RETURNING bytes + COALESCE((SELECT sum(bytes) FROM memo_files WHERE memo_id = ${id}::uuid),0) AS total)
        UPDATE memo_storage SET used_bytes = used_bytes - (SELECT total FROM deleted)
        WHERE id = 1 AND EXISTS(SELECT 1 FROM deleted) RETURNING id`
    ]);
    if (!results[1].length) throw new AppError(404, '이미 삭제된 글입니다.');
    return { deleted: true };
  }
  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const {title, content, category, format, bytes} = validatePost(body);
    const revision = typeof body.revision === 'string' ? body.revision : '';
    if (revision && !Number.isFinite(Date.parse(revision))) throw new AppError(400, '잘못된 수정 시각입니다.');
    const results = await sql.transaction([
      sql`SELECT id FROM memo_storage WHERE id = 1 FOR UPDATE`,
      sql`WITH old AS (SELECT bytes FROM memos WHERE id = ${id}::uuid
        AND (${revision} = '' OR date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', NULLIF(${revision}, '')::timestamptz)) FOR UPDATE),
        reserved AS (UPDATE memo_storage SET used_bytes = used_bytes + ${bytes} - (SELECT bytes FROM old)
        WHERE id = 1 AND EXISTS(SELECT 1 FROM old) AND used_bytes + ${bytes} - (SELECT bytes FROM old) <= ${capacity()} RETURNING id)
        UPDATE memos SET title = ${title}, content = ${content}, category = ${category}, format = ${format}, bytes = ${bytes}, updated_at = now()
        WHERE id = ${id}::uuid AND EXISTS(SELECT 1 FROM reserved) RETURNING id,updated_at`
    ]);
    if (!results[1].length) {
      const [exists] = await sql`SELECT updated_at FROM memos WHERE id = ${id}::uuid`;
      if (!exists) throw new AppError(404, '글을 찾을 수 없습니다.');
      if (revision && new Date(exists.updated_at).getTime() !== new Date(revision).getTime()) throw new AppError(409, '다른 창에서 수정된 글입니다. 내용을 복사한 뒤 최신 글을 다시 열어 주세요.');
      throw new AppError(507, '저장공간이 부족합니다.');
    }
    return results[1][0];
  }
  const [memo] = await sql`UPDATE memos SET views = views + 1 WHERE id = ${id}::uuid RETURNING id, title, content, views, created_at, updated_at, category, format`;
  if (!memo) throw new AppError(404, '글을 찾을 수 없습니다.');
  memo.files = await sql`SELECT id, name, type, bytes FROM memo_files WHERE memo_id = ${id}::uuid ORDER BY created_at, id`;
  return memo;
});