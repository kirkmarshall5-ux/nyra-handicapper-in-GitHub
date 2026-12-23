// Field changes are separate from handicapping formulas. An RSS surface
// transfer establishes MTO eligibility, not official starter confirmation.
export const mtoEntry=h=>['MTO','MAIN_TRACK_ONLY'].includes(h.original_entry_status||h.entry_status);
export const aeEntry=h=>['AE','ALSO_ELIGIBLE'].includes(h.original_entry_status||h.entry_status);
export const conditionalEntry=h=>mtoEntry(h)||aeEntry(h);
export const conditionalPending=h=>['MTO','MAIN_TRACK_ONLY','AE','ALSO_ELIGIBLE'].includes(h.entry_status)&&h.included_in_frozen_field!==true;
export function activateConditional(h,{status,sourceUrl,observedAt,postedAt}){
 if(h.odds==='SCR'||(!conditionalPending(h)&&!(status==='EQUIBASE_DRAWN_IN'&&h.field_status_evidence?.status==='EQUIBASE_MTO_ELIGIBLE')))return false;
 if(h.field_status_evidence?.status==='USER_CONFIRMED'&&Date.parse(h.field_status_evidence.observedAt)>Date.parse(postedAt))return false;
 h.original_entry_status??=h.entry_status;
 h.entry_status='REGULAR';
 h.included_in_frozen_field=true;
 h.field_status_evidence={status,action:'running',sourceUrl,observedAt,postedAt,program:String(h.n??''),name:h.name};
 return true;
}
// Recognize positive, runner-specific notices only; never interpret a
// scratch reason, a price, or omission from RSS as proof of AE admission.
export function drawnInNotice(text){
 const m=String(text??'').match(/^#\s*(\d+[A-Z]?)\s+(.+?)\s+(?:Drawn In|Drew In|Drawn Into Race|Drawn Into the Race)(?:\s*-\s*(?:Also Eligible|AE|Main Track Only|MTO))?$/i);
 return m?{program:m[1],name:m[2]}:null;
}
export function conditionalFieldSummary(race){
 const projected=(race.horses||[]).filter(h=>h.odds!=='SCR'&&h.field_status_evidence?.status==='EQUIBASE_MTO_ELIGIBLE'&&h.entry_status==='REGULAR');
 const pending=(race.horses||[]).filter(h=>h.odds!=='SCR'&&conditionalPending(h)&&(aeEntry(h)||race.surface!=='Turf'));
 return [projected.length?'MTO eligible (verify official starters): '+projected.map(h=>h.name).join(', ')+'.':'',pending.length?'Conditional entries awaiting confirmation: '+pending.map(h=>h.name).join(', ')+'.':''].filter(Boolean).join(' ');
}
