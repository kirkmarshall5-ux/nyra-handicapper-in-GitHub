// Matching only: never rewrite archived evidence or conflate distinct venues.
export function trackKey(value) {
 const key=String(value??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 return key==='losalamitostb'?'losalamitosracecourse':key;
}
export function cleanTrackLabel(value) {
 return String(value??'').trim().replace(/\s+[<?*\[/]\s+(?=[A-Za-z])/g,' ').replace(/\s+[<?*\[/]$/g,'').replace(/\s+/g,' ');
}

const displayNames=['Aqueduct','Belmont Park','Belmont at the Big A','Churchill Downs','Colonial Downs','Delaware Park','Del Mar','Delta Downs','Fair Grounds','Finger Lakes','Gulfstream Park','Horseshoe Indianapolis','Keeneland','Kentucky Downs','Laurel Park','Los Alamitos','Los Alamitos Race Course','Meadowlands','Parx Racing','Penn National','Saratoga','Tampa Bay Downs','Turf Paradise','Turfway Park','Woodbine'];
const displayByKey=new Map(displayNames.map(name=>[trackKey(name),name]));
export function inventoryTrackLabel(value){
 return displayByKey.get(trackKey(value))||String(value??'').trim();
}
