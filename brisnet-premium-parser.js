import {mandatoryPass} from "./race-conditions.js";
import {brisnetRaceSurface} from './brisnet-race-surface.js?v=20261120-drf-coverage';
import {parseFtsEvidence} from './fts-research.js?v=20261118-fts-month';
// Separate modern Premium Plus adapter. Brisnet figures never become Beyer/Timeform.
import {reconstructPage,fingerprintPages} from './card-loader.js';
import {brisnetDistance} from './brisnet-card-parser.js?v=20261211-distance58';
import {premiumHistoryConditions} from './brisnet-premium-conditions.js';
import {parseBrisnetWorkouts} from './brisnet-workouts.js';
import {extractOperatorCalls} from './brisnet-positioned-operators-candidate.mjs';
export const PREMIUM_PARSER_ID='BRISNET-PREMIUM-PLUS-positioned-v3';
export const PREMIUM_CALLS_PARSER_ID='BRISNET-PREMIUM-PLUS-positioned-v4-calls';
const clean=x=>String(x??'').replace(/\s+/g,' ').trim();
const months={January:1,February:2,March:3,April:4,May:5,June:6,July:7,August:8,September:9,October:10,November:11,December:12};
const short={Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Jly:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
function iso(y,m,d){const v=new Date(Date.UTC(y,m-1,d));if(v.getUTCFullYear()!==y||v.getUTCMonth()!==m-1||v.getUTCDate()!==d)throw Error('Invalid Premium Plus calendar date');return v.toISOString().slice(0,10);}
function dateHeading(s){const m=s.match(/\b([A-Z][a-z]+)\s+(\d{1,2}),\s*(20\d{2})\b/);if(!m||!months[m[1]])throw Error('Premium Plus heading date unverified');return iso(+m[3],months[m[1]],+m[2]);}
function internationalPrefix(s){return s.match(/^(\d{2}[A-Za-z]{3}\d{2})\s+([A-Za-z][A-Za-z .’\x27-]*\([A-Za-z]{2,3}\))\s+/);}
function pastDate(s,today){const foreign=internationalPrefix(s);const m=(foreign?foreign[1]+"Intl":s).match(/^(\d{2})([A-Za-z]{3})(\d{2})([A-Za-z]+)/);if(!m||!short[m[2]])return null;const d=iso(+m[3]>=70?1900+ +m[3]:2000+ +m[3],short[m[2]],+m[1]);if(d>=today)throw Error('Premium Plus running line is not before card date');return {date:d,track:foreign?foreign[2]:m[4]};}
function numeric(s){s=clean(s).replace(/\/$/,'');return /^[+-]?\d+$/.test(s)?+s:null;}
function connection(text,kind){
 const rx=kind==='trainer'?/Trnr:\s*(.*?)\s*\((\d+)\s+(\d+)-(\d+)-(\d+)\s+(\d+)%\)\s*(?:(20\d{2})\s*:\s*\((\d+)\/\s*(\d+)\s+(\d+)%\))?/:/^([A-Z][A-Z ,.'’-]+)\s*\((\d+)\s+(\d+)-(\d+)-(\d+)\s+(\d+)%\)\s*(?:(20\d{2})\s*:\s*\((\d+)\/\s*(\d+)\s+(\d+)%\))?/m;
 const m=text.match(rx);if(!m)return null;const starts=+m[2],wins=+m[3],seconds=+m[4],thirds=+m[5];if(wins+seconds+thirds>starts)throw Error('Premium Plus connection counts conflict');
 const annual=m[7]?{year:+m[7],wins:+m[8],starts:+m[9],printed_win:+m[10],status:'SOURCE_COUNTS_VERIFIED'}:null;
 if(annual&&annual.wins>annual.starts)throw Error('Premium Plus annual counts conflict');
 return {name:clean(m[1]),starts,wins,seconds,thirds,win:starts?100*wins/starts:null,scope:'PP local record',status:'SOURCE_COUNTS_VERIFIED',annual};
}
function parsePace(row,heading,today,printedIntegers){
 const d=pastDate(row.text,today);if(!d)return null;
 if(internationalPrefix(row.text)){const cells={},values={};for(const key of ['e1','e2','late','shape1','shape2','speed']){values[key]=null;cells[key]={text:'',x:null,status:'INTERNATIONAL_LAYOUT_UNVERIFIED'};}return {...d,...values,...premiumHistoryConditions(row.text.replace(internationalPrefix(row.text)[0],internationalPrefix(row.text)[1]+'Intl ')),turn_time:null,race_rating:null,class_rating:null,past_post:null,status:'PARTIAL_RATINGS_SOURCE_VERIFIED',rating_gaps:Object.keys(cells).map(field=>({field,reason:cells[field].status,source_text:''})),source:{provider:'BRISNET',page:row.pageNumber,y:row.y,text:row.text,cells}};}
 const labels=Object.fromEntries(heading.items.map(i=>[clean(i.str),i.x]));
 if(!['E1','E2/','LP','1c','2c'].every(k=>Number.isFinite(labels[k])))throw Error('Premium Plus pace heading incomplete');
 const spd=heading.items.find(i=>/^SPD(?:\s|$)/.test(i.str));if(!spd)throw Error('Premium Plus SPD anchor missing');
 const anchors=[labels.E1,labels['E2/'],labels.LP,labels['1c'],labels['2c'],spd.x];
 if(!anchors.every((x,i)=>i===0||x>anchors[i-1]))throw Error('Premium Plus pace columns conflict');
 // Premium Plus numbers are right-aligned. PDF.js may combine adjacent
 // columns into one text item (e.g. "103 105/"). Split only whitespace tokens,
 // retaining estimated ink positions; require each end to match a column.
 const gap=anchors[5]-anchors[4];
 const ends=[anchors[0]+6,anchors[1]+7.43,anchors[2]+6.11,anchors[3]+5.17,anchors[4]+6.44,spd.x+10.34];
 const keys=['e1','e2','late','shape1','shape2','speed'];const values={};const cells={};
 const buckets=keys.map(()=>[]);
 for(const item of row.items){
  if(item.x<ends[0]-20||item.x>ends[5]+2)continue;
  const pieces=[...item.str.matchAll(/\S+/g)];
  for(const match of pieces){
   const end=item.x+item.width*(match.index+match[0].length)/item.str.length;
   if(end>ends[5]+2)continue;
   const distances=ends.map(x=>Math.abs(x-end)),n=distances.indexOf(Math.min(...distances));
   if(distances[n]<=2)buckets[n].push({str:match[0],x:item.x,end});
   else if(/^[+-]?\d+\/?$/.test(match[0]))throw Error('Premium Plus numeric column position unresolved on page '+row.pageNumber);
  }
 }
 for(let n=0;n<keys.length;n++){
  const items=buckets[n],text=items.map(i=>i.str).join(' ');
  const rawValue=items.length===1?numeric(text):null;
  // E1/E2/LP are nonnegative Brisnet ratings. A negative token here is
  // likely a mispositioned signed 1c/2c pace-shape value, never a usable rating.
  // Preserve uncertainty as null rather than contaminating handicapping inputs
  // or discarding the entire card. Signed shape columns remain valid.
  const invalidPace=rawValue!==null&&n<3&&rawValue<0;
  // A negative printed SPD is not a usable nonnegative speed rating. Retain
  // the source token and its position in cells, but keep the model input null.
  // Do not reject all of a horse's other verified running lines.
  const invalidSpeed=false;
  const value=invalidPace||invalidSpeed?null:rawValue;
  values[keys[n]]=value;cells[keys[n]]={text,x:items[0]?.x??null,status:invalidPace?'NEGATIVE_PACE_TOKEN_REJECTED':invalidSpeed?'NEGATIVE_SPEED_SOURCE_TOKEN_RETAINED_UNRATED':value===null?(items.length===0||text==='/'?'SOURCE_BLANK':'MISSING_OR_AMBIGUOUS'):'POSITIONED_NUMBER_VERIFIED'};
 }
 // Some PDF text items begin in the date column and also contain distance/going.
 // Selecting by item start-x discarded those complete, readable condition tokens.
 const conditions=premiumHistoryConditions(row.text);
 const rating_gaps=Object.entries(cells).filter(([k])=>values[k]===null).map(([field,c])=>({field,reason:c.status,source_text:c.text}));
 const ratingStatus=Object.values(cells).some(c=>c.status==='MISSING_OR_AMBIGUOUS')?'RATING_COLUMNS_UNRESOLVED':rating_gaps.length?'PARTIAL_RATINGS_SOURCE_VERIFIED':'PACE_AND_SPEED_SOURCE_VERIFIED';
 const pp=row.items.find(i=>i.x>ends[5]&&i.x<ends[5]+gap&&/^\d+$/.test(i.str));
 const ca2_calls=Array.isArray(printedIntegers)?(extractOperatorCalls(printedIntegers,row,heading)??{status:'OPERATOR_CALLS_UNRESOLVED'}):undefined;
 return {...d,...values,...conditions,turn_time:values.e1!==null&&values.e2!==null?values.e2-values.e1:null,race_rating:null,class_rating:null,past_post:pp?+pp.str:null,status:ratingStatus,rating_gaps,source:{provider:'BRISNET',page:row.pageNumber,y:row.y,text:row.text,cells,...(ca2_calls?{ca2_calls}:{})}};
}
// Short-race headings omit the standard pace columns. Keep these starts in
// history; never shift Wind/Winner/Horse values into handicapping ratings.
function parseShortRace(row,heading,today){
 const d=pastDate(row.text,today);if(!d)return null;
 const cells={},values={};
 for(const key of ['e1','e2','late','shape1','shape2','speed']){
  values[key]=null;cells[key]={text:'',x:null,status:'UNSUPPORTED_SHORT_RACE_LAYOUT'};
 }
 return {...d,...values,...premiumHistoryConditions(row.text),turn_time:null,race_rating:null,class_rating:null,past_post:null,status:'PARTIAL_RATINGS_SOURCE_VERIFIED',rating_gaps:Object.keys(cells).map(field=>({field,reason:cells[field].status,source_text:''})),source:{provider:'BRISNET',page:row.pageNumber,y:row.y,text:row.text,heading_text:heading.text,cells}};
}
export function parsePremiumCard(input,{sourceName='Brisnet Premium Plus PDF'}={}){
 const pages=input.map(p=>{const r=reconstructPage(p.items,p.pageNumber,.65);const widths=new Map(p.items.map(q=>[clean(q.str)+'|'+q.transform[4].toFixed(2)+'|'+q.transform[5].toFixed(2),q.width]));for(const row of r.lines)for(const i of row.items)i.width=widths.get(i.str+'|'+i.x.toFixed(2)+'|'+i.y.toFixed(2))||0;r.printedIntegers=p.printedIntegers;return r;});
 const parserId=pages.some(p=>Array.isArray(p.printedIntegers))?PREMIUM_CALLS_PARSER_ID:PREMIUM_PARSER_ID;
 const races={},excluded=[],issues=[];let track=null,date=null;
 for(const page of pages){
  const text=page.lines.map(l=>l.text).join('\n');
  const head=page.lines.find(l=>/Premium Plus PP'?s/i.test(l.text)&&/\bRace\s+\d+/.test(l.text));
  if(!head){
   const appendixHeader=page.lines.find(l=>/Premium Plus PP'?s/i.test(l.text));
   const sameTrack=appendixHeader?.items.some(i=>clean(i.str)===track);
   const standaloneScratchWatch=sameTrack&&/\bSCRATCH WATCH\b/.test(text)&&/within the past 45 days/.test(text)&&/DATE\s*\/\s*RACE CLASS/.test(text)&&/REASON/.test(text);
   const runnerEvidence=/\bLife:/.test(text)||page.items.some(i=>/\((?:E\/P|E|P|S|NA)\s+[0-8]\)$/.test(clean(i.str)));
   if(track&&!runnerEvidence&&(/INDEX OF HORSES/.test(text)||standaloneScratchWatch)){excluded.push({page:page.pageNumber,reason:'Index and historical Scratch Watch; not current scratches'});continue;}
   throw Error('Premium Plus race heading missing on page '+page.pageNumber);
  }
  const ti=head.items.findIndex(i=>/Premium Plus PP'?s/i.test(i.str)),name=clean(head.items[ti+1]?.str),day=dateHeading(head.text),rn=+head.text.match(/\bRace\s+(\d+)/)[1];
  if(!/^[A-Za-z][A-Za-z .'-]+$/.test(name))throw Error('Premium Plus track heading unverified');
  if(track&&(name!==track||day!==date))throw Error('Mixed Premium Plus track/date');track=name;date=day;
  const distance=brisnetDistance(head.text);if(!distance)throw Error('Premium Plus primary distance unverified: race '+rn+', PDF page '+page.pageNumber+', heading '+JSON.stringify(clean(head.text).slice(0,240)));
  const surface=brisnetRaceSurface(track,head.text);
  const r=races[rn]??={race:rn,track,date,header:head.text,dist:distance.display,distance_furlongs:distance.furlongs,surface,cls:head.items.slice(ti+2).map(i=>i.str).join(' '),conditions:{surface,primaryDistanceLine:distance.display,unsupported:mandatoryPass({header:head.text})},post:'Unverified',oddsMode:'Morning line (pre-race)',horses:[],parser_blockers:['BRISNET_SOURCE_MODEL_VALIDATION_PENDING'],source_format:'BRISNET_PREMIUM_PLUS',...(parserId===PREMIUM_CALLS_PARSER_ID?{ca2_input_revision:'OPERATOR_CALLS_V1'}:{}),ratings_provider:'BRISNET',source_pages:[],brisnet_pars:null};
  if(r.distance_furlongs!==distance.furlongs||r.surface!==surface)throw Error('Conflicting Premium Plus race conditions');r.source_pages.push(page.pageNumber);
  const post=page.lines.find(l=>/Post Time:/.test(l.text));if(post)r.post=post.text.replace(/^.*Post Time:\s*/,'')+' (printed zones; verify local time)';
  const par=page.lines.find(l=>/PARS:/.test(l.text));
  if(par){const m=par.text.match(/PARS:\s*(\d+)\s+(\d+)\/\s*(\d+)\s+(\d+)/);if(!m)throw Error('Premium Plus pars ambiguous');r.brisnet_pars={e1:+m[1],e2:+m[2],late:+m[3],speed:+m[4],source_page:page.pageNumber};}
  const starts=page.items.filter(i=>/^.+\((E\/P|E|P|S|NA)\s+[0-8]\)$/.test(clean(i.str))).sort((a,b)=>b.transform[5]-a.transform[5]);
  const lives=page.items.filter(i=>/\bLife:/.test(i.str));if(starts.length!==lives.length)throw Error('Premium Plus runner headers/career records do not reconcile');
  if(!starts.length)throw Error('Premium Plus race page has no verified runners');
  for(let n=0;n<starts.length;n++){
   const start=starts[n],y=start.transform[5],bottom=starts[n+1]?starts[n+1].transform[5]+5:20;
   const lines=page.lines.filter(l=>l.y<=y+4&&l.y>bottom),items=lines.flatMap(l=>l.items),block=lines.map(l=>l.text).join('\n');
   const nm=clean(start.str).match(/^(.*?)\s*\((E\/P|E|P|S|NA)\s+([0-8])\)$/);
   if(!nm[1]||nm[1].length>80||! /^[\p{L}\p{N}’' .()&-]+$/u.test(nm[1]))throw Error('Premium Plus unsafe horse identity');
   const programs=items.filter(i=>i.x<start.transform[4]-15&&Math.abs(i.y-(y-5))<1.2&&/^\d+[A-Z]?$/.test(i.str));
   if(programs.length!==1)throw Error('Premium Plus program number unverified: race '+rn+', PDF page '+page.pageNumber+', horse '+JSON.stringify(nm[1])+', positioned candidates '+programs.length+'. Original card preserved.');const program=programs[0].str;
   if(r.horses.some(h=>h.n===program||h.name===nm[1]))throw Error('Duplicate Premium Plus runner: race '+rn+', PDF page '+page.pageNumber+', program '+program+', horse '+JSON.stringify(nm[1])+'. Original card preserved.');
   const life=block.match(/Life:\s*(\d+)\s+(\d+)\s*-\s*(\d+)\s*-\s*(\d+)/);if(!life||+life[2]+ +life[3]+ +life[4]>+life[1])throw Error('Premium Plus career record unverified');
   const ml=items.filter(i=>i.x<start.transform[4]-15&&i.y<y-9&&i.y>y-18&&/^\d+(?:\/\d+|\.\d+)?$/.test(i.str));if(ml.length!==1)throw Error('Premium Plus morning line unverified: race '+rn+', PDF page '+page.pageNumber+', program '+program+', horse '+JSON.stringify(nm[1])+', positioned candidates '+ml.length+'. Original card preserved.');
   const headings=lines.filter(l=>/DATE TRK/.test(l.text)&&/\bSPD\b/.test(l.text)&&(/E1\s+E2\/\s+LP/.test(l.text)||/Wind\s+Winner\s+Horse/.test(l.text)));
   const printedHistory=lines.filter(l=>/^\d{2}[A-Za-z]{3}\d{2}[A-Za-z]+/.test(l.text)||internationalPrefix(l.text));
   // Brisnet prints abandoned/no-contest events as dated lines, but excludes
   // them from the official Life record. Keep them as non-start source evidence.
   const nonStartRows=printedHistory.filter(l=>/\bNo[- ]contest\s+\d+\s*$/i.test(l.text));
   const nonStartSet=new Set(nonStartRows),historical=printedHistory.filter(l=>!nonStartSet.has(l));
   const nonStartLines=nonStartRows.map(l=>({...pastDate(l.text,date),status:'NO_CONTEST_NON_START',source:{page:l.pageNumber,y:l.y,text:l.text}}));
   if(nonStartRows.length)issues.push('Race '+rn+' #'+program+' '+nm[1]+': '+nonStartRows.length+' printed no-contest event(s) retained as non-start evidence');
   if(printedHistory.length&&headings.length!==1)throw Error('Premium Plus running-line column heading unverified');
   const shortLayout=/Wind\s+Winner\s+Horse/.test(headings[0]?.text||'');
   const standardHeading=shortLayout?page.lines.find(l=>/DATE TRK/.test(l.text)&&/E1\s+E2\/\s+LP/.test(l.text)&&/\bSPD\b/.test(l.text)):headings[0];
   const history=historical.map(l=>{
    if(!shortLayout)return parsePace(l,headings[0],date,page.printedIntegers);
    // A mixed block still prints ordinary furlong races at the page's standard
    // anchors. parsePace verifies every numeric token against those positions.
    if(premiumHistoryConditions(l.text).condition_evidence.status==='SOURCE_TOKEN_VERIFIED'&&standardHeading)return parsePace(l,standardHeading,date,page.printedIntegers);
    return parseShortRace(l,headings[0],date);
   });
   if(history.some(h=>!h))throw Error('Premium Plus recognized historical line produced null record for '+nm[1]);
   // Evidence coverage gate: printed historical dates must survive parsing exactly.
   // Never equate absent recognized history with a first-time starter.
   const printedDates=historical.map(l=>pastDate(l.text,date)?.date);
   if(printedDates.some(d=>!d)||history.some((h,i)=>h?.date!==printedDates[i]))throw Error('Premium Plus historical date/source parity failed for '+nm[1]);
   if(+life[1]>0&&history.length===0)issues.push('#'+program+' '+nm[1]+': SOURCE_HISTORY_UNVERIFIED_NOT_FTS');
   if(+life[1]===0&&history.length)throw Error('Premium Plus FTS/running-line contradiction: race '+rn+', page '+page.pageNumber+', #'+program+' '+nm[1]+'. Official start record requires review.');

   const unresolved=history.filter(l=>l.status==='RATING_COLUMNS_UNRESOLVED');if(unresolved.length)issues.push('#'+program+' '+nm[1]+': '+unresolved.length+' rows have missing pace; Unknown retained');
   const unknownConditions=history.filter(l=>l.condition_evidence.status==='UNRESOLVED');if(unknownConditions.length)issues.push('#'+program+' '+nm[1]+': '+unknownConditions.length+' historical conditions unresolved; excluded from matching');
   const jockey=connection(block,'jockey'),trainer=connection(block,'trainer'),sire=block.match(/Sire\s*:\s*(.+)/),dam=block.match(/Dam:\s*(.+)/),power=block.match(/Prime Power:\s*(\d+\.\d+)(?:\s*\((\d+(?:st|nd|rd|th))\))?/);
   // Conditional entry markers must be in the runner heading region, never historical notes.
   const headerRegion=lines.filter(l=>l.y>y-40).map(l=>l.text).join(' '),conditional=headerRegion.match(/\b(?:Also[- ]Eligible|AE|Main Track Only|MTO)\b/i),entry=conditional?/MTO|Main Track Only/i.test(conditional[0])?'MTO':'AE':'REGULAR';
   const workRows=lines.filter(l=>/^(?:×)?\d{2}[A-Za-z]{3}(?:['’]\d{2})?\s/.test(l.text)),works=workRows.map(l=>l.text).join('\n'),workoutEvidence=parseBrisnetWorkouts(workRows,date);
   if(workoutEvidence.unresolved.length)issues.push('#'+program+' '+nm[1]+': '+workoutEvidence.unresolved.length+' workout records unresolved; retained for review');
   r.horses.push({n:program,name:nm[1],ml:ml[0].str,odds:'—',entry_status:entry,included_in_frozen_field:entry==='REGULAR',life_starts:+life[1],lifeStarts:+life[1],j:jockey?.name||'',t:trainer?.name||'',style:'UNKNOWN',beyer_figures:[],figs:[],last:null,best:null,timeform_early:null,timeform_late:null,tfEarly:null,tfLate:null,jockey_win:jockey?.win??null,trainer_win:trainer?.win??null,trainer_context_score:null,parser_blockers:['BRISNET_SPEED_NOT_BEYER'],angles:[],source_context:{version:1,...(nonStartLines.length?{non_start_lines:nonStartLines}:{}),fts_research:+life[1]===0?parseFtsEvidence(n===starts.length-1?page.lines.filter(l=>l.y<=y+4&&l.y>10).map(l=>l.text).join('\n'):block,page.pageNumber):null,jockey,trainer,sire:sire?.[1]||'',dam:dam?.[1]||'',pedigree_text:[sire?.[1],dam?.[1]].filter(Boolean).join(' / '),workout_text:'',unverified_workout_page_text:works,workout_status:workoutEvidence.workout_status,workouts:workoutEvidence.workouts,workout_unresolved:workoutEvidence.unresolved,workout_scoring_enabled:false,source_page:page.pageNumber},ratings:{provider:'BRISNET',run_style:+life[1]===0?'NA':nm[2],quirin_points:+life[1]===0?null:+nm[3],prime_power:power?+power[1]:null,prime_power_rank:power?.[2]||null,prime_power_display:power?power[1]+(power[2]?' ('+power[2]+')':''):null,lines:history},source_evidence:{page:page.pageNumber,header_text:clean(start.str),life_text:life[0],program_x:programs[0].x,name_y:y}});
  }
 }
 if(!Object.keys(races).length)throw Error('No Premium Plus races found');
 for(const r of Object.values(races))r.horses.sort((a,b)=>parseInt(a.n)-parseInt(b.n)||a.n.localeCompare(b.n));
 return {id:parserId+':'+track+':'+date+':'+fingerprintPages(pages),schemaVersion:2,track,date,races,sourceName,parser_version:parserId,source_format:'BRISNET_PREMIUM_PLUS',odds_source:'MORNING_LINE_ONLY',excluded_appendix_pages:excluded,validation_issues:issues,warnings:['Brisnet Premium Plus figures are source evidence; not Beyers or Timeform. Original models remain PASS until provider-specific scoring is validated.','Verify today\'s scratches separately; historical Scratch Watch never scratches a runner.','Workouts are structured source evidence with explicit unresolved records and inferred-year labels; workouts and trainer angles remain unscored.',...(issues.length?[issues.length+' missing-evidence notes; review pace coverage.']:[])]};
}
