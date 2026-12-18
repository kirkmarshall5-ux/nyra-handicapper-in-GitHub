import {evaluate} from './ca2.mjs';
const margin='[§¨©ª«¬®¯°¦\x81‚ƒ²³±\xad]+';
export function parse(l){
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
export function profile(lines,date){const ls=lines.filter(l=>typeof l.date==='string'&&l.date<date).sort((a,b)=>b.date.localeCompare(a.date));const a=ls.map(l=>[l,parse(l)]).filter(x=>x[1]).slice(0,3),b=ls.filter(l=>['speed','e1','e2','late'].every(k=>Number.isFinite(l[k]))).slice(0,3);if(Math.min(a.length,b.length)<2)return null;const norm=(v,i)=>(v[0][i]-1)/(v[1]-1),m=k=>median(b.map(l=>l[k]));return [mean(a.map(([l,v])=>norm(v,2))),mean(a.map(([l,v])=>norm(v,2)-norm(v,3))),mean(a.map(([l,v])=>norm(v,0))),...['late','speed','e1','e2'].map(k=>median(a.map(([l])=>l[k]))),m('speed')+.25*(m('late')+m('e2')-m('e1'))];}
export function evaluateRaw(entries,rr,date){const profiles=Object.create(null);for(const e of entries.filter(e=>e.status==='ACTIVE')){const p=profile(e.lines??[],date);if(p)profiles[e.id]=p;}return evaluate(entries,rr,profiles);}
