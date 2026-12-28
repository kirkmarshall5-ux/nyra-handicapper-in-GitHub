import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archivePerformance} from './historical-archive.js';
import {VALIDATION_ID,VALIDATION_LABEL} from './combined-validation.mjs';
import {VALIDATION_MODEL_KEY} from './historical-combined-validation.js';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function renderHistoricalPerformance('),html.indexOf('\nlet qaHistoricalFixture=null;'));
class Node {
 constructor(tag='div'){this.tag=tag;this.children=[];this.style={};this.value='';this.className='';this.classList={add:()=>{}};this.own='';}
 set textContent(v){this.own=String(v);this.children=[];}
 get textContent(){return this.own+this.children.map(n=>typeof n==='string'?n:n.textContent).join('');}
 append(...n){this.children.push(...n);}
 add(n){this.append(n);}
 before(){}
 setAttribute(){}
 querySelector(s){for(const child of this.children){if(typeof child==='string')continue;if(s==='b'&&child.tag==='b'||s==='.dashboard-readiness'&&child.className==='dashboard-readiness'||s==='[data-model-id="combinedValidation"]'&&child.model==='combinedValidation')return child;const next=child.querySelector(s);if(next)return next;}return null;}
}
const field=Array.from({length:4},(_,i)=>({n:String(i+1),name:'Horse '+(i+1)}));
function card(date,surface='Dirt',distance='8F',finish=['1','2','3','4'],version=VALIDATION_ID,track='Oaklawn Park',pass=false){
 const model={id:VALIDATION_MODEL_KEY,label:VALIDATION_LABEL,model_id:version,available:!pass,decision:pass?'PASS':'RATEABLE',rankings:pass?[]:field.map((h,i)=>({...h,rank:i+1}))};
 return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track,date,capturedAt:date+'T23:00:00Z',races:[{race:{track,date,number:1,surface,distance},field,models:[model]}]},officials:{1:{track,date,race:1,field,surface,distance,finish,win2:8,exactaPay:12,exactaBase:1,verified:true,sourceRef:'fixture.pdf'}}};
}
function render(cards,mode='30',visible=true,surface='Dirt'){
 const target=new Node(),host=new Node(),box=new Node(),heading=new Node('b'),angle=new Node('small');
 host.className='dashboard-readiness';target.append(host);box.model='combinedValidation';heading.textContent=VALIDATION_LABEL;angle.textContent='Surface & Distance Model Selection';heading.append(angle);box.append(heading);if(visible)host.append(box);
 const document={createElement:t=>new Node(t),getElementById:()=>target};
 const render=new Function('document','Option','dashboardModels','cachedArchivePerformance','historicalPeriods','qaHistoricalFixture','historicalArchiveError','VALIDATION_MODEL_KEY','VALIDATION_ID','VALIDATION_LABEL','historicalArchiveCards',source+'\nreturn renderHistoricalPerformance;')(document,Node,()=>[],archivePerformance,new Map(),null,'',VALIDATION_MODEL_KEY,VALIDATION_ID,VALIDATION_LABEL,cards);
 render(target,{race:{track:'Oaklawn Park',date:'2026-12-27',surface,distance_furlongs:8}},cards,{mode});
 return {box,host};
}
test('Combined box uses its exact version, period, surface, and all-time win rate',()=>{
 const cards=[card('2026-12-26'),card('2026-12-21','Turf','8F',['2','1','3','4']),card('2026-11-01'),card('2026-12-20','Dirt','8F',['1','2','3','4'],'old'),card('2026-12-27'),card('2026-12-19','Dirt','8F',['1','2','3','4'],VALIDATION_ID,'Another track'),card('2026-12-18','Dirt','8F',['1','2','3','4'],VALIDATION_ID,'Oaklawn Park',true)];
 const {box}=render(cards);
 assert.match(box.textContent,/Oaklawn Park · Selected period · small sampleWin 1\/2 50\.0% · ROI \+100\.0%Exacta 1\/2 50\.0% · ROI \+500\.0%/);
 assert.match(box.textContent,/Dirt · Route · small sampleWin 1\/1 100\.0% · ROI \+300\.0%Exacta 1\/1 100\.0% · ROI \+1100\.0%/);
 assert.equal(box.children.find(n=>n.className==='model-overall-win').textContent,'66.7%');
 assert.match(render(cards,'all').box.textContent,/Selected period · small sampleWin 2\/3 66\.7%/);
 assert.match(render(cards,'7').box.textContent,/Selected period · small sampleWin 1\/2 50\.0%/);
});
test('Combined does not borrow data and remains absent if its live card is missing',()=>{
 const wrong=[card('2026-12-26','Dirt','8F',['1','2','3','4'],'old')];
 assert.match(render(wrong).box.textContent,/Selected periodNo historyDirt · RouteNo history/);
 assert.equal(render(wrong).box.children.some(n=>n.className==='model-overall-win'),false);
 assert.equal(render(wrong,'30',false).host.children.length,0);
});
test('Synthetic displays Turf, Dirt and matching Synthetic segment',()=>{
 const cards=[card('2026-12-26','Dirt'),card('2026-12-25','Turf'),card('2026-12-24','Synthetic')];
 const {box}=render(cards,'30',true,'Synthetic');
 assert.match(box.textContent,/Turf · Route · small sampleWin 1\/1/);
 assert.match(box.textContent,/Dirt · Route · small sampleWin 1\/1/);
 assert.match(box.textContent,/Synthetic · Route · small sampleWin 1\/1/);
});
