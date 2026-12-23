import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {parseEquibaseFeed,distanceFurlongs} from './equibase-feed.js';
import {prepareEquibaseCardUpdate,fetchEquibaseUpdate} from './equibase-update.js';
import {prepareNyraCardUpdate} from './nyra-race-update.js';
const xml=readFileSync(new URL('./fixtures/equibase/BEL-2026-11-12.rss',import.meta.url),'utf8');
const date='2026-11-12',now=Date.parse('2026-11-12T20:00:00Z');
const feed=()=>({...parseEquibaseFeed(xml,{date,now}),fetchedAt:new Date(now).toISOString()});
const horse=(n,name,odds='4/1')=>({n:String(n),name,odds,ml:'6/1',beyer_figures:[80,75]});
const r=(n,surface='Turf',distance=8)=>({track:'Belmont Park',date,race:n,surface,distance_furlongs:distance,header:distance+' Furlongs',conditions:{surface,primaryDistanceLine:distance+' Furlongs'},horses:n===7?[horse(1,'Bobby M\'s Girl'),horse(3,'Toes'),horse(4,'Stand the Rain'),horse(6,'Consensus View (GB)')]:[horse(1,'Example')]});
const cards=()=>{const a={id:'DRF',source_format:'DRF',track:'Belmont Park',date,races:{3:r(3),4:r(4,'Turf',6.5),5:r(5,'Dirt',6),7:r(7,'Turf',10),8:r(8,'Dirt',8)}};return {DRF:a,BRISNET:{...structuredClone(a),id:'BRIS',source_format:'BRISNET_PREMIUM_PLUS'}};};
test('real RSS: same GUID repeated does not discard independent changes; fractions and going chronology',()=>{const s=feed();assert.equal(s.events.filter(e=>e.type==='scratch').length,9);assert.equal(s.events.filter(e=>e.type==='surface').length,4);assert.equal(s.events.find(e=>e.type==='distance'&&e.race===7).furlongs,9.5);assert.equal(s.events.find(e=>e.type==='distance'&&e.race===4).furlongs,6);assert.equal(s.events.filter(e=>e.race===5&&e.type==='going').at(-1).going,'Sloppy');assert.equal(distanceFurlongs('One And One Sixteenth Miles'),8.5);});
test('wrong day, wrong track, blocked HTML, unsupported critical changes and unsafe XML reject',()=>{for(const bad of [xml.replace('BEL Changes','CD Changes'),xml.replace('Six Furlongs','Some Unknown Distance'),xml.replace('<rss','<!DOCTYPE rss><rss'),'<html>Access denied</html>'])assert.throws(()=>parseEquibaseFeed(bad,{date,now}));assert.throws(()=>parseEquibaseFeed(xml,{date:'2026-11-13',now}),/date/);});
test('atomic two-provider card update, scratch-name matching, conditions and unchanged PP inputs',()=>{const c=cards(),before=structuredClone(c),p=prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],feed(),now);for(const card of Object.values(p.cards)){assert.equal(card.races[7].surface,'Synth');assert.equal(card.races[7].distance_furlongs,9.5);assert.equal(card.races[4].distance_furlongs,6);assert.equal(card.races[5].going,'Sloppy');assert.equal(card.races[7].horses[1].odds,'SCR');assert.equal(card.races[7].horses[3].odds,'SCR');assert.equal(card.races[7].horses[0].odds,'4/1');assert.equal(card.races[7].horses[0].ml,'6/1');assert.deepEqual(card.races[7].horses[0].beyer_figures,[80,75]);}assert.deepEqual(c,before);assert.deepEqual(prepareEquibaseCardUpdate(p.cards.DRF,p.cards,p.race,feed(),now).race,p.race);});
const oddsSnapshot=race=>({schemaVersion:1,track:'belmont',date,race:race.race,fetchedAt:new Date(now).toISOString(),sourceUrl:'https://www.nyra.com/belmont/racing/entries/',runners:race.horses.map(h=>({program:h.n,name:h.name,odds:'8/1'}))});
test('both button orders preserve scratches, provenance, new odds and new conditions',()=>{const c=cards(),race=c.DRF.races[7],s=oddsSnapshot(race);const eq=prepareEquibaseCardUpdate(c.DRF,c,race,feed(),now),a=prepareNyraCardUpdate(eq.cards.DRF,eq.cards,eq.race,s,now);const ny=prepareNyraCardUpdate(c.DRF,c,race,s,now),b=prepareEquibaseCardUpdate(ny.cards.DRF,ny.cards,ny.race,feed(),now);const operational=x=>({surface:x.surface,distance:x.distance_furlongs,going:x.going,horses:x.horses.map(({n,name,odds,ml,scratch_evidence})=>({n,name,odds,ml,scratch_evidence}))});assert.deepEqual(operational(a.race),operational(b.race));assert.equal(a.race.horses[1].scratch_evidence.status,'EQUIBASE_RSS_SCRATCH');assert.equal(a.race.horses[0].odds,'8/1');assert.equal(a.race.surface,'Synth');assert.equal(a.race.distance_furlongs,9.5);});
test('different card source untouched; conflicting paired identity rolls back',()=>{const c=cards();c.BRISNET.date='2026-11-11';const p=prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],feed(),now);assert.deepEqual(p.cards.BRISNET,c.BRISNET);const bad=cards();bad.BRISNET.races[7].horses[1].name='Wrong horse';const before=structuredClone(bad);assert.throws(()=>prepareEquibaseCardUpdate(bad.DRF,bad,bad.DRF.races[7],feed(),now),/identity/);assert.deepEqual(bad,before);});
test('older feed, stale retrieval, future publication and wrong card reject; newer manual corrections retained',()=>{const c=cards(),s=feed();c.DRF.races[7].equibase_snapshot={publishedAt:'2026-11-12T21:00:00Z'};assert.throws(()=>prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],s,now),/older/);delete c.DRF.races[7].equibase_snapshot;assert.throws(()=>prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],s,now+61000),/stale/);const race=c.DRF.races[7];race.manual_conditions={source:'USER_MANUAL_OVERRIDE',observed_at:new Date(now).toISOString()};race.surface='Dirt';race.horses[1].field_status_evidence={action:'running',observedAt:new Date(now).toISOString()};const p=prepareEquibaseCardUpdate(c.DRF,c,race,s,now);assert.equal(p.race.surface,'Dirt');assert.equal(p.race.horses[1].odds,'4/1');});
test('fetch rejects service failures and requests exact card date',async()=>{const race=r(7);let requested;const got=await fetchEquibaseUpdate(race,{now:()=>now,fetcher:async url=>{requested=url;return {ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>feed()};}});assert.equal(requested.searchParams.get('date'),date);assert.equal(got.track,'BEL');await assert.rejects(fetchEquibaseUpdate(race,{fetcher:async()=>({ok:false,headers:new Headers({'content-type':'application/json'}),json:async()=>({error:'Wrong feed date'})})}),/Wrong feed date/);});

