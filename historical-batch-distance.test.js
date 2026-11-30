import test from 'node:test';
import assert from 'node:assert/strict';
import {contenderFeatures} from './contender-rankings.js';
import {correctRaceConditions} from './manual-race-conditions.js';
import fs from 'node:fs';
test('automatic historical correction retains the individual scorer override source',()=>{
 const h={n:'1',name:'Alpha',life_starts:1,beyer_figures:[80],beyer_evidence:[{figure:80,running_date_track:'1å24= 1Sar',source_line:'1å24= 1Sar fst 6ôf'}]};
 const race={track:'Saratoga',date:'2024-11-01',race:1,surface:'Dirt',distance_furlongs:8,header:'1 Mile',horses:[h],field:[h]};
 const corrected=correctRaceConditions({DRF:{track:race.track,date:race.date,races:{1:race}}},'DRF',1,{surface:'Dirt',furlongs:6.5}).DRF.races[1];
 assert.equal(corrected.manual_conditions.source,'USER_MANUAL_OVERRIDE');
 assert.equal(contenderFeatures(h,corrected).comparable_starts,1);
 const batch=structuredClone(corrected);batch.manual_conditions.provenance='AUTOMATIC_EQUIBASE_CHART';
 assert.deepEqual(contenderFeatures(h,batch),contenderFeatures(h,corrected));
 const legacy=structuredClone(corrected);legacy.manual_conditions.source='AUTOMATIC_EQUIBASE_CHART';
 assert.equal(contenderFeatures(h,legacy).comparable_starts,0);
 const implementation=fs.readFileSync(new URL('./historical-batch-reconcile.js',import.meta.url),'utf8');
 assert.match(implementation,/manual_conditions\.provenance='AUTOMATIC_EQUIBASE_CHART'/);
 assert.doesNotMatch(implementation,/manual_conditions\.source='AUTOMATIC_EQUIBASE_CHART'/);
});
