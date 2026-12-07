import test from 'node:test';
import assert from 'node:assert/strict';
import {researchPace} from './adaptive-pace-research.js';
import {rankBrisnetResearch} from './brisnet-research.js';
const line=(date,surface,e1,late,furlongs=6)=>({date,surface,furlongs,speed:80,e1,e2:80,late,source:{provider:'BRISNET',text:'fixture',page:1}});
const horse=(n,lines)=>({n:String(n),name:'Horse '+n,life_starts:lines.length,ratings:{provider:'BRISNET',lines}});
const race=()=>({ratings_provider:'BRISNET',date:'2026-12-07',surface:'Synth',distance_furlongs:6,horses:[horse(1,[line('2026-11-20','Turf',90,85),line('2026-10-20','Synth',70,75)]),horse(2,[line('2026-11-21','Turf',80,95)]),horse(3,[line('2026-11-22','Dirt',99,99)])]});
test('fallback prefers synthetic and combined prefers latest comparable line',()=>{
 const r=race(),before=structuredClone(r),base=rankBrisnetResearch(r);
 const a=researchPace(r,'fallback'),b=researchPace(r,'combined');
 assert.deepEqual(a.coverage,{baselineEarly:1,baselineLate:1,early:2,late:2,total:3});
 assert.equal(a.rankings.find(h=>h.n==='1').paceSources[0].surface,'Synth');
 assert.equal(b.rankings.find(h=>h.n==='1').paceSources[0].surface,'Turf');
 assert.deepEqual(b.rankings.find(h=>h.n==='3').pace,[null,null]);
 for(const m of [a,b])for(const h of m.rankings){const old=base.rankings.find(x=>x.n===h.n);assert.deepEqual(h.feature_contributions.filter((_,i)=>i!==6&&i!==7),old.feature_contributions.filter((_,i)=>i!==6&&i!==7));}
 assert.deepEqual(r,before);assert.deepEqual(rankBrisnetResearch(r),base);
});
test('research rejects routes, non synthetic and incomplete fields',()=>{
 const r=race();assert.equal(researchPace({...r,distance_furlongs:8},'fallback'),null);assert.equal(researchPace({...r,surface:'Turf'},'combined'),null);
 r.horses[2].life_starts=0;r.horses[2].ratings.lines=[];assert.equal(researchPace(r,'fallback'),null);
});
