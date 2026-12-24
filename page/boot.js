(async()=>{
  const msg=document.getElementById('msg');
  const host=location.hostname.toLowerCase();
  if(!(host==='127.0.0.1'||host==='localhost'||host==='[::1]'||host.endsWith('.localhost')||location.protocol==='wails:')){
    msg.textContent='此插件只支持 Magpie 桌面或本机的 Magpie Web，不通过远程页面发送请求。';return;
  }
  let port=36463,service='',theme='';
  try{const t=await window.magpie?.ready;if(typeof t?.dark==='boolean')theme=t.dark?'dark':'light';const opts=await window.magpie?.options?.get?.();
    // Magpie Web's service proxy retries while the plugin host starts. Do not use
    // it from a remote browser: this tool is intended for the local desktop/web.
    const route=window.magpie?.service;if(typeof route==='string'&&route){const u=new URL(route,location.href);if(u.origin===location.origin)service=u.href;}
    if(opts?.port!==undefined){const n=Number(opts.port);if(!Number.isInteger(n)||n<1||n>65535)throw Error();port=n;}
  }catch{msg.textContent='未能读取插件端口，请在 Magpie 本机重开本页。';return;}
  msg.textContent='正在打开本机检查服务… 如果长时间无法打开，请在 Magpie 插件页重新加载。';
  location.replace((service||('http://127.0.0.1:'+port+'/'))+(theme?'#theme='+theme:''));
})();
