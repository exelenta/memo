import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import files from '../api/files.js';
import { PGlite } from '@electric-sql/pglite';
import { neonConfig } from '@neondatabase/serverless';
import session from '../api/session.js';
import memos from '../api/memos.js';
import memo from '../api/memo.js';
import storage from '../api/storage.js';

// Neon의 HTTP 전송만 로컬 PostgreSQL로 교체. 실제 API/SQL은 그대로 실행.
const pg = new PGlite();
await pg.waitReady;
process.env.DATABASE_URL = 'postgresql://test:test@local.neon.tech/test';
const sqlErrors = [];
neonConfig.fetchFunction = async (_url, options) => {
  const body = JSON.parse(options.body);
  async function execute(connection, item) {
    const result = await connection.query(item.query, item.params);
    return { fields: result.fields || [], rows: result.rows.map(row => (result.fields || []).map(field => {
      const value = row[field.name];
      return value == null ? null : value instanceof Date ? value.toISOString().replace('T', ' ').replace('Z', '+00') : String(value);
    })) };
  }
  try {
    const result = body.queries ? await pg.transaction(async tx => ({ results: await Promise.all(body.queries.map(query => execute(tx, query))) })) : await execute(pg, body);
    return new Response(JSON.stringify(result));
  } catch (error) { sqlErrors.push(error.message); return new Response(JSON.stringify({ message: error.message }), { status: 400 }); }
};
const routes = { '/session': session, '/memos': memos, '/memo': memo, '/storage': storage, '/files': files };
async function call(path, method = 'GET', body, headers = {}) {
 const headerMap = Object.fromEntries(Object.entries({'content-type':'application/json',host:'localhost',...headers}).map(([k,v])=>[k.toLowerCase(),v]));
 const req = {url:path,method,headers:headerMap,body:body===undefined?undefined:JSON.stringify(body)};
 const resultHeaders=new Headers();let output;
 const res={statusCode:200,setHeader(k,v){resultHeaders.set(k,v);},end(value){output=value;}};
 await routes[new URL(path,'http://localhost').pathname](req,res);
 return {status:res.statusCode,data:JSON.parse(output),headers:resultHeaders};
}
after(async()=>{await pg.close();});

test('실제 PostgreSQL: 작성 → 목록 → 조회수 → 삭제 → 용량 반환', async () => {
  let response = await call('/storage');
  assert.equal(response.status, 200, sqlErrors.join('\n'));
  assert.equal(response.data.usedBytes, 0);
  const first = await call('/memos', 'POST', { title: '첫 메모', content: '한글 https://example.com' });
  assert.equal(first.status, 201, sqlErrors.join('\n'));
  const second = await call('/memos', 'POST', { title: '둘째 메모', content: '<script>test</script>' });
  assert.equal(second.status, 201);
  response = await call('/memos');
  assert.equal(response.data.memos[0].id, second.data.id);
  assert.equal(response.data.memos.length, 2);
  assert.match(response.data.memos[0].created_at, /^\d{4}-\d{2}-\d{2}T/);
  response = await call(`/memo?id=${first.data.id}`, 'POST');
  assert.equal(response.data.views, '1');
  response = await call('/memos?sort=views');
  assert.equal(response.data.memos[0].id, first.data.id);
  response = await call('/storage');
  assert.equal(response.data.count, 2);
  assert.equal(response.data.usedBytes, Buffer.byteLength('첫 메모한글 https://example.com둘째 메모<script>test</script>'));
  assert.equal((await call(`/memo?id=${first.data.id}`, 'DELETE')).status, 200);
  assert.equal((await call(`/memo?id=${first.data.id}`, 'DELETE')).status, 404);
  assert.equal((await call(`/memo?id=${first.data.id}`, 'POST')).status, 404);
  await call(`/memo?id=${second.data.id}`, 'DELETE');
  response = await call('/storage');
  assert.equal(response.data.usedBytes, 0);
  assert.equal(response.data.count, 0);
});

