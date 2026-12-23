import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,profile,evaluateRaw} from './ca2-profile.mjs';

// Numeric/call sequence fixtures based on the visually verified 12/18 Turfway source.
// Horse names and irrelevant history text have been replaced with placeholders.
const sprint = (weight='¨¨ª**',calls='9 ¨§ 9 °ƒ 7 ¬ƒ 4 «ƒ',size=9,date='2026-11-13')=>({
 date,furlongs:5.5,e1:83,e2:91,late:83,shape1:10,shape2:7,speed:81,past_post:1,
 source:{text:`83 91/ 83 +10 +7 81 1 7 ${calls} Rider${weight} L 14.12 Runner ¨ Other ² Third ªƒ ${size}`}
});
const route={date:'2026-06-03',furlongs:8.32,e1:64,e2:62,late:73,shape1:0,shape2:1,speed:64,past_post:6,source:{text:'64 62/ 73 0 +1 64 6 8 ® 8 ° 7 ° 6 °\x81 6 ¨ª Rider¨¨«* Lb 2.00 Runner ¨ Other ¯‚ Third ¨\x81 9'}};
test('sprint call positions unchanged without an allowance marker',()=>{
 assert.deepEqual(parse(sprint('¨¨ª')),[[9,9,7,4],9]);
});
test('one and two jockey weight asterisks do not invalidate a complete sprint line',()=>{
 for(const suffix of ['*','**'])assert.deepEqual(parse(sprint('¨¨ª'+suffix)),[[9,9,7,4],9]);
});
test('route retains start margin and all four call positions',()=>{
 assert.deepEqual(parse(route),[[8,7,6,6],9]);
});
test('missing call/margin and invalid runners are still rejected in the narrow repair',()=>{
 assert.equal(parse(sprint('¨¨ª*','9 ¨§ 9 °ƒ 4 «ƒ')),null);
 assert.equal(parse(sprint('¨¨ª*','9 ¨§ 9 7 ¬ƒ 4 «ƒ')),null);
 assert.equal(parse(sprint('¨¨ª*','9 ¨§ 9 °ƒ 7 ¬ƒ 4 «ƒ',8)),null);
 assert.equal(parse(sprint('¨¨ª***')),null);
 assert.equal(parse({...sprint(),e1:null}),null);
 assert.equal(parse({...route,source:{text:route.source.text.replace('8 ® 8 °','8 8 °')}}),null);
});
test('profile needs two complete prior lines; same-day and future lines never count',()=>{
 const a=sprint(),b=sprint('¨¨ª*',undefined,9,'2026-11-01');
 assert.equal(profile([a],'2026-12-18'),null);
 assert.equal(profile([a,{...b,date:'2026-12-18'}],'2026-12-18'),null);
 assert.equal(profile([a,{...b,date:'2026-12-19'}],'2026-12-18'),null);
 assert.ok(profile([a,b],'2026-12-18'));
});
test('CA2 still passes a field when an active horse lacks a qualifying profile',()=>{
 const entries=[{id:'1',status:'ACTIVE',fts:false,lines:[sprint()]},{id:'2',status:'ACTIVE',fts:false,lines:[sprint(),route]}];
 assert.equal(evaluateRaw(entries,['1','2'],'2026-12-18').reason,'Missing active horse profile');
});

const sourceBlankShapes=(line,keys=['shape1','shape2'])=>{
 const l=structuredClone(line);l.source.cells={};
 for(const k of keys){const original=l[k],token=original>0?'+'+original:String(original);
  const before=l.source.text; l.source.text=l.source.text.replace(' '+token+' ',' ');
  assert.notEqual(l.source.text,before);l[k]=null;l.source.cells[k]={text:'',status:'SOURCE_BLANK'};}
 return l;
};
test('printed blank shape values do not gate a complete scoring line',()=>{
 for(const keys of [['shape1'],['shape2'],['shape1','shape2']]){
  const l=sourceBlankShapes(sprint(),keys);
  assert.deepEqual(parse(l),[[9,9,7,4],9]);assert.deepEqual(profile([l,{...l,date:'2026-10-01'}],'2026-12-18'),profile([sprint(),sprint(undefined,undefined,9,'2026-10-01')],'2026-12-18'));
 }
});
test('missing shape values do not remove a horse from a complete field',()=>{
 const a=sourceBlankShapes(sprint()),b={...a,date:'2026-11-01'};
 const entries=['1','2'].map(id=>({id,status:'ACTIVE',fts:false,lines:[a,b]}));
 assert.equal(evaluateRaw(entries,['1','2'],'2026-12-18').decision,'RATEABLE');
});
test('unverified or conflicting blanks, missing required pace, and missing positions still cannot rate',()=>{
 const l=sourceBlankShapes(sprint());
 for(const status of ['MISSING_OR_AMBIGUOUS','NEGATIVE_PACE_TOKEN_REJECTED',undefined]){
  const x=structuredClone(l);x.source.cells.shape1.status=status;assert.equal(parse(x),null);
 }
 const x=structuredClone(l);delete x.source.cells.shape1;assert.equal(parse(x),null);
 assert.equal(parse({...l,e1:null}),null);
 assert.equal(parse({...l,source:{...l.source,text:l.source.text.replace('7 ¬ƒ ','')}}),null);
});
