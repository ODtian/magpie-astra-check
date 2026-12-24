import plugin from '../index.mjs';
const opts={port:Number(process.argv[2]),gatewayPort:Number(process.argv[3])};
await plugin.server({},opts);
await plugin.server({},opts); // repeated host hooks must reuse the bound service.
process.send?.('ready');
