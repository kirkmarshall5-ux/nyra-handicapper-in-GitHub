// Diagnostic projection only: never modify evidence or settlement eligibility.
export function summarizeHistoricalConflicts(conflicts){
 const races=new Map(),types=new Map();
 for(const c of conflicts){
  if(!races.has(c.race))races.set(c.race,new Map());
  const entries=races.get(c.race),key=JSON.stringify([c.type,c.model??null,c.version??null]);
  const prior=entries.get(key);
  if(prior)prior.occurrences++;
  else entries.set(key,{type:c.type,model:c.model??null,version:c.version??null,occurrences:1});
  if(!types.has(c.type))types.set(c.type,new Set());
  types.get(c.type).add(c.race);
 }
 return {notices:conflicts.length,uniqueRaces:races.size,byType:[...types].map(([type,ids])=>({type,races:ids.size})).sort((a,b)=>a.type.localeCompare(b.type)),races:[...races].map(([race,entries])=>({race,details:[...entries.values()]})).sort((a,b)=>a.race.localeCompare(b.race))};
}
