import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inventory,readResponse as parseResponse,ASTRA_ROUTE as ROUTE,CATALOG} from '../lib/gateway.mjs';
import {makeProbe as probe,runChecks as checks,silentWav} from '../lib/probes.mjs';
import {loadBank,summarize as summarizeRank} from '../lib/bank.mjs';

const TARGET={model:ROUTE,effort:'high'};
const LUNA='codex/gpt-6-luna';
const makeProbe=(id)=>probe(id,TARGET.model,TARGET.effort);
const runChecks=opts=>checks({...TARGET,...opts});
const readResponse=(s)=>parseResponse(s,ROUTE);
const summarize=s=>summarizeRank(s,ROUTE);
const row=(id=ROUTE,levels=['high','max'])=>({id,owned_by:'codex',native_endpoints:['/v1/responses'],modalities:{output:['text']},reasoning_levels:levels});
const h={'x-magpie-provider':'codex','x-magpie-model':ROUTE};
const frame=e=>'data: '+JSON.stringify(e)+'\r\n\r\n';
const made=(a={})=>({type:'response.created',response:{model:'gpt-6.3-astra',...a}});
const end=(msg='OK',a={})=>({type:'response.completed',response:{status:'completed',output:[{role:'assistant',type:'message',content:[{type:'output_text',text:msg}]}],...a}});
const sse=(events,headers=h)=>({status:200,headers,text:events.map(frame).join('')});
const run=(id,res)=>runChecks({methods:[id],pin:'codex/fake',request:async()=>res}).then(v=>v.checks[0]);
const acct=(o={})=>({provider:'codex',id:'local-1',pin:'codex/local-1',kind:'account',user:'example@test.invalid',on:true,models:[row()],...o});

