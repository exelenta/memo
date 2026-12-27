import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import session from './api/session.js';
import memos from './api/memos.js';
import memo from './api/memo.js';
import storage from './api/storage.js';
import files from './api/files.js';
import devices from './api/devices.js';
const handlers={'/api/session':session,'/api/memos':memos,'/api/memo':memo,'/api/storage':storage,'/api/files':files,'/api/devices':devices};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(handlers[pathname])return handlers[pathname](req,res);
 if(pathname.includes('..')||!/^\/[a-zA-Z0-9_./-]*$/.test(pathname)){res.writeHead(404);return res.end();}
 const file=pathname==='/'?'index.html':pathname.slice(1),ext='.'+file.split('.').pop();
 try{const content=await readFile(new URL('public/'+file,import.meta.url));res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':'no-store'});res.end(content);}
 catch{res.writeHead(404);res.end('Not found');}
});
server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('Local: http://127.0.0.1:'+server.address().port));
