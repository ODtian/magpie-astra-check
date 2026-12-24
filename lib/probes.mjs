import {Buffer} from 'node:buffer';
import {loadBank,summarize} from './bank.mjs';
import {payloadFor,textPart,sample,ASTRA_ROUTE,isModel,isEffort} from './gateway.mjs';

export const METHODS = Object.freeze({top_p:1,audio:1,temperature:1,persistent:1,fingerprint:3});
export const labels = Object.freeze({top_p:'SSE 默认 top_p',audio:'原生音频输入',temperature:'显式 temperature',persistent:'Persistent / disabled',fingerprint:'Dubias 数字指纹'});
// Zero-valued protocol fixture: no recording, music, generated voice, file uploads or user data.
export function silentWav(){
  const b=Buffer.alloc(44+32000);
  b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(32000,40);return b;
}
const prompt='Reply only with OK.';
export function makeProbe(id,model,effort){
  const parts=[textPart(prompt)];const extras={instructions:prompt};
  if(id==='audio')parts.push({type:'input_audio',audio_url:'data:audio/wav;base64,'+silentWav().toString('base64')});
  else if(id==='temperature')extras.temperature=0.2;
  else if(id==='persistent')effort='disabled';
  else if(id!=='top_p')throw new Error('unknown_method');
  return payloadFor(model,effort,parts,extras);
}
function publicMeta(r) { const {text,...safe}=r;return safe; }
function captureMethod(id,r,model){
  const meta=publicMeta(r), field={temperature:'temperature',audio:'input_audio',persistent:'reasoning.effort'}[id];
  if(r.state!=='complete'){
    const rejected=r.error?.unsupported && r.error.field===field && (r.http===400||r.http===422||r.state==='sse_error');
    return {method:id,result:rejected?'explicit_rejection':'inconclusive',...meta};
  }
  const o=r.observed||{};
  if(id==='top_p'){
    const p=o.top_p?.length===1?o.top_p[0]:null;
    return {method:id,result:p===null?'inconclusive':model===ASTRA_ROUTE&&p===1?'observed_1':model===ASTRA_ROUTE&&p===0.98?'observed_0_98':'observed_value',...meta};
  }
  // A well-formed terminal event alone is not a modality/field echo. Empty dispositions
  // or refusals are not passes; discard prose after classification.
  if(!/^\s*OK[.!。]?\s*$/i.test(r.text||''))return {method:id,result:'inconclusive',...meta};
  if(id==='audio')return {method:id,result:'audio_request_completed',...meta};
  const values=id==='temperature'?o.temperature:o.effort, target=id==='temperature'?0.2:'disabled';
  return {method:id,result:!values?.length?'accepted_unverified':values.length===1&&values[0]===target?'echo_match':'echo_mismatch',...meta};
}
function blocker(r) {return ['route_unverified','cancelled','transport_error'].includes(r.state)||[401,402,403,404,429].includes(r.http)||r.http>=500||['insufficient_quota','rate_limit_exceeded','invalid_api_key','authentication_error','insufficient_permissions','account_deactivated','model_not_found','server_error'].includes(r.error?.code);}
export async function runChecks({methods,pin,model,effort,gatewayPort=3425,request,signal}) {
  if(!Array.isArray(methods)||!methods.length||methods.length>Object.keys(METHODS).length||new Set(methods).size!==methods.length||!methods.every(id=>Object.hasOwn(METHODS,id)))throw new Error('invalid_methods');
  if(!isModel(model)||!isEffort(effort))throw new Error('invalid_target');
  let calls=0,stop=false;const checks=[];
  const send=async body=>{if(signal?.aborted){stop=true;return {state:'cancelled'};}calls++;
    const r=await sample(gatewayPort,pin,body,{request,signal});if(blocker(r))stop=true;return r;};
  for(const id of methods){
    const asked={model,effort:id==='persistent'?'disabled':effort};
    if(stop||signal?.aborted){checks.push({method:id,requested:asked,result:'not_run'});continue;}
    if(id!=='fingerprint'){const r=await send(makeProbe(id,model,effort));checks.push({...captureMethod(id,r,model),requested:asked});continue;}
    let ctx;try{ctx=await loadBank();}catch{checks.push({method:id,requested:asked,result:'inconclusive',reason:'invalid_reference_data'});continue;}
    const rows=[],raw=[];
    try{
      for(const c of ctx.sdk.generateChallenges(3)){
        if(stop||signal?.aborted)break;
        // Upstream SDK request bodies are used here, then forced to the selected Responses route
        // and wrapped in Magpie's non-storing streaming envelope. No external endpoint.
        const fp=ctx.sdk.buildRequest({api:'responses',baseUrl:'http://127.0.0.1/v1',apiKey:'unused',model:model.slice('codex/'.length),stream:true},c.prompt);
        if(fp.error || !Array.isArray(fp.body?.input))throw new Error('bad_sdk_request');
        const b=payloadFor(model,effort,[]);b.input=fp.body.input;
        if(typeof fp.body.instructions==='string')b.instructions=fp.body.instructions;
        const r=await send(b);const n=r.state==='complete'?ctx.sdk.parseNumbers(r.text||'').length:0;
        rows.push({...publicMeta(r),requested:asked,expected:c.expected_count,received:n});
        if(r.state!=='complete'||n<Math.max(80,Math.ceil(c.expected_count*0.55)))break; // Don't spend more on a round we cannot score.
        raw.push({expected_count:c.expected_count,text:r.text});
      }
      if(raw.length===3){
        const s=summarize(ctx.detector.analyze(raw,{strict:true}),model);
        checks.push({method:id,requested:asked,result:s.verdict,samples:rows,ranking:s});
      } else checks.push({method:id,requested:asked,result:'inconclusive',reason:'three_valid_completed_replies_required',samples:rows});
    }catch{checks.push({method:id,requested:asked,result:'inconclusive',reason:'fingerprint_processing_failed',samples:rows});}
  }
  return {model,effort,time:new Date().toISOString(),calls,checks};
}
