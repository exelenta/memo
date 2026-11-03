import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function capacity() {
  const value = Number(process.env.MEMO_STORAGE_LIMIT_MB || 50);
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) throw new AppError(503, '저장 한도 설정을 확인해 주세요.');
  return Math.floor(value * 1024 * 1024);
}

export function validateMemo(body) {
  if (typeof body?.title !== 'string' || typeof body?.content !== 'string') throw new AppError(400, '제목과 내용을 입력해 주세요.');
  const title = body.title.trim();
  const content = body.content.trim();
  if (!title || !content) throw new AppError(400, '제목과 내용을 입력해 주세요.');
  if (title.length > 120) throw new AppError(400, '제목은 120자까지 입력할 수 있습니다.');
  if (content.length > 100_000) throw new AppError(400, '내용은 100,000자까지 입력할 수 있습니다.');
  return { title, content, bytes: Buffer.byteLength(title + content, 'utf8') };
}

export function memoId(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new AppError(400, '잘못된 메모 주소입니다.');
  return value;
}

function equal(a, b) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}
export function passwordMatches(input) {
  return typeof input === 'string' && equal(input, process.env.APP_PASSWORD || '');
}
function sign(expiry) { return createHmac('sha256', process.env.APP_PASSWORD || '').update(`memo-session:${expiry}`).digest('hex'); }
export function sessionToken(now = Date.now()) {
  const expiry = String(now + 7 * 24 * 60 * 60 * 1000);
  return `${expiry}.${sign(expiry)}`;
}
export function authorized(req, now = Date.now()) {
  if (!process.env.APP_PASSWORD) return true;
  const cookie = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('memo_session='));
  const [expiry, signature] = (cookie?.slice('memo_session='.length) || '').split('.');
  return !!expiry && /^\d+$/.test(expiry) && Number(expiry) > now && Number(expiry) <= now + 7 * 24 * 60 * 60 * 1000 && !!signature && equal(signature, sign(expiry));
}
export function cookie(token, req, expired = false) {
  const secure = process.env.VERCEL || req.headers['x-forwarded-proto'] === 'https';
  return `memo_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${expired ? 0 : 604800}${secure ? '; Secure' : ''}`;
}
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new AppError(403, '다른 사이트에서 보낸 요청은 허용하지 않습니다.');
  if (origin) {
    let host;
    try { host = new URL(origin).host; } catch { throw new AppError(403, '잘못된 요청입니다.'); }
    if (host !== req.headers.host) throw new AppError(403, '다른 사이트에서 보낸 요청은 허용하지 않습니다.');
  }
}
export async function readBody(req, limit = 450_000) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new AppError(415, 'JSON 요청만 지원합니다.');
  if (req.body !== undefined) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > limit) throw new AppError(413, '입력한 내용이 너무 큽니다.');
    try { return JSON.parse(raw); } catch { throw new AppError(400, '잘못된 JSON입니다.'); }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, '입력한 내용이 너무 큽니다.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError(400, '잘못된 JSON입니다.'); }
}
export function endpoint(methods, action, { publicAccess = false } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); throw new AppError(405, '지원하지 않는 요청입니다.'); }
      if (req.method !== 'GET') sameOrigin(req);
      if (!publicAccess && !authorized(req)) throw new AppError(401, '접속 비밀번호를 입력해 주세요.');
      const result = await action(req, res);
      res.statusCode ||= 200;
      res.end(JSON.stringify(result));
    } catch (error) {
      res.statusCode = error instanceof AppError ? error.status : 503;
      // DB 오류에 접속 정보가 포함될 수 있어 원문을 응답/로그에 남기지 않습니다.
      res.end(JSON.stringify({ error: error instanceof AppError ? error.message : '저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' }));
    }
  };
}
