import { linkSegments } from './links.js';
const $ = id => document.getElementById(id);
let sort = 'latest', offset = 0, currentMemo = null, loading = false, listVersion = 0, toastTimer, authenticated = false;
const date = value => new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const bytes = n => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000); }
function lock() {
  authenticated = false;
  listVersion++;
  currentMemo = null;
  $('memo-grid').replaceChildren();
  $('memo-count').textContent = '—';
  $('storage-text').textContent = '잠금 상태';
  $('storage-progress').value = 0;
  $('load-more').hidden = true;
  $('board-status').hidden = false;
  $('board-status').textContent = '비밀번호를 입력하면 메모를 볼 수 있습니다.';
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  if (!$('login').open) $('login').showModal();
}
async function request(path, options = {}) {
  const response = await fetch(`/api/${path}`, { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  let data;
  try { data = await response.json(); } catch { throw new Error('서버 응답을 읽지 못했습니다. 다시 시도해 주세요.'); }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('session')) lock();
    throw new Error(data.error || '요청에 실패했습니다.');
  }
  return data;
}
function card(memo) {
  const button = document.createElement('button'); button.className = 'memo-card';
  const title = document.createElement('h3'); title.textContent = memo.title;
  const preview = document.createElement('p'); preview.className = 'preview'; preview.textContent = memo.preview;
  const meta = document.createElement('div'); meta.className = 'meta';
  const time = document.createElement('time'); time.dateTime = memo.created_at; time.textContent = date(memo.created_at);
  const views = document.createElement('span'); views.textContent = `조회 ${Number(memo.views).toLocaleString()}`;
  meta.append(time, views); button.append(title, preview, meta);
  button.addEventListener('click', () => openMemo(memo.id));
  return button;
}
async function load(reset = false) {
  if (loading && !reset) return;
  const version = reset ? ++listVersion : listVersion;
  const requestedOffset = reset ? 0 : offset;
  loading = true; $('load-more').disabled = true;
  if (reset) { offset = 0; $('memo-grid').replaceChildren(); $('board-status').hidden = false; $('board-status').textContent = '메모를 불러오는 중입니다…'; $('load-more').hidden = true; }
  try {
    const data = await request(`memos?sort=${sort}&offset=${requestedOffset}`);
    if (version !== listVersion) return;
    $('memo-grid').append(...data.memos.map(card)); offset = requestedOffset + data.memos.length;
    $('board-status').hidden = offset > 0;
    $('board-status').textContent = '아직 메모가 없어요.\n첫 번째 생각을 남겨보세요.';
    $('load-more').hidden = !data.hasMore;
  } catch (error) {
    if (version !== listVersion) return;
    if (reset) { $('board-status').hidden = false; $('board-status').textContent = error.message; }
    else toast(error.message);
  } finally { if (version === listVersion) { loading = false; $('load-more').disabled = false; } }
}
async function updateStorage() {
  const version = listVersion;
  try {
    const data = await request('storage');
    if (version !== listVersion) return;
    $('memo-count').textContent = data.count.toLocaleString();
    $('storage-text').textContent = `${bytes(data.remainingBytes)} 남음 / ${bytes(data.totalBytes)}`;
    $('storage-progress').value = Math.min(100, data.usedBytes / data.totalBytes * 100);
    $('storage-progress').title = `${bytes(data.usedBytes)} 사용 중`;
  } catch (error) { if (version === listVersion) $('storage-text').textContent = error.message; }
}
async function refresh() { await load(true); await updateStorage(); }
async function openMemo(id) {
  const version = listVersion;
  try {
    const memo = await request(`memo?id=${encodeURIComponent(id)}`, { method: 'POST' });
    if (version !== listVersion) return;
    currentMemo = memo;
    $('reader-title').textContent = memo.title;
    $('reader-meta').textContent = `${date(memo.created_at)} · 조회 ${Number(memo.views).toLocaleString()}`;
    $('reader-content').replaceChildren(); $('reader-error').textContent = '';
    for (const part of linkSegments(memo.content)) {
      if (part.href) { const a = document.createElement('a'); a.href = part.href; a.textContent = part.text; a.target = '_blank'; a.rel = 'noopener noreferrer'; $('reader-content').append(a); }
      else $('reader-content').append(document.createTextNode(part.text));
    }
    history.replaceState(null, '', `?memo=${memo.id}`);
    if (!$('reader').open) $('reader').showModal();
  } catch (error) { toast(error.message); }
}
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => $(button.dataset.close).close());
$('login').addEventListener('cancel', event => event.preventDefault());
$('reader').addEventListener('close', () => { history.replaceState(null, '', location.pathname); if (authenticated) void load(true); });
$('new-memo').addEventListener('click', () => { $('editor-error').textContent = ''; $('editor').showModal(); });
$('content').addEventListener('input', () => { $('char-count').textContent = `${$('content').value.length.toLocaleString()} / 100,000`; });
$('memo-form').addEventListener('submit', async event => {
  event.preventDefault(); $('submit-memo').disabled = true; $('editor-error').textContent = '';
  try {
    await request('memos', { method: 'POST', body: JSON.stringify({ title: $('title').value, content: $('content').value }) });
    $('memo-form').reset(); $('char-count').textContent = '0 / 100,000'; $('editor').close(); toast('메모를 올렸습니다.'); await refresh();
  } catch (error) { $('editor-error').textContent = error.message; } finally { $('submit-memo').disabled = false; }
});
$('delete-memo').addEventListener('click', () => { $('delete-error').textContent = ''; $('delete-confirm').showModal(); });
$('delete-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!currentMemo) return; $('confirm-delete').disabled = true;
  try { await request(`memo?id=${currentMemo.id}`, { method: 'DELETE' }); currentMemo = null; $('delete-confirm').close(); $('reader').close(); toast('메모를 삭제했습니다.'); await refresh(); }
  catch (error) { $('delete-error').textContent = error.message; } finally { $('confirm-delete').disabled = false; }
});
$('copy-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); toast('메모 링크를 복사했습니다.'); } catch { $('reader-error').textContent = '주소창의 링크를 복사해 주세요.'; } });
for (const [id, value] of [['latest', 'latest'], ['popular', 'views']]) $(id).addEventListener('click', () => { if (sort === value) return; sort = value; $('latest').setAttribute('aria-pressed', String(sort === 'latest')); $('popular').setAttribute('aria-pressed', String(sort === 'views')); void refresh(); });
$('load-more').addEventListener('click', () => { void load(); });
$('login-form').addEventListener('submit', async event => {
  event.preventDefault(); $('login-submit').disabled = true; $('login-error').textContent = '';
  try { await request('session', { method: 'POST', body: JSON.stringify({ password: $('password').value }) }); authenticated = true; $('password').value = ''; $('login').close(); $('logout').hidden = false; await refresh(); const id = new URLSearchParams(location.search).get('memo'); if (id) await openMemo(id); }
  catch (error) { $('login-error').textContent = error.message; } finally { $('login-submit').disabled = false; }
});
$('logout').addEventListener('click', async () => { try { await request('session', { method: 'DELETE' }); lock(); } catch (error) { toast(error.message); } });
async function start() {
  try {
    const session = await request('session'); $('logout').hidden = !session.protected;
    if (!session.authenticated) { lock(); return; }
    authenticated = true;
    await refresh();
    const id = new URLSearchParams(location.search).get('memo'); if (id) await openMemo(id);
  } catch (error) { $('board-status').textContent = error.message; }
}
void start();
