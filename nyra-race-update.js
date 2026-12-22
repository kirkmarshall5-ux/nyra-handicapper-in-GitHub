import {cardProvider,pairedRace} from './dual-pp-cards.js';
import {oddsSourceForTrack} from './multitrack-odds.js';
import {applyOddsSnapshot} from './odds-snapshot.js?v=20261221-mto';
import {prepareEquibaseCardUpdate} from './equibase-update.js?v=20261221-mto2';
export const NYRA_UPDATE_SERVICE='/api/race-feed';
export function nyraRaceUpdateSource(race){return oddsSourceForTrack(race.track);}
export async function fetchNyraRaceUpdate(race,{fetcher=globalThis.fetch,now=()=>Date.now(),deferApply=false}={}){
 const source=nyraRaceUpdateSource(race);
 if(source.mode!=='automatic')throw Error('Automatic NYRA updates are unavailable for '+(race.track||'this track'));
 const frozen=structuredClone(race),url=new URL(NYRA_UPDATE_SERVICE,globalThis.location?.origin||'https://nyra-handicapper-gate13-test.vercel.app');url.search=new URLSearchParams({feed:'odds',track:source.venue,date:frozen.date,race:frozen.race});
 const response=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(22000)});
 if(!response.ok){const body=typeof response.json==='function'?await response.json().catch(()=>null):null;throw Error('NYRA service unavailable (HTTP '+response.status+')'+(body?.error?': '+body.error:''));}
 if(!(response.headers.get('content-type')||'').includes('application/json'))throw Error('NYRA service did not return race data');
 const snapshot=await response.json();
 // Combined updates validate after staging Equibase scratches and course.
 if(deferApply)return {snapshot};
 const updated=applyOddsSnapshot(frozen,snapshot,now(),{preserveScratches:true});
 for(const h of updated.horses)if(h.odds==='SCR'&&!h.scratch_evidence)h.scratch_evidence={sourceUrl:snapshot.sourceUrl,observedAt:snapshot.fetchedAt,status:'NYRA_PUBLIC_PAGE_SCRATCH_SNAPSHOT'};
 return {race:updated,snapshot};
}

// Reuse the strict snapshot validator for a matching saved PP source.
export {applyOddsSnapshot as applyNyraSnapshotToRace} from './odds-snapshot.js?v=20261221-mto';

// Stage both matching PP sources before writing either one.
export function prepareNyraCardUpdate(activeCard,providerCards,race,snapshot,now=Date.now()){
 const selected=cardProvider(activeCard),other=selected==='DRF'?'BRISNET':'DRF';
 const apply=r=>{const out=applyOddsSnapshot(r,snapshot,now,{preserveScratches:true});for(const h of out.horses)if(h.odds==='SCR'&&!h.scratch_evidence)h.scratch_evidence={sourceUrl:snapshot.sourceUrl,observedAt:snapshot.fetchedAt,status:'NYRA_PUBLIC_PAGE_SCRATCH_SNAPSHOT'};return out;};
 const updated=apply(race),cards={...structuredClone(providerCards),[selected]:structuredClone(activeCard)};
 cards[selected].races[race.race]=updated;
 const paired=pairedRace(providerCards,other,race);
 if(paired.race)cards[other].races[race.race]=apply(paired.race);
 return {cards,selected,race:updated,pairedStatus:paired.race?'Matching '+other+' odds and scratches also refreshed.':paired.reason};
}


// Stage the official course/scratch feed before refreshing prices. Never
// infer surface or conditional admission from a numeric price alone.
export function prepareNyraWithConditions(activeCard,providerCards,race,oddsSnapshot,equibaseSnapshot,now=Date.now()){
 const eq=equibaseSnapshot?prepareEquibaseCardUpdate(activeCard,providerCards,race,equibaseSnapshot,now):null;
 const plan=prepareNyraCardUpdate(eq?eq.cards[eq.selected]:activeCard,eq?eq.cards:providerCards,eq?eq.race:race,oddsSnapshot,now);
 return {...plan,equibaseApplied:eq?.applied??[],activated:eq?.activated??[]};
}
