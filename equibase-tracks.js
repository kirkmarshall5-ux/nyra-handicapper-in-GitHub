// Explicit provider identities; do not infer unknown track codes or merge distinct venues.
const definitions=[
 ['BEL','USA','Belmont Park',['bel','belmont','belmontpark']],
 ['AQU','USA','Aqueduct',['aqu','aqueduct']],
 ['SAR','USA','Saratoga',['sar','saratoga','saratogaracecourse']],
 ['TP','USA','Turfway Park',['tp','turfway','turfwaypark']],
 ['GP','USA','Gulfstream Park',['gp','gulfstream','gulfstreampark']],
 ['WO','CAN','Woodbine',['wo','woodbine']],
 ['PRX','USA','Parx Racing',['prx','parx','parxracing','philadelphiapark','pha']],
 ['CD','USA','Churchill Downs',['cd','churchill','churchilldowns']],
 ['KEE','USA','Keeneland',['kee','keeneland']]
];
export const equibaseTrackSources=Object.freeze(definitions.map(([code,country,label,aliases])=>Object.freeze({code,country,label,aliases:Object.freeze(aliases),rssUrl:'https://www.equibase.com/static/latechanges/rss/'+code+'-'+country+'.rss',changesUrl:'https://www.equibase.com/static/latechanges/html/latechanges'+code+'-'+country+'.html'})));
export function equibaseTrack(track){const key=String(track??'').toLowerCase().replace(/[^a-z0-9]/g,'');return equibaseTrackSources.find(s=>s.aliases.includes(key))??null;}
export function equibaseTrackByCode(code){return equibaseTrackSources.find(s=>s.code===code)??null;}