test('only active built-in subscriptions; exact qualified GPT model/effort from the full account catalog',async()=>{
  let rows=[acct(),acct({id:'local-2',pin:'codex/local-2',models:[row(LUNA,['low','medium']),row('group/gpt-6-luna'),{...row(),owned_by:'proxy'}]}),
    acct({id:'outside',provider:'proxy'}),acct({id:'key',pin:'codex/key',kind:'key'}),acct({id:'off',pin:'codex/off',on:false}),acct({pin:'remote/1'}),
    acct({id:'media',pin:'codex/media',models:[{...row('codex/gpt-media'),modalities:{output:['image']}}]})];
  const a=inventory(1,async(_,url)=>{assert.equal(url,CATALOG);return {status:200,text:JSON.stringify({data:rows})};});
  const [one,two,...other]=await a.list();assert.equal(other.length,0);assert.equal(one.label.includes('example@'),false);
  assert.deepEqual(one.models,[{id:ROUTE,efforts:['high','max']}]);assert.deepEqual(two.models,[{id:LUNA,efforts:['low','medium']}]);
  assert.deepEqual(await a.selected(one.key,ROUTE,'high'),{pin:'codex/local-1',model:ROUTE,effort:'high'});
  assert.deepEqual(await a.selected(two.key,LUNA,'low'),{pin:'codex/local-2',model:LUNA,effort:'low'});
  await assert.rejects(a.selected(two.key,ROUTE,'default'),/model_unavailable/);
  await assert.rejects(a.selected(two.key,LUNA,'max'),/effort_unavailable/);
  await assert.rejects(a.selected('codex/local-1',ROUTE,'default'),/account_unavailable/);
  rows=[acct(),acct({id:'LOCAL-1',pin:'codex/LOCAL-1',on:false,models:[]})];await assert.rejects(a.list(),/ambiguous/);
  rows=[acct({models:[row(),row()]})];await assert.rejects(a.list(),/ambiguous_model/);
  rows=[];await assert.rejects(a.selected(one.key,ROUTE,'default'),/account_unavailable/);
});
test('all requests are pinned to exact ID; model cannot be overridden by arbitrary input',async()=>{
  let actual;await runChecks({methods:['top_p'],pin:'codex/测试',request:async(p,url,o)=>{actual={p,url,o};return sse([made(),end()]);}});
  assert.equal(actual.url,'/v1/responses');assert.equal(decodeURIComponent(actual.o.headers['x-magpie-account']),'codex/测试');
  assert.equal(actual.o.payload.model,ROUTE);assert.equal(actual.o.payload.store,false);assert.equal(actual.o.headers.authorization,undefined);
  assert.equal(actual.o.headers['x-magpie-response-model'],'vendor');
  for(const invalid of [[],['__proto__'],['audio','audio'],['new_endpoint']])await assert.rejects(runChecks({methods:invalid}),/invalid_methods/);
});
test('actual silent mono 16 kHz PCM, little-endian, precisely one second',()=>{
  const b=silentWav();assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.length,32044);assert.equal(b.readUInt32LE(4),32036);
  assert.equal(b.toString('ascii',8,16),'WAVEfmt ');assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt32LE(24),16000);
  assert.equal(b.readUInt32LE(28),32000);assert.equal(b.readUInt16LE(32),2);assert.equal(b.readUInt16LE(34),16);
  assert.equal(b.readUInt32LE(40),32000);assert(!b.subarray(44).some(x=>x));
  assert.equal(makeProbe('audio').input[0].content[1].audio_url,'data:audio/wav;base64,'+b.toString('base64'));
});
test('top_p omits sampling knobs; 0.98/1 only on corroborated terminal SSE',async()=>{
  assert.equal(makeProbe('top_p').top_p,undefined);assert.equal(makeProbe('top_p').temperature,undefined);
  for(const [n,expect] of [[0.98,'observed_0_98'],[1,'observed_1'],[0.6,'observed_value'],['1','inconclusive']])assert.equal((await run('top_p',sse([made({top_p:n}),end()]))).result,expect);
  assert.equal((await run('top_p',sse([made({top_p:1}),end('OK',{top_p:0.98})]))).result,'inconclusive');
});
test('HTTP 200 is not sufficient: truncated, failed, incomplete, malformed and conflicting streams',async()=>{
  const failed={type:'response.failed',response:{error:{message:'different error'}}};
  for(const r of [sse([made({top_p:1})]),sse([made({top_p:1}),end(),failed]),sse([{type:'response.incomplete'}]),sse([end(),end()]),
    {status:200,headers:h,text:'data: {oops}\n\n'+frame(end())},{status:200,headers:h,text:'data: [DONE]\n\n'}]) assert.equal((await run('top_p',r)).result,'inconclusive');
  assert.equal((await run('audio',sse([end('')] ))).result,'inconclusive');
  assert.equal((await run('audio',sse([made(),end('OK')]))).result,'audio_request_completed');
});
test('HTTP/SSE explicit feature rejection distinguished from authentication, quota or generic errors; no raw errors leak',async()=>{
  const e={message:'unsupported input_audio for secret-account@example.invalid',code:'unsupported_parameter'};
  assert.equal((await run('audio',{status:400,text:JSON.stringify({error:e})})).result,'explicit_rejection');
  const result=await run('audio',sse([made(),{type:'error',error:e}]));assert.equal(result.result,'explicit_rejection');
  assert(!JSON.stringify(result).includes('example.invalid'));
  for(const code of [401,403,429,502])assert.equal((await run('audio',{status:code,text:JSON.stringify({error:e})})).result,'inconclusive');
  assert.equal((await run('audio',{status:400,text:'{}'})).result,'inconclusive');
});
test('mismatched or absent route, transport errors, rate limits stop subsequent model calls',async()=>{
  for(const response of [sse([end()],{}),sse([end()],{...h,'x-magpie-provider':'relay'}),
    sse([end()],{...h,'x-magpie-model':'codex/gpt-6-luna'}),{status:429,text:'{}'},new Error('oops')]) {
    let n=0;const r=await runChecks({methods:['top_p','audio','fingerprint'],pin:'codex/test',request:async()=>{n++;if(response instanceof Error)throw response;return response;}});
    assert.equal(n,1);assert.deepEqual(r.checks.map(c=>c.result),['inconclusive','not_run','not_run']);
  }
});
test('temperature and disabled are sent; echoes, normalization and accepted-only distinguished',async()=>{
  assert.equal(makeProbe('temperature').temperature,.2);assert.equal(makeProbe('persistent').reasoning.effort,'disabled');
  for(const [id,field,yes,no] of [['temperature','temperature',.2,1],['persistent','reasoning',{effort:'disabled'},{effort:'max'}]]) {
    assert.equal((await run(id,sse([end()]))).result,'accepted_unverified');
    assert.equal((await run(id,sse([end('OK',{[field]:yes})]))).result,'echo_match');
    assert.equal((await run(id,sse([end('OK',{[field]:no})]))).result,'echo_mismatch');
  }
});
test('captures delta-only final text and never accepts malformed completed event',()=>{
  assert.equal(readResponse(sse([{type:'response.output_text.delta',delta:'O'},{type:'response.output_text.delta',delta:'K'},{type:'response.completed',response:{status:'completed'}}])).text,'OK');
  assert.equal(readResponse(sse([{type:'response.completed'}])).state,'incomplete');
});
test('actual frozen lmfpd SDK reproduces an upstream conformance ranking, both target models present; no external fetch',async()=>{
  const saved=globalThis.fetch;globalThis.fetch=()=>{throw Error('network forbidden');};
  try{const c=JSON.parse(await readFile(new URL('./dubias-conformance.json',import.meta.url)));const {sdk,detector}=await loadBank();
    const data=summarize(detector.analyze(c.outputs,{strict:true}));assert.equal(data.prediction,c.prediction);assert.equal(data.verdict,'closed_set_ranking');
    assert.equal(data.bank.models,89);assert.deepEqual(Object.keys(data.comparisons),['gpt-6.3-astra','gpt-6-luna']);assert(Object.values(data.comparisons).every(v=>v.rank>0));
    const challenges=sdk.generateChallenges();assert.equal(challenges.length,3);assert.equal(new Set(challenges.map(c=>c.expected_count)).size,3);
  }finally{globalThis.fetch=saved;}
});
test('fingerprinting fails closed on short replies; a valid mock round makes three pinned requests with SDK prompts',async()=>{
  const bad=await run('fingerprint',sse([end('Inconclusive 1 2 3')]));assert.equal(bad.result,'inconclusive');assert.equal(bad.samples.length,1);
  const c=JSON.parse(await readFile(new URL('./dubias-conformance.json',import.meta.url)));let i=0;
  const r=await runChecks({methods:['fingerprint'],pin:'codex/test',request:async(p,path,o)=>{
    assert.equal(path,'/v1/responses');assert.equal(decodeURIComponent(o.headers['x-magpie-account']),'codex/test');
    assert.equal(o.payload.model,ROUTE);assert(o.payload.input[0].content.length>80);return sse([end(c.outputs[i++].text)]);}});
  assert.equal(i,3);assert.equal(r.calls,3);assert.equal(r.checks[0].ranking.used,3);assert(r.checks[0].ranking.comparisons['gpt-6-luna'].rank);
  assert(!JSON.stringify(r).includes('47, 203'));assert(!JSON.stringify(r).includes('codex/test'));
});
test('pre-abort spends zero model requests',async()=>{
  const r=await runChecks({methods:['top_p','audio'],pin:'codex/test',signal:AbortSignal.abort(),request:()=>{throw Error('unexpected call');}});
  assert.equal(r.calls,0);
});

