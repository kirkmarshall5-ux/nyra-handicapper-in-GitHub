import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeActualPostTime as n} from './historical-post-time.js';
test('actual local times convert across tracks and seasons',()=>{
 assert.equal(n('2026-12-05','1:15 PM','America/New_York','chart').utc,'2026-12-05T18:15:00.000Z');
 assert.equal(n('2026-12-05','1:15 PM','America/Los_Angeles','chart').utc,'2026-12-05T21:15:00.000Z');
 assert.equal(n('2026-07-05','1:15 PM','America/New_York','chart').utc,'2026-07-05T17:15:00.000Z');
});
test('reject ambiguous DST, nonexistent time and missing evidence',()=>{
 for(const [d,t,z,s] of [['2026-11-01','1:30 AM','America/New_York','chart'],['2026-03-08','2:30 AM','America/New_York','chart'],['2026-12-05','1:15','America/New_York','chart'],['2026-12-05','1:15 PM','unknown','chart'],['2026-12-05','1:15 PM','America/New_York','']])assert.equal(n(d,t,z,s).verified,false);
});

test('stored local offset round trips to UTC across seasons and tracks',()=>{
 for(const [date,time,zone,expected] of [
 ['2026-12-05','5:57 PM','America/New_York','2026-12-05T17:57:00-05:00'],
 ['2026-07-05','12:00 PM','America/Toronto','2026-07-05T12:00:00-04:00'],
 ['2026-12-05','12:00 AM','America/Los_Angeles','2026-12-05T00:00:00-08:00'],
 ['2026-12-05','11:59 PM','America/New_York','2026-12-05T23:59:00-05:00']
 ]){
 const t=n(date,time,zone,'chart.pdf');
 assert.equal(t.verified,true);assert.equal(t.localWithOffset,expected);
 assert.equal(new Date(t.localWithOffset).toISOString(),t.utc);
 assert.equal(t.raw,time);assert.equal(t.sourceRef,'chart.pdf');
 }
});
