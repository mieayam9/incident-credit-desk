import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fields,parseReceipt,maxFee} from './model.js';
const inc='53t083fsgv4t', address='0x'+'a'.repeat(40);
test('strict input addressing',()=>{assert.equal(fields(address,inc).incident,inc);assert.throws(()=>fields(address,'../invalid'));assert.throws(()=>fields('0x'+'0'.repeat(40),inc))});
test('receipt cannot be silently substituted',()=>{let x={incident_id:inc,duration_ms:1,credit_bps:500,reason:'eligible'};assert.equal(parseReceipt(JSON.stringify(x),inc).credit_bps,500);assert.throws(()=>parseReceipt(JSON.stringify(x),'07jlls0lbzmr'));assert.throws(()=>parseReceipt(JSON.stringify({...x,reason:'duration_below_threshold'}),inc));assert.equal(parseReceipt('',inc),null)});
test('test-only fee cap',()=>{assert.equal(maxFee({feeValue:100n}),100n);assert.throws(()=>maxFee({feeValue:200000000000000001n}))});
