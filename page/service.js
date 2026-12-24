'use strict';
const localHost=location.hostname.toLowerCase();
const localPage=localHost==='127.0.0.1'||localHost==='localhost'||localHost==='[::1]'||localHost.endsWith('.localhost');
const el=id=>document.getElementById(id), inputs=Array.from(document.querySelectorAll('.method input[type=checkbox]'));
const ASTRA='codex/gpt-6.3-astra';
const words={top_p:'默认 top_p',audio:'原生音频',temperature:'Temperature',persistent:'Persistent',fingerprint:'Dubias 行为指纹'};
const failures={account_unavailable:'账号已变更或关闭，请刷新账号。',model_unavailable:'所选账号已没有该模型，请刷新。',effort_unavailable:'所选模型不再列出该强度，请刷新。',ambiguous_account:'网关返回重复账号标识。',ambiguous_model:'网关返回重复模型。',local_gateway_unavailable:'无法读取本机网关，请检查 Magpie 是否运行。',invalid_page_token:'页面已失效，请重新打开。',run_already_in_progress:'已有检测正在运行，请等待或取消。'};
let ctrl=null,loading=false,accounts=[];
const account=()=>accounts.find(x=>x.key===el('acct').value);
const model=()=>account()?.models.find(m=>m.id===el('model').value);
const effortName=e=>e==='default'?'默认（未发送）':e||'未提供';
const selected=()=>inputs.filter(x=>x.checked).map(x=>x.value);
const quickSet=()=>model()?['top_p',model().id===ASTRA?'audio':'temperature']:[];
const same=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const make=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=String(value);return e;};
const theme=new URLSearchParams(location.hash.slice(1)).get('theme');
function setTheme(v){if(v==='dark'||v==='light')document.documentElement.dataset.theme=v;}
setTheme(theme);
addEventListener('message',e=>{if(e.source===parent&&e.data?.magpie===1&&e.data.event==='theme'&&typeof e.data.data?.dark==='boolean')setTheme(e.data.data.dark?'dark':'light');});
function notice(text,state=''){el('notice').textContent=text;el('notice').dataset.state=state;}
function connection(text,state){el('connection-text').textContent=text;el('connection').dataset.state=state;}
function update(){
  const ids=selected(),n=ids.reduce((t,x)=>t+(x==='fingerprint'?3:1),0),m=model(),busy=!!ctrl;
  el('count').textContent='最多 '+n+' 次请求 · 订阅额度';
  el('method-total').textContent=ids.length+'/5';
  el('quick').setAttribute('aria-pressed',!!m&&same(ids,quickSet()));
  el('all').setAttribute('aria-pressed',ids.length===inputs.length);
  el('clear').setAttribute('aria-pressed',!!m&&ids.length===0);
  el('run').disabled=!localPage||busy||loading||!m||n===0;
  el('run-label').textContent=busy?'检测中…':'开始检测';el('run').setAttribute('aria-busy',busy);
  el('cancel').disabled=!busy;el('cancel').hidden=!busy;el('progress').hidden=!busy;
  el('acct').disabled=busy||loading||!localPage||!accounts.length;el('refresh').disabled=busy||loading||!localPage;
  el('model').disabled=busy||loading||!account();el('effort').disabled=busy||loading||!m;
  inputs.forEach(x=>x.disabled=busy||loading||!m);
  ['quick','all','clear'].forEach(x=>el(x).disabled=busy||loading||!m);
}
function preset(ids){inputs.forEach(x=>x.checked=ids.includes(x.value));update();}
function chooseModel({effort='default',methods}={}){
  const m=model();
  el('effort').replaceChildren(new Option('默认（未发送）','default'));
  if(m)m.efforts.forEach(e=>el('effort').append(new Option(e==='disabled'?'disabled (Persistent)':e,e)));
  if(m?.efforts.includes(effort))el('effort').value=effort;
  inputs.forEach(x=>x.checked=!!m&&(methods??quickSet()).includes(x.value));
  el('model-note').textContent=!m?'选择模型后配置检测':m.id===ASTRA?'Astra 6.3 · 路由信号与能力观测':'通用 GPT · 参数与能力观测';
  if(!loading&&!ctrl)notice(m?'已就绪，点击开始发起所选检测。':account()?'请选择要检测的模型。':'请选择账号。');
  update();
}
function chooseAccount({modelId='',effort='default',methods}={}){
  const a=account();
  el('model').replaceChildren(new Option(a?'请选择模型':'先选择账号',''));
  a?.models.forEach(m=>el('model').append(new Option(m.id,m.id)));
  // No hidden model selection: auto-select solely when exactly one catalog model exists.
  if(a?.models.some(m=>m.id===modelId))el('model').value=modelId;
  else if(a?.models.length===1)el('model').value=a.models[0].id;
  chooseModel({effort:model()?.id===modelId?effort:'default',methods:model()?.id===modelId?methods:undefined});
}
async function api(path,args={}){
  const r=await fetch('./api/'+path,{...args,credentials:'omit',cache:'no-store',redirect:'error',headers:{'x-astra-check':document.querySelector('meta[name=ac]').content,...args.headers}});
  const v=await r.json();if(!r.ok)throw Error(failures[v.error]||('本机请求失败：'+(v.error||r.status)));return v;
}
async function loadAccounts(){
  if(!localPage||loading||ctrl)return;
  const last={account:el('acct').value,modelId:el('model').value,effort:el('effort').value,methods:selected()};
  loading=true;connection('读取本机网关','loading');notice('正在读取本机账号…');update();
  try{
    const data=await api('accounts');accounts=data.accounts;
    el('acct').replaceChildren(new Option(accounts.length?'请选择账号':'没有可用账号',''));
    accounts.forEach(x=>el('acct').append(new Option(x.label,x.key)));
    if(accounts.some(a=>a.key===last.account))el('acct').value=last.account;
    else if(accounts.length===1)el('acct').value=accounts[0].key;
    chooseAccount(last);
    connection(accounts.length?accounts.length+' 个可用账号':'暂无账号',accounts.length?'ready':'empty');
    notice(!accounts.length?'没有已启用且支持 GPT 的本机 Codex 账号。':model()?'已就绪，点击开始发起所选检测。':account()?'请选择要检测的模型。':'请选择账号与模型。');
  }catch(e){
    accounts=[];el('acct').replaceChildren(new Option('读取失败',''));chooseAccount();connection('网关未连接','error');notice(e.message,'error');
  }finally{loading=false;update();}
}
function readMeaning(c){
  const observed=c.observed||{},tp=observed.top_p,samples=c.samples;
  const p=tp?.length===1?Number(tp[0]).toFixed(2):undefined;
  switch(c.result){
    case 'observed_1':return ['1.00','info','符合 Astra 6.3 的常见元数据值'];
    case 'observed_0_98':return ['0.98','warn','社区报告的异常信号，非身份结论'];
    case 'observed_value':return [p??'已读取','info','默认 top_p 回显'];
    case 'audio_request_completed':return ['请求完成','ok','接受静音 WAV，不验证听力'];
    case 'accepted_unverified':return ['无回显','info','请求完成，无法确认字段实际生效'];
    case 'echo_match':return ['回显一致','ok',c.method==='temperature'?'temperature = 0.2':'effort = disabled'];
    case 'echo_mismatch':return ['回显不同','warn',c.method==='temperature'?'temperature = '+(observed.temperature?.join(' / ')||'未知'):'effort = '+(observed.effort?.join(' / ')||'未知')];
    case 'explicit_rejection':return ['明确拒绝','warn','服务端不接受该输入或参数'];
    case 'closed_set_ranking':{
      const rank=c.ranking,requested=c.requested?.model?.replace(/^codex\//,'');
      const match=rank?.comparisons?.[requested];return [match?'第 '+match.rank+' 名':'未收录','info',rank?.top?.[0]?'首位 '+rank.top[0].model:'已生成参考库排名'];
    }
    case 'not_run':return ['未运行','muted','此前检测受阻或已取消'];
    default:return ['不确定','muted',c.state==='route_unverified'?'无法确认所选网关路由':c.http&&c.http>=400?'HTTP '+c.http+' · 请求未完成':samples?.length?'有效数字回复不足':'观测证据不足'];
  }
}
function fieldsFor(c){
  const fields=[['请求模型',c.requested?.model],['请求强度',effortName(c.requested?.effort)]];
  const o=c.observed||{};
  if(c.samples?.length){
    c.samples.forEach((s,i)=>{
      fields.push(['样本 '+(i+1),(s.received??0)+' / '+(s.expected??'—')+' 个数字 · '+(s.state||'未知状态')]);
      fields.push(['样本 '+(i+1)+' 强度回显',s.observed?.effort?.join(' / ')||'无回显']);
      if(s.observed?.model?.length)fields.push(['样本 '+(i+1)+' 模型回显',s.observed.model.join(' / ')]);
    });
  }else{
    fields.push(['强度回显',o.effort?.join(' / ')||'无回显']);
    if(o.model?.length)fields.push(['模型回显',o.model.join(' / ')]);
  }
  if(c.http)fields.push(['HTTP',c.http]);if(c.state)fields.push(['流状态',c.state]);
  if(o.top_p?.length)fields.push(['top_p 回显',o.top_p.join(' / ')]);if(o.temperature?.length)fields.push(['temperature 回显',o.temperature.join(' / ')]);
  if(c.error?.code)fields.push(['错误代码',c.error.code]);if(c.error?.field)fields.push(['错误字段',c.error.field]);
  if(c.ranking?.bank)fields.push(['参考库',c.ranking.bank.models+' 个模型 · '+c.ranking.bank.builtAt.slice(0,10)]);
  if(c.reason)fields.push(['说明',c.reason]);
  return fields.filter(x=>x[1]!==undefined&&x[1]!==null);
}
function rankingFor(c){
  const rank=c.ranking,requested=c.requested?.model?.replace(/^codex\//,'');
  if(!rank?.top?.length)return null;
  const box=make('div','ranking');const rows=rank.top.slice();
  for(const v of Object.values(rank.comparisons||{}))if(v&&!rows.some(x=>x.model===v.model))rows.push(v);
  for(const v of rows){
    const row=make('div','rank-line'+(v.model===requested?' selected':''));
    const prob=typeof v.closed_set_probability==='number'&&Number.isFinite(v.closed_set_probability)&&v.closed_set_probability>=0&&v.closed_set_probability<=1?
      (v.closed_set_probability*100).toFixed(1)+'% 闭集概率':'';
    row.append(make('span','rank-n','#'+v.rank),make('span','rank-model',v.model+(v.model===requested?' · 所选模型':'')),make('span','rank-value',prob));box.append(row);
  }
  if(!rank.reference_available)box.append(make('div','sub','所选模型未收录于参考库，不据此判断其身份。'));
  return box;
}
function renderResults(r){
  el('target').textContent=r.model+' · '+effortName(r.effort);
  el('result-count').textContent=r.checks.length+' 项 · '+r.calls+' 次请求';
  const rows=el('rows');rows.replaceChildren();
  for(const c of r.checks){
    const row=make('article','result'),more=make('details','result-more'),head=make('summary','result-head');
    head.title='展开请求详情';
    const [label,tone,detail]=readMeaning(c),tag=make('span','badge',label);tag.dataset.tone=tone;
    head.append(make('span','result-title',words[c.method]||c.method),make('span','result-detail',detail),tag);more.append(head);
    const body=make('div','result-body'),dl=make('dl');
    for(const [label,val] of fieldsFor(c))dl.append(make('dt',null,label),make('dd',null,val));body.append(dl);more.append(body);row.append(more);
    const ranking=rankingFor(c);if(ranking){const wrap=make('div','ranking-wrap');wrap.append(ranking);row.append(wrap);}rows.append(row);
  }
  el('raw').textContent=JSON.stringify(r,null,2);el('results').hidden=false;
}
el('refresh').onclick=loadAccounts;
el('quick').onclick=()=>preset(quickSet());el('all').onclick=()=>preset(inputs.map(x=>x.value));el('clear').onclick=()=>preset([]);
el('cancel').onclick=()=>ctrl?.abort();
el('run').onclick=async()=>{
  if(!localPage||ctrl||loading||!model()||!selected().length)return;
  const spec={consent:true,account:el('acct').value,model:el('model').value,effort:el('effort').value,methods:selected()};
  ctrl=new AbortController();update();el('results').hidden=true;
  notice('正在检测 '+spec.model.replace(/^codex\//,'')+' · '+effortName(spec.effort)+'…');
  parent.postMessage({magpie:1,method:'busy',params:{busy:true}},'*');
  try{
    const r=await api('run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(spec),signal:ctrl.signal});
    renderResults(r);notice('完成 · 已发出 '+r.calls+' 次模型请求。','done');
    // The newest evidence is brought into view; details stay folded.
    el('results').scrollIntoView({block:'nearest',behavior:'auto'});
  }catch(e){notice(ctrl.signal.aborted?'已取消后续检测；已发出的请求仍可能计入额度。':e.message,ctrl.signal.aborted?'':'error');}
  finally{ctrl=null;update();parent.postMessage({magpie:1,method:'busy',params:{busy:false}},'*');}
};
inputs.forEach(x=>x.onchange=update);
el('acct').onchange=()=>chooseAccount();el('model').onchange=()=>chooseModel();el('effort').onchange=update;
update();
if(localPage)loadAccounts();else {connection('仅支持本机','error');notice('请在 Magpie 所在电脑打开此页。','error');}
