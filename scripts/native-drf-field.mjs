import {reconcileChartStarters} from '../historical-chart-reconcile.js';
import {historicalStarterSelection} from '../historical-starter-selection.js';
import {activeRunner} from '../active-field.js';
export function reconcileNativeField(race,official){
 if(official?.verified!==true||!Array.isArray(official.starters)||official.starters.length<2)throw Error('Verified official starter identities required');
 const checked=reconcileChartStarters(race.horses,official.starters.map(h=>({n:h.program,name:h.name})));
 if(!checked.ok)throw Error(checked.reason);
 const selected=new Set(checked.starters);
 for(const h of race.horses.filter(h=>selected.has(String(h.n)))){
  const status=h.original_entry_status||h.entry_status||'REGULAR';
  if(['MTO','MAIN_TRACK_ONLY'].includes(status)){if(race.surface!=='Dirt')throw Error('MTO requires corrected dirt surface');}
  else if(!['REGULAR','AE','ALSO_ELIGIBLE'].includes(status))throw Error('Unsupported entry status');
 }
 const result=historicalStarterSelection({DRF:{track:race.track,date:race.date,races:{1:race}}},'DRF',1,checked.starters).DRF.races[1];
 const active=result.horses.filter(activeRunner);
 if(active.length!==selected.size||active.some(h=>!selected.has(String(h.n))))throw Error('Active roster mismatch');
 return result;
}
