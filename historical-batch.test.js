import test from 'node:test';
import assert from 'node:assert/strict';
import {bankrollMetrics,evaluateHistoricalBatch} from './historical-batch.js';
test('batch bankroll measures drawdown from starting balance and excludes PASS',()=>{
 const row=(returned,wagers=[])=>({included:true,stake:4,returned,wagers});
 const m=bankrollMetrics([row(0),{included:false},row(0),row(24,[{type:'exacta12',hit:true,returned:20,cost:1}]),row(0),row(2)]);
 assert.equal(m.maxDrawdown,8);assert.equal(m.longestNoReturn,2);assert.equal(m.longestNetLoss,2);assert.equal(m.medianExacta,20);assert.equal(m.frequency[20],1);
});
test('batch rejects empty input and unknown strategy',()=>{assert.throws(()=>evaluateHistoricalBatch([]));assert.throws(()=>evaluateHistoricalBatch([{}],'invalid'));});
