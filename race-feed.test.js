import test from 'node:test';import assert from 'node:assert/strict';import {feedResponse} from './api/race-feed.js';
test('fixed gateway sends only allowed public race parameters and preserves payload',async()=>{
 const payload={schemaVersion:1,track:'belmont',date:'2026-12-20',race:5,runners:[]};
 let url;const result=await feedResponse({feed:'odds',track:'belmont',date:'2026-12-20',race:'5',url:'https://evil.invalid'},{fetcher:async(u,o)=>{url=u;assert.deepEqual(o.headers,{accept:'application/json'});assert.equal(o.cache,'no-store');return Response.json(payload)}});
 assert.equal(url.origin,'https://nyra-odds-snapshot.kirkmarshall5.chatgpt.site');assert.equal(url.pathname,'/odds');assert.equal(url.searchParams.get('race'),'5');assert.equal(url.searchParams.has('url'),false);assert.deepEqual(result,{status:200,body:payload});
});
test('Equibase route uses only track and date; malformed input and upstream failure reject',async()=>{
 const q={feed:'equibase',track:'BEL',date:'2026-12-20'},clock=()=>Date.parse('2026-12-20T18:00:00Z');let actual;assert.equal((await feedResponse(q,{clock,fetcher:async u=>{actual=u;return Response.json({events:[]})}})).status,200);assert.equal(actual.pathname,'/equibase');assert.equal(actual.searchParams.has('race'),false);
 for(const bad of [{...q,track:'UNKNOWN'},{...q,date:'today'},{...q,feed:'other'},{...q,feed:'odds',track:'belmont',race:'99'}])assert.equal((await feedResponse(bad,{fetcher:()=>assert.fail('must not fetch')})).status,400);
 assert.equal((await feedResponse(q,{clock,fetcher:async()=>new Response('<html>')})).status,502);
 assert.equal((await feedResponse(q,{clock,fetcher:async()=>Response.json({error:'No valid data'},{status:503})})).status,503);
});

import {readFileSync} from 'node:fs';
test('non-NYRA gateway requests allowlisted official track RSS, rejects wrong dates and mismatched feed',async()=>{
 const date='2026-11-12',clock=()=>Date.parse(date+'T20:00:00Z');const xml=readFileSync(new URL('./fixtures/equibase/BEL-2026-11-12.rss',import.meta.url),'utf8');
 const req={feed:'equibase',track:'TP',date};let called;const result=await feedResponse(req,{clock,fetcher:async u=>{called=u;return new Response(xml.replaceAll('Equibase BEL Changes &amp; Scratches','Equibase TP Changes &amp; Scratches'))}});
 assert.equal(called,'https://www.equibase.com/static/latechanges/rss/TP-USA.rss');assert.equal(result.status,200);assert.equal(result.body.track,'TP');assert.equal(result.body.events.filter(x=>x.type==='scratch').length,9);
 assert.equal((await feedResponse({...req,date:'2026-11-11'},{clock,fetcher:()=>assert.fail('past dates must not fetch')})).status,400);
 assert.equal((await feedResponse(req,{clock,fetcher:async()=>new Response(xml)})).status,502);
});

test('Belmont and direct Equibase tracks reject past and future cards before fetching',async()=>{
 const clock=()=>Date.parse('2026-12-23T02:00:00Z'); // still Dec 22 Eastern
 for(const track of ['BEL','TP'])for(const date of ['2026-12-21','2026-12-23']){
  const result=await feedResponse({feed:'equibase',track,date},{clock,fetcher:()=>assert.fail('must not fetch')});
  assert.equal(result.status,400);assert.match(result.body.error,/today’s race card/);
 }
 const result=await feedResponse({feed:'equibase',track:'BEL',date:'2026-12-22'},{clock,fetcher:async()=>Response.json({events:[]})});assert.equal(result.status,200);
});
