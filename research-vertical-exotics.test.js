import test from 'node:test';
import assert from 'node:assert/strict';
import {expandRankTickets,settleVertical} from './research-vertical-exotics.js';
test('boxes and keys exclude repeated horses',()=>{
 for(const [n,k,expected] of [[3,2,6],[3,3,6],[4,3,24],[4,4,24],[5,4,120]])assert.equal(expandRankTickets(Array.from({length:k},()=>Array.from({length:n},(_,i)=>i+1)),n).length,expected);
 assert.equal(expandRankTickets([[1],[2,3,4],[2,3,4]],4).length,6);
 assert.equal(expandRankTickets([[1,1],[2,2]],4).length,1);
 assert.throws(()=>expandRankTickets([[1],[1]],4));
 assert.throws(()=>expandRankTickets([[1],[5]],4));
});
test('settlement scales verified payout and charges every combination',()=>{
 const input={positions:[[1],[2,3],[2,3]],rankings:['5','2','8'],finish:['5','2','8'],base:.5,payout:100,payoutBase:1};
 assert.deepEqual(settleVertical(input),{stake:1,returned:50,net:49,hits:1,tickets:2});
 assert.deepEqual(settleVertical({...input,finish:['2','5','8']}),{stake:1,returned:0,net:-1,hits:0,tickets:2});
 assert.throws(()=>settleVertical({...input,payout:undefined}));
 assert.throws(()=>settleVertical({...input,payoutBase:0}));
});
