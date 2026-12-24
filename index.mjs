import {startService} from './lib/service.mjs';
let started;
// Magpie loads this server hook in its Bun host; Magpie starts and stops that
// host. No probe, discovery, catalogue request or login takes place at startup.
export default {id:'magpie-astra-check', async server(_input, options={}) {
  started??=startService({port:options?.port,gatewayPort:options?.gatewayPort}).catch(e=>{started=undefined;throw e;});
  await started;return {};
}};