import {equibaseTrack,equibaseTrackByCode} from './equibase-tracks.js';
test('track-aware route and source identity for Turfway, Gulfstream, Woodbine and NYRA',async()=>{
 for(const [name,code,country] of [['Turfway Park','TP','USA'],['Gulfstream Park','GP','USA'],['Woodbine','WO','CAN'],['Aqueduct','AQU','USA'],['Saratoga','SAR','USA'],['Parx Racing','PRX','USA']]){
  const source=equibaseTrack(name);assert.equal(source.code,code);assert.equal(source.country,country);
  const adapted=xml.replaceAll('Equibase BEL Changes &amp; Scratches','Equibase '+code+' Changes &amp; Scratches');
  const snapshot={...parseEquibaseFeed(adapted,{date,track:code,now}),fetchedAt:new Date(now).toISOString()};
  assert.equal(snapshot.sourceUrl,source.rssUrl);assert.equal(snapshot.track,code);
  const c=cards();for(const card of Object.values(c)){card.track=name;for(const race of Object.values(card.races))race.track=name;}
  let requested;await fetchEquibaseUpdate(c.DRF.races[7],{now:()=>now,fetcher:async u=>{requested=u;return Response.json(snapshot)}});assert.equal(requested.searchParams.get('track'),code);
  const p=prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],snapshot,now);assert.equal(p.race.horses[1].odds,'SCR');assert.equal(p.race.horses[0].odds,'4/1');assert.equal(p.race.surface,'Synth');
  assert.throws(()=>prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],feed(),now),/identity/);
  assert.throws(()=>parseEquibaseFeed(xml,{date,track:code,now}),/track/);
 }
 assert.equal(equibaseTrack('unknown'),null);assert.equal(equibaseTrackByCode('https://bad.invalid'),null);
});

test('Gulfstream miles plus yards convert exactly without rounding',()=>{assert.equal(distanceFurlongs('One Mile And Seventy Yards'),8+70/220);assert.equal(distanceFurlongs('One Mile And Forty Yards'),8+40/220);assert.throws(()=>distanceFurlongs('One Mile And Unknown Yards'));});

