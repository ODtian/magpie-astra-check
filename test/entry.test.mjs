import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {ASTRA_ROUTE as ROUTE,CATALOG} from '../lib/gateway.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const listen=s=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>resolve(s.address().port));});
const close=s=>new Promise(resolve=>{s.close(resolve);s.closeAllConnections?.();});
async function unused(){const s=http.createServer(),p=await listen(s);await close(s);return p;}
test('real plugin hook through loopback HTTP: explicit selection, safe results, one pinned account, late SSE failure and no auth/data leak',async t=>{
 const reqs=[];let enabled=true,available=true,efforts=true;
 const LUNA='codex/gpt-6-luna';const row=(id,reasoning_levels)=>({id,owned_by:'codex',reasoning_levels,native_endpoints:['/v1/responses']});
 const ms=http.createServer(async(req,res)=>{
   if(req.url===CATALOG){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[
     {provider:'codex',id:'1',pin:'codex/1',kind:'account',on:true,user:'user-a@example.invalid',models:[row(LUNA,['low','medium'])]},
     {provider:'codex',id:'2',pin:'codex/2',kind:'account',on:enabled,user:'user-b@example.invalid',models:available?[row(ROUTE,efforts?['high','max']:['high'])]:[row(LUNA,['low'])]},
     {provider:'codex',id:'key',pin:'codex/key',kind:'key',on:true,user:'not-a-subscription',models:[row(ROUTE,['max'])]}] }));return;}
   if(req.url!=='/v1/responses'){res.writeHead(404).end();return;}
   const chunks=[];for await(const x of req)chunks.push(x);const b=JSON.parse(Buffer.concat(chunks));
   reqs.push({b,headers:req.headers});res.writeHead(200,{'Content-Type':'text/event-stream','x-magpie-provider':'codex','x-magpie-model':b.model});
   const frame=e=>'data: '+JSON.stringify(e)+'\r\n\r\n';res.write(frame({type:'response.created',response:{model:b.model.slice(6),reasoning:b.reasoning,top_p:.98}}));
   if(b.input[0].content.some(p=>p.type==='input_audio'))res.end(frame({type:'error',error:{code:'unsupported_parameter',message:'input_audio not supported: REDACT_ME@example.invalid'}}));
   else res.end(frame({type:'response.output_text.delta',delta:'OK'})+frame({type:'response.completed',response:{status:'completed'}}));
 });
 const gw=await listen(ms);t.after(()=>close(ms));const port=await unused();
 const child=fork(new URL('./fixture-host.mjs',import.meta.url),[String(port),String(gw)],{stdio:['ignore','ignore','ignore','ipc']});
 const exited=once(child,'exit');t.after(async()=>{if(child.exitCode===null){child.kill();await exited;}});
 await Promise.race([once(child,'message'),exited.then(()=>{throw Error('hook did not start');}),delay(7500,null,{ref:false}).then(()=>{throw Error('hook did not signal ready');})]);
 const base='http://127.0.0.1:'+port, get=(path,headers={})=>fetch(base+path,{headers,redirect:'manual'});
 assert.equal(reqs.length,0);
 assert.equal((await get('/',{origin:'null','sec-fetch-mode':'cors'})).status,403);
 assert.equal((await get('/api/accounts')).status,403);
 assert.equal((await get('/api/accounts',{origin:'https://external.invalid'})).status,403);
 const page=await new Promise((ok,no)=>http.get(base+'/',r=>{let text='';r.setEncoding('utf8');r.on('data',b=>text+=b);r.on('end',()=>ok({text,headers:r.headers}));}).on('error',no));const token=page.text.match(/name="ac" content="([0-9a-f]{64})"/)?.[1];assert(token);
 assert.equal(page.headers['access-control-allow-origin'],undefined);
 const headers={'x-astra-check':token,origin:'null'};const send=(b)=>fetch(base+'/api/run',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(b)});
 const listed=await (await get('/api/accounts',headers)).json();assert.equal(listed.accounts.length,2);assert.equal(reqs.length,0);
 const spec={account:listed.accounts[1].key,model:ROUTE,effort:'max',consent:true,methods:['top_p','audio']};
 assert.equal((await send({...spec,url:'https://external.invalid/'})).status,400);assert.equal((await send({...spec,consent:false})).status,400);
 assert.equal((await send({...spec,account:'codex/1'})).status,409);
 assert.equal((await send({...spec,model:'group/gpt-6.3-astra'})).status,400);
 assert.equal((await send({...spec,model:LUNA})).status,409);
 assert.equal((await send({...spec,effort:'medium'})).status,409);assert.equal(reqs.length,0);
 const report=await (await send(spec)).json();assert.equal(report.calls,2);
 assert.deepEqual(report.checks.map(c=>c.result),['observed_0_98','explicit_rejection']);assert.equal(reqs.length,2);
 assert(reqs.every(x=>decodeURIComponent(x.headers['x-magpie-account'])==='codex/2'&&x.b.model===ROUTE&&x.b.reasoning.effort==='max'&&!x.headers.authorization));
 const luna=await (await send({account:listed.accounts[0].key,model:LUNA,effort:'low',consent:true,methods:['top_p','persistent']})).json();
 assert.equal(luna.calls,2);assert.deepEqual(luna.checks.map(c=>c.result),['observed_value','echo_match']);
 assert.equal(luna.model,LUNA);assert.equal(luna.effort,'low');assert.deepEqual(luna.checks.map(c=>c.requested.effort),['low','disabled']);
 assert(reqs.slice(2).every(x=>decodeURIComponent(x.headers['x-magpie-account'])==='codex/1'&&x.b.model===LUNA&&!x.headers.authorization));
 assert.deepEqual(reqs.slice(2).map(x=>x.b.reasoning.effort),['low','disabled']);
 available=false;assert.equal((await send(spec)).status,409);assert.equal(reqs.length,4);available=true;
 efforts=false;assert.equal((await send(spec)).status,409);assert.equal(reqs.length,4);efforts=true;
 const exported=JSON.stringify(report);assert(!/example\.invalid|REDACT_ME|UklGR|codex\/2/.test(exported));
 enabled=false;assert.equal((await send(spec)).status,409);assert.equal(reqs.length,4);
 assert.equal((await get('/service.js')).status,200);assert.equal((await get('/service.css')).status,200);
 const conf=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));assert.equal(conf.main,'./index.mjs');assert.deepEqual(conf.magpie.permissions,[]);assert.deepEqual(conf.magpie.page.service,{port:36463,option:'port'});
});

test('a brief retired-host listener is retried on the exact assigned port', async t=>{
 const occupied=http.createServer(),port=await listen(occupied),gw=await unused();
 const child=fork(new URL('./fixture-host.mjs',import.meta.url),[String(port),String(gw)],{stdio:['ignore','ignore','ignore','ipc']});
 const exited=once(child,'exit'),ready=once(child,'message');t.after(async()=>{if(child.exitCode===null){child.kill();await exited;}});
 await delay(800);await close(occupied);
 await Promise.race([ready,exited.then(()=>{throw Error('hook did not recover');}),delay(6000,null,{ref:false}).then(()=>{throw Error('hook did not signal ready');})]);
 const page=await new Promise((ok,no)=>http.get('http://127.0.0.1:'+port+'/',r=>{let text='';r.setEncoding('utf8');r.on('data',b=>text+=b);r.on('end',()=>ok({status:r.statusCode,text}));}).on('error',no));assert.equal(page.status,200);assert(page.text.includes('GPT 模型检测'));
});
