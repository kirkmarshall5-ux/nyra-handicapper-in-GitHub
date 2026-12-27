import {evaluate} from './ca2.mjs';
import {callEvidenceKey} from './brisnet-positioned-operators-candidate.mjs';
const margin='[§¨©ª«¬®¯°¦\x81‚ƒ²³±\xad]+';
function parseOperatorEvidence(l){
 const s=l.source,e=s.ca2_calls,p=e?.positions,n=e?.fieldSize;
 if(e?.status!=='OPERATOR_CALLS_VERIFIED'||s.provider!=='BRISNET'||e.rowKey!==callEvidenceKey(s.page,s.y,s.text)||!Array.isArray(p)||p.length!==4||!Number.isInteger(n)||n<2)return null;
 const complete=['e1','e2','late','speed'].every(k=>{
  const c=s.cells?.[k];return Number.isInteger(l[k])&&c?.status==='POSITIONED_NUMBER_VERIFIED'&&/^[+-]?\d+\/?$/.test(c.text)&&+String(c.text).replace(/\/$/,'')===l[k];
 });
 if(!complete)return null;
 const verified=(name,value,col,end)=>{
  const a=e.proof?.[name];return Number.isInteger(value)&&value>=1&&value<=n&&a?.str===String(value)&&a.column===col&&Number.isInteger(a.operator)&&a.operator>=0&&Number.isFinite(a.x)&&Number.isFinite(a.end)&&Math.abs(a.end-end)<=.12&&Math.abs(a.x+3.16*a.str.length-a.end)<=.12&&Number.isFinite(a.y)&&Math.abs(a.y-s.y)<=.15;
 };
 if(!verified('first',p[0],0,321)||!verified('stretch',p[2],2,350)||!verified('finish',p[3],3,366)||!verified('field',n,4,608))return null;
 return [[p[0],verified('second',p[1],1,335)?p[1]:null,p[2],p[3]],n];
}
export function parse(l){
 // New captured proof is authoritative; unresolved or inconsistent evidence
 // must not revert to heuristic text guessing. Legacy saved rows stay usable.
 if(Object.hasOwn(l.source??{},'ca2_calls'))return parseOperatorEvidence(l);
 if(!['e1','e2','late','speed','past_post'].every(k=>Number.isInteger(l[k])))return null;
 // Shape values are not scoring inputs. A documented blank must not block a
 // complete history line, but conflicting/unverified source cells still cannot
 // be used as text anchors. Never fabricate a shape value.
 const shape=['shape1','shape2'];
 if(shape.some(k=>l[k]==null?l.source?.cells?.[k]?.status!=='SOURCE_BLANK':!Number.isInteger(l[k])))return null;
 const t=l.source?.text??'';
 const a=new RegExp('\\b'+[l.e1,l.e2+'/',l.late,...shape.filter(k=>l[k]!=null).map(k=>'\\+?'+l[k]),l.speed,l.past_post].join('\\s+')+'\\s+');
 const m=a.exec(t);if(!m)return null;
 // Apprentice allowance markers may follow the jockey weight. They are not call-position data.
 const tail=t.slice(m.index+m[0].length),j=/\s+[A-Za-z][^\s]*[¨©ª«¬®¯°§¦]+\*{0,2}(?:\s|$)/.exec(tail);if(!j)return null;
 const tok=tail.slice(0,j.index).trim().split(/\s+/),route=l.furlongs>=8,start=tok.slice(0,route?2:1),rest=tok.slice(start.length).join(' '),pairs=[...rest.matchAll(new RegExp('(\\d+)\\s+('+margin+')','g'))],field=/\s(\d+)$/.exec(t);
 if(!/^\d+$/.test(start[0]??'')||(route&&(start.length!==2||!new RegExp('^'+margin+'$').test(start[1])))||pairs.length!==4||pairs.map(x=>x[1]+' '+x[2]).join(' ')!==rest||!field)return null;
 const n=+field[1],pos=pairs.map(x=>+x[1]);if(n<2||![...pos,+start[0]].every(x=>x>=1&&x<=n))return null;return [pos,n];
}
// Preserved locked v1.0 reader for old saved cards without new source proof.
export function parseLegacyLocked(l){
 if(!['e1','e2','late','shape1','shape2','speed','past_post'].every(k=>Number.isInteger(l[k])))return null;
 const t=l.source?.text??'';
 const a=new RegExp('\\b'+[l.e1,l.e2+'/',l.late,'\\+?'+l.shape1,'\\+?'+l.shape2,l.speed,l.past_post].join('\\s+')+'\\s+');
 const m=a.exec(t);if(!m)return null;
 const tail=t.slice(m.index+m[0].length),j=/\s+[A-Za-z][^\s]*[¨©ª«¬®¯°§¦]+(?:\s|$)/.exec(tail);if(!j)return null;
 const tok=tail.slice(0,j.index).trim().split(/\s+/),route=l.furlongs>=8,start=tok.slice(0,route?2:1),rest=tok.slice(start.length).join(' '),pairs=[...rest.matchAll(new RegExp('(\\d+)\\s+('+margin+')','g'))],field=/\s(\d+)$/.exec(t);
 if(!/^\d+$/.test(start[0]??'')||(route&&(start.length!==2||!new RegExp('^'+margin+'$').test(start[1])))||pairs.length!==4||pairs.map(x=>x[1]+' '+x[2]).join(' ')!==rest||!field)return null;
 const n=+field[1],pos=pairs.map(x=>+x[1]);if(n<2||![...pos,+start[0]].every(x=>x>=1&&x<=n))return null;return [pos,n];
}
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const median=a=>{a=[...a].sort((x,y)=>x-y);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;};
export function profile(lines,date,parser=parse){const ls=lines.filter(l=>typeof l.date==='string'&&l.date<date).sort((a,b)=>b.date.localeCompare(a.date));const a=ls.map(l=>[l,parser(l)]).filter(x=>x[1]).slice(0,3),b=ls.filter(l=>['speed','e1','e2','late'].every(k=>Number.isFinite(l[k]))).slice(0,3);if(Math.min(a.length,b.length)<2)return null;const norm=(v,i)=>(v[0][i]-1)/(v[1]-1),m=k=>median(b.map(l=>l[k]));return [mean(a.map(([l,v])=>norm(v,2))),mean(a.map(([l,v])=>norm(v,2)-norm(v,3))),mean(a.map(([l,v])=>norm(v,0))),...['late','speed','e1','e2'].map(k=>median(a.map(([l])=>l[k]))),m('speed')+.25*(m('late')+m('e2')-m('e1'))];}
export function evaluateRaw(entries,rr,date,parser=parse){const profiles=Object.create(null);for(const e of entries.filter(e=>e.status==='ACTIVE')){const p=profile(e.lines??[],date,parser);if(p)profiles[e.id]=p;}return evaluate(entries,rr,profiles);}

