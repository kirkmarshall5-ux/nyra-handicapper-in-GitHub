import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeHorizontalRisk as summarize} from './research-horizontal-exotics.js';
const row=(startRace,endRace,stake,returned)=>({track:'Belmont',date:'2026-12-12',startRace,endRace,stake,returned,hit:returned>0});
const rows=[row(1,3,10,40),row(2,4,10,0),row(3,5,10,5),row(4,6,10,10),row(5,7,10,25),row(6,8,10,30)];
test('overlapping pools debit stake at first race and credit at last',()=>{
 const r=summarize(rows);
 assert.equal(r.stake,60);assert.equal(r.returned,110);assert.equal(r.hits,5);
 assert.equal(r.maximumDrawdown,30);assert.equal(r.longestLosingStreak,2);assert.equal(r.longestWinningStreak,2);
 assert.deepEqual(summarize([...rows].reverse()),r);
});
test('break-even resets streaks; empty session has no drawdown',()=>{
 assert.equal(summarize([]).maximumDrawdown,0);
 const r=summarize([row(1,2,10,20),row(2,3,10,10),row(3,4,10,20)]);
 assert.equal(r.longestWinningStreak,1);assert.equal(r.longestLosingStreak,0);
 assert.throws(()=>summarize([row(2,1,10,0)]));
});
test('verified post-time ordering and approximate fallback are explicit',()=>{
 const timed=rows.map(x=>({...x,startTime:{verified:true,utc:new Date(Date.UTC(2026,11,12,12,x.startRace*10)).toISOString()},endTime:{verified:true,utc:new Date(Date.UTC(2026,11,12,12,x.endRace*10)).toISOString()}}));
 assert.equal(summarize(timed).maximumDrawdown,30);
 assert.match(summarize(timed).chronology,/verified/);
 assert.match(summarize(rows).chronology,/Approximate/);
});
