const raceKey=r=>JSON.stringify([r.track,r.date,Number(r.race)]);
const modelKey=r=>JSON.stringify([r.model,r.modelVersion]);
export function selectHistoricalSample(rows,models,mode='COMMON'){
 if(!['COMMON','ALL'].includes(mode))throw Error('Unknown sample mode');
 if(!Array.isArray(models)||!models.length||models.some(m=>!m.model||!m.modelVersion))throw Error('Select explicit model versions');
 const keys=models.map(modelKey),selected=new Set(keys);
 if(selected.size!==keys.length)throw Error('Duplicate model selection');
 const groups=new Map();
 for(const row of rows){
  const m=modelKey(row);if(!selected.has(m))continue;
  const k=raceKey(row);if(!groups.has(k))groups.set(k,new Map());
  const g=groups.get(k);if(g.has(m))throw Error('Duplicate race/model/version settlement');g.set(m,row);
 }
 const common=[...groups].filter(([,g])=>keys.every(k=>g.get(k)?.included===true)).map(([k])=>k);
 const commonSet=new Set(common);
 return {mode,commonRaceKeys:common.map(JSON.parse),models:models.map((model,i)=>{
  const key=keys[i],included=[],excluded=[];
  for(const [race,g] of groups){
   const row=g.get(key);
   if(row?.included===true&&(mode==='ALL'||commonSet.has(race)))included.push(row);
   else excluded.push({race:JSON.parse(race),reason:!row?'Model evidence unavailable':!row.included?(row.reason||'Not eligible'):'Another selected model is not eligible'});
  }
  return {...model,rows:included,excluded,races:included.length,stake:included.reduce((s,r)=>s+r.stake,0),returned:included.reduce((s,r)=>s+r.returned,0)};
 })};
}
