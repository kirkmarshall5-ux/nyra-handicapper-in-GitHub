import {oddsSourceForTrack} from './multitrack-odds.js';
import {matchUpdateRunner,runnerName,runnerProgram} from './runner-identity.js';
import {conditionalPending} from './conditional-entry-update.js';
export function applyOddsSnapshot(race,snapshot,now=Date.now(),{preserveScratches=false}={}){
 const source=oddsSourceForTrack(race.track);
 if(source.mode!=='automatic')throw Error('No NYRA odds adapter for '+race.track);
 const venue=source.venue;
 if(snapshot.schemaVersion!==1||snapshot.track!==venue||snapshot.date!==race.date||snapshot.race!==race.race)throw Error('Snapshot race does not match the active card');
 const time=Date.parse(snapshot.fetchedAt);
 if(!Number.isFinite(time)||time>now+5000||now-time>60000)throw Error('Retrieval timestamp is invalid or too old');
 if(!Array.isArray(snapshot.runners)||!Array.isArray(race.horses)||!race.horses.length)throw Error('Incomplete field; previous prices retained');
 const out=structuredClone(race),seen=new Set(),names=new Set(),matched=new Set();
 for(const row of snapshot.runners){
  if(!runnerProgram(row.program)||!runnerName(row.name))throw Error('Snapshot runner identity is incomplete');
  if(seen.has(runnerProgram(row.program))||names.has(runnerName(row.name)))throw Error(`Unknown or duplicate runner #${row.program} (${row.name}); previous prices retained`);
  seen.add(runnerProgram(row.program));names.add(runnerName(row.name));
  if(!/^(SCR|\d+(?:\.\d+)?\/\d+(?:\.\d+)?)$/.test(row.odds)||row.odds!=='SCR'&&Number(row.odds.split('/')[1])<=0)throw Error('Invalid price; previous prices retained');
  // Some PP editions deliberately omit horses already declared scratched.
  // Permit only an explicit SCR row matching that retained PP identity.
  if(!out.horses.some(h=>runnerName(h.name)===runnerName(row.name))){
   const declared=(out.predeclared_scratches||[]).filter(h=>runnerName(h.name)===runnerName(row.name)&&runnerProgram(h.program)===runnerProgram(row.program));
   if(declared.length===1&&row.odds==='SCR'&&!out.horses.some(h=>runnerProgram(h.n)===runnerProgram(row.program)))continue;
  }
  const horse=matchUpdateRunner(out.horses,row);matched.add(horse);
  if(horse.odds==='SCR'&&row.odds!=='SCR'){if(preserveScratches)continue;throw Error('Previously scratched runner requires field verification');}
  horse.odds=row.odds;
  horse.pre_race_evidence={sourceUrl:snapshot.sourceUrl,importedAt:snapshot.fetchedAt,observedAt:null,status:'PUBLIC_PAGE_SNAPSHOT',upstreamAgeSeconds:snapshot.upstreamAgeSeconds,bettingEligible:false};
 }
 // Missing active runners still reject the whole update. Once a scratch is
 // verified, the source may omit that runner without restoring it.
 const missing=out.horses.filter(h=>!matched.has(h)&&!(preserveScratches&&(h.odds==='SCR'||conditionalPending(h)||h.field_status_evidence?.status==='EQUIBASE_MTO_ELIGIBLE')));
 if(missing.length)throw Error('Incomplete field; missing '+missing.map(h=>(h.n?'#'+h.n+' ':'')+h.name).join(', ')+'; previous prices retained');
 if(!matched.size)throw Error('No loaded runners matched; previous prices retained');
 out.odds_snapshot={fetchedAt:snapshot.fetchedAt,upstreamAgeSeconds:snapshot.upstreamAgeSeconds,sourceUrl:snapshot.sourceUrl};
 return out;
}

