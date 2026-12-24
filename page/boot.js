(async()=>{
  const msg=document.getElementById('msg');
  const host=location.hostname.toLowerCase();
  if(!(host==='127.0.0.1'||host==='localhost'||host==='[::1]'||host.endsWith('.localhost')||location.protocol==='wails:')){
    msg.textContent='此插件只支持 Magpie 桌面或本机的 Magpie Web，不通过远程页面发送请求。';return;
  }
  let port=36463;
  try{await window.magpie?.ready;const opts=await window.magpie?.options?.get?.();
    if(opts?.port!==undefined){const n=Number(opts.port);if(!Number.isInteger(n)||n<1||n>65535)throw Error();port=n;}
  }catch{msg.textContent='未能读取插件端口，请在 Magpie 本机重开本页。';return;}
  location.replace('http://127.0.0.1:'+port+'/');
})();
