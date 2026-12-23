// Fixed, read-only feed gateway. Never forward cookies, authorization, PP data or arbitrary URLs.
import {equibaseTrackByCode} from '../equibase-tracks.js';
import {parseEquibaseFeed,easternDate} from '../equibase-feed.js';
const UPSTREAM='https://nyra-odds-snapshot.kirkmarshall5.chatgpt.site';
export async function feedResponse(query,{fetcher=globalThis.fetch,clock=()=>Date.now()}={}){
 const out=(body,status=200)=>({status,body});
 const {feed,track,date,race}=query;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date))||Array.isArray(date))return out({error:'Invalid race date'},400);
 const odds=feed==='odds',eq=feed==='equibase',provider=eq?equibaseTrackByCode(track):null;
 if(!(odds||eq)||!(odds?['belmont','aqueduct','saratoga'].includes(track):Boolean(provider))||(odds&&!/^(?:[1-9]|1[0-9]|20)$/.test(String(race)))||Array.isArray(race))return out({error:'Invalid feed or race identity'},400);
 if(eq&&date!==easternDate(clock()))return out({error:'Equibase live updates require today’s race card. Historical or future card changes are not verified.'},400);
 if(eq&&track!=='BEL'){
  try{
   const response=await fetcher(provider.rssUrl,{headers:{accept:'application/rss+xml, application/xml, text/xml'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)});
   if(!response.ok)return out({error:'Equibase '+provider.label+' feed unavailable (HTTP '+response.status+')'},502);
   const now=clock();
   if(Number(response.headers.get('content-length'))>1000000)return out({error:'Equibase feed exceeds the safe size limit'},502);
   const body=parseEquibaseFeed(await response.text(),{date,track:provider.code,now});
   return out({...body,fetchedAt:new Date(now).toISOString(),upstreamAgeSeconds:null});
  }catch(e){console.error('Equibase feed unavailable',provider.code,e.name,e.message);return out({error:'Equibase '+provider.label+' update unavailable: '+String(e.message).slice(0,180)},502);}
 }
 const url=new URL(odds?'/odds':'/equibase',UPSTREAM);
 url.search=new URLSearchParams({track,date,...(odds?{race:String(race)}:{})});
 try{
  const response=await fetcher(url,{headers:{accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)});
  if(!(response.headers.get('content-type')||'').includes('application/json'))return out({error:'Upstream returned non-JSON data'},502);
  const body=await response.json();
  if(!response.ok)return out({error:typeof body.error==='string'?body.error.slice(0,250):'Upstream HTTP '+response.status},response.status>=400&&response.status<=599?response.status:502);
  return out(body);
 }catch(e){console.error('Race feed upstream request failed:',e.name);return out({error:'Race feed connection failed or timed out'},502);}
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store, max-age=0');
 res.setHeader('Content-Type','application/json; charset=utf-8');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'GET only'});}
 const result=await feedResponse(req.query||{});
 return res.status(result.status).json(result.body);
}
