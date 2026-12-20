// Fixed, read-only feed gateway. Never forward cookies, authorization, PP data or arbitrary URLs.
const UPSTREAM='https://nyra-odds-snapshot.kirkmarshall5.chatgpt.site';
export async function feedResponse(query,{fetcher=globalThis.fetch}={}){
 const out=(body,status=200)=>({status,body});
 const {feed,track,date,race}=query;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date))||Array.isArray(date))return out({error:'Invalid race date'},400);
 const odds=feed==='odds',eq=feed==='equibase';
 if(!(odds||eq)||!(odds?['belmont','aqueduct','saratoga'].includes(track):track==='BEL')||(odds&&!/^(?:[1-9]|1[0-9]|20)$/.test(String(race)))||Array.isArray(race))return out({error:'Invalid feed or race identity'},400);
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
