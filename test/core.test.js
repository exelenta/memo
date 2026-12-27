import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMemo, memoId, capacity } from '../lib/core.js';
import { cookie, passwordMatches, protectedMode, sameOrigin } from '../lib/auth.js';

test('비밀번호 비교, 쿠키 속성, 배포 환경의 비밀번호 필수', () => {
  delete process.env.APP_PASSWORD;
  assert.equal(protectedMode(), false);
  process.env.VERCEL = '1'; assert.throws(protectedMode, { status: 503 });
  process.env.APP_PASSWORD = '  '; assert.throws(protectedMode, { status: 503 }); delete process.env.VERCEL;
  process.env.APP_PASSWORD = 'test-secret';
  assert.equal(protectedMode(), true);
  assert.equal(passwordMatches('test-secret'), true);
  for (const wrong of ['wrong', '', null, ['test-secret']]) assert.equal(passwordMatches(wrong), false);
  assert.match(cookie('x', { headers: { 'x-forwarded-proto': 'https' } }, 7), /HttpOnly; SameSite=Strict.*Max-Age=604800; Secure/);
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
