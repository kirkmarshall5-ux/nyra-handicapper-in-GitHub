import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalCoverageView} from './historical-coverage-view.js';
const snapshot={track:'Aqueduct',date:'2026-04-24',races:[{race:{number:1}},{race:{number:2}}]};
const hold={verified:false,nonstandard:true,chartIssue:'Dead heat; no automated settlement',sourceRef:'official-chart.pdf',exceptionReview:{schema:'nyra-historical-exception-review-v1',state:'REVIEWED_SETTLEMENT_HOLD',scope:'NO_AUTOMATIC_SETTLEMENT',track:snapshot.track,date:snapshot.date,race:1,category:'First-place dead heat',reason:'Multiple winners',checkpoint:'review-1',sourceRef:'official-chart.pdf',sourceKind:'LOCAL_CHART',sourceSha256:'a'.repeat(64)}};
const card=(o)=>({snapshot,officials:{1:o}});
const view=(...cards)=>historicalCoverageView(cards,[]);
test('review holds remain pending but not missing-chart requests; duplicate invariant',()=>{
 const v=view(card(hold),card(hold));
 assert.deepEqual([v.uniqueRaces,v.verifiedRaces,v.pendingRaces,v.reviewedHoldCount,v.unreviewedRaces],[2,0,2,1,1]);
 assert.equal(v.resultsNeedingAttention[0].entries[0].number,2);
 assert.equal(v.reviewedExceptionHolds[0].entries[0].number,1);
});
test('invalid or inconsistent metadata cannot suppress review',()=>{
 for(const o of [{...hold,finish:['1','2']},{...hold,exceptionReview:{...hold.exceptionReview,race:2}},{...hold,exceptionReview:{...hold.exceptionReview,sourceSha256:'bad'}}]){
  assert.equal(view(card(o)).reviewedHoldCount,0);assert.equal(view(card(hold),card(o)).reviewedHoldCount,0);
 }
 assert.equal(view(card(hold),card({...hold,exceptionReview:{...hold.exceptionReview,reason:'different'}})).reviewedHoldCount,0);
});
test('verified or cancelled supersedes old hold',()=>{
 assert.equal(view(card(hold),card({verified:true})).reviewedHoldCount,0);
 assert.equal(historicalCoverageView([card(hold)],[],{nonRunKeys:new Set([JSON.stringify(['Aqueduct',snapshot.date,1])])}).reviewedHoldCount,0);
});
