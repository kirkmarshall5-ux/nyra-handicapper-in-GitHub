import {rankBrisnetResearch} from './brisnet-research.js';
import {MODEL} from './contender-model.js';
const finite=Number.isFinite;
export function researchPace(race,mode){
 if(!['fallback','combined'].includes(mode))throw Error('Unknown research mode');
 const base=rankBrisnetResearch(race);
 if(race.surface!=='Synth'||!finite(race.distance_furlongs)||race.distance_furlongs<=0||race.distance_furlongs>6||base?.decision!=='RATEABLE')return null;
 const rows=base.rankings.map(h=>{
 const horse=race.horses.find(x=>String(x.n)===String(h.n)&&x.name===h.name);
 const lines=horse.ratings.lines.slice(0,5).filter(l=>{const age=(Date.parse(race.date)-Date.parse(l.date))/86400000;return age>0&&age<=365&&finite(l.furlongs)&&l.furlongs<8&&Math.abs(l.furlongs-race.distance_furlongs)<=1&&['Synth','Turf'].includes(l.surface);});
 const pick=k=>{const valid=lines.filter(l=>finite(l[k]));return (mode==='fallback'?valid.find(l=>l.surface==='Synth')||valid.find(l=>l.surface==='Turf'):valid[0])||null;};
 const early=pick('e1'),late=pick('late');
 return {...h,pace:[early?.e1??null,late?.late??null],paceSources:[early,late].map(l=>l?{surface:l.surface,date:l.date}:null)};
 });
 const centered=(v,obs)=>!finite(v)||obs.length<=1||new Set(obs).size===1?0:2*(obs.filter(x=>x<v).length+.5*(obs.filter(x=>x===v).length-1))/(obs.length-1)-1;
 const obs=[0,1].map(i=>rows.map(h=>h.pace[i]).filter(finite));
 const rankings=rows.map(h=>{const parts=[...h.feature_contributions];parts[6]=centered(h.pace[0],obs[0])*MODEL.contender.coefficients[6]*.75;parts[7]=centered(h.pace[1],obs[1])*MODEL.contender.coefficients[7]*.25;return {...h,feature_contributions:parts,score:parts.reduce((a,b)=>a+b,0)};}).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).map((h,i)=>({...h,rank:i+1}));
 return {mode,researchOnly:true,rankings,coverage:{baselineEarly:base.rankings.filter(h=>finite(h.raw_features[6])).length,baselineLate:base.rankings.filter(h=>finite(h.raw_features[7])).length,early:obs[0].length,late:obs[1].length,total:rows.length}};
}