// Public NYRA entries, BEL 2026-11-12 R7:
// https://www.nyra.com/belmont/racing/entries/?day=2026-11-12&limit=entries&race=7
// Full program identity cross-check of archived RSS vs published final field.
// Program identities only; no private PP content or invented MTO designations.
test('real BEL Nov 12 R7 full roster agrees with NYRA final Tapeta course, distance, going and five starters',()=>{
 const c=cards(),names=["Bobby M's Girl","Alibi","Toes","Stand the Rain","Abigail","Consensus View (GB)","Tiz the Lady"];
 for(const card of Object.values(c))card.races[7].horses=names.map((name,i)=>({n:String(i+1),name,odds:'—',entry_status:'REGULAR'}));
 const out=prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],feed(),now);
 for(const card of Object.values(out.cards)){
  const r=card.races[7];
  assert.equal(r.surface,'Synth');assert.equal(r.distance_furlongs,9.5);assert.equal(r.going,'Fast');
  assert.deepEqual(r.horses.filter(h=>h.odds==='SCR').map(h=>h.n),['3','6']);
  assert.deepEqual(r.horses.filter(h=>h.odds!=='SCR').map(h=>h.n),['1','2','4','5','7']);
 }
 assert.equal(out.activated.length,0);
});

// Actual deployed API snapshots retrieved 2026-12-23. Only the notices are evidence;
// deliberately synthetic PP entry statuses stress-test false automatic admissions.
const informationalSnapshots=[
  {
    "schemaVersion": 1,
    "track": "TP",
    "date": "2026-12-23",
    "sourceUrl": "https://www.equibase.com/static/latechanges/rss/TP-USA.rss",
    "publishedAt": "2026-12-23T10:09:40.000Z",
    "events": [
      {
        "race": 5,
        "postedAt": "2026-12-23T10:09:40.000Z",
        "text": "# 7 Zee R One First Start Since Reported as Gelding",
        "type": "notice"
      },
      {
        "race": 6,
        "postedAt": "2026-12-23T10:09:40.000Z",
        "text": "# 7 Brodeur First Start Since Reported as Gelding",
        "type": "notice"
      }
    ],
    "notices": [],
    "fetchedAt": "2026-12-23T13:06:16.318Z",
    "upstreamAgeSeconds": null
  },
  {
    "schemaVersion": 1,
    "track": "PRX",
    "date": "2026-12-23",
    "sourceUrl": "https://www.equibase.com/static/latechanges/rss/PRX-USA.rss",
    "publishedAt": "2026-12-23T10:07:35.000Z",
    "events": [
      {
        "race": 2,
        "postedAt": "2026-12-23T10:07:35.000Z",
        "text": "# 3 Bull Market Run First Start Since Reported as Gelding",
        "type": "notice"
      }
    ],
    "notices": [],
    "fetchedAt": "2026-12-23T13:06:14.907Z",
    "upstreamAgeSeconds": null
  }
];
test('live TP and PRX informational notices never admit conditional runners or clear saved going',()=>{
 for(const snapshot of informationalSnapshots){
  const track=equibaseTrackByCode(snapshot.track).label,clock=Date.parse(snapshot.fetchedAt),c=cards();
  for(const card of Object.values(c)){
   card.track=track;card.date=snapshot.date;card.races={};
   for(const e of snapshot.events){
    const match=e.text.match(/^# ([0-9]+) (.+?) First Start Since Reported as Gelding$/);assert.ok(match,e.text);const [,program,name]=match;
    card.races[e.race]={track,date:snapshot.date,race:e.race,surface:'Synth',distance_furlongs:6,going:'Fast',horses:[{...horse(program,name),entry_status:snapshot.track==='TP'?'AE':'MTO',included_in_frozen_field:false},horse(1,'Existing runner','SCR')]};
   }
  }
  const race=c.DRF.races[snapshot.events[0].race],before=structuredClone(c),out=prepareEquibaseCardUpdate(c.DRF,c,race,snapshot,clock);
  assert.deepEqual(out.cards,before);assert.deepEqual(out.applied,[]);assert.deepEqual(out.activated,[]);
 }
});
test('real scratch-only replay preserves saved going and does not reinstate scratched horses',()=>{
 const c=cards(),snapshot=feed();snapshot.events=snapshot.events.filter(e=>e.race===7&&e.type==='scratch');
 for(const card of Object.values(c))card.races[7].going='Firm';
 const p=prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],snapshot,now);
 for(const card of Object.values(p.cards)){assert.equal(card.races[7].going,'Firm');assert.equal(card.races[7].horses[1].odds,'SCR');assert.equal(card.races[7].horses[3].odds,'SCR');}
 assert.deepEqual(p.applied,[7]);assert.deepEqual(p.activated,[]);
});
test('course transfer without a new going never carries the previous surface condition forward',()=>{
 const c=cards(),snapshot=feed();snapshot.events=snapshot.events.filter(e=>e.race===7&&e.type==='surface');
 for(const card of Object.values(c))card.races[7].going='Firm';
 const p=prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[7],snapshot,now);
 assert.equal(p.race.surface,'Synth');assert.equal(p.race.going,null);
});
