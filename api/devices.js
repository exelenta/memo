import { AppError, memoId, readBody } from '../lib/core.js';
import { currentSession, endpoint, protectedMode, registerDevice } from '../lib/auth.js';
import { database } from '../lib/db.js';
export default endpoint(['GET', 'POST', 'DELETE'], async (req, res) => {
  if (!protectedMode()) throw new AppError(400, '접속 비밀번호를 설정해야 기기를 등록할 수 있습니다.');
  const session = await currentSession(req);
  if (!session) throw new AppError(401, '접속 비밀번호를 입력해 주세요.');
  if (req.method === 'POST') {
    const body = await readBody(req, 10_000);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 40) throw new AppError(400, '기기 이름은 1자 이상 40자 이하로 입력해 주세요.');
    await registerDevice(req, res, session.id, name);
    return { registered: true };
  }
  const sql = await database();
  if (req.method === 'DELETE') {
    const id = memoId(new URL(req.url, 'http://localhost').searchParams.get('id'));
    const rows = await sql`DELETE FROM memo_sessions WHERE id = ${id}::uuid RETURNING id`;
    if (!rows.length) throw new AppError(404, '이미 해제된 기기입니다.');
    return { deleted: true, current: id === session.id };
  }
  // 등록하지 않은 로그인도 보여 주어 모르는 접속을 끊을 수 있게 합니다.
  const rows = await sql`SELECT id, name, registered, created_at, last_seen_at FROM memo_sessions
    WHERE expires_at > now() ORDER BY registered DESC, last_seen_at DESC, id`;
  return { devices: rows.map(row => ({ ...row, current: row.id === session.id })) };
});
