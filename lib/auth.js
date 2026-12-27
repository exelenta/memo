import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { AppError } from './core.js';
import { database } from './db.js';

const SESSION_DAYS = 7;
const DEVICE_DAYS = 180;
const WINDOW_MINUTES = 15;
const FAILS_PER_ADDRESS = 5;
// 주소를 바꿔 가며 시도하는 공격을 막는 전체 한도. 이미 로그인한 기기는 영향을 받지 않습니다.
const FAILS_TOTAL = 100;

export function protectedMode() {
  if (process.env.APP_PASSWORD?.trim()) return true;
  // 설정을 빠뜨린 배포가 전체 공개되지 않게 합니다. 로컬에서는 비밀번호 없이 쓸 수 있습니다.
  if (process.env.VERCEL) throw new AppError(503, 'APP_PASSWORD가 설정되지 않아 보관함을 열 수 없습니다. Vercel 환경변수에 비밀번호를 추가한 뒤 다시 배포해 주세요.');
  return false;
}
export function passwordMatches(input) {
  const digest = value => createHash('sha256').update(value).digest();
  return typeof input === 'string' && timingSafeEqual(digest(input), digest(process.env.APP_PASSWORD || ''));
}
// 토큰은 무작위 값이라 쿠키로 비밀번호를 추측할 수 없습니다. 비밀번호를 바꾸면 모든 로그인이 풀립니다.
function keyed(value) { return createHmac('sha256', process.env.APP_PASSWORD || '').update(value).digest('hex'); }
function tokenOf(req) {
  const item = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('memo_session='));
  const token = item?.slice('memo_session='.length) || '';
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
export function cookie(token, req, days) {
  const secure = process.env.VERCEL || req.headers['x-forwarded-proto'] === 'https';
  return `memo_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${days * 86400}${secure ? '; Secure' : ''}`;
}

export async function currentSession(req) {
  const token = tokenOf(req);
  if (!token) return null;
  const sql = await database();
  const [row] = await sql`SELECT id, registered FROM memo_sessions WHERE token_hash = ${keyed(token)} AND expires_at > now()`;
  return row || null;
}
export async function authorized(req) { return !protectedMode() || !!(await currentSession(req)); }

function address(req) {
  // Vercel이 직접 채우는 헤더만 믿습니다. 다른 환경에서는 보낸 쪽이 위조할 수 있습니다.
  const forwarded = process.env.VERCEL && (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for']);
  const ip = String(forwarded || req.socket?.remoteAddress || 'unknown').split(',')[0].trim().replace(/^::ffff:/i, '');
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
}
async function countAttempt(sql, key, limit) {
  // 비밀번호 확인 전에 원자적으로 세어 동시 요청으로도 한도를 넘지 못합니다.
  const [row] = await sql`INSERT INTO memo_login_attempts AS a (key, count, reset_at)
    VALUES (${key}, 1, now() + make_interval(mins => ${WINDOW_MINUTES}::int))
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN a.reset_at <= now() THEN 1 ELSE a.count + 1 END,
      reset_at = CASE WHEN a.reset_at <= now() THEN EXCLUDED.reset_at ELSE a.reset_at END
    RETURNING count, ceil(extract(epoch FROM reset_at - now()))::int AS wait`;
  if (Number(row.count) > limit) {
    const error = new AppError(429, `로그인 시도가 너무 많습니다. ${Math.max(1, Math.ceil(row.wait / 60))}분 뒤 다시 시도해 주세요.`);
    error.retryAfter = row.wait;
    throw error;
  }
}
export async function login(req, res, password) {
  const sql = await database();
  const key = keyed('address:' + address(req));
  await countAttempt(sql, key, FAILS_PER_ADDRESS);
  await countAttempt(sql, 'all', FAILS_TOTAL);
  if (!passwordMatches(password)) throw new AppError(401, '비밀번호가 맞지 않습니다.');
  const token = randomBytes(32).toString('base64url');
  const old = tokenOf(req);
  await sql.transaction([
    sql`DELETE FROM memo_login_attempts WHERE key = ${key} OR reset_at <= now()`,
    sql`UPDATE memo_login_attempts SET count = greatest(count - 1, 0) WHERE key = 'all'`,
    sql`DELETE FROM memo_sessions WHERE expires_at <= now() OR token_hash = ${old ? keyed(old) : ''}`,
    sql`INSERT INTO memo_sessions(id, token_hash, expires_at)
      VALUES (${randomUUID()}::uuid, ${keyed(token)}, now() + make_interval(days => ${SESSION_DAYS}::int))`
  ]);
  res.setHeader('Set-Cookie', cookie(token, req, SESSION_DAYS));
}
export async function logout(req, res) {
  const token = tokenOf(req);
  if (token) {
    const sql = await database();
    await sql`DELETE FROM memo_sessions WHERE token_hash = ${keyed(token)}`;
  }
  res.setHeader('Set-Cookie', cookie('', req, 0));
}
// 등록된 기기는 앱을 열 때마다 기한을 다시 늘립니다.
export async function renewDevice(req, res, id) {
  const sql = await database();
  await sql`UPDATE memo_sessions SET last_seen_at = now(), expires_at = now() + make_interval(days => ${DEVICE_DAYS}::int)
    WHERE id = ${id}::uuid AND registered`;
  res.setHeader('Set-Cookie', cookie(tokenOf(req), req, DEVICE_DAYS));
}
export async function registerDevice(req, res, id, name) {
  const sql = await database();
  const rows = await sql`UPDATE memo_sessions SET registered = true, name = ${name} WHERE id = ${id}::uuid RETURNING id`;
  if (!rows.length) throw new AppError(401, '접속 비밀번호를 입력해 주세요.');
  await renewDevice(req, res, id);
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
export function endpoint(methods, action, { publicAccess = false } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); throw new AppError(405, '지원하지 않는 요청입니다.'); }
      if (req.method !== 'GET') sameOrigin(req);
      if (!publicAccess && !(await authorized(req))) throw new AppError(401, '접속 비밀번호를 입력해 주세요.');
      const result = await action(req, res);
      res.statusCode ||= 200;
      res.end(JSON.stringify(result));
    } catch (error) {
      res.statusCode = error instanceof AppError ? error.status : 503;
      if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
      // DB 오류에 접속 정보가 포함될 수 있어 원문을 응답/로그에 남기지 않습니다.
      res.end(JSON.stringify({ error: error instanceof AppError ? error.message : '저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' }));
    }
  };
}
