import { CATEGORIES, normalizeCategory } from './categories.js';
import { dailyLyric } from './lyrics.js';
import { renderContent } from './markdown.js';
const $ = id => document.getElementById(id);
const state = { sort:'latest', category:'', q:'', offset:0, version:0, readerVersion:0, current:null, editing:null, pending:[], existing:[], removed:new Set(), dirty:false, authenticated:false, registered:false, saving:false, urls:[], categories:[], count:0 };
const date = value => new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const bytes = n => Number(n)<1024 ? n+' B' : Number(n)<1048576 ? (n/1024).toFixed(1)+' KB' : (n/1048576).toFixed(1)+' MB';
let toastTimer, searchTimer, draftTimer, deferredInstall;
function toast(message) { $('toast').textContent=message; $('toast').hidden=false; clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500); }
function show(id) { if (!$(id).open) $(id).showModal(); }
function clearUrls(){for(const url of state.urls)URL.revokeObjectURL(url);state.urls=[];}
function lock() {
  state.authenticated=false;state.registered=false;$('devices-button').hidden=true;$('device-list').replaceChildren();state.version++;state.readerVersion++;state.current=null;clearUrls();
  $('memo-grid').replaceChildren();$('categories').replaceChildren();$('memo-count').textContent='—';$('storage-text').textContent='보관함이 잠겨 있습니다.';$('storage-progress').value=0;$('load-more').hidden=true;
  state.dirty=false;state.pending=[];state.existing=[];state.editing=null;state.removed.clear();$('memo-form').reset();$('editor-preview').replaceChildren();$('pending-files').replaceChildren();
  $('reader-content').replaceChildren();$('reader-files').replaceChildren();$('reader-title').textContent='';$('reader-meta').textContent='';$('toc').replaceChildren();
  clearTimeout(draftTimer);draftTimer=0;clearDrafts();
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  $('board-status').hidden=false;$('board-status').textContent='비밀번호를 입력해 보관함을 열어 주세요.';show('login');
}
async function request(path,options={}) {
  const response=await fetch('/api/'+path,{cache:'no-store',...options,headers:{'Content-Type':'application/json',...options.headers}});
  let data;try{data=await response.json();}catch{throw Error('서버 응답을 확인하지 못했습니다. 다시 시도해 주세요.');}
  if(!response.ok){if(response.status===401&&!path.startsWith('session'))lock();throw Error(data.error||'요청을 처리하지 못했습니다.');}
  return data;
}
function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function categories() {
  $('categories').replaceChildren();
  const items=CATEGORIES.map(category=>({category,count:Number(state.categories.find(c=>c.category===category)?.count||0)}));
  for(const item of items){
    const button=element('button','');button.setAttribute('aria-pressed',String(item.category===state.category));
    button.append(element('span','',item.category||'모든 기록'),element('span','',String(item.count)));
    button.onclick=()=>{state.category=item.category;$('list-title').textContent=item.category||'모든 기록';void load(true);categories();};
    $('categories').append(button);
  }

}
function card(memo,index){
  const button=element('button','entry');const body=element('div');
  body.append(element('span','entry-kicker',normalizeCategory(memo.category)));
  body.append(element('h3','',memo.title),element('p','entry-preview',memo.preview.replace(/[#*>\x60~[\]]/g,'')));
  const meta=element('div','meta');const time=element('time','',date(memo.created_at));time.dateTime=memo.created_at;
  meta.append(time,element('span','','조회 '+Number(memo.views).toLocaleString()));
  if(Number(memo.file_count))meta.append(element('span','','첨부 '+memo.file_count));
  body.append(meta);button.append(element('span','entry-number',String(index+1).padStart(2,'0')),body,element('span','entry-arrow','↗'));
  button.onclick=()=>void openMemo(memo.id);return button;
}
async function load(reset=false){
  const version=reset?++state.version:state.version;const offset=reset?0:state.offset;
  $('load-more').disabled=true;
  if(reset){state.offset=0;$('memo-grid').replaceChildren();$('board-status').hidden=false;$('board-status').textContent='기록을 불러오고 있습니다.';$('load-more').hidden=true;}
  try{
    const data=await request('memos?'+new URLSearchParams({sort:state.sort,category:state.category,q:state.q,offset}));
    if(version!==state.version)return;
    $('memo-grid').append(...data.memos.map((m,i)=>card(m,offset+i)));state.offset=offset+data.memos.length;
    state.categories=data.categories;categories();$('board-status').hidden=state.offset>0;
    $('board-status').textContent=state.q||state.category?'조건에 맞는 기록이 없습니다.':'아직 비어 있는 첫 페이지.\n첫 번째 이야기를 남겨 보세요.';
    $('load-more').hidden=!data.hasMore;$('result-label').textContent=state.q?'SEARCH RESULTS':'LATEST ENTRIES';
  }catch(error){if(version===state.version){$('board-status').hidden=false;$('board-status').textContent=error.message;}}
  finally{if(version===state.version)$('load-more').disabled=false;}
}
async function storage(){
  const version=state.version;
  try{const data=await request('storage');if(version!==state.version)return;state.count=data.count;$('memo-count').textContent=data.count.toLocaleString();$('storage-progress').value=Math.min(100,data.usedBytes/data.totalBytes*100);$('storage-text').textContent=bytes(data.remainingBytes)+' 남음 / '+bytes(data.totalBytes);categories();}
  catch(error){if(version===state.version)$('storage-text').textContent=error.message;}
}
async function refresh(){await load(true);await storage();}
async function openMemo(id){
  const version=++state.readerVersion;
  try{
    const memo=await request('memo?id='+encodeURIComponent(id),{method:'POST'});
    if(version!==state.readerVersion||!state.authenticated)return;
    clearUrls();state.current=memo;$('reader-title').textContent=memo.title;$('reader-category').textContent=normalizeCategory(memo.category);
    $('reader-meta').textContent=date(memo.created_at)+' · 조회 '+Number(memo.views).toLocaleString()+(memo.updated_at&&new Date(memo.updated_at)>new Date(memo.created_at)?' · '+date(memo.updated_at)+' 수정':'');
    $('reader-error').textContent='';renderContent($('reader-content'),memo.content);renderFiles(memo.files||[]);
    $('toc').replaceChildren();const headings=$('reader-content').querySelectorAll('h1,h2,h3');
    if(headings.length){$('toc').append(element('p','','ON THIS PAGE'));headings.forEach((h,i)=>{h.id='section-'+i;const a=element('a','',h.textContent);a.href='#'+h.id;a.onclick=e=>{e.preventDefault();h.scrollIntoView({behavior:'smooth',block:'start'});};$('toc').append(a);});}
    history.replaceState(null,'','?memo='+memo.id);show('reader');$('reader').scrollTop=0;
  }catch(error){toast(error.message);}
}
function fileBlob(file){const raw=atob(file.data);const data=Uint8Array.from(raw,c=>c.charCodeAt(0));return new Blob([data],{type:file.type});}
function blobUrl(blob){const url=URL.createObjectURL(blob);state.urls.push(url);return url;}
function download(blob,name){const a=element('a');a.href=blobUrl(blob);a.download=name;document.body.append(a);a.click();a.remove();}
function renderFiles(files){
  $('reader-files').replaceChildren();if(!files.length)return;$('reader-files').append(element('h2','','함께 보관한 파일 · '+files.length));
  for(const file of files){
    const wrap=element('div','attachment'),head=element('div','attachment-head'),info=element('div','attachment-info'),actions=element('div','attachment-actions');
    const ext=file.name.includes('.')?file.name.split('.').pop().slice(0,5).toUpperCase():'FILE';
    info.append(element('p','attachment-name',file.name),element('span','muted',bytes(file.bytes)));head.append(element('span','file-badge',ext),info,actions);wrap.append(head);
    let cached,preview;
    async function get(){if(!cached)cached=await request('files?id='+file.id);return cached;}
    const dl=element('button','text-button','저장 ↓');dl.onclick=async()=>{dl.disabled=true;try{download(fileBlob(await get()),file.name);}catch(e){toast(e.message);}finally{dl.disabled=false;}};actions.append(dl);
    if(/^(image\/|audio\/|video\/|application\/pdf$)/.test(file.type)){
      const view=element('button','text-button','미리보기');actions.prepend(view);
      view.onclick=async()=>{if(preview){preview.hidden=!preview.hidden;view.textContent=preview.hidden?'미리보기':'접기';return;}view.disabled=true;
        const readerVersion=state.readerVersion;
        try{const data=await get();if(readerVersion!==state.readerVersion)return;const url=blobUrl(fileBlob(data));preview=element('div','file-preview');let media;
          if(file.type.startsWith('image/')){media=element('img');media.alt=file.name;}
          else if(file.type==='application/pdf'){media=element('iframe');media.title=file.name;}
          else{media=element(file.type.startsWith('audio/')?'audio':'video');media.controls=true;}
          media.src=url;preview.append(media);wrap.append(preview);view.textContent='접기';
        }catch(e){toast(e.message);}finally{view.disabled=false;}
      };
    }
    $('reader-files').append(wrap);
  }
}
function draftValue(){return {id:state.editing?.id||null,revision:state.editing?.updated_at||null,title:$('title').value,content:$('content').value,category:$('category').value};}
function updatePreview(){renderContent($('editor-preview'),$('content').value);$('char-count').textContent=$('content').value.length.toLocaleString()+' / 100,000';}
// 글마다 따로 보관해 다른 글을 수정해도 새 글 초안을 덮어쓰지 않습니다.
function draftKey(id=state.editing?.id){return 'memo-draft:'+(id||'new');}
function clearDrafts(){for(const key of Object.keys(sessionStorage))if(key.startsWith('memo-draft'))sessionStorage.removeItem(key);}
function saveDraft(){clearTimeout(draftTimer);draftTimer=0;try{sessionStorage.setItem(draftKey(),JSON.stringify(draftValue()));$('draft-status').textContent='이 탭에 임시 보관됨';}catch{$('draft-status').textContent='임시 보관 불가 · 저장해 주세요';}}
function changed(){state.dirty=true;updatePreview();clearTimeout(draftTimer);draftTimer=setTimeout(saveDraft,400);}
function openEditor(memo=null){
  state.editing=memo?{id:memo.id,updated_at:memo.updated_at}:null;state.pending=[];state.existing=[...(memo?.files||[])];state.removed.clear();state.dirty=false;
  let value=memo||{title:'',content:'',category:'General'};
  try{const draft=JSON.parse(sessionStorage.getItem(draftKey())||'null');if(draft&&draft.id===(memo?.id||null)&&(!memo||draft.revision===memo.updated_at)){value=draft;state.dirty=true;toast('이 탭에서 작성 중이던 내용을 복원했습니다.');}}catch{}
  for(const id of ['title','content','category'])$(id).value=id==='category'?normalizeCategory(value.category):(value[id]??'');
  $('editor-error').textContent='';$('draft-status').textContent=memo?'기록 수정 중':'새로운 기록';setPreview(false);renderPending();updatePreview();show('editor');$('editor').scrollTop=0;$('title').focus();
}
function closeEditor(){if(state.saving)return;if(state.dirty&&!confirm('작성 중인 내용이 있습니다. 편집기를 닫을까요? 텍스트는 이 탭에 임시 보관됩니다. 첨부 대기 파일은 사라집니다.'))return;if(draftTimer)saveDraft();$('editor').close();state.dirty=false;}
function setPreview(value){$('editor-body').classList.toggle('preview-only',value);$('write-tab').setAttribute('aria-pressed',String(!value));$('preview-tab').setAttribute('aria-pressed',String(value));updatePreview();}
function renderPending(){
  $('pending-files').replaceChildren();
  for(const file of [...state.existing.filter(f=>!state.removed.has(f.id)),...state.pending]){
    const row=element('div','pending-file');row.append(element('span','',file.name),element('span','muted',bytes(file.size??file.bytes)));
    const remove=element('button','','제외 ×');remove.type='button';remove.disabled=state.saving;remove.onclick=()=>{if(file.id)state.removed.add(file.id);else state.pending=state.pending.filter(f=>f!==file);state.dirty=true;renderPending();};row.append(remove);$('pending-files').append(row);
  }
}
function addFiles(files){for(const file of files){if(!file.size||file.size>2097152){toast(file.name+': 0 B 초과, 2 MB 이하 파일만 첨부할 수 있습니다.');continue;}state.pending.push(file);state.dirty=true;}renderPending();}
async function base64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));r.readAsDataURL(file);});}
$('memo-form').onsubmit=async e=>{
  e.preventDefault();if(state.saving)return;state.saving=true;$('submit-memo').disabled=true;$('editor-error').textContent='';
  for(const input of $('memo-form').querySelectorAll('input,textarea,select,button'))input.disabled=true;
  try{
    const data={...draftValue(),revision:state.editing?.updated_at};
    const result=await request(state.editing?'memo?id='+state.editing.id:'memos',{method:state.editing?'PATCH':'POST',body:JSON.stringify(data)});
    clearTimeout(draftTimer);draftTimer=0;sessionStorage.removeItem(draftKey());
    state.editing={id:result.id,updated_at:result.updated_at};
    while(state.removed.size){const id=state.removed.values().next().value;await request('files?id='+id,{method:'DELETE'});state.removed.delete(id);state.existing=state.existing.filter(f=>f.id!==id);}
    while(state.pending.length){const file=state.pending[0];const uploaded=await request('files?memo='+result.id,{method:'POST',body:JSON.stringify({name:file.name,type:file.type,data:await base64(file)})});state.pending.shift();state.existing.push(uploaded);}
    state.dirty=false;$('editor').close();toast('기록을 저장했습니다.');await refresh();await openMemo(result.id);
  }catch(error){$('editor-error').textContent=(state.editing?'본문 저장 후 파일 처리 중이라면, 남은 파일을 확인하고 다시 저장해 주세요. ':'')+error.message;state.dirty=true;saveDraft();}
  finally{state.saving=false;for(const input of $('memo-form').querySelectorAll('input,textarea,select,button'))input.disabled=false;renderPending();}
};
$('new-memo').onclick=()=>{if(state.authenticated)openEditor();else show('login');};
$('edit-memo').onclick=()=>{if(state.current)openEditor(state.current);};
$('close-editor').onclick=closeEditor;$('editor').addEventListener('cancel',e=>{e.preventDefault();closeEditor();});
$('close-reader').onclick=()=>$('reader').close();$('reader').onclose=()=>{state.readerVersion++;clearUrls();history.replaceState(null,'',location.pathname);if(state.authenticated)void load(true);};
$('cancel-delete').onclick=()=>$('delete-confirm').close();$('delete-memo').onclick=()=>{$('delete-error').textContent='';show('delete-confirm');};
$('delete-form').onsubmit=async e=>{e.preventDefault();if(!state.current)return;$('confirm-delete').disabled=true;try{await request('memo?id='+state.current.id,{method:'DELETE'});state.current=null;$('delete-confirm').close();$('reader').close();toast('기록을 삭제했습니다.');await refresh();}catch(error){$('delete-error').textContent=error.message;}finally{$('confirm-delete').disabled=false;}};
$('copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);toast('기록 링크를 복사했습니다.');}catch{$('reader-error').textContent='주소창의 링크를 복사해 주세요.';}};
$('export-md').onclick=()=>{if(state.current)download(new Blob([state.current.content],{type:'text/plain;charset=utf-8'}),state.current.title.replace(/[\\/:*?"<>|]/g,'_')+'.md');};
for(const id of ['title','content','category'])$(id).addEventListener('input',changed);
$('write-tab').onclick=()=>setPreview(false);$('preview-tab').onclick=()=>setPreview(true);
for(const button of document.querySelectorAll('[data-wrap],[data-prefix]'))button.onclick=()=>{const t=$('content'),start=t.selectionStart,end=t.selectionEnd,selected=t.value.slice(start,end)||'텍스트';const inserted=button.dataset.wrap?button.dataset.wrap+selected+button.dataset.wrap:button.dataset.prefix+selected;t.setRangeText(inserted,start,end,'select');t.focus();changed();};
$('insert-link').onclick=()=>{const t=$('content');t.setRangeText('['+(t.value.slice(t.selectionStart,t.selectionEnd)||'링크 이름')+'](https://example.com)',t.selectionStart,t.selectionEnd,'select');changed();t.focus();};
$('attach-button').onclick=()=>$('file-input').click();$('file-input').onchange=e=>{addFiles(e.target.files);e.target.value='';};
$('import-button').onclick=()=>$('import-file').click();$('import-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>400000)throw Error('텍스트 파일은 400 KB 이하만 가져올 수 있습니다.');const text=await f.text();if(text.length>100000)throw Error('본문은 100,000자까지 가능합니다.');if($('content').value&&!confirm('현재 본문을 파일 내용으로 바꿀까요?'))return;$('content').value=text;if(!$('title').value)$('title').value=f.name.replace(/\.(md|markdown|txt)$/i,'');changed();}catch(error){toast(error.message);}finally{e.target.value='';}};
$('drop-zone').ondragover=e=>{e.preventDefault();if(!state.saving)$('drop-zone').classList.add('dragging');};$('drop-zone').ondragleave=()=>$('drop-zone').classList.remove('dragging');$('drop-zone').ondrop=e=>{e.preventDefault();$('drop-zone').classList.remove('dragging');if(!state.saving)addFiles(e.dataTransfer.files);};
$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.q=$('search').value.trim();void load(true);},250);};$('sort').onchange=()=>{state.sort=$('sort').value;void load(true);};$('load-more').onclick=()=>void load();
$('login').addEventListener('cancel',e=>e.preventDefault());$('login-form').onsubmit=async e=>{e.preventDefault();$('login-submit').disabled=true;$('login-error').textContent='';try{await request('session',{method:'POST',body:JSON.stringify({password:$('password').value})});state.authenticated=true;$('password').value='';$('login').close();$('logout').hidden=false;$('devices-button').hidden=false;await refresh();const id=new URLSearchParams(location.search).get('memo');if(id)await openMemo(id);await openDevices();}catch(error){$('login-error').textContent=error.message;}finally{$('login-submit').disabled=false;}};
$('logout').onclick=async()=>{if(state.dirty&&!confirm('작성 중인 내용을 지우고 잠글까요?'))return;if(state.registered&&!confirm('잠그면 이 기기의 등록도 해제됩니다. 다음에는 비밀번호를 입력해야 합니다. 잠글까요?'))return;try{await request('session',{method:'DELETE'});lock();}catch(error){toast(error.message);}};
function deviceName(){
  const ua=navigator.userAgent;
  const device=/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?'iPad':/Android/.test(ua)?'Android':/Macintosh/.test(ua)?'Mac':/Windows/.test(ua)?'Windows':/Linux/.test(ua)?'Linux':'내 기기';
  const browser=/Edg/.test(ua)?'Edge':/SamsungBrowser/.test(ua)?'삼성 인터넷':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'';
  return [device,browser].filter(Boolean).join(' · ');
}
async function loadDevices(){
  const {devices}=await request('devices');if(!state.authenticated)return;
  state.registered=devices.some(d=>d.current&&d.registered);$('device-register').hidden=state.registered;$('device-name').disabled=state.registered;
  $('device-list').replaceChildren(...devices.map(device=>{
    const row=element('div','device'),info=element('div'),remove=element('button','',device.registered?'해제':'로그아웃');
    info.append(element('span','',(device.registered?device.name:'등록하지 않은 로그인')+(device.current?' (이 기기)':'')),element('p','muted',device.registered?'최근 접속 '+date(device.last_seen_at):'로그인 '+date(device.created_at)));
    remove.type='button';remove.onclick=async()=>{
      if(!confirm(device.current?'이 기기에서 로그아웃할까요? 작성 중인 임시글도 지워집니다.':'이 기기의 접속을 끊을까요?'))return;
      remove.disabled=true;$('device-error').textContent='';
      try{await request('devices?id='+device.id,{method:'DELETE'});if(device.current)lock();else await loadDevices();}
      catch(error){$('device-error').textContent=error.message;remove.disabled=false;}
    };
    row.append(info,remove);return row;
  }));
}
async function openDevices(){
  $('device-error').textContent='';$('device-name').value=deviceName();
  try{await loadDevices();if(state.authenticated)show('devices');}catch(error){toast(error.message);}
}
$('devices-button').onclick=()=>void openDevices();$('close-devices').onclick=()=>$('devices').close();
$('device-form').onsubmit=async e=>{
  e.preventDefault();$('register-device').disabled=true;$('device-error').textContent='';
  try{await request('devices',{method:'POST',body:JSON.stringify({name:$('device-name').value})});await loadDevices();toast('이 기기를 등록했습니다.');}
  catch(error){$('device-error').textContent=error.message;}finally{$('register-device').disabled=false;}
};
window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue='';}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('install').hidden=false;});
$('install').onclick=async()=>{if(deferredInstall){await deferredInstall.prompt();const r=await deferredInstall.userChoice;if(r.outcome==='accepted')$('install').hidden=true;deferredInstall=null;}};
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
window.addEventListener('offline',()=>toast('오프라인입니다. 다시 연결한 뒤 기록을 불러오거나 저장해 주세요.'));
async function start(){try{const session=await request('session');$('logout').hidden=!session.protected;if(!session.authenticated){lock();return;}state.authenticated=true;state.registered=session.registered;$('devices-button').hidden=!session.protected;await refresh();const id=new URLSearchParams(location.search).get('memo');if(id)await openMemo(id);}catch(error){$('board-status').textContent=error.message;}}
void start();

function updateDailyLyric(){const entry=dailyLyric();$('daily-line').textContent=entry.line;$('lyric-date').textContent=entry.day.replaceAll('-', '.');$('lyric-date').dateTime=entry.day;$('lyric-artist').textContent=entry.artist;$('lyric-song').textContent=entry.song+' ↗';$('lyric-song').href=entry.url;}
updateDailyLyric();setInterval(updateDailyLyric,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateDailyLyric();});

$('list-title').onclick=()=>{state.category='';$('list-title').textContent='모든 기록';categories();void load(true);};
