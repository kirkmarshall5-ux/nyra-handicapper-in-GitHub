import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveChartMeridiem as resolve} from './historical-post-time-resolution.js';
const input={date:'2026-12-04',raw:'5:57',zone:'America/New_York',sourceRef:'chart',schedule:{date:'2026-12-04',zone:'America/New_York',raw:'6:00 PM',sourceRef:'pp',matchedRace:true}};
test('matched evening schedule resolves candidate but preserves inference status',()=>{const r=resolve(input);assert.equal(r.utc,'2026-12-04T22:57:00.000Z');assert.equal(r.verified,false);assert.equal(r.inferred,true);assert.equal(r.raw,'5:57');});
test('unmatched or distant schedule cannot resolve',()=>{for(const patch of [{matchedRace:false},{raw:'1:00 PM'},{date:'2026-12-05'},{sourceRef:''}])assert.equal(resolve({...input,schedule:{...input.schedule,...patch}}).utc,undefined);});
test('explicit chart meridiem remains verified',()=>assert.equal(resolve({...input,raw:'5:57 PM'}).verified,true));
