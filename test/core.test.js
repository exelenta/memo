import test from 'node:test';
import assert from 'node:assert/strict';
import { authorized, sessionToken, passwordMatches, validateMemo, memoId, sameOrigin, capacity, cookie } from '../lib/core.js';

test('비밀번호 미설정은 공개, 설정하면 유효한 서명 쿠키만 허용', () => {
  delete process.env.APP_PASSWORD;
  assert.equal(authorized({ headers: {} }), true);
  process.env.APP_PASSWORD = 'test-secret';
  assert.equal(authorized({ headers: {} }), false);
  const now = Date.now(), token = sessionToken(now);
  const req = { headers: { cookie: `memo_session=${token}` } };
  assert.equal(authorized(req, now), true);
  assert.equal(authorized(req, now + 8 * 86400000), false);
  assert.equal(authorized({ headers: { cookie: `memo_session=${token}bad` } }, now), false);
  assert.equal(passwordMatches('test-secret'), true);
  assert.equal(passwordMatches('wrong'), false);
  assert.match(cookie(token, { headers: { 'x-forwarded-proto': 'https' } }), /HttpOnly; SameSite=Strict.*Secure/);
  process.env.APP_PASSWORD = 'changed-secret';
  assert.equal(authorized(req, now), false);
  delete process.env.APP_PASSWORD;
});
test('UTF-8 용량, 필수 입력, 제목과 본문 한도', () => {
  assert.deepEqual(validateMemo({ title: ' 가 ', content: ' 나 ' }), { title: '가', content: '나', bytes: 6 });
  for (const body of [{}, null, { title: ' ', content: 'x' }, { title: 'x'.repeat(121), content: 'x' }, { title: 'x', content: 'x'.repeat(100001) }]) assert.throws(() => validateMemo(body));
  assert.equal(capacity(), 50 * 1024 * 1024);
  process.env.MEMO_STORAGE_LIMIT_MB = '0'; assert.throws(capacity); delete process.env.MEMO_STORAGE_LIMIT_MB;
});
test('잘못된 ID와 외부 사이트 변경 요청 거절', () => {
  assert.throws(() => memoId("'; DROP TABLE memos;--"));
  assert.throws(() => sameOrigin({ headers: { host: 'memo.example', origin: 'https://evil.example' } }));
  assert.throws(() => sameOrigin({ headers: { host: 'memo.example', 'sec-fetch-site': 'cross-site' } }));
  sameOrigin({ headers: { host: 'memo.example', origin: 'https://memo.example' } });
});
