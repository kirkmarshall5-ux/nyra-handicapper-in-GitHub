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
