import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileBatchPair} from './historical-batch-reconcile.js';
const track='Saratoga',date='2026-12-20';
function race(number,coupled=false){
 const horses=[{n:'1',name:'Alpha',odds:'2-1'},{n:coupled?'1A':'2',name:'Beta',odds:'3-1'},{n:'3',name:'Gamma',odds:'4-1'}];
 return {track,date,race:number,surface:'Dirt',distance_furlongs:6,header:'6 Furlongs',horses,field:horses,source_format:'DRF'};
}
const card={track,date,source_format:'DRF',source_sha256:'a'.repeat(64),parser_version:'test',races:{1:race(1),2:race(2,true),3:race(3)}};
const pp={file:'fixture.pdf',card};
for(const withChart of [false,true])test('invalid coupled race does not discard other races '+(withChart?'with pending chart':'without chart'),()=>{
 const charts=withChart?[{parsed:{identities:[{track,date,race:2}],races:[],pending:[{race:2,reason:'Ambiguous or coupled starter program: 1A'}]}}]:[];
 const result=reconcileBatchPair({pp,charts});
 assert.equal(result.expectedRaces,3);
 assert.deepEqual(result.snapshot.races.map(r=>r.race.number),[1,3]);
 assert.ok(result.issues.some(i=>i.race===2));
 assert.deepEqual(result.pendingInputs,[pp]);
 assert.deepEqual(result.officials,{});
});
