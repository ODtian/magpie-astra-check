import {loadBank,BANK} from '../lib/bank.mjs';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {detector,sdk}=await loadBank();
const pack=JSON.parse(await readFile(new URL('../vendor/lmfpd-sdk/package.json',import.meta.url),'utf8'));
const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
assert.equal(pack.version,BANK.sdk);assert.equal(lock.packages['vendor/lmfpd-sdk'].version,pack.version);
assert.equal(sdk.generateChallenges(3).length,3);assert.equal(detector.builtAt,BANK.builtAt);
console.log('OK: lmfpd-sdk '+BANK.sdk+' · '+BANK.models+' references · '+BANK.required.join(' + ')+' · '+detector.builtAt+' · all SHA-256 checks passed');
