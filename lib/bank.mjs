import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const BANK=Object.freeze({
  sdk:'0.4.0',commit:'cf93e0b8bc2d6268c2f9e950e2432a8e99c3409b',
  builtAt:'2026-12-22T07:32:45.044Z',models:89,required:['gpt-6.3-astra','gpt-6-luna'],
  files:{
    'lmfpd-sdk/index.js':'2b5811a23c500aef2eccd493175bb27ef634db02c745a151725bf872d6584b1c',
    'dubias-data/unified_bank.json':'1968cc40427d4f6b437c7630975fe60e58eb010bd53ae15e325bf34eaaae7899',
    'dubias-data/shared_detector.bin':'3910a6041914fdcee18b55bbd7e210a1d59164087365d81e934023549a8b0a82'
  }
});
let loading;
async function load() {
  for (const [f,expected] of Object.entries(BANK.files)) {
    const bytes=await readFile(new URL('../vendor/'+f,import.meta.url));
    if(createHash('sha256').update(bytes).digest('hex')!==expected)throw new Error('bank_integrity_failed');
    if(f.endsWith('.json')){
      const bank=JSON.parse(bytes.toString('utf8'));
      if(bank.built_at!==BANK.builtAt||bank.models.length!==BANK.models||!BANK.required.every(id=>bank.models.some(m=>m.id===id)))throw new Error('bank_mismatch');
    }
  }
  // Import the exact npm distribution after validation. Never call detect()/requestSample()
  // here: those transports cannot enforce our Magpie pin. Offline analyze() accepts our replies.
  const sdk=await import('../vendor/lmfpd-sdk/index.js');
  return {sdk,detector:await sdk.loadDetector({source:fileURLToPath(new URL('../vendor/dubias-data/',import.meta.url))})};
}
export function loadBank(){return loading??=load().catch(e=>{loading=undefined;throw e;});}
export function summarize(a,model){
  const requested=model.replace(/^codex\//,'');
  const compare=requested==='gpt-6.3-astra' ? BANK.required : [requested];
  const ranked=a.results.map((r,i)=>({rank:i+1,model:r.model,score:r.score,closed_set_probability:r.probability}));
  return {decision:a.decision,used:a.used_outputs,verdict:a.decision==='scored'&&a.used_outputs===3?'closed_set_ranking':'inconclusive',
    prediction:a.prediction,probability:a.probability,probability_status:a.probability_status,
    insufficient_for_identity:a.evidence?.insufficient??true,top:ranked.slice(0,3),
    reference_available:ranked.some(r=>r.model===requested),
    comparisons:Object.fromEntries(compare.map(id=>[id,ranked.find(r=>r.model===id)||null])),
    bank:{sdk:BANK.sdk,builtAt:BANK.builtAt,models:BANK.models}};
}
