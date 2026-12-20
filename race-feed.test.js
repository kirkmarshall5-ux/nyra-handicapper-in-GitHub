import test from 'node:test';import assert from 'node:assert/strict';import {feedResponse} from './api/race-feed.js';
test('fixed gateway sends only allowed public race parameters and preserves payload',async()=>{
 const payload={schemaVersion:1,track:'belmont',date:'2026-12-20',race:5,runners:[]};
 let url;const result=await feedResponse({feed:'odds',track:'belmont',date:'2026-12-20',race:'5',url:'https://evil.invalid'},{fetcher:async(u,o)=>{url=u;assert.deepEqual(o.headers,{accept:'application/json'});assert.equal(o.cache,'no-store');return Response.json(payload)}});
 assert.equal(url.origin,'https://nyra-odds-snapshot.kirkmarshall5.chatgpt.site');assert.equal(url.pathname,'/odds');assert.equal(url.searchParams.get('race'),'5');assert.equal(url.searchParams.has('url'),false);assert.deepEqual(result,{status:200,body:payload});
});
test('Equibase route uses only track and date; malformed input and upstream failure reject',async()=>{
 const q={feed:'equibase',track:'BEL',date:'2026-12-20'};let actual;assert.equal((await feedResponse(q,{fetcher:async u=>{actual=u;return Response.json({events:[]})}})).status,200);assert.equal(actual.pathname,'/equibase');assert.equal(actual.searchParams.has('race'),false);
 for(const bad of [{...q,track:'CD'},{...q,date:'today'},{...q,feed:'other'},{...q,feed:'odds',track:'belmont',race:'99'}])assert.equal((await feedResponse(bad,{fetcher:()=>assert.fail('must not fetch')})).status,400);
 assert.equal((await feedResponse(q,{fetcher:async()=>new Response('<html>')})).status,502);
 assert.equal((await feedResponse(q,{fetcher:async()=>Response.json({error:'No valid data'},{status:503})})).status,503);
});
