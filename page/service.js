'use strict';
const el=id=>document.getElementById(id), inputs=Array.from(document.querySelectorAll('input[type=checkbox]'));
const words={top_p:'默认 top_p',audio:'原生音频',temperature:'显式 temperature',persistent:'Persistent / disabled',fingerprint:'Dubias 指纹'};
const outcome={observed_1:'默认 top_p = 1.00；符合社区报告中的常见值，不足以确认 Astra。',observed_0_98:'默认 top_p = 0.98；命中社区报告中的异常信号，单凭此值不能断言是 Luna。',audio_request_completed:'带音频的请求完成且返回 OK；这只说明该调用接受了输入，不代表理解了内容。',accepted_unverified:'请求完成，但未回显传入的字段，不能排除中间层剥离。',echo_match:'请求完成且服务端回显与传入值一致；不证明后台真的按该值执行。',echo_mismatch:'回显与传入值不同；这条观测不能证明模型支持传入值。',explicit_rejection:'错误明确指向本项的输入或参数；不能用它单独判定模型版本。',not_run:'未运行；此前检查受阻或已取消。',inconclusive:'证据不足，无法判定。',closed_set_ranking:'已在冻结参考库内完成排名。'};
const failures={account_unavailable:'账号已变更、关闭或失去该模型，请重新读取。',ambiguous_account:'网关返回重复的账号标识，已停止。',local_gateway_unavailable:'无法读取本机网关。检查 Magpie 是否运行、网关端口是否一致。',invalid_page_token:'页面已失效，请重新打开。',run_already_in_progress:'本机已有一轮检测，请等待或取消原检测。'};
let ctrl=null,loading=false;
function selected(){return inputs.filter(x=>x.checked).map(x=>x.value);}
function update(){
  const ids=selected(),n=ids.reduce((t,x)=>t+(x==='fingerprint'?3:1),0);
  el('count').textContent='最多 '+n+' 次模型请求，使用订阅额度';
  el('run').disabled=!!ctrl||loading||!el('acct').value||n===0;el('cancel').disabled=!ctrl;
  el('acct').disabled=!!ctrl||loading;el('refresh').disabled=!!ctrl||loading;inputs.forEach(x=>x.disabled=!!ctrl);
}
async function api(path, args={}){
  const r=await fetch('./api/'+path,{...args,credentials:'omit',cache:'no-store',redirect:'error',headers:{'x-astra-check':document.querySelector('meta[name=ac]').content,...args.headers}});
  const v=await r.json();if(!r.ok)throw Error(failures[v.error]||('本机请求失败：'+(v.error||r.status)));return v;
}
el('refresh').onclick=async()=>{
  loading=true;el('acct').replaceChildren(new Option('请选择',''));el('notice').textContent='正在读取本机网关…';update();
  try{const {accounts}=await api('accounts');accounts.forEach(x=>el('acct').append(new Option(x.label,x.key)));
    el('notice').textContent=accounts.length?'请选择一个账号；不会自动开始检测。':'没有符合条件的本机 Codex 账号。不会改用 API key、其他账号或其他模型。';}
  catch(e){el('notice').textContent=e.message;}finally{loading=false;update();}
};
el('cancel').onclick=()=>ctrl?.abort();
el('run').onclick=async()=>{
  if(ctrl||!el('acct').value||!selected().length)return;
  ctrl=new AbortController();update();el('results').hidden=true;el('notice').textContent='正在按所选账号顺序检测…';
  try{const r=await api('run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({consent:true,account:el('acct').value,methods:selected()}),signal:ctrl.signal});
    const rows=el('rows');rows.replaceChildren();
    for(const c of r.checks){
      const box=document.createElement('div'),title=document.createElement('b'),detail=document.createElement('div');
      box.className='result';title.textContent=words[c.method];detail.textContent=outcome[c.result]||c.result;
      box.append(title,detail);
      if(c.ranking?.top?.length){const note=document.createElement('div');note.textContent='第一候选：'+c.ranking.top[0].model+
        '；'+Object.entries(c.ranking.comparisons).map(([k,v])=>k+'：'+(v?'第 '+v.rank+' 名':'无名次')).join('；')+
        '。排名只在这个参考库内有效，不是身份认证。';box.append(note);}
      if(c.state && c.state!=='complete'){const note=document.createElement('small');note.textContent=[c.state,c.http&&('HTTP '+c.http),c.error?.field||c.error?.code].filter(Boolean).join(' · ');box.append(note);}
      rows.append(box);
    }
    el('raw').textContent=JSON.stringify(r,null,2);el('results').hidden=false;el('notice').textContent='完成，插件发出 '+r.calls+' 次模型请求。';
  }catch(e){el('notice').textContent=ctrl.signal.aborted?'已中止等待及后续检测；已发出的请求仍可能计入额度。':e.message;}finally{ctrl=null;update();}
};
inputs.forEach(x=>x.onchange=update);el('acct').onchange=update;update();
