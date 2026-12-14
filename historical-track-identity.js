// Matching only: never rewrite archived evidence or conflate distinct venues.
export function trackKey(value) {
 const key=String(value??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 return key==='losalamitostb'?'losalamitosracecourse':key;
}
export function cleanTrackLabel(value) {
 return String(value??'').trim().replace(/\s+[<?*\[/]\s+(?=[A-Za-z])/g,' ').replace(/\s+[<?*\[/]$/g,'').replace(/\s+/g,' ');
}
