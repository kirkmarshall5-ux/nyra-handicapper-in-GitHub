import test from 'node:test';
import assert from 'node:assert/strict';
import {extractChartOffTime as e} from './historical-chart-off-time.js';
const run=t=>e(t,'2026-12-04','America/New_York','fixture');
test('observed Equibase format preserves time but not invented AM/PM',()=>{
 const r=run('Off at: 5:57 Start: Good for all except 8 Timing Method: Electronic');
 assert.equal(r.raw,'5:57');assert.equal(r.verified,false);
});
test('explicit meridiem resolves UTC',()=>assert.equal(run('Off at: 5:57 PM Start: Good').utc,'2026-12-04T22:57:00.000Z'));
test('missing and conflicting fields remain unverified',()=>{
 assert.equal(run('Final Time: 1:11.27').verified,false);
 assert.equal(run('Off at: 5:57 Start: Good Off at: 6:27 Start: Good').verified,false);
});