test('other catalog models report raw capability evidence and no Astra-specific heuristic',async()=>{
  const hs={'x-magpie-provider':'codex','x-magpie-model':LUNA};
  for (const [n,expected] of [[.98,'observed_value'],[1,'observed_value']]){
    const r=await checks({methods:['top_p','temperature','persistent'],pin:'codex/luna',model:LUNA,effort:'low',
      request:async(_p,_path,{payload})=>{
        assert.equal(payload.model,LUNA);assert(['low','disabled'].includes(payload.reasoning.effort));
        return sse([made({model:'gpt-6-luna',top_p:n}),end('OK',{temperature:payload.temperature,reasoning:payload.reasoning})],hs);
      }});
    assert.equal(r.checks[0].result,expected);assert.equal(r.checks[1].result,'echo_match');assert.equal(r.checks[2].result,'echo_match');assert.deepEqual(r.checks.map(c=>c.requested.effort),['low','low','disabled']);
  }
});
test('default effort omitted, including all three fingerprint requests; requested target always included',async()=>{
  const c=JSON.parse(await readFile(new URL('./dubias-conformance.json',import.meta.url)));let i=0;
  const hs={'x-magpie-provider':'codex','x-magpie-model':LUNA};
  const r=await checks({methods:['fingerprint'],pin:'codex/another',model:LUNA,effort:'default',request:async(p,path,o)=>{
    assert.equal(o.payload.model,LUNA); assert.equal(o.payload.reasoning,undefined); assert.equal(decodeURIComponent(o.headers['x-magpie-account']),'codex/another');
    return sse([end(c.outputs[i++].text)],hs);
  }});
  assert.equal(r.calls,3);assert.deepEqual(Object.keys(r.checks[0].ranking.comparisons),['gpt-6-luna']);
  assert(r.checks[0].ranking.reference_available);assert(r.checks[0].samples.every(x=>x.requested.model===LUNA&&x.requested.effort==='default'));
  const {detector}=await loadBank();const unlisted=summarizeRank(detector.analyze(c.outputs,{strict:true}),'codex/gpt-future');
  assert.equal(unlisted.reference_available,false);assert.equal(unlisted.comparisons['gpt-future'],null);
});
