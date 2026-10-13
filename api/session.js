import { authorized, cookie, endpoint, passwordMatches, readBody, sessionToken, AppError } from '../lib/core.js';
export default endpoint(['GET', 'POST', 'DELETE'], async (req, res) => {
  if (req.method === 'POST') {
    const body = await readBody(req);
    if (!passwordMatches(body?.password)) throw new AppError(401, '비밀번호가 맞지 않습니다.');
    res.setHeader('Set-Cookie', cookie(sessionToken(), req));
  }
  if (req.method === 'DELETE') res.setHeader('Set-Cookie', cookie('', req, true));
  return { protected: !!process.env.APP_PASSWORD, authenticated: req.method === 'POST' || (req.method !== 'DELETE' && authorized(req)) };
}, { publicAccess: true });
