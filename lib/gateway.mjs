import http from 'node:http';
import {randomUUID} from 'node:crypto';

export const ASTRA_ROUTE = 'codex/gpt-6.3-astra';
export const CATALOG = '/v1/magpie/accounts?provider=codex&models=full';
export const EFFORTS=Object.freeze(['none','minimal','low','medium','high','xhigh','max','disabled','persistent']);
export const isModel=id=>typeof id==='string'&&/^codex\/gpt-[a-z0-9][a-z0-9._-]{0,95}$/.test(id);
export const isEffort=e=>e==='default'||EFFORTS.includes(e);
export function validPort(v, fallback) {
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1 || n > 65535) throw new Error('Invalid local port');
  return n;
}
// Node's core HTTP client connects to this exact numeric loopback IP; no DNS, redirects,
// environment-configured fetch proxy, credential file, key, or upstream URL.
export function localRequest(port, path, {payload, headers = {}, timeout = 120000, limit = 2*1024*1024, signal} = {}) {
  if (![CATALOG,'/v1/responses'].includes(path)) throw new Error('Unrecognized gateway path');
  const body = payload ? Buffer.from(JSON.stringify(payload)) : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request({hostname:'127.0.0.1',port:validPort(port,3425),path,
      method:body?'POST':'GET', agent:false, signal,
      headers:{...(body?{'content-type':'application/json','content-length':String(body.length)}:{}),...headers}},res=>{
      let bytes=0; const parts=[];
      res.on('data',b=>{ bytes+=b.length; if (bytes>limit) req.destroy(new Error('size_limit')); else parts.push(b); });
      res.on('aborted',()=>reject(new Error('truncated')));
      res.on('error',reject);
      res.on('end',()=>resolve({status:res.statusCode, headers:res.headers, text:Buffer.concat(parts).toString('utf8')}));
    });
    // An absolute deadline, continuing even if the gateway sends periodic keepalives.
    const timer=setTimeout(()=>req.destroy(new Error('deadline')),timeout);
    req.once('close',()=>clearTimeout(timer)); req.on('error',reject); req.end(body);
  });
}
function safeLabel(source, position) {
  const s=String(source||'').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  const at=s.lastIndexOf('@');
  const visible=at>0?s.slice(0,Math.min(2,at))+'…@'+s.slice(at+1,at+49):s.slice(0,28);
  return '#'+(position+1)+(visible?' · '+visible:'');
}
export function inventory(port, request = localRequest) {
  const ids=new Map(); // Random process-local handles; no email or pin in a published result.
  async function rows() {
    const res=await request(port,CATALOG,{timeout:10000});
    if (res.status!==200) throw new Error('account_list_http_'+res.status);
    let obj; try {obj=JSON.parse(res.text);} catch {throw new Error('invalid_account_list');}
    if (!Array.isArray(obj.data)) throw new Error('invalid_account_list');
    const canonical=obj.data.filter(x=>x && x.provider==='codex' &&
      typeof x.id==='string' && x.id.length>0 && x.id.length<=320 && !/[\x00-\x1f\x7f]/.test(x.id) && x.id.trim()===x.id &&
      x.pin==='codex/'+x.id);
    const pins=new Set();
    // The gateway matches pin identifiers case-insensitively. Reject ambiguity before
    // filtering the model list, even when one duplicate exposes no supported model.
    for (const x of canonical) {const p=x.pin.toLowerCase();if(pins.has(p)) throw new Error('ambiguous_account');pins.add(p);}
    const usable=canonical.filter(x=>x.kind==='account'&&x.on===true&&Array.isArray(x.models)).flatMap(x=>{
      const models=[];
      for (const v of x.models){
        // models=full returns qualified model rows, by the same implementation as /v1/models.
        // Do not accept route groups, arbitrary names, or non-Codex provider aliases.
        if(!v || typeof v!=='object'||v.owned_by!=='codex'||!isModel(v.id))continue;
        if(Array.isArray(v.native_endpoints)&&!v.native_endpoints.includes('/v1/responses'))continue;
        if(Array.isArray(v.modalities?.output)&&!v.modalities.output.includes('text'))continue;
        if(models.some(m=>m.id===v.id))throw new Error('ambiguous_model');
        const levels=Array.isArray(v.reasoning_levels)?v.reasoning_levels:
          Array.isArray(v.supported_reasoning_levels)?v.supported_reasoning_levels.map(e=>e?.effort):[];
        models.push({id:v.id,efforts:[...new Set(levels.filter(e=>EFFORTS.includes(e)))]});
      }
      return models.length?[{...x,models}]:[];
    });
    const live=new Set(usable.map(x=>x.pin));for (const k of ids.keys()) if(!live.has(k)) ids.delete(k);
    return usable.map((x,i)=>{if(!ids.has(x.pin)) ids.set(x.pin,randomUUID());
      return {key:ids.get(x.pin),pin:x.pin,label:safeLabel(x.user||x.label,i),models:x.models};});
  }
  return {
    list:async()=>(await rows()).map(({key,label,models})=>({key,label,models})),
    selected:async(key,model,effort)=>{
      const r=(await rows()).find(x=>x.key===key);if(!r)throw new Error('account_unavailable');
      const m=r.models.find(x=>x.id===model);if(!m)throw new Error('model_unavailable');
      if(!isEffort(effort)||(effort!=='default'&&!m.efforts.includes(effort)))throw new Error('effort_unavailable');
      return {pin:r.pin,model:m.id,effort};
    }
  };
}
export function payloadFor(model,effort,parts,extras={}) {
  if(!isModel(model)||!isEffort(effort))throw new Error('invalid_target');
  return {stream:true,store:false,tools:[],instructions:'Follow the user request.',
    input:[{role:'user',content:parts}],...extras,model,...(effort==='default'?{}:{reasoning:{effort}})};
}
export function textPart(text) {return {type:'input_text',text};}
const errorTypes=['unsupported_value','unsupported_parameter','invalid_value','invalid_request_error','unsupported_content_type','model_not_found','rate_limit_exceeded','insufficient_quota','authentication_error','account_deactivated','server_error','invalid_api_key','insufficient_permissions','upstream_error','unsupported_model'];
// Never export arbitrary upstream messages (could carry owners, emails, proxy URLs or keys).
function safeError(obj) {
  const e=obj?.error||obj?.response?.error||obj||{};
  const full=[e.code,e.type,e.param,e.message].filter(x=>typeof x==='string').join(' ').toLowerCase();
  let field;
  if (/input[ _.-]?audio|audio_url|audio input|audio modality|audio.*(?:support|accept)|(?:support|accept).*audio/.test(full)) field='input_audio';
  else if (/reasoning.{0,8}effort|\bdisabled\b/.test(full)) field='reasoning.effort';
  else if (/\btemperature\b/.test(full)) field='temperature';
  else if (/\btop_p\b/.test(full)) field='top_p';
  return {code:errorTypes.includes(e.code)?e.code:errorTypes.includes(e.type)?e.type:'not_disclosed',
    ...(field?{field}:{}),unsupported:!!field&&/(unsupported|not support|does not support|not allowed|invalid|not one of|unknown parameter|not supported|not available)/.test(full)};
}
function modelName(x) {return typeof x==='string' && /^(?:codex\/)?gpt-[a-z0-9][a-z0-9._-]{0,70}$/i.test(x)?x:undefined;}
const numeric=(v)=>typeof v==='number'&&Number.isFinite(v);
export function readResponse(r,route) {
  if(!isModel(route))throw new Error('invalid_target');
  const headers=r.headers||{}, status=r.status;
  if ((headers['x-magpie-provider'] && headers['x-magpie-provider']!=='codex') ||
      (headers['x-magpie-model'] && headers['x-magpie-model']!==route)) return {state:'route_unverified',http:status};
  if(status<200||status>=300) {let e={};try{e=JSON.parse(r.text)}catch{};return {state:'http_error',http:status,error:safeError(e)};}
  // Magpie's keyless local route must affirm the concrete provider+model. Never score a fallback.
  if(headers['x-magpie-provider']!=='codex'||headers['x-magpie-model']!==route)
    return {state:'route_unverified',http:status};
  const observed={};let text='',terminal=false,failure,ambiguous=false,invalid=false,ps=new Set(),ts=new Set(),es=new Set(),ms=new Set();
  const eventTypes=new Set(['response.created','response.in_progress','response.completed']);
  const capture=res=>{
    if(numeric(res?.top_p)&&res.top_p>=0&&res.top_p<=1)ps.add(res.top_p);
    if(numeric(res?.temperature)&&res.temperature>=0&&res.temperature<=2)ts.add(res.temperature);
    if(EFFORTS.includes(res?.reasoning?.effort))es.add(res.reasoning.effort);
    const model=modelName(res?.model);if(model)ms.add(model);
  };
  const fromOutput=res=>(Array.isArray(res?.output)?res.output:[]).filter(o=>o?.type==='message'&&o.role==='assistant')
    .flatMap(o=>Array.isArray(o.content)?o.content:[]).filter(c=>c?.type==='output_text'&&typeof c.text==='string').map(c=>c.text).join('');
  for (const block of String(r.text||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n\n+/)) {
    const lines=block.split('\n');const ds=lines.filter(s=>s.startsWith('data:')).map(s=>s.slice(5).replace(/^ /,''));
    if(!ds.length)continue;const s=ds.join('\n');if(s.trim()==='[DONE]')continue;
    let e;try{e=JSON.parse(s);}catch{invalid=true;continue;}
    const kind=e?.type||lines.find(s=>s.startsWith('event:'))?.slice(6).trim();
    if(kind==='error'||kind==='response.failed'||kind==='response.incomplete'||kind==='response.cancelled') {
      failure={state:kind==='response.incomplete'||kind==='response.cancelled'?'incomplete':'sse_error',error:safeError(e)};continue;
    }
    if (terminal && kind?.startsWith('response.')) ambiguous=true;
    if (eventTypes.has(kind)) capture(e.response);
    if(kind==='response.output_text.delta'&&typeof e.delta==='string') text+=e.delta;
    if(kind==='response.completed') {
      if(!e.response || (e.response.status&&e.response.status!=='completed') || e.response.error) {failure={state:'incomplete',error:safeError(e)};continue;}
      terminal=true;const final=fromOutput(e.response);if(final)text=final;
    }
  }
  if(ps.size) observed.top_p=[...ps];if(ts.size)observed.temperature=[...ts];if(es.size)observed.effort=[...es];if(ms.size)observed.model=[...ms];
  if(failure)return {...failure,http:status,observed};
  if(!terminal||ambiguous||invalid)return {state:'incomplete',http:status,observed};
  return {state:'complete',http:status,observed,text};
}
export async function sample(gatewayPort,pin,payload,{request=localRequest,signal}={}) {
  // The selected inventory record is the only source of pin; never infer it from a UI label.
  if(typeof pin!=='string'||!pin.startsWith('codex/')||pin.length<7)throw new Error('account_unavailable');
  const headers={'accept':'text/event-stream','x-magpie-account':encodeURIComponent(pin),
    'x-magpie-response-model':'vendor'};
  if(!isModel(payload?.model))throw new Error('invalid_target');
  try{return readResponse(await request(gatewayPort,'/v1/responses',{payload,headers,signal}),payload.model);}
  catch(e){return {state:signal?.aborted?'cancelled':'transport_error',error:{code:e?.message==='deadline'?'deadline':e?.message==='size_limit'?'size_limit':'connection_error'}};}
}
