import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {inventory,validPort,isModel,isEffort} from './gateway.mjs';
import {runChecks,METHODS} from './probes.mjs';
export const DEFAULT_PORT=36463;
const htmlFile=new URL('../page/service.html',import.meta.url);
const jsFile=new URL('../page/service.js',import.meta.url);
const cssFile=new URL('../page/service.css',import.meta.url);
const SAFE_REASON=/^(?:account_unavailable|ambiguous_account|invalid_account_list|account_list_http_\d{3}|invalid_methods|ambiguous_model|model_unavailable|effort_unavailable)$/;
async function body(req) {
  const chunks=[];let n=0;
  for await(const chunk of req){n+=chunk.length;if(n>4096)throw new Error('too_large');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function startService(options={}) {
  const port=validPort(options.port,DEFAULT_PORT), gatewayPort=validPort(options.gatewayPort,3425);
  if(port===gatewayPort)throw new Error('UI and gateway ports must differ');
  const account=inventory(gatewayPort,options.request);
  const token=randomBytes(32).toString('hex');
  const [index,js,css]=await Promise.all([htmlFile,jsFile,cssFile].map(x=>readFile(x,'utf8')));
  const hosts=new Set(['127.0.0.1:'+port,'localhost:'+port]);
  let busy=false,active;
  const srv=http.createServer(async(req,res)=>{
    const finish=(code,data,type='application/json; charset=utf-8')=>{
      if(res.destroyed||res.writableEnded)return;
      res.statusCode=code;res.setHeader('Content-Type',type);res.end(typeof data==='string'?data:JSON.stringify(data));
    };
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    if(!hosts.has(req.headers.host))return finish(403,{error:'invalid_host'});
    const origin=req.headers.origin, own='http://'+req.headers.host;
    if(origin!==undefined&&origin!=='null'&&origin!==own)return finish(403,{error:'invalid_origin'});
    const url=req.url; // exact paths only. No proxy endpoint or filesystem paths are accepted.
    if(req.method==='GET'&&url==='/'){
      const mode=req.headers['sec-fetch-mode'];
      if((mode&&mode!=='navigate')||(!mode&&origin))return finish(403,{error:'navigation_only'});
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' "+own+"; style-src 'self' "+own+"; connect-src 'self' "+own+"; frame-ancestors 'self' http://127.0.0.1:* http://localhost:* https://localhost:* http://*.localhost:* https://*.localhost:* wails://*; object-src 'none'; base-uri 'none'; form-action 'none'");
      // Never send CORS on this document: only the navigated page can read its API token.
      return finish(200,index.replace('__ACCESS_NONCE__',token),'text/html; charset=utf-8');
    }
    if(origin==='null'||origin===own)res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Vary','Origin');
    if(req.method==='GET'&&url==='/service.js')return finish(200,js,'text/javascript; charset=utf-8');
    if(req.method==='GET'&&url==='/service.css')return finish(200,css,'text/css; charset=utf-8');
    if(!['/api/accounts','/api/run'].includes(url))return finish(404,{error:'not_found'});
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type,X-Astra-Check');
      return finish(204,'');
    }
    if(req.headers['x-astra-check']!==token)return finish(403,{error:'invalid_page_token'});
    try{
      if(url==='/api/accounts'&&req.method==='GET')return finish(200,{accounts:await account.list()});
      if(url!=='/api/run'||req.method!=='POST')return finish(405,{error:'method_not_allowed'});
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return finish(415,{error:'json_only'});
      let input;try{input=await body(req);}catch{return finish(400,{error:'bad_json_or_size'});}
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['account','model','effort','methods','consent'].includes(k))||
        input.consent!==true||typeof input.account!=='string'||input.account.length>64||!isModel(input.model)||!isEffort(input.effort)||
        !Array.isArray(input.methods)||!input.methods.length||input.methods.length>5||input.methods.some(m=>typeof m!=='string'||!Object.hasOwn(METHODS,m))||
        new Set(input.methods).size!==input.methods.length)return finish(400,{error:'invalid_run'});
      if(busy)return finish(409,{error:'run_already_in_progress'});
      busy=true;active=new AbortController();const ac=active;
      const disconnect=()=>{if(!res.writableEnded)ac.abort();};res.once('close',disconnect);
      try{
        const target=await account.selected(input.account,input.model,input.effort); // refresh before contacting any model.
        if(ac.signal.aborted)return;
        const result=await runChecks({methods:input.methods,...target,gatewayPort,request:options.request,signal:ac.signal});
        return finish(200,result);
      }finally{res.off('close',disconnect);active=undefined;busy=false;}
    }catch(e){const msg=String(e?.message||'');return finish(['account_unavailable','model_unavailable','effort_unavailable'].includes(msg)?409:502,{error:SAFE_REASON.test(msg)?msg:'local_gateway_unavailable'});}
  });
  srv.headersTimeout=10000; srv.requestTimeout=15000; srv.keepAliveTimeout=5000;
  // Magpie assigns a separate free port to CLI hosts and to colliding declared services.
  // A previous GUI host may briefly retain its port while an update retires it.
  // Retry only the assigned port; never attach to an unknown listener or fall back.
  const until=Date.now()+5000;
  while(true){
    try{
      await new Promise((resolve,reject)=>{
        const failed=e=>{srv.removeListener('listening',listening);reject(e);};
        const listening=()=>{srv.removeListener('error',failed);resolve();};
        srv.once('error',failed);srv.once('listening',listening);
        srv.listen(port,'127.0.0.1');
      });break;
    }catch(e){
      if(e?.code!=='EADDRINUSE'||Date.now()>=until)throw e;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
  }
  return {port,url:'http://127.0.0.1:'+port+'/',close:()=>new Promise(done=>{active?.abort();srv.close(done);srv.closeIdleConnections?.();})};
}
