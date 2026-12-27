import { randomUUID } from 'node:crypto';
import { memoId, readBody, capacity, AppError } from '../lib/core.js';
import { endpoint } from '../lib/auth.js';
import { validateFile } from '../lib/posts.js';
import { database } from '../lib/db.js';
export default endpoint(['GET', 'POST', 'DELETE'], async (req, res) => {
  const params = new URL(req.url, 'http://localhost').searchParams;
  const sql = await database();
  if (req.method === 'POST') {
    const parent = memoId(params.get('memo'));
    const {name, type, data, bytes} = validateFile(await readBody(req, 3_000_000));
    const id = randomUUID();
    const results = await sql.transaction([
      sql`SELECT id FROM memo_storage WHERE id = 1 FOR UPDATE`,
      sql`WITH reserved AS (UPDATE memo_storage SET used_bytes = used_bytes + ${bytes}
        WHERE id = 1 AND used_bytes + ${bytes} <= ${capacity()} AND EXISTS(SELECT 1 FROM memos WHERE id = ${parent}::uuid)
        RETURNING id) INSERT INTO memo_files(id,memo_id,name,type,bytes,data)
        SELECT ${id}::uuid,${parent}::uuid,${name},${type},${bytes},${data} FROM reserved RETURNING id,name,type,bytes`
    ]);
    if (!results[1].length) {
      const [exists] = await sql`SELECT id FROM memos WHERE id = ${parent}::uuid`;
      throw new AppError(exists ? 507 : 404, exists ? '저장공간이 부족합니다.' : '글을 찾을 수 없습니다.');
    }
    res.statusCode = 201; return results[1][0];
  }
  const id = memoId(params.get('id'));
  if (req.method === 'DELETE') {
    const results = await sql.transaction([
      sql`SELECT id FROM memo_storage WHERE id = 1 FOR UPDATE`,
      sql`WITH deleted AS (DELETE FROM memo_files WHERE id = ${id}::uuid RETURNING bytes)
        UPDATE memo_storage SET used_bytes = used_bytes - (SELECT bytes FROM deleted)
        WHERE id = 1 AND EXISTS(SELECT 1 FROM deleted) RETURNING id`
    ]);
    if (!results[1].length) throw new AppError(404, '이미 삭제된 파일입니다.');
    return {deleted:true};
  }
  const [file] = await sql`SELECT id,name,type,bytes,data FROM memo_files WHERE id = ${id}::uuid`;
  if (!file) throw new AppError(404, '파일을 찾을 수 없습니다.');
  return file;
});