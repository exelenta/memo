import { endpoint, memoId, AppError } from '../lib/core.js';
import { database } from '../lib/db.js';
export default endpoint(['POST', 'DELETE'], async req => {
  const id = memoId(new URL(req.url, 'http://localhost').searchParams.get('id'));
  const sql = await database();
  if (req.method === 'DELETE') {
    const rows = await sql`WITH deleted AS (DELETE FROM memos WHERE id = ${id}::uuid RETURNING bytes)
      UPDATE memo_storage SET used_bytes = used_bytes - (SELECT bytes FROM deleted)
      WHERE id = 1 AND EXISTS(SELECT 1 FROM deleted) RETURNING id`;
    if (!rows.length) throw new AppError(404, '이미 삭제된 메모입니다.');
    return { deleted: true };
  }
  const [memo] = await sql`UPDATE memos SET views = views + 1 WHERE id = ${id}::uuid RETURNING id, title, content, views, created_at`;
  if (!memo) throw new AppError(404, '메모를 찾을 수 없습니다.');
  return memo;
});