test('동시 업로드도 저장 한도 초과 불가, 실패 시 용량 예약 없음', async () => {
  process.env.MEMO_STORAGE_LIMIT_MB = String(100 / 1024 / 1024);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => call('/memos', 'POST', { title: String(i), content: 'x'.repeat(19) })));
  const success = results.filter(result => result.status === 201);
  assert.equal(success.length, 5);
  assert.equal(results.filter(result => result.status === 507).length, 7);
  assert.equal((await call('/storage')).data.usedBytes, 100);
  await Promise.all(success.map(result => call(`/memo?id=${result.data.id}`, 'DELETE')));
  assert.equal((await call('/storage')).data.usedBytes, 0);
  delete process.env.MEMO_STORAGE_LIMIT_MB;
});

test('API 비밀번호 보호·로그인·변경 시 쿠키 무효·Origin·입력 검사', async () => {
  process.env.APP_PASSWORD = 'secret';
  for (const path of ['/memos', '/storage']) assert.equal((await call(path)).status, 401);
  assert.equal((await call('/memo?id=bad', 'DELETE')).status, 401);
  assert.equal((await call('/session', 'POST', { password: 'wrong' })).status, 401);
  const login = await call('/session', 'POST', { password: 'secret' });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/memos', 'GET', undefined, { Cookie: cookie })).status, 200);
  assert.equal((await call('/memos', 'POST', { title: 'x', content: 'y' }, { Cookie: cookie, Origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/memos', 'POST', { title: '', content: 'y' }, { Cookie: cookie })).status, 400);
  assert.equal((await call('/memo?id=bad', 'DELETE', undefined, { Cookie: cookie })).status, 400);
  const logout = await call('/session', 'DELETE');
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
  process.env.APP_PASSWORD = 'changed';
  assert.equal((await call('/memos', 'GET', undefined, { Cookie: cookie })).status, 401);
  delete process.env.APP_PASSWORD;
  assert.deepEqual(sqlErrors, []);
});

test('목록 30개씩 페이지 처리', async () => {
  const ids = [];
  for (let i = 0; i < 32; i++) ids.push((await call('/memos', 'POST', { title: `글 ${i}`, content: '본문' })).data.id);
  const first = (await call('/memos')).data;
  const second = (await call('/memos?offset=30')).data;
  assert.equal(first.memos.length, 30); assert.equal(first.hasMore, true);
  assert.equal(second.memos.length, 2); assert.equal(second.hasMore, false);
  assert.equal(new Set([...first.memos, ...second.memos].map(row => row.id)).size, 32);
  for (const id of ids) await call(`/memo?id=${id}`, 'DELETE');
});

test('Markdown edit, revision conflict, search and categories', async()=>{
 const before=(await call('/storage')).data.usedBytes;
 const created=await call('/memos','POST',{title:'Edit target',content:'## Before',category:'Academics',format:'markdown'});
 assert.equal(created.status,201,sqlErrors.join('\n'));
 const id=created.data.id;
 let opened=(await call('/memo?id='+id,'POST')).data;
 assert.equal(opened.format,'markdown');assert.equal(opened.category,'Academics');
 const revision=opened.updated_at;
 const edited=await call('/memo?id='+id,'PATCH',{title:'Edited',content:'## After\nLonger body',category:'Research',format:'markdown',revision});
 assert.equal(edited.status,200,JSON.stringify(edited.data)+sqlErrors.join('\n'));
 assert.equal((await call('/memo?id='+id,'PATCH',{title:'Conflict',content:'stale',revision:'2000-01-01T00:00:00.000Z'})).status,409);
 const found=(await call('/memos?q=Longer&category=Research')).data;
 assert.equal(found.memos.length,1);assert.equal(found.memos[0].title,'Edited');
 assert.ok(found.categories.some(c=>c.category==='Research'));
 assert.equal((await call('/storage')).data.usedBytes-before,Buffer.byteLength('Edited## After\nLonger body'));
 await call('/memo?id='+id,'DELETE');assert.equal((await call('/storage')).data.usedBytes,before);
});

test('Files persist, quota counts raw bytes and cascade delete returns space',async()=>{
 const before=(await call('/storage')).data.usedBytes;
 const created=await call('/memos','POST',{title:'Files',content:'Body'});
 const id=created.data.id,payload={name:'notes.pdf',type:'application/pdf',data:Buffer.from('%PDF sample data').toString('base64')};
 const upload=await call('/files?memo='+id,'POST',payload);
 assert.equal(upload.status,201,JSON.stringify(upload.data)+sqlErrors.join('\n'));
 const file=(await call('/files?id='+upload.data.id)).data;assert.equal(file.data,payload.data);
 assert.equal(file.type,'application/pdf');assert.equal(Number(file.bytes),Buffer.from(payload.data,'base64').length);
 assert.equal((await call('/memo?id='+id,'POST')).data.files.length,1);
 const used=(await call('/storage')).data.usedBytes;
 const invalid=await call('/files?memo='+id,'POST',{...payload,data:'!!!'});assert.equal(invalid.status,400);
 assert.equal((await call('/files?memo='+id,'POST',{...payload,data:Buffer.alloc(2097153).toString('base64')})).status,413);
 assert.equal((await call('/storage')).data.usedBytes,used);
 await call('/files?id='+upload.data.id,'DELETE');
 assert.equal((await call('/storage')).data.usedBytes,before+Buffer.byteLength('FilesBody'));
 const html=await call('/files?memo='+id,'POST',{name:'page.html',type:'text/html',data:Buffer.from('<script>alert(1)</script>').toString('base64')});
 assert.equal(html.data.type,'application/octet-stream');
 await call('/files?memo='+id,'POST',payload);
 await call('/memo?id='+id,'DELETE');
 assert.equal((await call('/files?id='+html.data.id)).status,404);
 assert.equal((await call('/storage')).data.usedBytes,before);
 assert.deepEqual(sqlErrors,[]);
});

test('Failed edits and concurrent file uploads never over-reserve quota',async()=>{
 const created=await call('/memos','POST',{title:'T',content:'C'});
 const id=created.data.id;
 process.env.MEMO_STORAGE_LIMIT_MB=String(12/1048576);
 const uploads=await Promise.all(Array.from({length:5},(_,i)=>call('/files?memo='+id,'POST',{name:'f'+i,data:Buffer.alloc(5).toString('base64')})));
 assert.equal(uploads.filter(r=>r.status===201).length,2);
 assert.equal((await call('/storage')).data.usedBytes,12);
 assert.equal((await call('/memo?id='+id,'PATCH',{title:'Too much',content:'x'.repeat(50)})).status,507);
 assert.equal((await call('/storage')).data.usedBytes,12);
 assert.equal((await call('/memo?id='+id,'POST')).data.title,'T');
 await call('/memo?id='+id,'DELETE');assert.equal((await call('/storage')).data.usedBytes,0);
 delete process.env.MEMO_STORAGE_LIMIT_MB;
 process.env.APP_PASSWORD='file-secret';
 assert.equal((await call('/files?id='+id)).status,401);
 assert.equal((await call('/files?memo='+id,'POST',{})).status,401);
 delete process.env.APP_PASSWORD;
 assert.deepEqual(sqlErrors,[]);
});

test('Category choices are fixed and empty category defaults to General',async()=>{const result=await call('/memos','POST',{title:'Category',content:'Body'});assert.equal((await call('/memo?id='+result.data.id,'POST')).data.category,'General');assert.equal((await call('/memos','POST',{title:'bad',content:'body',category:'Other'})).status,400);await call('/memo?id='+result.data.id,'DELETE');});
