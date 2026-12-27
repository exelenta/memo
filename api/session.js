import { readBody } from '../lib/core.js';
import { currentSession, endpoint, login, logout, protectedMode, renewDevice } from '../lib/auth.js';
export default endpoint(['GET', 'POST', 'DELETE'], async (req, res) => {
  if (!protectedMode()) return { protected: false, authenticated: true, registered: false };
  if (req.method === 'POST') {
    const body = await readBody(req, 10_000);
    await login(req, res, body?.password);
    return { protected: true, authenticated: true, registered: false };
  }
  if (req.method === 'DELETE') {
    await logout(req, res);
    return { protected: true, authenticated: false, registered: false };
  }
  const session = await currentSession(req);
  if (session?.registered) await renewDevice(req, res, session.id);
  return { protected: true, authenticated: !!session, registered: !!session?.registered };
}, { publicAccess: true });
