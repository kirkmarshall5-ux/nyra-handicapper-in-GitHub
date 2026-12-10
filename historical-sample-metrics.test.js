import test from 'node:test';
import assert from 'node:assert/strict';
import {compareHistoricalSamples} from './historical-sample-metrics.js';
const models=['RR','ML'].map(model=>({model,modelVersion:'v1'}));
const row=(model,race,returned,stake=4)=>({model,modelVersion:'v1',track:'Belmont',date:'2026-12-05',race,included:true,stake,returned,firstChoiceWinner:returned>0,exactaHit:returned>8});
test('common sample metrics exclude unmatched profitable race and measure drawdown',()=>{
 const s=compareHistoricalSamples([row('RR',3,0),row('RR',1,12),row('RR',2,0),row('ML',1,0),row('ML',2,8),row('ML',3,0),row('ML',4,100)],models);
 assert.equal(s.models[0].roi,0);assert.equal(s.models[0].maximumDrawdown,8);assert.equal(s.models[0].longestLosingStreak,2);assert.equal(s.models[0].winners,1);assert.equal(s.models[0].exactas,1);assert.equal(s.models[1].returned,8);assert.equal(s.equalSpend,true);
});
test('equal race coverage does not imply equal spend',()=>{
 const s=compareHistoricalSamples([row('RR',1,8),row('ML',1,8,8)],models);assert.equal(s.equalSpend,false);
});
test('empty common sample reports unavailable rates',()=>{
 const s=compareHistoricalSamples([row('RR',1,8),row('ML',2,8)],models);assert.ok(s.models.every(m=>m.roi===null&&m.winRate===null));
});

test('verified cross-track chronology changes risk but not ROI',()=>{
 const rows=[row('RR',1,0),row('RR',2,12),row('RR',3,0),row('RR',4,0)];
 rows[1].track='Turfway Park';
 for(const [i,h] of [18,17,19,20].entries())rows[i].actualPostTime={verified:true,utc:'2026-12-05T'+h+':00:00Z'};
 const model=[models[0]];
 const a=compareHistoricalSamples(rows,model).models[0];
 assert.equal(a.chronology,'Verified actual post times');
 assert.equal(a.maximumDrawdown,12);assert.equal(a.longestLosingStreak,3);
 const fallback=structuredClone(rows);delete fallback[0].actualPostTime;
 const b=compareHistoricalSamples(fallback,model).models[0];
 assert.match(b.chronology,/Approximate/);assert.equal(b.roi,a.roi);assert.equal(b.returned,a.returned);
 const tied=structuredClone(rows);tied[0].actualPostTime.utc=tied[1].actualPostTime.utc;
 assert.match(compareHistoricalSamples(tied,model).models[0].chronology,/Approximate/);
});

test('mixed inferred and verified times use estimated chronology without changing ROI',()=>{
 const rows=[row('RR',1,0),row('RR',2,12),row('RR',3,0),row('RR',4,0)];
 for(const [i,h] of [18,17,19,20].entries())rows[i].actualPostTime={verified:i!==1,inferred:i===1,utc:'2026-12-05T'+h+':00:00Z'};
 const a=compareHistoricalSamples(rows,[models[0]]).models[0];
 assert.equal(a.chronology,'Estimated: inferred actual post times');
 assert.equal(a.maximumDrawdown,12);assert.equal(a.longestLosingStreak,3);
 assert.equal(a.roi,-25);
 rows[1].actualPostTime.utc='invalid';
 const b=compareHistoricalSamples(rows,[models[0]]).models[0];
 assert.match(b.chronology,/Approximate/);assert.equal(b.roi,a.roi);
});