// Preview-only, verified input fallback. Do not change the frozen profile or scoring formula.
export const CA2_FALLBACK_INPUT='VERIFIED_CALL_FALLBACK_V1';
export const parseVerifiedCalls=l=>l.source?.ca2_calls?.status==='OPERATOR_CALLS_VERIFIED'?parse(l):null;
const completePace=l=>['speed','e1','e2','late'].every(k=>Number.isFinite(l[k]));
const verifiedPaceRow=l=>['speed','e1','e2','late'].every(k=>{
 const c=l.source?.cells?.[k];
 return Number.isInteger(l[k])&&c?.status==='POSITIONED_NUMBER_VERIFIED'&&Number.isFinite(c.x)&&/^[+-]?\d+\/?$/.test(c.text??'')&&Number(String(c.text).replace(/\/$/,''))===l[k];
});
export function ca2VerifiedFallbackProfile(lines,date){
 // The frozen median uses the latest three complete pace rows independently of calls.
 // Reject if any of those rows lacks exact numeric source proof; never skip a corrupt row.
 const pace=lines.filter(l=>typeof l.date==='string'&&l.date<date&&completePace(l)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
 if(pace.length<2||!pace.every(verifiedPaceRow))return null;
 return profile(lines,date,parseVerifiedCalls);
}
export function fallbackProfileEvidence(lines,date){
 const prior=lines.filter(l=>typeof l.date==='string'&&l.date<date);
 const pace=prior.filter(completePace).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
 return {verifiedCallLines:prior.filter(parseVerifiedCalls).length,completePaceLines:prior.filter(completePace).length,medianPaceVerified:pace.length>=2&&pace.every(verifiedPaceRow)};
}
